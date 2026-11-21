import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  createInitialOutlets,
  DEFAULT_DEVICE_INFO,
  DEFAULT_SIMULATION_CONFIG,
} from '../constants/defaults';
import { translate } from '../i18n';
import {
  credentialStorage,
  resolveBootHardwareConfig,
} from '../services/credentialStorage';
import { deviceRepository } from '../services/deviceRepository';
import {
  getDeviceService,
  setDeviceTransport,
} from '../services/serviceRegistry';
import { persistentStorage } from '../services/storage';
import type {
  AccentColorId,
  AccountDeviceSettings,
  ApplianceCategory,
  ApplianceIconId,
  CommandResult,
  CommandStatus,
  ConnectionLifecycleState,
  ConnectivityState,
  DeviceInfo,
  HardwareConnectionConfig,
  HardwareCredentials,
  Outlet,
  OutletSettings,
  SimulationConfig,
  TransportEnvironment,
} from '../types';
import { formatChannelCode, localizeDefaultLabel } from '../utils/format';
import { useActivityStore } from './useActivityStore';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
}

interface DeviceState {
  hasHydrated: boolean;
  deviceInfo: DeviceInfo;
  outlets: Outlet[];
  connectivity: ConnectivityState;
  lastSyncedAt: string;

  /** Active transport mode ('mock' for Demo Mode, 'hardware' for Live IoT Strip) */
  transportEnvironment: TransportEnvironment;
  /** Convenience boolean synced with transportEnvironment === 'mock' */
  isDemoMode: boolean;
  /** True when user explicitly selected Demo Mode in Settings */
  manualDemoOverride: boolean;
  /** Whether unreachable boot probes automatically fall back to Demo Mode */
  autoFallbackEnabled: boolean;
  /** True when Demo Mode was activated automatically because hardware was unreachable */
  autoFallbackActive: boolean;
  /** True while the initial startup hardware connection probe is in flight */
  isProbingHardware: boolean;
  connectionLifecycle: ConnectionLifecycleState;
  connectionDetail: string | null;

  /** Concurrency locks preventing conflicting rapid commands */
  masterCommandStatus: CommandStatus;
  masterError: string | null;
  pendingOutletIds: string[];
  isSyncing: boolean;

  /** Local development simulation settings (Demo Mode) */
  simulation: SimulationConfig;

  /** Transient feedback banner/toast */
  notice: ToastNotice | null;

  // Command Actions
  toggleOutlet: (
    outletId: string,
    explicitTarget?: boolean
  ) => Promise<CommandResult<{ outletId: string; isOn: boolean }>>;
  setMasterPower: (
    targetState: boolean,
    options?: { overrideProtected?: boolean }
  ) => Promise<CommandResult<{ updatedOutletIds: string[]; isOn: boolean }>>;
  syncDevice: (options?: { silent?: boolean }) => Promise<CommandResult<unknown>>;
  clearOutletError: (outletId: string) => void;
  clearMasterError: () => void;
  showNotice: (
    tone: ToastNotice['tone'],
    title: string,
    message?: string
  ) => void;
  dismissNotice: () => void;

  // Hardware & Transport Actions
  setHasHydrated: (hydrated: boolean) => void;
  initializeConnection: (options?: {
    probeTimeoutMs?: number;
    platformOS?: string;
    reconnectBaseDelayMs?: number;
  }) => Promise<void>;
  setAutoFallbackEnabled: (enabled: boolean) => void;
  setManualDemoOverride: (locked: boolean) => void;
  setTransportEnvironment: (env: TransportEnvironment) => Promise<void>;
  connectHardware: (
    config: HardwareConnectionConfig,
    credentials?: HardwareCredentials,
    rememberCredentials?: boolean
  ) => Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  disconnectHardware: () => void;

  // Customization Actions (persisted)
  renameOutlet: (outletId: string, name: string) => void;
  updateOutletCategory: (outletId: string, category: ApplianceCategory) => void;
  updateOutletIcon: (outletId: string, icon: ApplianceIconId) => void;
  updateOutletAccent: (outletId: string, accentColor: AccentColorId) => void;
  updateOutletSettings: (
    outletId: string,
    patch: Partial<OutletSettings>
  ) => void;
  reorderOutlet: (outletId: string, direction: 'up' | 'down') => void;
  updateDeviceIdentity: (
    patch: Partial<Pick<DeviceInfo, 'name' | 'room'>>
  ) => void;

  // Simulation Actions
  setOfflineMode: (offline: boolean) => void;
  setFailNextCommand: (failNext: boolean) => void;
  setAlwaysFailCommands: (alwaysFail: boolean) => void;
  setLatencyMs: (latencyMs: number) => void;
  resetDeviceDemoData: () => void;
  applyAccountDeviceSnapshot: (
    snapshot: AccountDeviceSettings,
    options?: { syncTimestamp?: string; disconnectHardware?: boolean }
  ) => void;
}

const statusResetTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleOutletStatusReset(
  outletId: string,
  callback: () => void
): void {
  const existing = statusResetTimers.get(outletId);
  if (existing) {
    clearTimeout(existing);
  }
  const timer = setTimeout(() => {
    statusResetTimers.delete(outletId);
    callback();
  }, 900);
  statusResetTimers.set(outletId, timer);
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let bootProbeInFlight = false;

export const useDeviceStore = create<DeviceState>()(
  persist(
    (set, get) => {
      const pushNotice = (
        tone: ToastNotice['tone'],
        title: string,
        message?: string
      ) => {
        if (noticeTimer) {
          clearTimeout(noticeTimer);
        }
        const id = `notice_${Date.now()}`;
        set({ notice: { id, tone, title, message } });
        noticeTimer = setTimeout(() => {
          set((state) => (state.notice?.id === id ? { notice: null } : state));
        }, 3200);
      };

      // Subscribe to unsolicited physical button & telemetry updates from DeviceRepository
      deviceRepository.onHardwareStateSync((event) => {
        const curr = get();
        if (curr.transportEnvironment !== 'hardware') return;

        let changedOutlet: Outlet | undefined;
        let changedNewState: boolean | undefined;

        const updatedOutlets = curr.outlets.map((o) => {
          const incoming = event.outletStates[o.id];
          if (incoming !== undefined && incoming !== o.isOn) {
            changedOutlet = o;
            changedNewState = incoming;
            return {
              ...o,
              isOn: incoming,
              commandStatus: 'idle' as CommandStatus,
              lastError: null,
              lastChangedAt: event.timestamp,
            };
          }
          return o;
        });

        set({
          connectivity: 'online',
          lastSyncedAt: event.timestamp,
          outlets: updatedOutlets,
        });

        if (changedOutlet && changedNewState !== undefined) {
          const isPhysical = event.origin === 'physical_button';
          const displayName = localizeDefaultLabel(changedOutlet.name);
          const chCode = formatChannelCode(changedOutlet.channelNumber);

          useActivityStore.getState().recordEvent({
            source: 'hardware',
            type: changedNewState ? 'outlet_on' : 'outlet_off',
            outcome: 'success',
            title: isPhysical
              ? translate(
                  changedNewState
                    ? 'dashboard:activity.events.physicalSwitchOnTitle'
                    : 'dashboard:activity.events.physicalSwitchOffTitle',
                  { name: displayName }
                )
              : translate(
                  changedNewState
                    ? 'dashboard:activity.events.telemetrySyncOnTitle'
                    : 'dashboard:activity.events.telemetrySyncOffTitle',
                  { name: displayName }
                ),
            description: isPhysical
              ? translate('dashboard:activity.events.physicalSwitchDesc', {
                  channel: chCode,
                })
              : translate('dashboard:activity.events.telemetrySyncDesc', {
                  channel: chCode,
                }),
            outletId: changedOutlet.id,
            channelNumber: changedOutlet.channelNumber,
            timestamp: event.timestamp,
          });
        }
      });

      // Subscribe to hardware connection lifecycle transitions
      deviceRepository.onConnectionLifecycleChange((lifecycle, detail) => {
        const curr = get();

        // Seamless auto-recovery back to Live Mode when a manual or background
        // probe establishes a live connection (unless user locked Demo Mode).
        if (lifecycle === 'connected' && !curr.manualDemoOverride) {
          const activeCfg = deviceRepository.getActiveConnectionConfig();
          const nextTransportMode = activeCfg
            ? activeCfg.protocol === 'smartnest'
              ? 'hardware-smartnest'
              : activeCfg.protocol === 'mqtt-wss'
                ? 'hardware-mqtt-wss'
                : 'hardware-bridge'
            : curr.deviceInfo.transportMode;

          const wasAutoFallback = curr.autoFallbackActive || curr.isDemoMode;
          setDeviceTransport('hardware');
          set((state) => ({
            isDemoMode: false,
            transportEnvironment: 'hardware',
            autoFallbackActive: false,
            isProbingHardware: false,
            connectionLifecycle: 'connected',
            connectionDetail: null,
            connectivity: 'online',
            deviceInfo: {
              ...state.deviceInfo,
              id: activeCfg?.deviceId || state.deviceInfo.id,
              transportMode: nextTransportMode,
              signalStrength: 'Excellent',
            },
          }));

          if (wasAutoFallback) {
            pushNotice(
              'success',
              translate('common:notices.hwAutoRecoveredTitle'),
              translate('common:notices.hwAutoRecoveredMsg')
            );
            useActivityStore.getState().recordEvent({
              source: 'hardware',
              type: 'connection_changed',
              outcome: 'success',
              title: translate('dashboard:activity.events.hwConnectedTitle'),
              description: translate('dashboard:activity.events.hwConnectedDesc'),
            });
            void get().syncDevice({ silent: true });
          }
          return;
        }

        if (curr.transportEnvironment !== 'hardware') {
          set({
            connectionLifecycle: lifecycle,
            connectionDetail: detail ?? null,
          });
          return;
        }

        const nextConnectivity: ConnectivityState =
          lifecycle === 'connected'
            ? 'online'
            : lifecycle === 'connecting' || lifecycle === 'reconnecting'
              ? 'syncing'
              : 'offline';

        const prevConnectivity = curr.connectivity;
        set((state) => ({
          connectionLifecycle: lifecycle,
          connectionDetail: detail ?? null,
          connectivity: nextConnectivity,
          deviceInfo: {
            ...state.deviceInfo,
            signalStrength:
              lifecycle === 'connected' ? 'Excellent' : 'Offline',
          },
        }));

        if (
          prevConnectivity !== nextConnectivity &&
          nextConnectivity !== 'syncing'
        ) {
          useActivityStore.getState().recordEvent({
            source: 'hardware',
            type: 'connection_changed',
            outcome: nextConnectivity === 'online' ? 'success' : 'failure',
            title:
              nextConnectivity === 'online'
                ? translate('dashboard:activity.events.hwConnectedTitle')
                : translate('dashboard:activity.events.hwDisconnectedTitle'),
            description:
              detail ??
              (nextConnectivity === 'online'
                ? translate('dashboard:activity.events.hwConnectedDesc')
                : translate('dashboard:activity.events.hwDisconnectedDesc')),
          });
        }
      });

      return {
        hasHydrated: false,
        deviceInfo: DEFAULT_DEVICE_INFO,
        outlets: createInitialOutlets(),
        connectivity: 'syncing',
        lastSyncedAt: new Date(Date.now() - 1000 * 60 * 3).toISOString(),

        transportEnvironment: 'hardware',
        isDemoMode: false,
        manualDemoOverride: false,
        autoFallbackEnabled: true,
        autoFallbackActive: false,
        isProbingHardware: false,
        connectionLifecycle: 'connecting',
        connectionDetail: null,

        masterCommandStatus: 'idle',
        masterError: null,
        pendingOutletIds: [],
        isSyncing: false,

        simulation: DEFAULT_SIMULATION_CONFIG,
        notice: null,

        showNotice: pushNotice,
        dismissNotice: () => set({ notice: null }),

        clearOutletError: (outletId) =>
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId
                ? { ...o, commandStatus: 'idle', lastError: null }
                : o
            ),
          })),

        clearMasterError: () =>
          set({ masterCommandStatus: 'idle', masterError: null }),

        setHasHydrated: (hasHydrated) => set({ hasHydrated }),

        setAutoFallbackEnabled: (autoFallbackEnabled) =>
          set({ autoFallbackEnabled }),

        setManualDemoOverride: (locked) => {
          if (locked) {
            setDeviceTransport('mock');
            deviceRepository.disconnectHardware(
              translate('common:notices.demoModeActiveTitle')
            );
            const simOffline = get().simulation.offlineMode;
            set((state) => ({
              isDemoMode: true,
              transportEnvironment: 'mock',
              manualDemoOverride: true,
              autoFallbackActive: false,
              isProbingHardware: false,
              connectivity: simOffline ? 'offline' : 'online',
              connectionDetail: null,
              deviceInfo: {
                ...state.deviceInfo,
                transportMode: 'local-mock',
                signalStrength: simOffline ? 'Offline' : 'Excellent',
              },
            }));
          } else {
            set({ manualDemoOverride: false });
            void get().initializeConnection();
          }
        },

        initializeConnection: async (options) => {
          if (bootProbeInFlight) return;
          const curr = get();

          if (curr.manualDemoOverride) {
            setDeviceTransport('mock');
            const simOffline = curr.simulation.offlineMode;
            set((state) => ({
              isDemoMode: true,
              transportEnvironment: 'mock',
              autoFallbackActive: false,
              isProbingHardware: false,
              connectivity: simOffline ? 'offline' : 'online',
              deviceInfo: {
                ...state.deviceInfo,
                transportMode: 'local-mock',
                signalStrength: simOffline ? 'Offline' : 'Excellent',
              },
            }));
            return;
          }

          if (
            curr.transportEnvironment === 'hardware' &&
            deviceRepository.getConnectionLifecycle() === 'connected'
          ) {
            set({
              isDemoMode: false,
              autoFallbackActive: false,
              isProbingHardware: false,
              connectivity: 'online',
              connectionLifecycle: 'connected',
            });
            return;
          }

          bootProbeInFlight = true;
          try {
            const storedConfig = await credentialStorage.getConnectionConfig();
            const bootConfig = resolveBootHardwareConfig(
              storedConfig,
              options?.platformOS ?? Platform.OS
            );
            if (options?.probeTimeoutMs !== undefined) {
              bootConfig.connectTimeoutMs = options.probeTimeoutMs;
            }
            if (options?.reconnectBaseDelayMs !== undefined) {
              bootConfig.reconnectBaseDelayMs = options.reconnectBaseDelayMs;
            }
            const creds = await credentialStorage.getCredentials();

            setDeviceTransport('hardware');
            set((state) => ({
              isDemoMode: false,
              transportEnvironment: 'hardware',
              autoFallbackActive: false,
              isProbingHardware: true,
              connectivity: 'syncing',
              connectionLifecycle: 'connecting',
              connectionDetail: translate('common:status.connecting'),
              deviceInfo: {
                ...state.deviceInfo,
                id: bootConfig.deviceId || state.deviceInfo.id,
                transportMode:
                  bootConfig.protocol === 'smartnest'
                    ? 'hardware-smartnest'
                    : bootConfig.protocol === 'mqtt-wss'
                      ? 'hardware-mqtt-wss'
                      : 'hardware-bridge',
              },
            }));

            const result = await deviceRepository.connectProbe(
              bootConfig,
              creds
            );
            const latest = get();

            if (latest.manualDemoOverride) {
              set({ isProbingHardware: false });
              return;
            }

            if (result.ok) {
              set((state) => ({
                isDemoMode: false,
                transportEnvironment: 'hardware',
                autoFallbackActive: false,
                isProbingHardware: false,
                connectivity: 'online',
                connectionLifecycle: 'connected',
                connectionDetail: null,
                deviceInfo: {
                  ...state.deviceInfo,
                  signalStrength: 'Excellent',
                },
              }));
              void get().syncDevice({ silent: true });
              return;
            }

            if (latest.autoFallbackEnabled) {
              setDeviceTransport('mock');
              const simOffline = latest.simulation.offlineMode;
              set((state) => ({
                isDemoMode: true,
                transportEnvironment: 'mock',
                autoFallbackActive: true,
                isProbingHardware: false,
                connectivity: simOffline ? 'offline' : 'online',
                deviceInfo: {
                  ...state.deviceInfo,
                  transportMode: 'local-mock',
                  signalStrength: simOffline ? 'Offline' : 'Excellent',
                },
              }));
            } else {
              set((state) => ({
                isDemoMode: false,
                transportEnvironment: 'hardware',
                autoFallbackActive: false,
                isProbingHardware: false,
                connectivity: 'offline',
                connectionLifecycle:
                  result.errorCode === 'UNCONFIGURED' ? 'unconfigured' : 'error',
                connectionDetail:
                  result.errorMessage ??
                  translate('common:errors.hwDisconnected'),
                deviceInfo: {
                  ...state.deviceInfo,
                  signalStrength: 'Offline',
                },
              }));
            }
          } finally {
            bootProbeInFlight = false;
          }
        },

        setTransportEnvironment: async (env) => {
          setDeviceTransport(env);
          if (env === 'mock') {
            deviceRepository.disconnectHardware(
              translate('common:notices.demoModeActiveTitle')
            );
            const simOffline = get().simulation.offlineMode;
            set((state) => ({
              isDemoMode: true,
              transportEnvironment: 'mock',
              manualDemoOverride: true,
              autoFallbackActive: false,
              isProbingHardware: false,
              connectivity: simOffline ? 'offline' : 'online',
              connectionDetail: null,
              deviceInfo: {
                ...state.deviceInfo,
                transportMode: 'local-mock',
                signalStrength: simOffline ? 'Offline' : 'Excellent',
              },
            }));
            return;
          }

          // Hardware mode selected explicitly — clear manual Demo lock
          const hasEndpoint = await credentialStorage.hasConfiguredEndpoint();
          const cfg = await credentialStorage.getConnectionConfig();
          set((state) => ({
            isDemoMode: false,
            transportEnvironment: 'hardware',
            manualDemoOverride: false,
            autoFallbackActive: false,
            isProbingHardware: false,
            connectivity: hasEndpoint ? 'syncing' : 'offline',
            connectionLifecycle: hasEndpoint ? 'connecting' : 'unconfigured',
            connectionDetail: hasEndpoint
              ? translate('common:status.connecting')
              : translate('common:errors.hwUnconfigured'),
            deviceInfo: {
              ...state.deviceInfo,
              transportMode: !hasEndpoint
                ? 'production-unconfigured'
                : cfg.protocol === 'smartnest'
                  ? 'hardware-smartnest'
                  : cfg.protocol === 'mqtt-wss'
                    ? 'hardware-mqtt-wss'
                    : 'hardware-bridge',
              signalStrength: 'Offline',
            },
          }));

          if (!hasEndpoint) {
            pushNotice(
              'warning',
              translate('common:notices.hwEndpointRequiredTitle'),
              translate('common:notices.hwEndpointRequiredMsg')
            );
            return;
          }

          const res = await deviceRepository.connectWithStoredConfig();
          if (res.ok) {
            pushNotice(
              'success',
              translate('common:notices.hwConnectedTitle'),
              translate('common:notices.hwConnectedMsg', {
                deviceId: cfg.deviceId,
              })
            );
            void get().syncDevice({ silent: true });
          } else {
            pushNotice(
              'error',
              translate('common:notices.hwConnectFailedTitle'),
              res.errorMessage ?? translate('common:errors.hwDisconnected')
            );
          }
        },

        connectHardware: async (config, credentials, rememberCredentials) => {
          setDeviceTransport('hardware');
          set((state) => ({
            isDemoMode: false,
            transportEnvironment: 'hardware',
            manualDemoOverride: false,
            autoFallbackActive: false,
            isProbingHardware: false,
            connectivity: 'syncing',
            connectionLifecycle: 'connecting',
            connectionDetail: translate('common:status.connecting'),
            deviceInfo: {
              ...state.deviceInfo,
              id: config.deviceId || state.deviceInfo.id,
              transportMode:
                config.protocol === 'smartnest'
                  ? 'hardware-smartnest'
                  : config.protocol === 'mqtt-wss'
                    ? 'hardware-mqtt-wss'
                    : 'hardware-bridge',
            },
          }));

          const result = await deviceRepository.connectWithConfig(
            config,
            credentials,
            rememberCredentials
          );

          if (result.ok) {
            set((state) => ({
              isDemoMode: false,
              transportEnvironment: 'hardware',
              manualDemoOverride: false,
              autoFallbackActive: false,
              connectivity: 'online',
              connectionLifecycle: 'connected',
              connectionDetail: null,
              deviceInfo: {
                ...state.deviceInfo,
                signalStrength: 'Excellent',
              },
            }));
            pushNotice(
              'success',
              translate('common:notices.hwConnectedTitle'),
              translate('common:notices.hwConnectedMsg', {
                deviceId: config.deviceId,
              })
            );
            void get().syncDevice({ silent: true });
          } else {
            set((state) => ({
              connectivity: 'offline',
              connectionLifecycle:
                result.errorCode === 'UNCONFIGURED' ? 'unconfigured' : 'error',
              connectionDetail:
                result.errorMessage ??
                translate('common:notices.hwConnectFailedTitle'),
              deviceInfo: {
                ...state.deviceInfo,
                signalStrength: 'Offline',
              },
            }));
            pushNotice(
              'error',
              translate('common:notices.hwConnectFailedTitle'),
              result.errorMessage ?? translate('common:errors.hwDisconnected')
            );
          }

          return result;
        },

        disconnectHardware: () => {
          deviceRepository.disconnectHardware(
            translate('common:notices.hwDisconnectedTitle')
          );
          set((state) => ({
            connectionLifecycle: 'disconnected',
            connectionDetail: translate('common:status.disconnected'),
            connectivity:
              state.transportEnvironment === 'hardware'
                ? 'offline'
                : state.connectivity,
          }));
          pushNotice('info', translate('common:notices.hwDisconnectedTitle'));
        },

        toggleOutlet: async (outletId, explicitTarget) => {
          const state = get();
          const outlet = state.outlets.find((o) => o.id === outletId);
          if (!outlet) {
            return {
              ok: false,
              errorCode: 'HARDWARE_REJECTED',
              errorMessage: translate('common:errors.outletNotFound'),
              timestamp: new Date().toISOString(),
            };
          }

          // Prevent conflicting rapid commands on same channel or during master sweep
          if (
            state.masterCommandStatus === 'pending' ||
            state.pendingOutletIds.includes(outletId)
          ) {
            return {
              ok: false,
              errorCode: 'CONFLICT',
              errorMessage: translate('common:errors.commandConflict'),
              timestamp: new Date().toISOString(),
            };
          }

          const previousIsOn = outlet.isOn;
          const targetState =
            explicitTarget !== undefined ? explicitTarget : !outlet.isOn;
          const service = getDeviceService();
          const source = service.mode === 'mock' ? 'demo' : 'hardware';
          const simulationSnapshot = { ...state.simulation };
          const displayName = localizeDefaultLabel(outlet.name);
          const chCode = formatChannelCode(outlet.channelNumber);

          // Optimistic UI update: flip isOn immediately for zero-lag visual responsiveness,
          // while maintaining pendingOutletIds concurrency lock and rolling back on failure.
          set((curr) => ({
            pendingOutletIds: [...curr.pendingOutletIds, outletId],
            masterError: null,
            outlets: curr.outlets.map((o) =>
              o.id === outletId
                ? {
                    ...o,
                    isOn: targetState,
                    commandStatus: 'pending',
                    lastError: null,
                  }
                : o
            ),
            simulation: simulationSnapshot.failNextCommand
              ? { ...curr.simulation, failNextCommand: false }
              : curr.simulation,
          }));

          const result = await service.setOutletState(
            outletId,
            targetState,
            simulationSnapshot
          );

          if (result.ok && result.data) {
            const appliedState = result.data.isOn;
            set((curr) => ({
              connectivity: 'online',
              lastSyncedAt: result.timestamp,
              pendingOutletIds: curr.pendingOutletIds.filter(
                (id) => id !== outletId
              ),
              outlets: curr.outlets.map((o) =>
                o.id === outletId
                  ? {
                      ...o,
                      isOn: appliedState,
                      commandStatus: 'success',
                      lastError: null,
                      lastChangedAt: result.timestamp,
                    }
                  : o
              ),
            }));

            useActivityStore.getState().recordEvent({
              source,
              type: appliedState ? 'outlet_on' : 'outlet_off',
              outcome: 'success',
              title: translate(
                appliedState
                  ? 'dashboard:activity.events.outletTurnedOnTitle'
                  : 'dashboard:activity.events.outletTurnedOffTitle',
                { name: displayName }
              ),
              description: translate(
                appliedState
                  ? 'dashboard:activity.events.outletEnergizedDesc'
                  : 'dashboard:activity.events.outletStandbyDesc',
                { channel: chCode }
              ),
              outletId: outlet.id,
              channelNumber: outlet.channelNumber,
              timestamp: result.timestamp,
            });

            scheduleOutletStatusReset(outletId, () => {
              set((curr) => ({
                outlets: curr.outlets.map((o) =>
                  o.id === outletId && o.commandStatus === 'success'
                    ? { ...o, commandStatus: 'idle' }
                    : o
                ),
              }));
            });

            return result;
          }

          // Command failed: roll back optimistic isOn to previousIsOn and surface error cleanly
          const errorMsg =
            result.errorMessage ??
            translate('common:errors.outletCommandFailed');
          set((curr) => ({
            connectivity:
              result.errorCode === 'OFFLINE' ||
              result.errorCode === 'UNCONFIGURED'
                ? 'offline'
                : curr.connectivity,
            pendingOutletIds: curr.pendingOutletIds.filter(
              (id) => id !== outletId
            ),
            outlets: curr.outlets.map((o) =>
              o.id === outletId
                ? {
                    ...o,
                    isOn: previousIsOn,
                    commandStatus: 'error',
                    lastError: errorMsg,
                  }
                : o
            ),
          }));

          useActivityStore.getState().recordEvent({
            source,
            type: 'command_failed',
            outcome: 'failure',
            title: translate('dashboard:activity.events.outletFailedTitle', {
              name: displayName,
            }),
            description: errorMsg,
            outletId: outlet.id,
            channelNumber: outlet.channelNumber,
            timestamp: result.timestamp,
          });

          pushNotice(
            'error',
            translate('dashboard:activity.events.outletFailedTitle', {
              name: displayName,
            }),
            errorMsg
          );

          return result;
        },

        setMasterPower: async (targetState, options) => {
          const state = get();
          if (
            state.masterCommandStatus === 'pending' ||
            state.pendingOutletIds.length > 0
          ) {
            pushNotice(
              'warning',
              translate('common:errors.commandInProgressTitle'),
              translate('common:errors.waitForActiveCommand')
            );
            return {
              ok: false,
              errorCode: 'CONFLICT',
              errorMessage: translate('common:errors.commandConflict'),
              timestamp: new Date().toISOString(),
            };
          }

          const overrideProtected = options?.overrideProtected ?? false;
          const eligibleOutlets = state.outlets.filter((o) => {
            if (
              !targetState &&
              o.settings.protectedFromMasterOff &&
              !overrideProtected
            ) {
              return false;
            }
            return true;
          });
          const eligibleIds = eligibleOutlets.map((o) => o.id);
          const skippedProtected = state.outlets.filter(
            (o) =>
              !targetState &&
              o.settings.protectedFromMasterOff &&
              !overrideProtected
          );

          const previousOutletStates = new Map<string, boolean>(
            state.outlets.map((o) => [o.id, o.isOn])
          );
          const service = getDeviceService();
          const source = service.mode === 'mock' ? 'demo' : 'hardware';
          const simulationSnapshot = { ...state.simulation };

          // Optimistic UI update for Master Power sweep
          set((curr) => ({
            masterCommandStatus: 'pending',
            masterError: null,
            pendingOutletIds: eligibleIds,
            outlets: curr.outlets.map((o) =>
              eligibleIds.includes(o.id)
                ? {
                    ...o,
                    isOn: targetState,
                    commandStatus: 'pending',
                    lastError: null,
                  }
                : o
            ),
            simulation: simulationSnapshot.failNextCommand
              ? { ...curr.simulation, failNextCommand: false }
              : curr.simulation,
          }));

          const result = await service.setMasterPower(
            targetState,
            eligibleIds,
            simulationSnapshot
          );

          if (result.ok && result.data) {
            const updatedIds = result.data.updatedOutletIds;
            const appliedState = result.data.isOn;

            set((curr) => ({
              connectivity: 'online',
              lastSyncedAt: result.timestamp,
              masterCommandStatus: 'success',
              masterError: null,
              pendingOutletIds: [],
              outlets: curr.outlets.map((o) =>
                updatedIds.includes(o.id)
                  ? {
                      ...o,
                      isOn: appliedState,
                      commandStatus: 'success',
                      lastError: null,
                      lastChangedAt: result.timestamp,
                    }
                  : o
              ),
            }));

            const protectedNote =
              skippedProtected.length > 0
                ? translate('common:notices.protectedKeptOn', {
                    count: skippedProtected.length,
                  })
                : '';

            const switchedDesc = translate(
              'dashboard:activity.events.masterSwitchedDesc',
              {
                count: updatedIds.length,
                state: appliedState
                  ? translate('common:actions.turnOn')
                  : translate('common:actions.turnOff'),
              }
            );

            useActivityStore.getState().recordEvent({
              source,
              type: appliedState ? 'master_on' : 'master_off',
              outcome: 'success',
              title: appliedState
                ? translate('dashboard:activity.events.masterOnTitle')
                : translate('dashboard:activity.events.masterOffTitle'),
              description: protectedNote
                ? `${switchedDesc} ${protectedNote}`
                : switchedDesc,
              timestamp: result.timestamp,
            });

            setTimeout(() => {
              set((curr) => ({
                masterCommandStatus:
                  curr.masterCommandStatus === 'success'
                    ? 'idle'
                    : curr.masterCommandStatus,
                outlets: curr.outlets.map((o) =>
                  o.commandStatus === 'success'
                    ? { ...o, commandStatus: 'idle' }
                    : o
                ),
              }));
            }, 900);

            return result;
          }

          const errorMsg =
            result.errorMessage ??
            translate('common:errors.masterCommandFailed');
          set((curr) => ({
            connectivity:
              result.errorCode === 'OFFLINE' ||
              result.errorCode === 'UNCONFIGURED'
                ? 'offline'
                : curr.connectivity,
            masterCommandStatus: 'error',
            masterError: errorMsg,
            pendingOutletIds: [],
            outlets: curr.outlets.map((o) =>
              eligibleIds.includes(o.id)
                ? {
                    ...o,
                    isOn: previousOutletStates.get(o.id) ?? o.isOn,
                    commandStatus: 'idle',
                  }
                : o
            ),
          }));

          useActivityStore.getState().recordEvent({
            source,
            type: 'command_failed',
            outcome: 'failure',
            title: translate('dashboard:activity.events.masterFailedTitle'),
            description: errorMsg,
            timestamp: result.timestamp,
          });

          pushNotice(
            'error',
            translate('dashboard:activity.events.masterFailedTitle'),
            errorMsg
          );

          return result;
        },

        syncDevice: async (options) => {
          const state = get();
          if (state.isSyncing) {
            return {
              ok: false,
              errorCode: 'CONFLICT',
              errorMessage: translate('common:errors.syncAlreadyInProgress'),
              timestamp: new Date().toISOString(),
            };
          }

          const service = getDeviceService();
          const source = service.mode === 'mock' ? 'demo' : 'hardware';
          const simulationSnapshot = { ...state.simulation };

          set((curr) => ({
            isSyncing: true,
            connectivity: options?.silent
              ? curr.connectivity
              : curr.transportEnvironment === 'mock' &&
                  curr.simulation.offlineMode
                ? 'offline'
                : 'syncing',
            simulation: simulationSnapshot.failNextCommand
              ? { ...curr.simulation, failNextCommand: false }
              : curr.simulation,
          }));

          const currentStates: Record<string, boolean> = {};
          for (const outlet of state.outlets) {
            currentStates[outlet.id] = outlet.isOn;
          }

          const result = await service.syncDeviceState(
            currentStates,
            simulationSnapshot
          );

          if (result.ok && result.data) {
            const infoResult = await service.getDeviceInfo(
              get().deviceInfo,
              simulationSnapshot
            );

            set((curr) => ({
              isSyncing: false,
              connectivity: 'online',
              lastSyncedAt: result.data!.syncedAt,
              masterError: null,
              deviceInfo: infoResult.data ?? curr.deviceInfo,
              outlets: curr.outlets.map((o) => ({
                ...o,
                isOn: result.data!.outletStates[o.id] ?? o.isOn,
                lastError: null,
                commandStatus:
                  o.commandStatus === 'error' ? 'idle' : o.commandStatus,
              })),
            }));

            useActivityStore.getState().recordEvent({
              source,
              type: 'sync',
              outcome: 'success',
              title: translate('dashboard:activity.events.syncSuccessTitle'),
              description: translate(
                'dashboard:activity.events.syncSuccessDesc'
              ),
              timestamp: result.timestamp,
            });
            return result;
          }

          const errorMsg =
            result.errorMessage ?? translate('common:errors.syncFailed');
          set((curr) => ({
            isSyncing: false,
            connectivity:
              result.errorCode === 'OFFLINE' ||
              result.errorCode === 'UNCONFIGURED'
                ? 'offline'
                : curr.transportEnvironment === 'hardware' &&
                    curr.connectionLifecycle !== 'connected'
                  ? 'offline'
                  : 'online',
          }));

          if (!options?.silent) {
            useActivityStore.getState().recordEvent({
              source,
              type: 'command_failed',
              outcome: 'failure',
              title: translate('dashboard:activity.events.syncFailedTitle'),
              description: errorMsg,
              timestamp: result.timestamp,
            });

            pushNotice(
              'error',
              translate('common:notices.syncFailedTitle'),
              errorMsg
            );
          }
          return result;
        },

        renameOutlet: (outletId, name) => {
          const trimmed = name.trim();
          if (!trimmed) return;

          const prev = get().outlets.find((o) => o.id === outletId);
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId ? { ...o, name: trimmed } : o
            ),
          }));

          if (prev && prev.name !== trimmed) {
            const chCode = formatChannelCode(prev.channelNumber);
            useActivityStore.getState().recordEvent({
              source:
                get().transportEnvironment === 'hardware'
                  ? 'hardware'
                  : 'demo',
              type: 'customization',
              outcome: 'info',
              title: translate('dashboard:activity.events.renamedTitle', {
                channel: chCode,
              }),
              description: translate('dashboard:activity.events.renamedDesc', {
                oldName: localizeDefaultLabel(prev.name),
                newName: trimmed,
              }),
              outletId,
              channelNumber: prev.channelNumber,
            });
          }
        },

        updateOutletCategory: (outletId, category) =>
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId ? { ...o, category } : o
            ),
          })),

        updateOutletIcon: (outletId, icon) =>
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId ? { ...o, icon } : o
            ),
          })),

        updateOutletAccent: (outletId, accentColor) =>
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId ? { ...o, accentColor } : o
            ),
          })),

        updateOutletSettings: (outletId, patch) =>
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId
                ? { ...o, settings: { ...o.settings, ...patch } }
                : o
            ),
          })),

        reorderOutlet: (outletId, direction) =>
          set((state) => {
            const sorted = [...state.outlets].sort((a, b) => a.order - b.order);
            const idx = sorted.findIndex((o) => o.id === outletId);
            if (idx < 0) return state;

            const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
            if (swapIdx < 0 || swapIdx >= sorted.length) return state;

            const reordered = [...sorted];
            const [moved] = reordered.splice(idx, 1);
            reordered.splice(swapIdx, 0, moved);

            const normalized = reordered.map((o, index) => ({
              ...o,
              order: index,
            }));

            return { outlets: normalized };
          }),

        updateDeviceIdentity: (patch) =>
          set((state) => ({
            deviceInfo: {
              ...state.deviceInfo,
              ...patch,
            },
          })),

        setOfflineMode: (offline) => {
          set((state) => ({
            connectivity: offline ? 'offline' : 'online',
            deviceInfo: {
              ...state.deviceInfo,
              signalStrength: offline ? 'Offline' : 'Excellent',
            },
            simulation: {
              ...state.simulation,
              offlineMode: offline,
            },
          }));

          useActivityStore.getState().recordEvent({
            source: 'demo',
            type: 'connection_changed',
            outcome: offline ? 'failure' : 'success',
            title: offline
              ? translate('dashboard:activity.events.simOfflineTitle')
              : translate('dashboard:activity.events.simOnlineTitle'),
            description: offline
              ? translate('dashboard:activity.events.simOfflineDesc')
              : translate('dashboard:activity.events.simOnlineDesc'),
          });
        },

        setFailNextCommand: (failNextCommand) => {
          set((state) => ({
            simulation: { ...state.simulation, failNextCommand },
          }));
        },

        setAlwaysFailCommands: (alwaysFailCommands) => {
          set((state) => ({
            simulation: { ...state.simulation, alwaysFailCommands },
          }));
        },

        setLatencyMs: (latencyMs) =>
          set((state) => ({
            simulation: { ...state.simulation, latencyMs },
          })),

        resetDeviceDemoData: () => {
          setDeviceTransport('mock');
          deviceRepository.disconnectHardware(
            translate('common:notices.demoResetTitle')
          );
          set({
            deviceInfo: {
              ...DEFAULT_DEVICE_INFO,
              name: translate('common:defaults.deviceName'),
              room: translate('common:defaults.roomName'),
            },
            outlets: createInitialOutlets(),
            connectivity: 'online',
            isDemoMode: true,
            transportEnvironment: 'mock',
            manualDemoOverride: true,
            autoFallbackActive: false,
            isProbingHardware: false,
            connectionLifecycle: 'unconfigured',
            connectionDetail: null,
            lastSyncedAt: new Date().toISOString(),
            masterCommandStatus: 'idle',
            masterError: null,
            pendingOutletIds: [],
            isSyncing: false,
            simulation: DEFAULT_SIMULATION_CONFIG,
          });
          useActivityStore.getState().resetDemoEvents();
          pushNotice(
            'info',
            translate('common:notices.demoResetTitle'),
            translate('common:notices.demoResetMsg')
          );
        },

        applyAccountDeviceSnapshot: (snapshot, options) => {
          if (options?.disconnectHardware !== false) {
            deviceRepository.disconnectHardware('account_switch');
          }
          setDeviceTransport(snapshot.manualDemoOverride ? 'mock' : 'hardware');
          set({
            deviceInfo: { ...snapshot.deviceInfo },
            outlets: snapshot.outlets.map((o) => ({
              ...o,
              settings: { ...o.settings },
              commandStatus: 'idle',
              lastError: null,
            })),
            manualDemoOverride: Boolean(snapshot.manualDemoOverride),
            autoFallbackEnabled: Boolean(snapshot.autoFallbackEnabled),
            simulation: {
              ...DEFAULT_SIMULATION_CONFIG,
              ...snapshot.simulation,
              failNextCommand: false,
            },
            isDemoMode: Boolean(snapshot.manualDemoOverride),
            transportEnvironment: snapshot.manualDemoOverride
              ? 'mock'
              : 'hardware',
            autoFallbackActive: false,
            isProbingHardware: false,
            connectionLifecycle: 'disconnected',
            connectionDetail: null,
            lastSyncedAt: options?.syncTimestamp ?? new Date().toISOString(),
            masterCommandStatus: 'idle',
            masterError: null,
            pendingOutletIds: [],
            isSyncing: false,
          });
        },
      };
    },
    {
      name: 'smartpower-device-v1',
      version: 3,
      storage: createJSONStorage(() => persistentStorage),
      migrate: (persistedState: unknown) => {
        const prev = (persistedState ?? {}) as Partial<DeviceState>;
        const sanitizedOutlets = Array.isArray(prev.outlets)
          ? prev.outlets.map((o) => {
              const cleaned = (o.name ?? '').replace(/\s{2,}/g, ' ').trim();
              return {
                ...o,
                name: /^coffee\s+machein$/i.test(cleaned)
                  ? 'Coffee Machine'
                  : cleaned || o.name,
              };
            })
          : prev.outlets;
        const sanitizedDeviceInfo = prev.deviceInfo
          ? {
              ...prev.deviceInfo,
              name: (prev.deviceInfo.name ?? '').replace(/\s{2,}/g, ' ').trim(),
              room: (prev.deviceInfo.room ?? '').replace(/\s{2,}/g, ' ').trim(),
            }
          : prev.deviceInfo;
        return {
          ...prev,
          deviceInfo: sanitizedDeviceInfo,
          outlets: sanitizedOutlets,
          manualDemoOverride: prev.manualDemoOverride ?? false,
          autoFallbackEnabled: prev.autoFallbackEnabled ?? true,
          simulation: {
            ...DEFAULT_SIMULATION_CONFIG,
            ...(prev.simulation ?? {}),
            latencyMs: 45,
          },
        };
      },
      partialize: (state) => ({
        deviceInfo: state.deviceInfo,
        outlets: state.outlets.map((o) => ({
          ...o,
          name: /^coffee\s+machein$/i.test((o.name ?? '').trim())
            ? 'Coffee Machine'
            : o.name,
          commandStatus: 'idle' as CommandStatus,
          lastError: null,
        })),
        lastSyncedAt: state.lastSyncedAt,
        manualDemoOverride: state.manualDemoOverride,
        autoFallbackEnabled: state.autoFallbackEnabled,
        simulation: {
          ...state.simulation,
          failNextCommand: false,
        },
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
