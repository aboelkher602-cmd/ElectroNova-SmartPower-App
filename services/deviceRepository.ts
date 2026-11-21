import { translate } from '../i18n';
import type {
  CommandResult,
  ConnectionLifecycleState,
  DeviceInfo,
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareInboundMessage,
} from '../types';
import { createId } from '../utils/format';
import {
  credentialStorage,
  type ICredentialStorage,
} from './credentialStorage';
import {
  deviceConnectionService,
  type IDeviceConnectionService,
} from './deviceConnectionService';
import type { OutletSyncSnapshot } from './deviceService.interface';

export interface HardwareStateUpdateEvent {
  outletStates: Partial<Record<string, boolean>>;
  origin: 'physical_button' | 'remote_command' | 'boot_restore' | 'telemetry_sync';
  changedChannel?: 1 | 2 | 3 | 4;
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

  private lastKnownChannelStates: Record<1 | 2 | 3 | 4, boolean> = {
    1: false,
    2: false,
    3: false,
    4: false,
  };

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

  getConnectionLifecycle(): ConnectionLifecycleState {
    return this.connection.getLifecycleState();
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
    const creds = await this.credentials.getCredentials();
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

    const confirmedState =
      ack.data?.isOn !== undefined
        ? ack.data.isOn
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
    const commandId = createId('cmd_master');

    const ackPromise = this.registerPendingCommand({
      commandId,
      targetType: 'master',
      expectedChannels: channels,
      targetState,
      timeoutMs: config.commandTimeoutMs,
    });

    const pubResult = await this.connection.publishCommand({
      commandId,
      targetType: 'master',
      channelNumbers: channels,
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

    for (const ch of channels) {
      this.lastKnownChannelStates[ch] = targetState;
    }

    return {
      ok: true,
      data: {
        updatedOutletIds: eligibleOutletIds,
        isOn: targetState,
      },
      timestamp: ack.timestamp,
    };
  }

  async syncDeviceState(): Promise<CommandResult<OutletSyncSnapshot>> {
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
      const stateVal =
        ack.data?.channelStates?.[ch] ?? this.lastKnownChannelStates[ch];
      this.lastKnownChannelStates[ch] = stateVal;
      outletStates[channelToOutletId(ch)] = stateVal;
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

    const transportMode: DeviceInfo['transportMode'] = !config.endpointUrl
      ? 'production-unconfigured'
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
      this.lastHardwareMetadata.signalStrength = 'Offline';
      const offlineMsg = translate('common:errors.hwReportedOffline');
      this.rejectAllPendingCommands('OFFLINE', offlineMsg);
      for (const listener of this.lifecycleListeners) {
        listener('disconnected', offlineMsg);
      }
      return;
    }

    if (msg.type === 'device_online') {
      this.lastHardwareMetadata.signalStrength =
        msg.signalStrength ?? 'Excellent';
      for (const listener of this.lifecycleListeners) {
        listener('connected');
      }
      return;
    }

    if (msg.type === 'command_nack') {
      const matched = this.findMatchingPendingCommand(msg);
      if (matched) {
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

    // Check if this message satisfies a pending in-flight command
    const matchedPending = this.findMatchingPendingCommand(msg);
    if (matchedPending) {
      matchedPending.resolve(msg);
      return;
    }

    // Unsolicited inbound update (e.g. physical button press on the power strip or external state broadcast)
    if (Object.keys(outletUpdates).length > 0) {
      const event: HardwareStateUpdateEvent = {
        outletStates: outletUpdates,
        origin: msg.origin ?? 'physical_button',
        changedChannel: msg.channelNumber,
        timestamp: msg.timestamp,
      };
      for (const listener of this.stateListeners) {
        listener(event);
      }
    }
  }

  private findMatchingPendingCommand(
    msg: HardwareInboundMessage
  ): PendingCommandEntry | undefined {
    if (msg.commandId && this.pendingCommands.has(msg.commandId)) {
      return this.pendingCommands.get(msg.commandId);
    }

    // Also allow topic-based confirmation where firmware echoes new state on outlet/<ch>/state or /state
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
          return entry;
        }
      }

      if (
        entry.targetType === 'master' &&
        (msg.type === 'command_ack' || msg.type === 'full_state_snapshot') &&
        msg.channelStates &&
        entry.expectedChannels
      ) {
        const allMatch = entry.expectedChannels.every(
          (ch) => msg.channelStates?.[ch] === entry.targetState
        );
        if (allMatch) {
          return entry;
        }
      }

      if (
        entry.targetType === 'sync' &&
        (msg.type === 'full_state_snapshot' || msg.type === 'command_ack')
      ) {
        return entry;
      }
    }

    return undefined;
  }
}

export const deviceRepository = new DeviceRepository();
