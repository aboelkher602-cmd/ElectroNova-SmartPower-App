import {
  isValidAppMqttClientId,
  normalizeSmartnestOutletMap,
} from '../constants/smartnest';
import { translate } from '../i18n';
import type {
  CommandResult,
  ConnectionLifecycleState,
  DeviceInfo,
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareInboundMessage,
  HardwareSafetyAlert,
  PortTelemetry,
  SmartnestOutletMap,
} from '../types';
import { createId } from '../utils/format';
import {
  credentialStorage,
  getPrimarySmartnestDeviceId,
  type ICredentialStorage,
} from './credentialStorage';
import {
  deviceConnectionService,
  type EspOnlineListener,
  type IDeviceConnectionService,
} from './deviceConnectionService';
import type { OutletSyncSnapshot } from './deviceService.interface';

export interface HardwareStateUpdateEvent {
  outletStates: Partial<Record<string, boolean>>;
  origin: 'physical_button' | 'remote_command' | 'boot_restore' | 'telemetry_sync';
  changedChannel?: 1 | 2 | 3 | 4;
  temp?: number;
  tempExt?: number;
  tempEsp?: number;
  tempDanger?: number;
  thermalCut?: boolean;
  thermalCooldownSec?: number;
  sensorsReady?: boolean;
  sensorFault?: boolean;
  lastTrip?: string;
  uptime?: number;
  online?: boolean;
  ports?: Partial<PortTelemetry>[];
  amps?: number;
  watts?: number;
  totalA?: number;
  totalW?: number;
  totalKwh?: number;
  maxTotalA?: number;
  totalOverload?: boolean;
  voltage?: number;
  overcurrentCut?: boolean;
  alert?: HardwareSafetyAlert;
  firmwareVersion?: string;
  ipAddress?: string;
  networkName?: string;
  signalStrength?: DeviceInfo['signalStrength'];
  topic?: string;
  rawPayload?: string;
  retained?: boolean;
  isLiveHeartbeat?: boolean;
  timestamp: string;
}

export type HardwareStateSyncListener = (event: HardwareStateUpdateEvent) => void;

interface PendingCommandEntry {
  commandId: string;
  targetType: 'outlet' | 'master' | 'sync';
  channelNumber?: 1 | 2 | 3 | 4;
  expectedChannels?: (1 | 2 | 3 | 4)[];
  targetState?: boolean;
  timer: ReturnType<typeof setTimeout>;
  resolve: (
    msg: HardwareInboundMessage | null,
    err?: {
      code: CommandResult['errorCode'];
      message: string;
    }
  ) => void;
}

const CHANNEL_TO_OUTLET_ID: Record<1 | 2 | 3 | 4, string> = {
  1: 'outlet-1',
  2: 'outlet-2',
  3: 'outlet-3',
  4: 'outlet-4',
};

const OUTLET_ID_TO_CHANNEL: Record<string, 1 | 2 | 3 | 4> = {
  'outlet-1': 1,
  'outlet-2': 2,
  'outlet-3': 3,
  'outlet-4': 4,
};

export function outletIdToChannel(outletId: string): 1 | 2 | 3 | 4 | null {
  return OUTLET_ID_TO_CHANNEL[outletId] ?? null;
}

export function channelToOutletId(channel: 1 | 2 | 3 | 4): string {
  return CHANNEL_TO_OUTLET_ID[channel];
}

/**
 * Clean DeviceRepository abstraction coordinating:
 * - Secure connection lifecycle via IDeviceConnectionService
 * - Credential & endpoint isolation via ICredentialStorage
 * - Strict command acknowledgment correlation (never optimistic)
 * - Inbound physical switch / telemetry synchronization
 */
export class DeviceRepository {
  private connection: IDeviceConnectionService;
  private credentials: ICredentialStorage;
  private pendingCommands = new Map<string, PendingCommandEntry>();
  private stateListeners = new Set<HardwareStateSyncListener>();
  private lifecycleListeners = new Set<
    (state: ConnectionLifecycleState, detail?: string) => void
  >();

  private lastKnownChannelStates: Partial<Record<1 | 2 | 3 | 4, boolean>> = {};
  private hasLiveHardwareTruth = false;
  private lastHardwareSyncedAt: string | null = null;
  private reportedDisconnectedByLwt = false;

  private lastHardwareMetadata: Partial<
    Pick<
      DeviceInfo,
      'firmwareVersion' | 'ipAddress' | 'networkName' | 'signalStrength'
    >
  > = {};

  constructor(
    connection: IDeviceConnectionService = deviceConnectionService,
    credentials: ICredentialStorage = credentialStorage
  ) {
    this.connection = connection;
    this.credentials = credentials;

    this.connection.onInboundMessage((msg) => {
      this.handleInboundMessage(msg);
    });

    this.connection.onLifecycleChange((state, detail) => {
      if (
        state === 'disconnected' ||
        state === 'error' ||
        state === 'unconfigured'
      ) {
        if (state === 'unconfigured') {
          this.lastKnownChannelStates = {};
          this.hasLiveHardwareTruth = false;
          this.lastHardwareSyncedAt = null;
        }
        this.rejectAllPendingCommands(
          'OFFLINE',
          detail ?? translate('common:errors.hwDisconnectedBeforeAck')
        );
      } else if (state === 'connected') {
        // Request authoritative snapshot immediately on connect/reconnect
        void this.connection.requestStateSnapshot();
      }

      for (const listener of this.lifecycleListeners) {
        listener(state, detail);
      }
    });
  }

  getLastKnownChannelStates(): Partial<Record<1 | 2 | 3 | 4, boolean>> {
    return { ...this.lastKnownChannelStates };
  }

  hasReceivedLiveHardwareState(): boolean {
    return (
      this.hasLiveHardwareTruth ||
      Object.keys(this.lastKnownChannelStates).length > 0
    );
  }

  getLastHardwareSyncedAt(): string | null {
    return this.lastHardwareSyncedAt;
  }

  getConnectionLifecycle(): ConnectionLifecycleState {
    return this.connection.getLifecycleState();
  }

  isMqttConnected(): boolean {
    return this.connection.isMqttConnected();
  }

  isEspOnline(): boolean {
    return this.connection.isEspOnline();
  }

  getLastEspHeartbeatMs(): number | null {
    return this.connection.getLastEspHeartbeatMs();
  }

  hasRecentTelemetry(nowMs?: number): boolean {
    return this.connection.hasRecentTelemetry(nowMs);
  }

  getHardwareOfflineReason(): string | null {
    return this.connection.getHardwareOfflineReason();
  }

  markEspHeartbeat(nowMs?: number): void {
    this.connection.markEspHeartbeat(nowMs);
  }

  markHardwareHeartbeatTimedOut(reason?: string): void {
    this.connection.markHardwareHeartbeatTimedOut(reason);
  }

  setEspOnline(online: boolean, reason?: string): void {
    this.connection.setEspOnline(online, reason);
  }

  checkEspHeartbeatWatchdog(nowMs?: number): boolean {
    return this.connection.checkEspHeartbeatWatchdog(nowMs);
  }

  evaluateCommandReadiness(nowMs?: number) {
    return this.connection.canSendCommandWithGrace(nowMs);
  }

  onEspOnlineChange(listener: EspOnlineListener): () => void {
    return this.connection.onEspOnlineChange(listener);
  }

  async publishPortLimits(
    limits: [number, number, number, number]
  ): Promise<CommandResult<void>> {
    return this.connection.publishCommand({
      commandId: createId('cmd_limits'),
      targetType: 'set_limits',
      portLimits: limits,
    });
  }

  async publishUnlockPort(
    portIndex: 0 | 1 | 2 | 3
  ): Promise<CommandResult<void>> {
    return this.connection.publishCommand({
      commandId: createId('cmd_unlock'),
      targetType: 'unlock_port',
      portIndex,
    });
  }

  async publishUnlockAll(): Promise<CommandResult<void>> {
    return this.connection.publishCommand({
      commandId: createId('cmd_unlock_all'),
      targetType: 'unlock_all',
    });
  }

  async publishSmartnestSetDevices(
    deviceIds:
      | readonly (string | null | undefined)[]
      | Partial<SmartnestOutletMap>
  ): Promise<CommandResult<void>> {
    return this.connection.publishCommand({
      commandId: createId('cmd_set_devices'),
      targetType: 'set_devices',
      smartnestDeviceIds: deviceIds,
    });
  }

  async publishStatusCheck(options?: {
    force?: boolean;
  }): Promise<CommandResult<void>> {
    return this.connection.publishCommand({
      commandId: createId('cmd_status'),
      targetType: 'status_check',
      manual: Boolean(options?.force),
    });
  }

  getLastConnectionError(): string | null {
    return this.connection.getLastError();
  }

  getActiveConnectionConfig(): HardwareConnectionConfig | null {
    return this.connection.getActiveConfig();
  }

  async connectProbe(
    config: HardwareConnectionConfig,
    creds: HardwareCredentials = {}
  ): Promise<CommandResult<{ state: ConnectionLifecycleState }>> {
    return this.connection.connect(config, creds);
  }

  onHardwareStateSync(listener: HardwareStateSyncListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  onConnectionLifecycleChange(
    listener: (state: ConnectionLifecycleState, detail?: string) => void
  ): () => void {
    this.lifecycleListeners.add(listener);
    return () => {
      this.lifecycleListeners.delete(listener);
    };
  }

  async connectWithStoredConfig(): Promise<
    CommandResult<{ state: ConnectionLifecycleState }>
  > {
    const config = await this.credentials.getConnectionConfig();
    const rawCreds = await this.credentials.getCredentials();
    const sanitizedClientId =
      rawCreds.clientId &&
      isValidAppMqttClientId(rawCreds.clientId, config.smartnestOutletDeviceIds)
        ? rawCreds.clientId.trim()
        : undefined;
    const creds: HardwareCredentials = {
      ...rawCreds,
      clientId: sanitizedClientId,
    };
    return this.connection.connect(config, creds);
  }

  async connectWithConfig(
    config: HardwareConnectionConfig,
    creds?: HardwareCredentials,
    rememberCredentials = false
  ): Promise<CommandResult<{ state: ConnectionLifecycleState }>> {
    await this.credentials.saveConnectionConfig(config);
    if (creds) {
      await this.credentials.saveCredentials(creds, {
        rememberOnDevice: rememberCredentials,
      });
    }
    const activeCreds = creds ?? (await this.credentials.getCredentials());
    return this.connection.connect(config, activeCreds);
  }

  disconnectHardware(reason?: string): void {
    this.lastKnownChannelStates = {};
    this.hasLiveHardwareTruth = false;
    this.lastHardwareSyncedAt = null;
    this.rejectAllPendingCommands(
      'OFFLINE',
      reason ?? translate('common:errors.hwDisconnected')
    );
    this.connection.disconnect(reason);
  }

  async setOutletState(
    outletId: string,
    targetState: boolean
  ): Promise<CommandResult<{ outletId: string; isOn: boolean }>> {
    const timestamp = new Date().toISOString();
    const channelNumber = outletIdToChannel(outletId);
    if (!channelNumber) {
      return {
        ok: false,
        errorCode: 'HARDWARE_REJECTED',
        errorMessage: translate('common:errors.outletNotFound'),
        timestamp,
      };
    }

    const readyCheck = await this.ensureConnectedOrExplain();
    if (!readyCheck.ok) {
      return {
        ok: false,
        errorCode: readyCheck.errorCode,
        errorMessage: readyCheck.errorMessage,
        timestamp,
      };
    }

    const config = await this.credentials.getConnectionConfig();
    const commandId = createId('cmd_ch');

    const ackPromise = this.registerPendingCommand({
      commandId,
      targetType: 'outlet',
      channelNumber,
      targetState,
      timeoutMs: config.commandTimeoutMs,
    });

    const pubResult = await this.connection.publishCommand({
      commandId,
      targetType: 'outlet',
      channelNumber,
      targetState,
    });

    if (!pubResult.ok) {
      this.cancelPendingCommand(commandId);
      return {
        ok: false,
        errorCode: pubResult.errorCode ?? 'OFFLINE',
        errorMessage:
          pubResult.errorMessage ?? translate('common:errors.outletCommandFailed'),
        timestamp: pubResult.timestamp,
      };
    }

    const ack = await ackPromise;
    if (!ack.ok) {
      return {
        ok: false,
        errorCode: ack.errorCode,
        errorMessage: ack.errorMessage,
        timestamp: ack.timestamp,
      };
    }

    const ackPortEntry = Array.isArray(ack.data?.ports)
      ? ack.data.ports.find((p, idx) => (p.i ?? idx) === channelNumber - 1)
      : undefined;
    const ackPortOn =
      ackPortEntry?.tripped === true
        ? false
        : typeof ackPortEntry?.on === 'boolean'
          ? ackPortEntry.on
          : undefined;
    const confirmedState =
      ack.data?.isOn !== undefined
        ? ack.data.isOn
        : ackPortOn !== undefined
          ? ackPortOn
          : ack.data?.channelStates?.[channelNumber] ?? targetState;

    this.lastKnownChannelStates[channelNumber] = confirmedState;

    return {
      ok: true,
      data: {
        outletId,
        isOn: confirmedState,
      },
      timestamp: ack.timestamp,
    };
  }

  async setMasterPower(
    targetState: boolean,
    eligibleOutletIds: string[]
  ): Promise<CommandResult<{ updatedOutletIds: string[]; isOn: boolean }>> {
    const timestamp = new Date().toISOString();
    const channels = eligibleOutletIds
      .map((id) => outletIdToChannel(id))
      .filter((ch): ch is 1 | 2 | 3 | 4 => ch !== null);

    if (channels.length === 0) {
      return {
        ok: true,
        data: { updatedOutletIds: [], isOn: targetState },
        timestamp,
      };
    }

    const readyCheck = await this.ensureConnectedOrExplain();
    if (!readyCheck.ok) {
      return {
        ok: false,
        errorCode: readyCheck.errorCode,
        errorMessage: readyCheck.errorMessage,
        timestamp,
      };
    }

    const config = await this.credentials.getConnectionConfig();
    if (
      config.protocol === 'smartnest' &&
      !getPrimarySmartnestDeviceId(config.smartnestOutletDeviceIds) &&
      !config.deviceId.trim()
    ) {
      return {
        ok: false,
        errorCode: 'UNCONFIGURED',
        errorMessage: translate('common:errors.smartnestOutletRequired'),
        timestamp,
      };
    }

    const normalizedSmartnestSlots = normalizeSmartnestOutletMap(
      config.smartnestOutletDeviceIds
    );
    const hasBoundSmartnestSlots =
      config.protocol === 'smartnest' &&
      Boolean(getPrimarySmartnestDeviceId(normalizedSmartnestSlots));
    const activeChannels = hasBoundSmartnestSlots
      ? channels.filter((ch) => {
          const key = String(ch) as '1' | '2' | '3' | '4';
          return normalizedSmartnestSlots[key].length > 0;
        })
      : channels;
    const activeEligibleIds = hasBoundSmartnestSlots
      ? activeChannels.map((ch) => channelToOutletId(ch))
      : eligibleOutletIds;

    if (activeChannels.length === 0) {
      return {
        ok: true,
        data: { updatedOutletIds: [], isOn: targetState },
        timestamp,
      };
    }

    const commandId = createId('cmd_master');

    const ackPromise = this.registerPendingCommand({
      commandId,
      targetType: 'master',
      expectedChannels: activeChannels,
      targetState,
      timeoutMs: config.commandTimeoutMs,
    });

    const pubResult = await this.connection.publishCommand({
      commandId,
      targetType: 'master',
      channelNumbers: activeChannels,
      targetState,
    });

    if (!pubResult.ok) {
      this.cancelPendingCommand(commandId);
      return {
        ok: false,
        errorCode: pubResult.errorCode ?? 'OFFLINE',
        errorMessage:
          pubResult.errorMessage ?? translate('common:errors.masterCommandFailed'),
        timestamp: pubResult.timestamp,
      };
    }

    const ack = await ackPromise;
    if (!ack.ok) {
      return {
        ok: false,
        errorCode: ack.errorCode,
        errorMessage: ack.errorMessage,
        timestamp: ack.timestamp,
      };
    }

    for (const ch of activeChannels) {
      this.lastKnownChannelStates[ch] = targetState;
    }

    return {
      ok: true,
      data: {
        updatedOutletIds: activeEligibleIds,
        isOn: targetState,
      },
      timestamp: ack.timestamp,
    };
  }

  async syncDeviceState(
    currentStates?: Record<string, boolean>,
    options?: { manual?: boolean }
  ): Promise<CommandResult<OutletSyncSnapshot>> {
    const timestamp = new Date().toISOString();
    const readyCheck = await this.ensureConnectedOrExplain();
    if (!readyCheck.ok) {
      return {
        ok: false,
        errorCode: readyCheck.errorCode,
        errorMessage: readyCheck.errorMessage,
        timestamp,
      };
    }

    const config = await this.credentials.getConnectionConfig();
    const commandId = createId('cmd_sync');

    const ackPromise = this.registerPendingCommand({
      commandId,
      targetType: 'sync',
      timeoutMs: config.commandTimeoutMs,
    });

    const pubResult = await this.connection.publishCommand({
      commandId,
      targetType: 'sync',
      manual: options?.manual,
    });

    if (!pubResult.ok) {
      this.cancelPendingCommand(commandId);
      return {
        ok: false,
        errorCode: pubResult.errorCode ?? 'OFFLINE',
        errorMessage:
          pubResult.errorMessage ?? translate('common:errors.syncFailed'),
        timestamp: pubResult.timestamp,
      };
    }

    const ack = await ackPromise;
    if (!ack.ok) {
      return {
        ok: false,
        errorCode: ack.errorCode,
        errorMessage: ack.errorMessage,
        timestamp: ack.timestamp,
      };
    }

    const outletStates: Record<string, boolean> = {};
    for (const ch of [1, 2, 3, 4] as const) {
      const outletId = channelToOutletId(ch);
      const liveVal =
        ack.data?.channelStates?.[ch] ?? this.lastKnownChannelStates[ch];
      if (liveVal !== undefined) {
        this.lastKnownChannelStates[ch] = liveVal;
        outletStates[outletId] = liveVal;
      } else if (currentStates && currentStates[outletId] !== undefined) {
        outletStates[outletId] = currentStates[outletId];
      } else {
        outletStates[outletId] = false;
      }
    }

    return {
      ok: true,
      data: {
        outletStates,
        syncedAt: ack.timestamp,
      },
      timestamp: ack.timestamp,
    };
  }

  async getDeviceInfo(baseInfo: DeviceInfo): Promise<CommandResult<DeviceInfo>> {
    const timestamp = new Date().toISOString();
    const config = await this.credentials.getConnectionConfig();
    const lifecycle = this.connection.getLifecycleState();

    const hasEndpoint = await this.credentials.hasConfiguredEndpoint();
    const transportMode: DeviceInfo['transportMode'] = !hasEndpoint
      ? 'production-unconfigured'
      : config.protocol === 'electronova_cloud'
        ? 'hardware-electronova-cloud'
        : config.protocol === 'smartnest'
          ? 'hardware-smartnest'
          : config.protocol === 'mqtt-wss'
            ? 'hardware-mqtt-wss'
            : 'hardware-bridge';

    return {
      ok: true,
      data: {
        ...baseInfo,
        id: config.deviceId || baseInfo.id,
        firmwareVersion:
          this.lastHardwareMetadata.firmwareVersion ??
          (lifecycle === 'connected'
            ? 'v1.4.2 (Hardware)'
            : baseInfo.firmwareVersion),
        ipAddress: this.lastHardwareMetadata.ipAddress ?? baseInfo.ipAddress,
        networkName:
          this.lastHardwareMetadata.networkName ?? baseInfo.networkName,
        signalStrength:
          lifecycle === 'connected'
            ? this.lastHardwareMetadata.signalStrength ?? 'Excellent'
            : 'Offline',
        transportMode,
      },
      timestamp,
    };
  }

  private async ensureConnectedOrExplain(): Promise<CommandResult<void>> {
    const timestamp = new Date().toISOString();
    const state = this.connection.getLifecycleState();
    if (state === 'connected') {
      return { ok: true, timestamp };
    }

    const hasEndpoint = await this.credentials.hasConfiguredEndpoint();
    if (!hasEndpoint) {
      return {
        ok: false,
        errorCode: 'UNCONFIGURED',
        errorMessage: translate('common:errors.hwUnconfigured'),
        timestamp,
      };
    }

    // Attempt connection if currently disconnected/unconfigured
    const connectResult = await this.connectWithStoredConfig();
    if (!connectResult.ok) {
      return {
        ok: false,
        errorCode: connectResult.errorCode ?? 'OFFLINE',
        errorMessage:
          connectResult.errorMessage ??
          translate('common:errors.hwConnectFailed'),
        timestamp: connectResult.timestamp,
      };
    }

    return { ok: true, timestamp };
  }

  private registerPendingCommand(params: {
    commandId: string;
    targetType: 'outlet' | 'master' | 'sync';
    channelNumber?: 1 | 2 | 3 | 4;
    expectedChannels?: (1 | 2 | 3 | 4)[];
    targetState?: boolean;
    timeoutMs: number;
  }): Promise<CommandResult<HardwareInboundMessage>> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pendingCommands.delete(params.commandId);
        resolve({
          ok: false,
          errorCode: 'TIMEOUT',
          errorMessage: translate('common:errors.hwTimeout', {
            ms: params.timeoutMs,
          }),
          timestamp: new Date().toISOString(),
        });
      }, params.timeoutMs);

      this.pendingCommands.set(params.commandId, {
        commandId: params.commandId,
        targetType: params.targetType,
        channelNumber: params.channelNumber,
        expectedChannels: params.expectedChannels,
        targetState: params.targetState,
        timer,
        resolve: (msg, err) => {
          clearTimeout(timer);
          this.pendingCommands.delete(params.commandId);
          if (err || !msg) {
            resolve({
              ok: false,
              errorCode: err?.code ?? 'HARDWARE_REJECTED',
              errorMessage:
                err?.message ?? translate('common:errors.hwRejected'),
              timestamp: new Date().toISOString(),
            });
          } else {
            resolve({
              ok: true,
              data: msg,
              timestamp: msg.timestamp,
            });
          }
        },
      });
    });
  }

  private cancelPendingCommand(commandId: string): void {
    const entry = this.pendingCommands.get(commandId);
    if (entry) {
      clearTimeout(entry.timer);
      this.pendingCommands.delete(commandId);
    }
  }

  private rejectAllPendingCommands(
    code: CommandResult['errorCode'],
    message: string
  ): void {
    const entries = Array.from(this.pendingCommands.values());
    for (const entry of entries) {
      entry.resolve(null, { code, message });
    }
    this.pendingCommands.clear();
  }

  private handleInboundMessage(msg: HardwareInboundMessage): void {
    if (msg.firmwareVersion) {
      this.lastHardwareMetadata.firmwareVersion = msg.firmwareVersion;
    }
    if (msg.ipAddress) {
      this.lastHardwareMetadata.ipAddress = msg.ipAddress;
    }
    if (msg.networkName) {
      this.lastHardwareMetadata.networkName = msg.networkName;
    }
    if (msg.signalStrength) {
      this.lastHardwareMetadata.signalStrength = msg.signalStrength;
    }

    if (msg.type === 'device_offline') {
      this.reportedDisconnectedByLwt = true;
      this.lastHardwareMetadata.signalStrength = 'Offline';
      if (msg.authFailed) {
        const authMsg =
          msg.errorMessage ?? translate('common:errors.hwAuthFailed');
        this.rejectAllPendingCommands('AUTH_FAILED', authMsg);
        for (const listener of this.lifecycleListeners) {
          listener('error', authMsg);
        }
        return;
      }
      const offlineMsg =
        msg.errorMessage ?? translate('common:errors.hwReportedOffline');
      if (msg.retained === true && this.connection.isMqttConnected()) {
        return;
      }
      this.rejectAllPendingCommands('OFFLINE', offlineMsg);
      for (const listener of this.lifecycleListeners) {
        listener('disconnected', offlineMsg);
      }
      return;
    }

    if (msg.type === 'device_online') {
      this.reportedDisconnectedByLwt = false;
      this.lastHardwareMetadata.signalStrength =
        msg.signalStrength ?? 'Excellent';
      const onlineOutletUpdates: Partial<Record<string, boolean>> = {};
      if (msg.channelStates) {
        for (const ch of [1, 2, 3, 4] as const) {
          const val = msg.channelStates[ch];
          if (val !== undefined) {
            this.lastKnownChannelStates[ch] = val;
            onlineOutletUpdates[channelToOutletId(ch)] = val;
          }
        }
      }
      if (Array.isArray(msg.ports)) {
        msg.ports.forEach((port, idx) => {
          const portIdx = port.i ?? idx;
          if (portIdx < 0 || portIdx > 3) return;
          if (typeof port.on === 'boolean' || port.tripped === true) {
            const ch = (portIdx + 1) as 1 | 2 | 3 | 4;
            const resolvedOn = port.tripped === true ? false : Boolean(port.on);
            this.lastKnownChannelStates[ch] = resolvedOn;
            onlineOutletUpdates[channelToOutletId(ch)] = resolvedOn;
          }
        });
      }
      if (Object.keys(onlineOutletUpdates).length > 0) {
        this.hasLiveHardwareTruth = true;
        this.lastHardwareSyncedAt = msg.timestamp;
        const matchedOnlinePending = this.findMatchingPendingCommands(msg);
        for (const matchedPending of matchedOnlinePending) {
          matchedPending.resolve(msg);
        }
      }
      for (const listener of this.lifecycleListeners) {
        listener('connected');
      }
      if (
        Object.keys(onlineOutletUpdates).length > 0 ||
        msg.networkName !== undefined ||
        msg.ipAddress !== undefined ||
        msg.firmwareVersion !== undefined ||
        msg.signalStrength !== undefined ||
        msg.temp !== undefined ||
        msg.tempExt !== undefined ||
        msg.tempEsp !== undefined ||
        msg.thermalCut !== undefined ||
        msg.sensorsReady !== undefined ||
        msg.sensorFault !== undefined ||
        msg.ports !== undefined ||
        msg.amps !== undefined ||
        msg.watts !== undefined ||
        msg.totalA !== undefined ||
        msg.totalW !== undefined ||
        msg.totalKwh !== undefined ||
        msg.maxTotalA !== undefined ||
        msg.totalOverload !== undefined ||
        msg.voltage !== undefined ||
        msg.overcurrentCut !== undefined ||
        msg.alert !== undefined
      ) {
        const metaEvent: HardwareStateUpdateEvent = {
          outletStates: onlineOutletUpdates,
          origin: 'telemetry_sync',
          temp: msg.temp,
          tempExt: msg.tempExt,
          tempEsp: msg.tempEsp,
          tempDanger: msg.tempDanger,
          thermalCut: msg.thermalCut,
          thermalCooldownSec: msg.thermalCooldownSec,
          sensorsReady: msg.sensorsReady,
          sensorFault: msg.sensorFault,
          lastTrip: msg.lastTrip,
          uptime: msg.uptime,
          online: msg.online,
          ports: msg.ports,
          amps: msg.amps,
          watts: msg.watts,
          totalA: msg.totalA,
          totalW: msg.totalW,
          totalKwh: msg.totalKwh,
          maxTotalA: msg.maxTotalA,
          totalOverload: msg.totalOverload,
          voltage: msg.voltage,
          overcurrentCut: msg.overcurrentCut,
          alert: msg.alert,
          firmwareVersion: msg.firmwareVersion,
          ipAddress: msg.ipAddress,
          networkName: msg.networkName,
          signalStrength: msg.signalStrength,
          topic: msg.topic,
          rawPayload: msg.rawPayload,
          retained: msg.retained,
          isLiveHeartbeat: msg.isLiveHeartbeat,
          timestamp: msg.timestamp,
        };
        for (const listener of this.stateListeners) {
          listener(metaEvent);
        }
      }
      return;
    }

    if (msg.type === 'command_nack') {
      const matchedEntries = this.findMatchingPendingCommands(msg);
      for (const matched of matchedEntries) {
        matched.resolve(null, {
          code: 'HARDWARE_REJECTED',
          message:
            msg.errorMessage ?? translate('common:errors.hwRejected'),
        });
      }
      return;
    }

    // Update internal known states
    const outletUpdates: Partial<Record<string, boolean>> = {};
    if (msg.channelNumber && msg.isOn !== undefined) {
      this.lastKnownChannelStates[msg.channelNumber] = msg.isOn;
      outletUpdates[channelToOutletId(msg.channelNumber)] = msg.isOn;
    }
    if (msg.channelStates) {
      for (const ch of [1, 2, 3, 4] as const) {
        const val = msg.channelStates[ch];
        if (val !== undefined) {
          this.lastKnownChannelStates[ch] = val;
          outletUpdates[channelToOutletId(ch)] = val;
        }
      }
    }
    if (Array.isArray(msg.ports)) {
      msg.ports.forEach((port, idx) => {
        const portIdx = port.i ?? idx;
        if (portIdx < 0 || portIdx > 3) return;
        if (typeof port.on === 'boolean' || port.tripped === true) {
          const ch = (portIdx + 1) as 1 | 2 | 3 | 4;
          const resolvedOn = port.tripped === true ? false : Boolean(port.on);
          this.lastKnownChannelStates[ch] = resolvedOn;
          outletUpdates[channelToOutletId(ch)] = resolvedOn;
        }
      });
    }

    const isAuthoritativeReport =
      Object.keys(outletUpdates).length > 0 &&
      (msg.type !== 'command_ack' || msg.origin !== 'remote_command');
    if (isAuthoritativeReport) {
      this.hasLiveHardwareTruth = true;
      this.lastHardwareSyncedAt = msg.timestamp;
    }

    const hasTelemetry =
      msg.temp !== undefined ||
      msg.tempExt !== undefined ||
      msg.tempEsp !== undefined ||
      msg.thermalCut !== undefined ||
      msg.sensorsReady !== undefined ||
      msg.sensorFault !== undefined ||
      msg.ports !== undefined ||
      msg.amps !== undefined ||
      msg.watts !== undefined ||
      msg.totalA !== undefined ||
      msg.totalW !== undefined ||
      msg.totalKwh !== undefined ||
      msg.maxTotalA !== undefined ||
      msg.totalOverload !== undefined ||
      msg.voltage !== undefined ||
      msg.overcurrentCut !== undefined ||
      msg.alert !== undefined ||
      msg.networkName !== undefined ||
      msg.ipAddress !== undefined ||
      msg.firmwareVersion !== undefined ||
      msg.signalStrength !== undefined;

    // If LWT previously reported disconnected, any live state/telemetry recovery restores connected lifecycle
    if (this.reportedDisconnectedByLwt && this.connection.isEspOnline()) {
      this.reportedDisconnectedByLwt = false;
      for (const listener of this.lifecycleListeners) {
        listener('connected');
      }
    }

    // Check if this message satisfies one or more pending in-flight commands (e.g. powerState or report/status ports[i].on)
    const matchedPendingList = this.findMatchingPendingCommands(msg);
    if (matchedPendingList.length > 0) {
      for (const matchedPending of matchedPendingList) {
        matchedPending.resolve(msg);
      }
      if (hasTelemetry || isAuthoritativeReport) {
        const telemetryEvent: HardwareStateUpdateEvent = {
          outletStates: outletUpdates,
          origin:
            msg.origin ?? (hasTelemetry ? 'telemetry_sync' : 'physical_button'),
          changedChannel: msg.channelNumber,
          temp: msg.temp,
          tempExt: msg.tempExt,
          tempEsp: msg.tempEsp,
          tempDanger: msg.tempDanger,
          thermalCut: msg.thermalCut,
          thermalCooldownSec: msg.thermalCooldownSec,
          sensorsReady: msg.sensorsReady,
          sensorFault: msg.sensorFault,
          lastTrip: msg.lastTrip,
          uptime: msg.uptime,
          online: msg.online,
          ports: msg.ports,
          amps: msg.amps,
          watts: msg.watts,
          totalA: msg.totalA,
          totalW: msg.totalW,
          totalKwh: msg.totalKwh,
          maxTotalA: msg.maxTotalA,
          totalOverload: msg.totalOverload,
          voltage: msg.voltage,
          overcurrentCut: msg.overcurrentCut,
          alert: msg.alert,
          firmwareVersion: msg.firmwareVersion,
          ipAddress: msg.ipAddress,
          networkName: msg.networkName,
          signalStrength: msg.signalStrength,
          topic: msg.topic,
          rawPayload: msg.rawPayload,
          retained: msg.retained,
          isLiveHeartbeat: msg.isLiveHeartbeat,
          timestamp: msg.timestamp,
        };
        for (const listener of this.stateListeners) {
          listener(telemetryEvent);
        }
      }
      return;
    }

    if (msg.type === 'command_ack' && msg.origin === 'remote_command') {
      return;
    }

    // Unsolicited inbound update (e.g. physical button press on the power strip, retained state on boot, or telemetry broadcast)
    if (Object.keys(outletUpdates).length > 0 || hasTelemetry) {
      const event: HardwareStateUpdateEvent = {
        outletStates: outletUpdates,
        origin: msg.origin ?? (hasTelemetry ? 'telemetry_sync' : 'physical_button'),
        changedChannel: msg.channelNumber,
        temp: msg.temp,
        tempExt: msg.tempExt,
        tempEsp: msg.tempEsp,
        tempDanger: msg.tempDanger,
        thermalCut: msg.thermalCut,
        thermalCooldownSec: msg.thermalCooldownSec,
        sensorsReady: msg.sensorsReady,
        sensorFault: msg.sensorFault,
        lastTrip: msg.lastTrip,
        uptime: msg.uptime,
        online: msg.online,
        ports: msg.ports,
        amps: msg.amps,
        watts: msg.watts,
        totalA: msg.totalA,
        totalW: msg.totalW,
        totalKwh: msg.totalKwh,
        maxTotalA: msg.maxTotalA,
        totalOverload: msg.totalOverload,
        voltage: msg.voltage,
        overcurrentCut: msg.overcurrentCut,
        alert: msg.alert,
        firmwareVersion: msg.firmwareVersion,
        ipAddress: msg.ipAddress,
        networkName: msg.networkName,
        signalStrength: msg.signalStrength,
        topic: msg.topic,
        rawPayload: msg.rawPayload,
        retained: msg.retained,
        isLiveHeartbeat: msg.isLiveHeartbeat,
        timestamp: msg.timestamp,
      };
      for (const listener of this.stateListeners) {
        listener(event);
      }
    }
  }

  private findMatchingPendingCommands(
    msg: HardwareInboundMessage
  ): PendingCommandEntry[] {
    const matches: PendingCommandEntry[] = [];
    const seen = new Set<string>();
    const addMatch = (entry: PendingCommandEntry) => {
      if (!seen.has(entry.commandId)) {
        seen.add(entry.commandId);
        matches.push(entry);
      }
    };

    if (msg.commandId && this.pendingCommands.has(msg.commandId)) {
      const exact = this.pendingCommands.get(msg.commandId);
      if (exact) {
        addMatch(exact);
      }
    }

    // Merge per-channel booleans from both `msg.channelStates` and `msg.ports[0..3].on`
    const effectiveChannelStates: Partial<Record<1 | 2 | 3 | 4, boolean>> = {
      ...(msg.channelStates ?? {}),
    };
    if (Array.isArray(msg.ports)) {
      msg.ports.forEach((port, idx) => {
        const portIdx = port.i ?? idx;
        if (portIdx < 0 || portIdx > 3) return;
        if (typeof port.on === 'boolean' || port.tripped === true) {
          const ch = (portIdx + 1) as 1 | 2 | 3 | 4;
          effectiveChannelStates[ch] =
            port.tripped === true ? false : Boolean(port.on);
        }
      });
    }
    const hasEffectiveChannelStates =
      Object.keys(effectiveChannelStates).length > 0;

    // Allow topic-based or report/status (ports[i].on) confirmation to resolve pending toggles immediately
    for (const entry of this.pendingCommands.values()) {
      if (
        entry.targetType === 'outlet' &&
        entry.channelNumber === msg.channelNumber &&
        (msg.type === 'command_ack' ||
          msg.type === 'outlet_state_changed' ||
          msg.type === 'command_nack')
      ) {
        if (
          msg.type === 'command_nack' ||
          entry.targetState === undefined ||
          msg.isOn === entry.targetState
        ) {
          addMatch(entry);
        }
      }

      if (
        entry.targetType === 'outlet' &&
        entry.channelNumber !== undefined &&
        (msg.type === 'full_state_snapshot' ||
          msg.type === 'command_ack' ||
          msg.type === 'device_online') &&
        effectiveChannelStates[entry.channelNumber] !== undefined
      ) {
        if (
          entry.targetState === undefined ||
          effectiveChannelStates[entry.channelNumber] === entry.targetState
        ) {
          addMatch(entry);
        }
      }

      if (
        entry.targetType === 'master' &&
        entry.expectedChannels
      ) {
        if (
          (msg.type === 'command_ack' ||
            msg.type === 'full_state_snapshot' ||
            msg.type === 'device_online') &&
          hasEffectiveChannelStates
        ) {
          const allMatch = entry.expectedChannels.every(
            (ch) => effectiveChannelStates[ch] === entry.targetState
          );
          if (allMatch) {
            addMatch(entry);
          }
        }
        if (msg.type === 'outlet_state_changed') {
          const allKnownMatch = entry.expectedChannels.every(
            (ch) => this.lastKnownChannelStates[ch] === entry.targetState
          );
          if (allKnownMatch) {
            addMatch(entry);
          }
        }
      }

      if (
        entry.targetType === 'sync' &&
        (msg.type === 'full_state_snapshot' || msg.type === 'command_ack')
      ) {
        addMatch(entry);
      }
    }

    return matches;
  }
}

export const deviceRepository = new DeviceRepository();
