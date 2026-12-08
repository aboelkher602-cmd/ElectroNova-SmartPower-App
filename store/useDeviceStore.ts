import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  createInitialOutlets,
  DEFAULT_DEVICE_INFO,
  DEFAULT_SIMULATION_CONFIG,
} from '../constants/defaults';
import {
  getPrimarySmartnestDeviceId,
  hasConfiguredSmartnestOutlets,
  isElectroNovaStripSerial,
  normalizeSmartnestOutletMap,
  resolveDynamicSmartnestOutletMap,
  resolveSmartnestCredentialsWithDefaults,
  SMARTNEST_APP_DEFAULT_CLIENT_ID,
  SMARTNEST_DEFAULT_ENDPOINT,
  SMARTNEST_DEFAULT_OUTLET_IDS,
  smartnestOutletMapToArray,
} from '../constants/smartnest';
import { getVisibleOutletsForHome } from '../features/dashboard/selectors';
import { translate } from '../i18n';
import {
  buildElectronovaCloudConnectionConfig,
  buildSmartnestConnectionConfig,
  credentialStorage,
  resolveBootHardwareConfig,
} from '../services/credentialStorage';
import {
  accumulatePortDailyEnergySync,
  calculatePortPowerWatts,
  clampPortLimitAmps,
  computeStripTotals,
  createInitialPortsTelemetry,
  DEFAULT_LINE_VOLTAGE,
  DEFAULT_PORT_LIMIT_AMPS,
  loadDailyEnergyRecord,
  loadPersistedPortLimits,
  MAX_PORT_LIMIT_AMPS,
  MAX_TOTAL_STRIP_AMPS,
  normalizePortLimitsTuple,
  savePersistedPortLimits,
} from '../services/dailyEnergyService';
import {
  deviceConnectionService,
  formatMqttConnectAttemptSummary,
  HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS,
  HARDWARE_HEARTBEAT_TIMEOUT_MS,
  isSmartnestPowerStateTopic,
} from '../services/deviceConnectionService';
import { deviceRepository } from '../services/deviceRepository';
import {
  getDeviceService,
  setDeviceTransport,
} from '../services/serviceRegistry';
import type { SmartnestCapturePersistResult } from '../services/smartnestService';
import {
  flushPersistentStorage,
  persistentStorage,
} from '../services/storage';
import type {
  AccentColorId,
  AccountDeviceSettings,
  ApplianceCategory,
  ApplianceIconId,
  CommandResult,
  CommandStatus,
  ConnectionLifecycleState,
  ConnectivityState,
  DeveloperDiagnosticInfo,
  DeviceInfo,
  ErrorSubsystem,
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareProtocol,
  HardwareSafetyAlert,
  HardwareTelemetrySnapshot,
  Outlet,
  OutletSettings,
  PortTelemetry,
  SimulationConfig,
  SmartnestOutletMap,
  TransportEnvironment,
} from '../types';
import {
  presentError,
  type PresentedError,
  type PresentErrorInput,
} from '../utils/errorPresenter';
import {
  formatChannelCode,
  getOutletDisplayName,
} from '../utils/format';
import { useActivityStore } from './useActivityStore';
import { usePreferencesStore } from './usePreferencesStore';

export {
  HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS,
  HARDWARE_HEARTBEAT_TIMEOUT_MS,
};

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  subsystem?: ErrorSubsystem;
  diagnostic?: DeveloperDiagnosticInfo | null;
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
  /** True when Developer Mode is explicitly enabled (synced with usePreferencesStore) */
  developerModeEnabled: boolean;
  /** True while the initial startup hardware connection probe is in flight */
  isProbingHardware: boolean;
  connectionLifecycle: ConnectionLifecycleState;
  connectionDetail: string | null;

  /** Non-secret paired device metadata & live telemetry from ESP32 / Smartnest */
  pairedDeviceId: string | null;
  smartnestOutletDeviceIds: SmartnestOutletMap;
  connectionMode: HardwareProtocol | 'demo';
  mqttConnected: boolean;
  espOnline: boolean;
  /** True only while live ESP32 hardware is confirmed online and sending messages within the 8s heartbeat window */
  isHardwareOnline: boolean;
  /** Epoch ms timestamp of the latest inbound MQTT payload (`report/status`, `report/powerState`, or `report/online="true"`) */
  lastSeenTimestamp: number | null;
  lastEspHeartbeatMs: number | null;
  hardwareOfflineReason: string | null;
  telemetry: HardwareTelemetrySnapshot;
  ports: [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];
  portLimits: [number, number, number, number];
  sensorsReady: boolean;
  sensorFault: boolean;
  thermalCut: boolean;
  thermalCooldownSec: number;
  currentAmps: number | null;
  powerWatts: number | null;
  totalCurrentAmps: number | null;
  totalAmps: number;
  totalWatts: number;
  totalKwh: number;
  maxTotalAmps: number;
  totalOverload: boolean;
  temperature: number | null;
  temperatureC: number | null;
  voltage: number | null;
  overcurrentCut: boolean;
  safetyAlert: HardwareSafetyAlert;
  lastPresentedError: PresentedError | null;
  /** True once at least one authoritative hardware state report has arrived in this session */
  hasLiveHardwareTruth: boolean;
  /** True once structured `report/status` (`ports[0..3]`) telemetry has arrived (`v3.x`), making `ports` sole source of truth */
  hasStructuredPortsTelemetry: boolean;
  /** ISO timestamp of the latest authoritative hardware state report */
  hardwareSyncedAt: string | null;
  /** Persisted backup of real hardware outlet states while temporarily browsing Demo Mode */
  savedHardwareOutletsBackup: Outlet[] | null;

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
  setPortCurrentLimit: (
    portIndex: 0 | 1 | 2 | 3,
    maxAmps: number
  ) => Promise<CommandResult<{ limits: [number, number, number, number] }>>;
  setAllPortCurrentLimits: (
    limits: [number, number, number, number]
  ) => Promise<CommandResult<{ limits: [number, number, number, number] }>>;
  unlockTrippedPort: (
    portIndex: 0 | 1 | 2 | 3,
    options?: { turnOnAfterUnlock?: boolean }
  ) => Promise<CommandResult<void>>;
  unlockTotalOverload: () => Promise<CommandResult<void>>;
  setDemoPortCurrents: (currents: [number, number, number, number]) => void;
  clearOutletError: (outletId: string) => void;
  clearMasterError: () => void;
  showNotice: (
    tone: ToastNotice['tone'],
    title: string,
    message?: string,
    diagnostic?: DeveloperDiagnosticInfo | null
  ) => void;
  presentErrorNotice: (
    input: PresentErrorInput,
    tone?: ToastNotice['tone']
  ) => PresentedError;
  dismissNotice: () => void;

  // Hardware & Transport Actions
  setHasHydrated: (hydrated: boolean) => void;
  initializeConnection: (options?: {
    probeTimeoutMs?: number;
    platformOS?: string;
    reconnectBaseDelayMs?: number;
    allowLocalBridgeProbe?: boolean;
    applySmartnestHardwareDefaults?: boolean;
  }) => Promise<void>;
  setAutoFallbackEnabled: (enabled: boolean) => void;
  setManualDemoOverride: (locked: boolean) => void;
  setDeveloperModeEnabled: (enabled: boolean) => void;
  setTransportEnvironment: (env: TransportEnvironment) => Promise<void>;
  connectHardware: (
    config: HardwareConnectionConfig,
    credentials?: HardwareCredentials,
    rememberCredentials?: boolean
  ) => Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  pairSmartnestDevice: (params: {
    deviceId: string;
    name?: string;
    firmwareVersion?: string;
    endpointUrl?: string;
    smartnestOutletDeviceIds?: Partial<SmartnestOutletMap>;
  }) => Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  updateSmartnestSlotIds: (
    outletMap: Partial<SmartnestOutletMap>,
    credentials?: HardwareCredentials,
    rememberCredentials?: boolean
  ) => Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  relinkSmartnestAccount: (
    result: SmartnestCapturePersistResult
  ) => Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  getVisibleLiveOutlets: () => Outlet[];
  pairElectronovaCloudDevice: (params: {
    deviceId: string;
    name?: string;
    firmwareVersion?: string;
    endpointUrl?: string;
  }) => Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  clearPairedDevice: () => Promise<void>;
  disconnectHardware: () => void;
  recordHardwareHeartbeat: (timestampMs?: number) => void;
  evaluateHardwareHeartbeatTimeout: (options?: {
    nowMs?: number;
    isForeground?: boolean;
  }) => boolean;
  startHardwareHeartbeatMonitor: () => void;
  stopHardwareHeartbeatMonitor: () => void;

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
  exitDeveloperSimulationMode: () => Promise<void>;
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

const DEFAULT_PORT_LIMITS: [number, number, number, number] = [
  DEFAULT_PORT_LIMIT_AMPS,
  DEFAULT_PORT_LIMIT_AMPS,
  DEFAULT_PORT_LIMIT_AMPS,
  DEFAULT_PORT_LIMIT_AMPS,
];

const INITIAL_TELEMETRY: HardwareTelemetrySnapshot = {
  sensorsReady: false,
  sensorFault: false,
  temp: null,
  tempExt: null,
  tempEsp: null,
  tempDanger: 65.0,
  thermalCut: false,
  thermalCooldownSec: 0,
  lastTrip: 'NONE',
  uptime: null,
  online: false,
  ports: createInitialPortsTelemetry(DEFAULT_PORT_LIMITS),
  amps: null,
  watts: null,
  totalA: 0,
  totalW: 0,
  totalKwh: 0,
  maxTotalA: MAX_TOTAL_STRIP_AMPS,
  totalOverload: false,
  voltage: null,
  overcurrentCut: false,
  alert: 'OK',
  updatedAt: null,
};

/**
 * Resets cached live telemetry readings whenever the strip transitions to
 * disconnected/offline so stale readings (`40.1°C`, `0.0A`, previous voltage)
 * from prior sessions never leak onto an offline dashboard.
 */
function buildOfflineTelemetryResetPatch(
  state: Pick<DeviceState, 'telemetry' | 'ports'>
): Pick<
  DeviceState,
  | 'sensorsReady'
  | 'temperature'
  | 'temperatureC'
  | 'totalCurrentAmps'
  | 'currentAmps'
  | 'powerWatts'
  | 'totalAmps'
  | 'totalWatts'
  | 'voltage'
  | 'ports'
  | 'telemetry'
> {
  const clearedPorts = state.ports.map((p) => ({
    ...p,
    a: null,
    w: null,
    currentAmps: null,
    powerWatts: null,
  })) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];

  return {
    sensorsReady: false,
    temperature: null,
    temperatureC: null,
    totalCurrentAmps: null,
    currentAmps: null,
    powerWatts: null,
    totalAmps: 0,
    totalWatts: 0,
    voltage: null,
    ports: clearedPorts,
    telemetry: {
      ...state.telemetry,
      online: false,
      sensorsReady: false,
      temp: null,
      tempExt: null,
      tempEsp: null,
      amps: null,
      watts: null,
      totalA: 0,
      totalW: 0,
      voltage: null,
      ports: clearedPorts,
      updatedAt: null,
    },
  };
}

let silentSyncInFlight = false;
let thermalCooldownInterval: ReturnType<typeof setInterval> | null = null;
let hardwareHeartbeatMonitorTimer: ReturnType<typeof setInterval> | null = null;
let lastHeartbeatRecoveryPollAtMs = 0;
const HEARTBEAT_RECOVERY_POLL_COOLDOWN_MS = 6_000;

export function formatOvercurrentTripWarning(
  maxAmps: number,
  lang?: 'ar' | 'en'
): string {
  const formattedLimit =
    maxAmps % 1 === 0 ? maxAmps.toFixed(0) : maxAmps.toFixed(1);
  return translate(
    'dashboard:liveTelemetry.portTripWarning',
    { limit: formattedLimit },
    lang
  );
}

export const TOTAL_OVERLOAD_14A_WARNING_AR = translate(
  'dashboard:totalCurrent.overloadBannerMsg',
  { maxAmps: '14' },
  'ar'
);
export const TOTAL_OVERLOAD_16A_WARNING_AR = TOTAL_OVERLOAD_14A_WARNING_AR;

export function formatTotalOverloadWarning(
  maxTotalAmps: number = MAX_TOTAL_STRIP_AMPS,
  lang?: 'ar' | 'en'
): string {
  const formattedMax =
    maxTotalAmps % 1 === 0 ? maxTotalAmps.toFixed(0) : maxTotalAmps.toFixed(1);
  const localized = translate(
    'dashboard:totalCurrent.overloadBannerMsg',
    { maxAmps: formattedMax },
    lang
  );
  return localized && !localized.includes('totalCurrent.overloadBannerMsg')
    ? localized
    : `All 4 sockets were automatically turned OFF because total current exceeded ${formattedMax}A — unplug excess loads, then tap Unlock All`;
}

export const THERMAL_CUTOUT_WARNING_AR = translate(
  'dashboard:liveTelemetry.thermalCutoutWarning',
  undefined,
  'ar'
);

export function getThermalCutoutWarning(lang?: 'ar' | 'en'): string {
  return translate('dashboard:liveTelemetry.thermalCutoutWarning', undefined, lang);
}

/**
 * In-flight window (2500ms) guarding optimistic outlet toggles against stale
 * periodic telemetry packets while the MQTT command is in transit.
 */
export const OPTIMISTIC_IN_FLIGHT_GUARD_MS = 2500;

interface OptimisticOutletGuardEntry {
  targetState: boolean;
  expiresAtMs: number;
}

const optimisticOutletGuards = new Map<string, OptimisticOutletGuardEntry>();

function setOptimisticOutletGuard(
  outletId: string,
  targetState: boolean,
  nowMs = Date.now()
): void {
  optimisticOutletGuards.set(outletId, {
    targetState,
    expiresAtMs: nowMs + OPTIMISTIC_IN_FLIGHT_GUARD_MS,
  });
}

function clearOptimisticOutletGuard(outletId: string): void {
  optimisticOutletGuards.delete(outletId);
}

function shouldGuardOptimisticOutlet(
  outletId: string,
  incomingState: boolean | undefined,
  nowMs = Date.now()
): boolean {
  const guard = optimisticOutletGuards.get(outletId);
  if (!guard) return false;
  if (nowMs > guard.expiresAtMs) {
    optimisticOutletGuards.delete(outletId);
    return false;
  }
  if (incomingState === guard.targetState) {
    optimisticOutletGuards.delete(outletId);
    return false;
  }
  return true;
}

function mapProtocolToTransportMode(
  protocol?: HardwareProtocol
): DeviceInfo['transportMode'] {
  if (protocol === 'electronova_cloud') return 'hardware-electronova-cloud';
  if (protocol === 'smartnest') return 'hardware-smartnest';
  if (protocol === 'mqtt-wss') return 'hardware-mqtt-wss';
  return 'hardware-bridge';
}

let noticeTimer: ReturnType<typeof setTimeout> | null = null;
let lastPresentedErrorToastKey = '';
let lastPresentedErrorToastAtMs = 0;
let bootProbeInFlight = false;

interface LiveHardwareIsolationSnapshot {
  outlets: Outlet[];
  deviceInfo: DeviceInfo;
  pairedDeviceId: string | null;
  connectionMode: DeviceState['connectionMode'];
}

let savedLiveSnapshotBeforeDemo: LiveHardwareIsolationSnapshot | null = null;

function cloneOutletsSnapshot(outlets: Outlet[]): Outlet[] {
  return outlets.map((o) => ({
    ...o,
    settings: { ...o.settings },
    commandStatus: 'idle',
    lastError: null,
  }));
}

/**
 * Recomputes `ports`, `totalAmps`, `totalWatts`, `currentAmps`, `powerWatts`,
 * and `telemetry` synchronously in 0ms when one or more ports are optimistically
 * turned OFF (or rolled back on command failure).
 */
function applyOptimisticPortCurrentOverrides(
  curr: DeviceState,
  overridesByPort: ReadonlyMap<
    0 | 1 | 2 | 3,
    { a: number | null; w: number | null }
  >
): Pick<
  DeviceState,
  | 'ports'
  | 'totalCurrentAmps'
  | 'totalAmps'
  | 'totalWatts'
  | 'totalKwh'
  | 'currentAmps'
  | 'powerWatts'
  | 'telemetry'
> {
  const nextPorts = curr.ports.map((p, idx) => {
    const portIdx = idx as 0 | 1 | 2 | 3;
    const override = overridesByPort.get(portIdx);
    if (!override) return p;
    return {
      ...p,
      a: override.a,
      w: override.w,
      currentAmps: override.a,
      powerWatts: override.w,
    };
  }) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];

  const recomputed = computeStripTotals(nextPorts, {
    reportedTotalKwh: curr.totalKwh > 0 ? curr.totalKwh : undefined,
    reportedMaxTotalA: curr.maxTotalAmps,
    reportedTotalOverload: curr.totalOverload,
    lastTrip: curr.telemetry.lastTrip,
    voltage: curr.voltage,
  });

  const nextAmps = curr.sensorsReady ? recomputed.totalA : curr.currentAmps;
  const nextWatts = curr.sensorsReady ? recomputed.totalW : curr.powerWatts;

  return {
    ports: nextPorts,
    totalCurrentAmps: curr.sensorsReady ? recomputed.totalA : null,
    totalAmps: recomputed.totalA,
    totalWatts: recomputed.totalW,
    totalKwh: recomputed.totalKwh,
    currentAmps: nextAmps,
    powerWatts: nextWatts,
    telemetry: {
      ...curr.telemetry,
      ports: nextPorts,
      amps: nextAmps,
      watts: nextWatts,
      totalA: recomputed.totalA,
      totalW: recomputed.totalW,
      totalKwh: recomputed.totalKwh,
    },
  };
}

function captureHardwareBackup(state: DeviceState): Outlet[] | null {
  if (!state.isDemoMode && state.transportEnvironment === 'hardware') {
    const cloned = cloneOutletsSnapshot(state.outlets);
    savedLiveSnapshotBeforeDemo = {
      outlets: cloned,
      deviceInfo: { ...state.deviceInfo },
      pairedDeviceId: state.pairedDeviceId,
      connectionMode: state.connectionMode,
    };
    return cloned;
  }
  return state.savedHardwareOutletsBackup
    ? cloneOutletsSnapshot(state.savedHardwareOutletsBackup)
    : null;
}

function restoreRealHardwareOutlets(
  currentOutlets: Outlet[],
  backup: Outlet[] | null,
  liveRepoStates: Partial<Record<number, boolean>>
): Outlet[] {
  const sourceBackup = backup ?? savedLiveSnapshotBeforeDemo?.outlets ?? null;
  const baseOutlets = sourceBackup
    ? cloneOutletsSnapshot(sourceBackup)
    : cloneOutletsSnapshot(currentOutlets);
  return baseOutlets.map((o) => {
    const liveVal = liveRepoStates[o.channelNumber];
    if (liveVal !== undefined) {
      return {
        ...o,
        isOn: liveVal,
        commandStatus: 'idle',
        lastError: null,
      };
    }
    return o;
  });
}

function flushDevicePersistenceIfLive(state: Pick<DeviceState, 'transportEnvironment' | 'isDemoMode'>): void {
  if (state.transportEnvironment === 'hardware' && !state.isDemoMode) {
    void flushPersistentStorage('smartpower-device-v1');
  }
}

export const useDeviceStore = create<DeviceState>()(
  persist(
    (set, get) => {
      const pushNotice = (
        tone: ToastNotice['tone'],
        title: string,
        message?: string,
        diagnostic?: DeveloperDiagnosticInfo | null
      ) => {
        if (noticeTimer) {
          clearTimeout(noticeTimer);
        }
        const id = `notice_${Date.now()}`;
        set({
          notice: {
            id,
            tone,
            title,
            message,
            diagnostic: diagnostic ?? null,
          },
        });
        noticeTimer = setTimeout(() => {
          set((state) => (state.notice?.id === id ? { notice: null } : state));
        }, diagnostic ? 5500 : 3200);
      };

      const pushPresentedError = (
        input: PresentErrorInput,
        tone: ToastNotice['tone'] = 'error'
      ): PresentedError => {
        const presented = presentError(input);

        // Suppress false ESP32_OFFLINE error toasts when MQTT is connected and recent telemetry is streaming
        if (
          input.code === 'ESP32_OFFLINE' &&
          deviceRepository.isMqttConnected() &&
          deviceRepository.hasRecentTelemetry()
        ) {
          void deviceRepository
            .publishStatusCheck({ force: true })
            .catch(() => {});
          return presented;
        }

        const dedupeKey = `${input.code ?? ''}:${presented.userMessage}`;
        const nowMs = Date.now();
        const isAuthRejectionCode =
          input.code === 'AUTH_FAILED' ||
          input.code === 4 ||
          input.code === 5;
        const dedupeWindowMs =
          isAuthRejectionCode ||
          input.code === 'ESP32_OFFLINE' ||
          input.code === 'OFFLINE' ||
          input.code === 'MQTT_DISCONNECTED'
            ? 8000
            : 2500;
        const isDuplicateToast =
          lastPresentedErrorToastKey === dedupeKey &&
          nowMs - lastPresentedErrorToastAtMs < dedupeWindowMs &&
          (isAuthRejectionCode || get().notice !== null);
        set({ lastPresentedError: presented });
        if (!isDuplicateToast) {
          lastPresentedErrorToastKey = dedupeKey;
          lastPresentedErrorToastAtMs = nowMs;
          pushNotice(
            tone,
            presented.title,
            presented.userMessage,
            presented.diagnostic
          );
        }
        return presented;
      };

      const startThermalCooldownCountdown = (initialSeconds = 3) => {
        const startSec = Math.max(3, Math.ceil(initialSeconds));
        if (thermalCooldownInterval) {
          clearInterval(thermalCooldownInterval);
          thermalCooldownInterval = null;
        }
        set((state) => ({
          thermalCooldownSec: Math.max(state.thermalCooldownSec, startSec),
          telemetry: {
            ...state.telemetry,
            thermalCooldownSec: Math.max(
              state.telemetry.thermalCooldownSec,
              startSec
            ),
          },
        }));

        thermalCooldownInterval = setInterval(() => {
          const curr = get();
          const activeTemp =
            curr.temperatureC ?? curr.telemetry.temp ?? curr.telemetry.tempExt;
          const stillAbove65 = activeTemp !== null && activeTemp > 65.0;
          if (stillAbove65) {
            // Hold 3-second cooldown at 3s while temperature remains > 65°C
            if (curr.thermalCooldownSec < 3) {
              set((st) => ({
                thermalCooldownSec: 3,
                telemetry: { ...st.telemetry, thermalCooldownSec: 3 },
              }));
            }
            return;
          }

          const nextSec = Math.max(0, curr.thermalCooldownSec - 1);
          if (nextSec <= 0) {
            if (thermalCooldownInterval) {
              clearInterval(thermalCooldownInterval);
              thermalCooldownInterval = null;
            }
            set((st) => ({
              thermalCut: false,
              thermalCooldownSec: 0,
              safetyAlert:
                st.ports.some((p) => p.tripped) ? 'OVERCURRENT' : 'OK',
              telemetry: {
                ...st.telemetry,
                thermalCut: false,
                thermalCooldownSec: 0,
                alert: st.ports.some((p) => p.tripped) ? 'OVERCURRENT' : 'OK',
              },
            }));
          } else {
            set((st) => ({
              thermalCooldownSec: nextSec,
              telemetry: {
                ...st.telemetry,
                thermalCooldownSec: nextSec,
              },
            }));
          }
        }, 1000);
      };

      void loadDailyEnergyRecord().catch(() => {});
      void loadPersistedPortLimits()
        .then((savedLimits) => {
          set((state) => ({
            portLimits: savedLimits,
            ports: state.ports.map((p, idx) => ({
              ...p,
              maxA: savedLimits[idx as 0 | 1 | 2 | 3],
            })) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry],
            telemetry: {
              ...state.telemetry,
              ports: state.telemetry.ports.map((p, idx) => ({
                ...p,
                maxA: savedLimits[idx as 0 | 1 | 2 | 3],
              })) as [
                PortTelemetry,
                PortTelemetry,
                PortTelemetry,
                PortTelemetry,
              ],
            },
          }));
        })
        .catch(() => {});

      // Hard guard: NEVER allow hardware sockets or background reconnects while Demo Mode is active
      deviceConnectionService.setExternalConnectionGuard(() => {
        const curr = get();
        return !curr.isDemoMode && curr.transportEnvironment !== 'mock';
      });

      // Keep Smartnest slot bindings & primary strip ID synchronized whenever credentialStorage config updates
      credentialStorage.onConfigChanged(() => {
        void credentialStorage.getConnectionConfig().then((cfg) => {
          const nextMap = normalizeSmartnestOutletMap(
            cfg.smartnestOutletDeviceIds
          );
          const nextPrimary = getPrimarySmartnestDeviceId(nextMap);
          set((state) => {
            const isSmartnestMode =
              cfg.protocol === 'smartnest' || state.connectionMode === 'smartnest';
            const nextPairedId = isSmartnestMode
              ? nextPrimary
              : state.pairedDeviceId;
            const nextDeviceInfoId = isSmartnestMode
              ? nextPrimary || DEFAULT_DEVICE_INFO.id
              : state.deviceInfo.id;
            const nextOutlets =
              isSmartnestMode && !state.isDemoMode && !nextPrimary
                ? state.outlets.map((o) =>
                    o.isOn || o.commandStatus !== 'idle'
                      ? {
                          ...o,
                          isOn: false,
                          commandStatus: 'idle' as CommandStatus,
                          lastError: null,
                        }
                      : o
                  )
                : state.outlets;

            return {
              smartnestOutletDeviceIds: nextMap,
              pairedDeviceId: nextPairedId,
              outlets: nextOutlets,
              deviceInfo: {
                ...state.deviceInfo,
                id: nextDeviceInfoId,
              },
            };
          });
        });
      });

      // Subscribe to ESP32 Liveness / Heartbeat Watchdog transitions
      deviceRepository.onEspOnlineChange((espOnline, lastHeartbeatMs) => {
        const curr = get();
        const mqttConnected = deviceRepository.isMqttConnected();
        const hwOfflineReason = espOnline
          ? null
          : deviceRepository.getHardwareOfflineReason();
        if (curr.transportEnvironment !== 'hardware' || curr.isDemoMode) {
          set({
            mqttConnected,
            espOnline,
            isHardwareOnline: mqttConnected && espOnline,
            lastSeenTimestamp:
              mqttConnected && espOnline
                ? (lastHeartbeatMs ?? Date.now())
                : curr.lastSeenTimestamp,
            lastEspHeartbeatMs: lastHeartbeatMs,
            hardwareOfflineReason: hwOfflineReason,
          });
          return;
        }

        const recoveredOnline = mqttConnected && espOnline;
        const liveLifecycle = deviceConnectionService.getLifecycleState();
        const isTransientSocketReconnect =
          !recoveredOnline &&
          !mqttConnected &&
          !deviceConnectionService.isManualDisconnect() &&
          !deviceConnectionService.isAuthRejected() &&
          !hwOfflineReason &&
          (liveLifecycle === 'reconnecting' ||
            liveLifecycle === 'connecting' ||
            (liveLifecycle === 'disconnected' &&
              Boolean(
                deviceRepository.getActiveConnectionConfig()?.autoReconnect
              ))) &&
          curr.lastSeenTimestamp !== null &&
          Date.now() - curr.lastSeenTimestamp <= HARDWARE_HEARTBEAT_TIMEOUT_MS;

        if (isTransientSocketReconnect) {
          set({
            mqttConnected: false,
            connectionLifecycle: liveLifecycle,
            lastEspHeartbeatMs: lastHeartbeatMs,
          });
          return;
        }

        const nextConnectivity: ConnectivityState = recoveredOnline
          ? 'online'
          : curr.connectionLifecycle === 'connecting' ||
              curr.connectionLifecycle === 'reconnecting'
            ? 'syncing'
            : 'offline';

        set((state) => {
          const errCode = state.lastPresentedError?.diagnostic?.code;
          const isStaleOfflineNotice =
            recoveredOnline &&
            state.notice?.tone === 'error' &&
            (errCode === 'ESP32_OFFLINE' ||
              errCode === 'OFFLINE' ||
              errCode === 'MQTT_DISCONNECTED' ||
              (state.lastPresentedError?.subsystem === 'MQTT' &&
                ((state.notice?.message ?? '').includes(
                  translate('common:errors.stripCurrentlyOffline', undefined, 'ar')
                ) ||
                  (state.notice?.message ?? '').toLowerCase().includes('offline'))));
          return {
            mqttConnected,
            espOnline,
            isHardwareOnline: recoveredOnline,
            lastSeenTimestamp: recoveredOnline
              ? (lastHeartbeatMs ?? Date.now())
              : state.lastSeenTimestamp,
            lastEspHeartbeatMs: lastHeartbeatMs,
            hardwareOfflineReason: hwOfflineReason,
            connectivity: nextConnectivity,
            connectionLifecycle: recoveredOnline
              ? 'connected'
              : state.connectionLifecycle,
            connectionDetail: recoveredOnline
              ? null
              : hwOfflineReason ?? state.connectionDetail,
            lastPresentedError: recoveredOnline
              ? null
              : state.lastPresentedError,
            notice: isStaleOfflineNotice ? null : state.notice,
            ...(recoveredOnline
              ? {
                  telemetry: {
                    ...state.telemetry,
                    online: true,
                  },
                }
              : buildOfflineTelemetryResetPatch(state)),
            deviceInfo: {
              ...state.deviceInfo,
              signalStrength: recoveredOnline ? 'Excellent' : 'Offline',
            },
          };
        });
        const prevOnline = curr.isHardwareOnline;
        if (recoveredOnline) {
          get().startHardwareHeartbeatMonitor();
        }
        if (prevOnline !== recoveredOnline) {
          useActivityStore.getState().recordEvent({
            source: 'hardware',
            type: 'connection_changed',
            outcome: recoveredOnline ? 'success' : 'failure',
            title: recoveredOnline
              ? translate('dashboard:activity.events.hwConnectedTitle')
              : translate('dashboard:activity.events.hwDisconnectedTitle'),
            description: recoveredOnline
              ? translate('dashboard:activity.events.hwConnectedDesc')
              : hwOfflineReason ??
                translate('dashboard:activity.events.hwDisconnectedDesc'),
          });
        }
      });

      // Subscribe to unsolicited physical button & telemetry updates from DeviceRepository
      deviceRepository.onHardwareStateSync((event) => {
        const curr = get();
        if (curr.transportEnvironment !== 'hardware') return;

        const incomingHasStructuredPorts =
          Array.isArray(event.ports) &&
          event.ports.length > 0 &&
          (Boolean(event.topic && /\/status$/i.test(event.topic)) ||
            event.ports.length >= 2);
        const structuredPortsActive =
          curr.hasStructuredPortsTelemetry ||
          incomingHasStructuredPorts ||
          deviceConnectionService.hasReceivedStructuredPortsTelemetry();

        // Single Source of Truth (`v3.x`): Once structured `report/status` (`ports[0..3]`) telemetry
        // is active, never allow `<deviceId>/report/powerState` to mutate `outlets[slot].isOn` or
        // ghost-flicker a sibling socket when Device ID slot ordering differs between app and ESP32.
        if (
          structuredPortsActive &&
          !incomingHasStructuredPorts &&
          isSmartnestPowerStateTopic(event.topic)
        ) {
          return;
        }

        let changedOutlet: Outlet | undefined;
        let changedNewState: boolean | undefined;

        const nextVoltage =
          event.voltage !== undefined
            ? event.voltage
            : (curr.telemetry.voltage ?? DEFAULT_LINE_VOLTAGE);
        const nextTempExt =
          event.tempExt !== undefined ? event.tempExt : curr.telemetry.tempExt;
        const nextTempEsp =
          event.tempEsp !== undefined ? event.tempEsp : curr.telemetry.tempEsp;
        const nextTemp =
          event.temp !== undefined
            ? event.temp
            : nextTempExt !== null
              ? nextTempExt
              : curr.telemetry.temp;
        const nextTempDanger =
          event.tempDanger !== undefined
            ? event.tempDanger
            : (curr.telemetry.tempDanger ?? 65.0);

        const isOverTempNow =
          event.thermalCut === true ||
          (nextTemp !== null && nextTemp > nextTempDanger) ||
          (nextTempExt !== null && nextTempExt > nextTempDanger);

        const hasIncomingNumericAmps =
          (Array.isArray(event.ports) &&
            event.ports.some(
              (p) => typeof p.a === 'number' && Number.isFinite(p.a)
            )) ||
          (typeof event.totalA === 'number' && Number.isFinite(event.totalA)) ||
          (typeof event.amps === 'number' && Number.isFinite(event.amps));

        const nextSensorsReady =
          event.sensorsReady === true
            ? true
            : event.sensorsReady === false && !hasIncomingNumericAmps
              ? false
              : Array.isArray(event.ports) && event.ports.length > 0
                ? true
                : hasIncomingNumericAmps
                  ? true
                  : curr.sensorsReady;
        const nextSensorFault =
          event.sensorFault !== undefined
            ? event.sensorFault
            : curr.sensorFault;

        const nextPortLimits: [number, number, number, number] = [
          ...curr.portLimits,
        ];
        let newlyTrippedPortIndex: (0 | 1 | 2 | 3) | null = null;
        let newlyTrippedPortLimit = DEFAULT_PORT_LIMIT_AMPS;
        let newlyTrippedPortAmps: number | null = null;

        const nextPorts = curr.ports.map((prevPort, idx) => {
          const portIdx = idx as 0 | 1 | 2 | 3;
          const incomingPort = Array.isArray(event.ports)
            ? event.ports.find((p, pIdx) => (p.i ?? pIdx) === portIdx)
            : undefined;

          const maxA =
            incomingPort?.maxA !== undefined
              ? clampPortLimitAmps(incomingPort.maxA)
              : nextPortLimits[portIdx];
          nextPortLimits[portIdx] = maxA;

          const sensorOk =
            incomingPort?.sensorOk !== undefined
              ? Boolean(incomingPort.sensorOk)
              : !nextSensorFault && prevPort.sensorOk;

          const incomingAmps =
            incomingPort?.a !== undefined
              ? incomingPort.a
              : incomingPort?.currentAmps;

          const rawAmps =
            incomingAmps !== undefined
              ? incomingAmps
              : !Array.isArray(event.ports) &&
                  portIdx === 0 &&
                  event.amps !== undefined
                ? event.amps
                : prevPort.a;

          const effectiveAmps =
            nextSensorsReady && sensorOk ? rawAmps : null;

          const incomingWatts =
            incomingPort?.w !== undefined
              ? incomingPort.w
              : incomingPort?.powerWatts;

          const effectiveWatts =
            nextSensorsReady && sensorOk
              ? incomingWatts !== undefined && incomingWatts !== null
                ? Math.round(incomingWatts)
                : !Array.isArray(event.ports) &&
                    portIdx === 0 &&
                    event.watts !== undefined &&
                    event.watts !== null
                  ? Math.round(event.watts)
                  : calculatePortPowerWatts(effectiveAmps, nextVoltage)
              : null;

          const dailyKwh = accumulatePortDailyEnergySync({
            portIndex: portIdx,
            reportedKwh: incomingPort?.kwh ?? incomingPort?.energyKwh,
            powerWatts: effectiveWatts,
          });

          const exceededPortLimit =
            incomingPort !== undefined &&
            nextSensorsReady &&
            sensorOk &&
            effectiveAmps !== null &&
            (effectiveAmps > maxA || effectiveAmps > MAX_PORT_LIMIT_AMPS);

          const isTripped =
            incomingPort?.tripped === true ||
            exceededPortLimit ||
            prevPort.tripped;

          if (isTripped && !prevPort.tripped && newlyTrippedPortIndex === null) {
            newlyTrippedPortIndex = portIdx;
            newlyTrippedPortLimit = maxA;
            newlyTrippedPortAmps = effectiveAmps;
          }

          const resolvedPortOn = isTripped
            ? false
            : typeof incomingPort?.on === 'boolean'
              ? incomingPort.on
              : prevPort.on;

          return {
            i: portIdx,
            on: resolvedPortOn,
            a: effectiveAmps,
            w: effectiveWatts,
            kwh: dailyKwh,
            currentAmps: effectiveAmps,
            powerWatts: effectiveWatts,
            energyKwh: dailyKwh,
            maxA,
            tripped: isTripped,
            tripAmps: isTripped
              ? (effectiveAmps ?? prevPort.tripAmps ?? maxA)
              : null,
            sensorOk,
          };
        }) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];

        // Extract authoritative per-outlet boolean `on` directly from incoming `report/status`
        // `ports[0..3]` alongside `event.outletStates` so `isOn` stays 100% locked in step
        // with per-port `currentAmps` / `powerWatts` without waiting for `report/powerState`.
        const resolvedOutletStatesFromEvent: Partial<Record<string, boolean>> = {
          ...event.outletStates,
        };
        if (Array.isArray(event.ports)) {
          event.ports.forEach((p, pIdx) => {
            const portIdx = p.i ?? pIdx;
            if (portIdx < 0 || portIdx > 3) return;
            const outletIdKey = `outlet-${portIdx + 1}`;
            if (p.tripped === true) {
              resolvedOutletStatesFromEvent[outletIdKey] = false;
            } else if (typeof p.on === 'boolean') {
              resolvedOutletStatesFromEvent[outletIdKey] = p.on;
            }
          });
        }

        const computedTotals = computeStripTotals(nextPorts, {
          reportedTotalA: event.totalA,
          reportedTotalW: event.totalW,
          reportedTotalKwh: event.totalKwh,
          reportedMaxTotalA: event.maxTotalA ?? curr.maxTotalAmps,
          reportedTotalOverload: event.totalOverload,
          lastTrip: event.lastTrip,
          voltage: nextVoltage,
        });
        const normalizedEventTrip = (event.lastTrip ?? '').trim().toUpperCase();
        const explicitOverloadCleared =
          event.totalOverload === false &&
          normalizedEventTrip !== 'OVERLOAD_16A' &&
          normalizedEventTrip !== 'OVERLOAD_14A' &&
          normalizedEventTrip !== 'OVERLOAD_15A' &&
          computedTotals.totalA <= computedTotals.maxTotalA;
        const isTotalOverloadNow = computedTotals.totalOverload
          ? true
          : explicitOverloadCleared
            ? false
            : curr.totalOverload;
        const prevTotalOverload = curr.totalOverload;
        const totalOverloadMsg = formatTotalOverloadWarning(
          computedTotals.maxTotalA
        );

        const hasAuthoritativeOutletReport =
          Object.keys(resolvedOutletStatesFromEvent).length > 0 ||
          isOverTempNow ||
          isTotalOverloadNow ||
          newlyTrippedPortIndex !== null;
        const releasedPendingIds = hasAuthoritativeOutletReport
          ? curr.pendingOutletIds.filter((id) => {
              if (isOverTempNow || isTotalOverloadNow) return false;
              const ch = Number(id.replace('outlet-', '')) - 1;
              if (ch >= 0 && ch <= 3 && nextPorts[ch as 0 | 1 | 2 | 3].tripped) {
                return false;
              }
              const incomingVal = resolvedOutletStatesFromEvent[id];
              const currOutlet = curr.outlets.find((item) => item.id === id);
              // Immediately release pending lock when authoritative report/status confirms the target state
              if (
                incomingHasStructuredPorts &&
                incomingVal !== undefined &&
                currOutlet &&
                incomingVal === currOutlet.isOn
              ) {
                clearOptimisticOutletGuard(id);
                return false;
              }
              if (event.origin === 'telemetry_sync') {
                return true;
              }
              return incomingVal === undefined;
            })
          : curr.pendingOutletIds;

        const updatedOutlets = curr.outlets.map((o) => {
          const portIdx = (o.channelNumber - 1) as 0 | 1 | 2 | 3;
          const portState = nextPorts[portIdx];

          // Requirement 4: When temperature exceeds 65°C, ALL 4 sockets are turned OFF immediately
          if (isOverTempNow) {
            clearOptimisticOutletGuard(o.id);
            if (o.isOn) {
              changedOutlet = o;
              changedNewState = false;
            }
            return {
              ...o,
              isOn: false,
              commandStatus: 'idle' as CommandStatus,
              lastError: getThermalCutoutWarning(),
              lastChangedAt: o.isOn ? event.timestamp : o.lastChangedAt,
            };
          }

          // 14A Master Strip Overload (`v3.2.0-esp32` totalOverload / OVERLOAD_16A): ALL 4 sockets turned OFF immediately
          if (isTotalOverloadNow) {
            clearOptimisticOutletGuard(o.id);
            if (o.isOn) {
              changedOutlet = o;
              changedNewState = false;
            }
            return {
              ...o,
              isOn: false,
              commandStatus: 'error' as CommandStatus,
              lastError: totalOverloadMsg,
              lastChangedAt: o.isOn ? event.timestamp : o.lastChangedAt,
            };
          }

          // Requirement 1: If a single port exceeds its configured limit, ONLY that port is locked/turned OFF
          if (portState.tripped) {
            clearOptimisticOutletGuard(o.id);
            const tripWarning = formatOvercurrentTripWarning(portState.maxA);
            if (o.isOn) {
              changedOutlet = o;
              changedNewState = false;
            }
            return {
              ...o,
              isOn: false,
              commandStatus: 'error' as CommandStatus,
              lastError: tripWarning,
              lastChangedAt: o.isOn ? event.timestamp : o.lastChangedAt,
            };
          }

          const incoming = resolvedOutletStatesFromEvent[o.id];
          // If authoritative report/status (`ports[0..3]`) confirms the outlet's current state,
          // settle pending status immediately with zero lag.
          const confirmedByStructuredReport =
            incomingHasStructuredPorts &&
            incoming !== undefined &&
            incoming === o.isOn;
          if (confirmedByStructuredReport) {
            clearOptimisticOutletGuard(o.id);
            if (o.commandStatus === 'pending' || o.lastError !== null) {
              return {
                ...o,
                isOn: incoming,
                commandStatus: 'idle' as CommandStatus,
                lastError: null,
              };
            }
            return o;
          }

          // Guard optimistic toggles during the 2500ms in-flight window so stale periodic telemetry never reverts an optimistic flip
          // A fresh optimistic `RELAY:i` guard also shields the exact slot from stale/retained
          // `<deviceIds[i]>/report/powerState` frames (non-telemetry origins) that disagree with the target.
          const hasFreshOptimisticConflict =
            incoming !== undefined && shouldGuardOptimisticOutlet(o.id, incoming);
          const isPendingInFlight =
            (event.origin === 'telemetry_sync' &&
              (hasFreshOptimisticConflict ||
                curr.pendingOutletIds.includes(o.id) ||
                o.commandStatus === 'pending')) ||
            (event.origin !== 'remote_command' && hasFreshOptimisticConflict);
          if (incoming !== undefined && !isPendingInFlight) {
            if (incoming !== o.isOn) {
              changedOutlet = o;
              changedNewState = incoming;
            }
            return {
              ...o,
              isOn: incoming,
              commandStatus: 'idle' as CommandStatus,
              lastError: null,
              lastChangedAt:
                incoming !== o.isOn ? event.timestamp : o.lastChangedAt,
            };
          }
          return o;
        });

        const anyPortTripped = nextPorts.some((p) => p.tripped);
        const nextThermalCut = isOverTempNow || curr.thermalCooldownSec > 0;
        const resolvedAlert: HardwareSafetyAlert = nextThermalCut
          ? 'OVERHEAT'
          : isTotalOverloadNow
            ? 'OVERLOAD'
            : anyPortTripped
              ? 'OVERCURRENT'
              : event.alert && event.alert !== 'OK'
                ? event.alert
                : 'OK';

        const nextAmps =
          event.amps !== undefined && event.amps !== null
            ? event.amps
            : computedTotals.totalA > 0
              ? computedTotals.totalA
              : nextPorts[0].a !== null
                ? nextPorts[0].a
                : curr.telemetry.amps;
        const nextWatts =
          event.watts !== undefined && event.watts !== null
            ? event.watts
            : computedTotals.totalW > 0
              ? computedTotals.totalW
              : nextPorts[0].w !== null
                ? nextPorts[0].w
                : curr.telemetry.watts;

        const nextTelemetry: HardwareTelemetrySnapshot = {
          sensorsReady: nextSensorsReady,
          sensorFault: nextSensorFault,
          temp: nextTemp,
          tempExt: nextTempExt,
          tempEsp: nextTempEsp,
          tempDanger: nextTempDanger,
          thermalCut: nextThermalCut,
          thermalCooldownSec: isOverTempNow
            ? Math.max(3, event.thermalCooldownSec ?? 3)
            : curr.thermalCooldownSec,
          lastTrip:
            event.lastTrip ??
            (isOverTempNow
              ? 'THERMAL_65C'
              : isTotalOverloadNow
                ? 'OVERLOAD_16A'
                : newlyTrippedPortIndex !== null
                  ? `OVERCURRENT_P${newlyTrippedPortIndex + 1}`
                  : curr.telemetry.lastTrip),
          uptime: event.uptime ?? curr.telemetry.uptime,
          online: true,
          ports: nextPorts,
          amps: nextAmps,
          watts: nextWatts,
          totalA: computedTotals.totalA,
          totalW: computedTotals.totalW,
          totalKwh: computedTotals.totalKwh,
          maxTotalA: computedTotals.maxTotalA,
          totalOverload: isTotalOverloadNow,
          voltage: nextVoltage,
          overcurrentCut: anyPortTripped || isTotalOverloadNow,
          alert: resolvedAlert,
          updatedAt: event.timestamp,
        };

        const prevThermalCut = curr.thermalCut;
        const nextDeviceInfo: DeviceInfo = {
          ...curr.deviceInfo,
          networkName:
            event.networkName && event.networkName.trim().length > 0
              ? event.networkName.trim()
              : curr.deviceInfo.networkName,
          ipAddress:
            event.ipAddress && event.ipAddress.trim().length > 0
              ? event.ipAddress.trim()
              : curr.deviceInfo.ipAddress,
          firmwareVersion:
            event.firmwareVersion && event.firmwareVersion.trim().length > 0
              ? event.firmwareVersion.trim()
              : curr.deviceInfo.firmwareVersion,
          signalStrength:
            event.signalStrength ?? curr.deviceInfo.signalStrength,
        };

        const mqttConnected = deviceRepository.isMqttConnected();
        const espOnline = deviceRepository.isEspOnline();
        const recoveredOnline = mqttConnected && (espOnline || event.online !== false);
        const hwOfflineReason = recoveredOnline
          ? null
          : deviceRepository.getHardwareOfflineReason();
        const errCode = curr.lastPresentedError?.diagnostic?.code;
        const isStaleOfflineNotice =
          recoveredOnline &&
          curr.notice?.tone === 'error' &&
          (errCode === 'ESP32_OFFLINE' ||
            errCode === 'OFFLINE' ||
            errCode === 'MQTT_DISCONNECTED' ||
            (curr.lastPresentedError?.subsystem === 'MQTT' &&
              ((curr.notice?.message ?? '').includes(
                translate('common:errors.stripCurrentlyOffline', undefined, 'ar')
              ) ||
                (curr.notice?.message ?? '').toLowerCase().includes('offline'))));

        const nowSeenMs = Date.now();
        set({
          mqttConnected,
          espOnline: recoveredOnline ? true : espOnline,
          isHardwareOnline: recoveredOnline ? true : espOnline,
          lastSeenTimestamp: nowSeenMs,
          lastEspHeartbeatMs:
            deviceRepository.getLastEspHeartbeatMs() ?? nowSeenMs,
          hardwareOfflineReason: hwOfflineReason,
          connectivity: recoveredOnline ? 'online' : curr.connectivity,
          connectionLifecycle: recoveredOnline
            ? 'connected'
            : curr.connectionLifecycle,
          connectionDetail: recoveredOnline ? null : curr.connectionDetail,
          lastPresentedError: recoveredOnline ? null : curr.lastPresentedError,
          notice: isStaleOfflineNotice ? null : curr.notice,
          lastSyncedAt: event.timestamp,
          hasLiveHardwareTruth:
            curr.hasLiveHardwareTruth || hasAuthoritativeOutletReport,
          hasStructuredPortsTelemetry: structuredPortsActive,
          hardwareSyncedAt: hasAuthoritativeOutletReport
            ? event.timestamp
            : curr.hardwareSyncedAt,
          pendingOutletIds: releasedPendingIds,
          masterCommandStatus:
            releasedPendingIds.length === 0 &&
            curr.masterCommandStatus === 'pending'
              ? 'idle'
              : curr.masterCommandStatus,
          deviceInfo: nextDeviceInfo,
          outlets: updatedOutlets,
          telemetry: nextTelemetry,
          ports: nextPorts,
          portLimits: nextPortLimits,
          sensorsReady: nextSensorsReady,
          sensorFault: nextSensorFault,
          thermalCut: nextThermalCut,
          currentAmps: nextTelemetry.amps,
          powerWatts: nextTelemetry.watts,
          totalCurrentAmps: nextSensorsReady ? computedTotals.totalA : null,
          totalAmps: computedTotals.totalA,
          totalWatts: computedTotals.totalW,
          totalKwh: computedTotals.totalKwh,
          maxTotalAmps: computedTotals.maxTotalA,
          totalOverload: isTotalOverloadNow,
          temperature: nextTelemetry.temp,
          temperatureC: nextTelemetry.temp,
          voltage: nextTelemetry.voltage,
          overcurrentCut: anyPortTripped || isTotalOverloadNow,
          safetyAlert: resolvedAlert,
        });
        const didOutletOrProtectionStateChange =
          changedOutlet !== undefined ||
          !curr.hasLiveHardwareTruth ||
          isOverTempNow !== prevThermalCut ||
          isTotalOverloadNow !== prevTotalOverload ||
          newlyTrippedPortIndex !== null;
        if (hasAuthoritativeOutletReport && didOutletOrProtectionStateChange) {
          flushDevicePersistenceIfLive(get());
        }

        if (isOverTempNow) {
          startThermalCooldownCountdown(
            Math.max(3, event.thermalCooldownSec ?? 3)
          );
          if (!prevThermalCut) {
            const thermalTitle = translate(
              'dashboard:liveTelemetry.thermalEmergencyTitle'
            );
            const thermalMsg = getThermalCutoutWarning();
            pushPresentedError({
              subsystem: 'Protection',
              userTitle: thermalTitle,
              userMessage: thermalMsg,
              rawError: `Over-temperature cutout triggered at ${nextTemp ?? 65}°C`,
              code: 'THERMAL_CUT_65C',
              topic: event.topic,
              payload: event.rawPayload,
              lastTrip: nextTelemetry.lastTrip,
              timestamp: event.timestamp,
            });
            useActivityStore.getState().recordEvent({
              source: 'hardware',
              type: 'protection_trip',
              outcome: 'failure',
              title: thermalTitle,
              description: thermalMsg,
              timestamp: event.timestamp,
            });
          }
        } else if (isTotalOverloadNow && !prevTotalOverload) {
          const overloadTitle = translate(
            'dashboard:totalCurrent.overloadBannerTitle',
            { maxAmps: computedTotals.maxTotalA.toFixed(0) }
          );
          const safeTitle =
            overloadTitle &&
            !overloadTitle.includes('totalCurrent.overloadBannerTitle')
              ? overloadTitle
              : 'Master Strip Trip — Total Current > 14A';
          pushPresentedError({
            subsystem: 'Protection',
            userTitle: safeTitle,
            userMessage: totalOverloadMsg,
            rawError: `Total strip current overload (${computedTotals.totalA}A > ${computedTotals.maxTotalA}A)`,
            code: 'OVERLOAD_16A',
            topic: event.topic,
            payload: event.rawPayload,
            lastTrip: nextTelemetry.lastTrip,
            timestamp: event.timestamp,
          });
          useActivityStore.getState().recordEvent({
            source: 'hardware',
            type: 'protection_trip',
            outcome: 'failure',
            title: safeTitle,
            description: totalOverloadMsg,
            timestamp: event.timestamp,
          });
        } else if (newlyTrippedPortIndex !== null) {
          const tripChannel = (newlyTrippedPortIndex + 1) as 1 | 2 | 3 | 4;
          const tripTitle = translate(
            'dashboard:liveTelemetry.portTripCutoutTitle',
            { number: tripChannel }
          );
          const tripMsg = formatOvercurrentTripWarning(newlyTrippedPortLimit);
          pushPresentedError({
            subsystem: 'Protection',
            userTitle: tripTitle,
            userMessage: tripMsg,
            rawError: `Port ${newlyTrippedPortIndex} overcurrent trip (${newlyTrippedPortAmps ?? newlyTrippedPortLimit}A > ${newlyTrippedPortLimit}A)`,
            code: `OVERCURRENT_PORT_${newlyTrippedPortIndex}`,
            topic: event.topic,
            payload: event.rawPayload,
            lastTrip: nextTelemetry.lastTrip,
            timestamp: event.timestamp,
          });
          useActivityStore.getState().recordEvent({
            source: 'hardware',
            type: 'protection_trip',
            outcome: 'failure',
            title: tripTitle,
            description: tripMsg,
            outletId: `outlet-${tripChannel}`,
            channelNumber: tripChannel,
            timestamp: event.timestamp,
          });
        }

        if (changedOutlet && changedNewState !== undefined) {
          const isPhysical = event.origin === 'physical_button';
          const displayName = getOutletDisplayName(changedOutlet);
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
            ? mapProtocolToTransportMode(activeCfg.protocol)
            : curr.deviceInfo.transportMode;

          const wasAutoFallback = curr.autoFallbackActive || curr.isDemoMode;
          const wasNotConnected =
            curr.connectionLifecycle !== 'connected' ||
            curr.connectivity !== 'online' ||
            wasAutoFallback;
          const mqttConnected = deviceRepository.isMqttConnected();
          const espOnline = deviceRepository.isEspOnline();
          const liveRepoStates = deviceRepository.getLastKnownChannelStates();
          setDeviceTransport('hardware');
          set((state) => {
            const nextOutlets = wasAutoFallback
              ? restoreRealHardwareOutlets(
                  state.outlets,
                  state.savedHardwareOutletsBackup,
                  liveRepoStates
                )
              : state.outlets;
            return {
              isDemoMode: false,
              transportEnvironment: 'hardware',
              autoFallbackActive: false,
              isProbingHardware: false,
              connectionLifecycle: 'connected',
              connectionDetail: null,
              mqttConnected,
              espOnline,
              isHardwareOnline: mqttConnected && espOnline,
              lastSeenTimestamp:
                mqttConnected && espOnline
                  ? (deviceRepository.getLastEspHeartbeatMs() ??
                    state.lastSeenTimestamp ??
                    Date.now())
                  : state.lastSeenTimestamp,
              hasStructuredPortsTelemetry:
                deviceConnectionService.hasReceivedStructuredPortsTelemetry(),
              lastEspHeartbeatMs: deviceRepository.getLastEspHeartbeatMs(),
              connectivity: mqttConnected && espOnline ? 'online' : 'syncing',
              pairedDeviceId: activeCfg?.deviceId || state.pairedDeviceId,
              connectionMode: activeCfg?.protocol || state.connectionMode,
              outlets: nextOutlets,
              savedHardwareOutletsBackup: wasAutoFallback
                ? null
                : state.savedHardwareOutletsBackup,
              deviceInfo: {
                ...state.deviceInfo,
                id: activeCfg?.deviceId || state.deviceInfo.id,
                transportMode: nextTransportMode,
                signalStrength:
                  mqttConnected && espOnline ? 'Excellent' : 'Offline',
              },
            };
          });
          if (wasAutoFallback) {
            savedLiveSnapshotBeforeDemo = null;
          }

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
          }
          if (wasNotConnected) {
            void get().syncDevice({ silent: true });
          }
          get().startHardwareHeartbeatMonitor();
          return;
        }

        if (curr.transportEnvironment !== 'hardware') {
          set({
            connectionLifecycle: lifecycle,
            connectionDetail: detail ?? null,
          });
          return;
        }

        const mqttConnected = deviceRepository.isMqttConnected();
        const espOnline = deviceRepository.isEspOnline();
        const isManualOrAuthStopped =
          deviceConnectionService.isManualDisconnect() ||
          deviceConnectionService.isAuthRejected();
        const hasFreshHeartbeat =
          curr.lastSeenTimestamp !== null &&
          Date.now() - curr.lastSeenTimestamp <= HARDWARE_HEARTBEAT_TIMEOUT_MS;
        const isTransientSocketReconnect =
          !mqttConnected &&
          !isManualOrAuthStopped &&
          !deviceRepository.getHardwareOfflineReason() &&
          hasFreshHeartbeat &&
          (lifecycle === 'reconnecting' ||
            lifecycle === 'connecting' ||
            (lifecycle === 'disconnected' &&
              Boolean(
                deviceRepository.getActiveConnectionConfig()?.autoReconnect
              )));

        const nextConnectivity: ConnectivityState =
          lifecycle === 'connected' && mqttConnected && espOnline
            ? 'online'
            : isTransientSocketReconnect
              ? curr.connectivity === 'online'
                ? 'online'
                : 'syncing'
              : lifecycle === 'connecting' ||
                  lifecycle === 'reconnecting' ||
                  (lifecycle === 'connected' && !espOnline)
                ? 'syncing'
                : 'offline';

        const prevConnectivity = curr.connectivity;
        const hwOfflineReason =
          lifecycle === 'connected' && espOnline
            ? null
            : isTransientSocketReconnect
              ? null
              : deviceRepository.getHardwareOfflineReason() ?? detail ?? null;
        const resolvedConnectivity: ConnectivityState =
          !isTransientSocketReconnect &&
          (lifecycle === 'disconnected' ||
            lifecycle === 'error' ||
            lifecycle === 'unconfigured')
            ? 'offline'
            : nextConnectivity;
        const shouldResetOfflineTelemetry =
          !isTransientSocketReconnect &&
          (resolvedConnectivity === 'offline' ||
            lifecycle === 'disconnected' ||
            lifecycle === 'error' ||
            lifecycle === 'unconfigured');
        const nextHardwareOnline =
          lifecycle === 'connected' && mqttConnected && espOnline
            ? true
            : isTransientSocketReconnect
              ? curr.isHardwareOnline
              : false;
        set((state) => ({
          connectionLifecycle: lifecycle,
          connectionDetail:
            (lifecycle === 'connected' && espOnline) ||
            isTransientSocketReconnect
              ? null
              : detail ?? hwOfflineReason ?? null,
          hardwareOfflineReason:
            (lifecycle === 'connected' && espOnline) ||
            isTransientSocketReconnect
              ? null
              : hwOfflineReason,
          lastPresentedError:
            lifecycle === 'connected' && espOnline
              ? null
              : state.lastPresentedError,
          mqttConnected,
          espOnline: isTransientSocketReconnect ? state.espOnline : espOnline,
          isHardwareOnline: nextHardwareOnline,
          lastSeenTimestamp: shouldResetOfflineTelemetry
            ? null
            : state.lastSeenTimestamp,
          lastEspHeartbeatMs: deviceRepository.getLastEspHeartbeatMs(),
          connectivity: resolvedConnectivity,
          ...(shouldResetOfflineTelemetry
            ? buildOfflineTelemetryResetPatch(state)
            : {}),
          deviceInfo: {
            ...state.deviceInfo,
            signalStrength:
              (lifecycle === 'connected' && espOnline) ||
              (isTransientSocketReconnect && state.isHardwareOnline)
                ? 'Excellent'
                : 'Offline',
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
        autoFallbackEnabled: false,
        autoFallbackActive: false,
        developerModeEnabled: Boolean(
          usePreferencesStore.getState().developerMode
        ),
        isProbingHardware: false,
        connectionLifecycle: 'connecting',
        connectionDetail: null,
        pairedDeviceId: null,
        smartnestOutletDeviceIds: { ...SMARTNEST_DEFAULT_OUTLET_IDS },
        connectionMode: 'smartnest',
        mqttConnected: false,
        espOnline: false,
        isHardwareOnline: false,
        lastSeenTimestamp: null,
        lastEspHeartbeatMs: null,
        hardwareOfflineReason: null,
        telemetry: {
          ...INITIAL_TELEMETRY,
          ports: createInitialPortsTelemetry(DEFAULT_PORT_LIMITS),
        },
        ports: createInitialPortsTelemetry(DEFAULT_PORT_LIMITS),
        portLimits: [...DEFAULT_PORT_LIMITS],
        sensorsReady: false,
        sensorFault: false,
        thermalCut: false,
        thermalCooldownSec: 0,
        currentAmps: null,
        powerWatts: null,
        totalCurrentAmps: null,
        totalAmps: 0,
        totalWatts: 0,
        totalKwh: 0,
        maxTotalAmps: MAX_TOTAL_STRIP_AMPS,
        totalOverload: false,
        temperature: null,
        temperatureC: null,
        voltage: null,
        overcurrentCut: false,
        safetyAlert: 'OK',
        lastPresentedError: null,
        hasLiveHardwareTruth: false,
        hasStructuredPortsTelemetry: false,
        hardwareSyncedAt: null,
        savedHardwareOutletsBackup: null,

        masterCommandStatus: 'idle',
        masterError: null,
        pendingOutletIds: [],
        isSyncing: false,

        simulation: DEFAULT_SIMULATION_CONFIG,
        notice: null,

        showNotice: pushNotice,
        presentErrorNotice: pushPresentedError,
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

        setDeveloperModeEnabled: (enabled) => {
          const nextEnabled = Boolean(enabled);
          set({ developerModeEnabled: nextEnabled });
          if (usePreferencesStore.getState().developerMode !== nextEnabled) {
            usePreferencesStore.getState().setDeveloperMode(nextEnabled);
          }
          if (!nextEnabled) {
            void get().exitDeveloperSimulationMode();
          }
        },

        setManualDemoOverride: (locked) => {
          if (locked) {
            const curr = get();
            const backup = captureHardwareBackup(curr);
            setDeviceTransport('mock');
            deviceRepository.disconnectHardware(
              translate('common:notices.demoModeActiveTitle')
            );
            const simOffline = curr.simulation.offlineMode;
            set((state) => ({
              isDemoMode: true,
              transportEnvironment: 'mock',
              manualDemoOverride: true,
              autoFallbackActive: false,
              isProbingHardware: false,
              savedHardwareOutletsBackup: backup,
              hasLiveHardwareTruth: false,
              hardwareSyncedAt: null,
              connectivity: simOffline ? 'offline' : 'online',
              connectionDetail: null,
              deviceInfo: {
                ...state.deviceInfo,
                transportMode: 'local-mock',
                signalStrength: simOffline ? 'Offline' : 'Excellent',
              },
            }));
            void flushPersistentStorage('smartpower-device-v1');
          } else {
            const liveRepoStates = deviceRepository.getLastKnownChannelStates();
            set((state) => ({
              manualDemoOverride: false,
              outlets: restoreRealHardwareOutlets(
                state.outlets,
                state.savedHardwareOutletsBackup,
                liveRepoStates
              ),
              savedHardwareOutletsBackup: null,
            }));
            savedLiveSnapshotBeforeDemo = null;
            void get().initializeConnection();
          }
        },

        initializeConnection: async (options) => {
          if (bootProbeInFlight) return;
          const curr = get();
          const devModeEnabled = Boolean(
            usePreferencesStore.getState().developerMode
          );

          if (
            (curr.manualDemoOverride ||
              curr.isDemoMode ||
              curr.transportEnvironment === 'mock') &&
            devModeEnabled
          ) {
            setDeviceTransport('mock');
            deviceRepository.disconnectHardware(
              translate('common:notices.demoModeActiveTitle')
            );
            const simOffline = curr.simulation.offlineMode;
            set((state) => ({
              isDemoMode: true,
              transportEnvironment: 'mock',
              autoFallbackActive: curr.manualDemoOverride
                ? false
                : curr.autoFallbackActive,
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

          if (!devModeEnabled && (curr.manualDemoOverride || curr.isDemoMode)) {
            const liveRepoStates = deviceRepository.getLastKnownChannelStates();
            setDeviceTransport('hardware');
            set((state) => ({
              isDemoMode: false,
              transportEnvironment: 'hardware',
              manualDemoOverride: false,
              autoFallbackEnabled: false,
              autoFallbackActive: false,
              outlets: restoreRealHardwareOutlets(
                state.outlets,
                state.savedHardwareOutletsBackup,
                liveRepoStates
              ),
              savedHardwareOutletsBackup: null,
            }));
            savedLiveSnapshotBeforeDemo = null;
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
            let storedConfig = await credentialStorage.getConnectionConfig();
            let creds = await credentialStorage.getCredentials();

            if (storedConfig.protocol === 'smartnest') {
              const allowInitialDefaults =
                Boolean(options?.applySmartnestHardwareDefaults) &&
                !credentialStorage.wasCredentialsExplicitlyCleared();
              if (allowInitialDefaults) {
                creds = resolveSmartnestCredentialsWithDefaults(creds, {
                  allowFallbackDefaults: true,
                });
              }
              if (
                !hasConfiguredSmartnestOutlets(
                  storedConfig.smartnestOutletDeviceIds
                )
              ) {
                const dynamicSlots = resolveDynamicSmartnestOutletMap({
                  persistedStorage: storedConfig.smartnestOutletDeviceIds,
                  runtimeState: get().smartnestOutletDeviceIds,
                  allowInitialDefaultFallback: allowInitialDefaults,
                });
                const resolvedPrimary =
                  getPrimarySmartnestDeviceId(dynamicSlots) ?? '';
                if (resolvedPrimary) {
                  storedConfig = {
                    ...storedConfig,
                    deviceId: resolvedPrimary,
                    topicPrefix: `smartpower/${resolvedPrimary || 'sp-strip-s4-01'}`,
                    endpointUrl:
                      storedConfig.endpointUrl.trim() ||
                      SMARTNEST_DEFAULT_ENDPOINT,
                    smartnestOutletDeviceIds: dynamicSlots,
                  };
                  set((state) => ({
                    pairedDeviceId: resolvedPrimary || state.pairedDeviceId,
                    smartnestOutletDeviceIds: dynamicSlots,
                    connectionMode: 'smartnest',
                    deviceInfo: {
                      ...state.deviceInfo,
                      id: resolvedPrimary || state.deviceInfo.id,
                    },
                  }));
                }
              }
            }

            const bootConfig = resolveBootHardwareConfig(
              storedConfig,
              options?.platformOS ?? Platform.OS,
              creds,
              {
                allowLocalBridgeProbe: Boolean(options?.allowLocalBridgeProbe),
              }
            );
            if (options?.probeTimeoutMs !== undefined) {
              bootConfig.connectTimeoutMs = options.probeTimeoutMs;
            }
            if (options?.reconnectBaseDelayMs !== undefined) {
              bootConfig.reconnectBaseDelayMs = options.reconnectBaseDelayMs;
            }

            // Never attempt a network socket when no paired hardware or valid endpoint exists
            if (!bootConfig.endpointUrl.trim()) {
              deviceRepository.disconnectHardware(
                translate('common:errors.hwUnconfigured')
              );
              const latestUnpaired = get();
              const canFallbackUnpaired =
                latestUnpaired.autoFallbackEnabled &&
                Boolean(usePreferencesStore.getState().developerMode);

              if (canFallbackUnpaired) {
                const backup = captureHardwareBackup(latestUnpaired);
                setDeviceTransport('mock');
                const simOffline = latestUnpaired.simulation.offlineMode;
                set((state) => ({
                  isDemoMode: true,
                  transportEnvironment: 'mock',
                  autoFallbackActive: true,
                  isProbingHardware: false,
                  savedHardwareOutletsBackup: backup,
                  hasLiveHardwareTruth: false,
                  hardwareSyncedAt: null,
                  connectionLifecycle: 'unconfigured',
                  connectionDetail: null,
                  connectivity: simOffline ? 'offline' : 'online',
                  deviceInfo: {
                    ...state.deviceInfo,
                    transportMode: 'local-mock',
                    signalStrength: simOffline ? 'Offline' : 'Excellent',
                  },
                }));
              } else {
                setDeviceTransport('hardware');
                set((state) => ({
                  ...buildOfflineTelemetryResetPatch(state),
                  isDemoMode: false,
                  transportEnvironment: 'hardware',
                  autoFallbackActive: false,
                  isProbingHardware: false,
                  connectivity: 'offline',
                  connectionLifecycle: 'unconfigured',
                  connectionDetail: translate('common:errors.hwUnconfigured'),
                  deviceInfo: {
                    ...state.deviceInfo,
                    transportMode: 'production-unconfigured',
                    signalStrength: 'Offline',
                  },
                }));
              }
              return;
            }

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
                transportMode: mapProtocolToTransportMode(bootConfig.protocol),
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

            const canFallbackToDemo =
              latest.autoFallbackEnabled &&
              Boolean(usePreferencesStore.getState().developerMode);

            if (canFallbackToDemo) {
              const backup = captureHardwareBackup(latest);
              setDeviceTransport('mock');
              deviceRepository.disconnectHardware(
                translate('common:notices.demoModeActiveTitle')
              );
              const simOffline = latest.simulation.offlineMode;
              set((state) => ({
                isDemoMode: true,
                transportEnvironment: 'mock',
                autoFallbackActive: true,
                isProbingHardware: false,
                savedHardwareOutletsBackup: backup,
                hasLiveHardwareTruth: false,
                hardwareSyncedAt: null,
                connectivity: simOffline ? 'offline' : 'online',
                deviceInfo: {
                  ...state.deviceInfo,
                  transportMode: 'local-mock',
                  signalStrength: simOffline ? 'Offline' : 'Excellent',
                },
              }));
            } else {
              set((state) => ({
                ...buildOfflineTelemetryResetPatch(state),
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
          } catch {
            const latest = get();
            const canFallbackToDemo =
              latest.autoFallbackEnabled &&
              Boolean(usePreferencesStore.getState().developerMode);

            if (canFallbackToDemo) {
              const backup = captureHardwareBackup(latest);
              setDeviceTransport('mock');
              deviceRepository.disconnectHardware(
                translate('common:notices.demoModeActiveTitle')
              );
              const simOffline = latest.simulation.offlineMode;
              set((state) => ({
                isDemoMode: true,
                transportEnvironment: 'mock',
                autoFallbackActive: true,
                isProbingHardware: false,
                savedHardwareOutletsBackup: backup,
                hasLiveHardwareTruth: false,
                hardwareSyncedAt: null,
                connectivity: simOffline ? 'offline' : 'online',
                deviceInfo: {
                  ...state.deviceInfo,
                  transportMode: 'local-mock',
                  signalStrength: simOffline ? 'Offline' : 'Excellent',
                },
              }));
            } else {
              set((state) => ({
                ...buildOfflineTelemetryResetPatch(state),
                isProbingHardware: false,
                connectivity: 'offline',
                connectionLifecycle: 'error',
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
          if (env === 'mock') {
            const curr = get();
            const backup = captureHardwareBackup(curr);
            setDeviceTransport('mock');
            deviceRepository.disconnectHardware(
              translate('common:notices.demoModeActiveTitle')
            );
            const simOffline = curr.simulation.offlineMode;
            set((state) => ({
              isDemoMode: true,
              transportEnvironment: 'mock',
              manualDemoOverride: true,
              autoFallbackActive: false,
              isProbingHardware: false,
              savedHardwareOutletsBackup: backup,
              hasLiveHardwareTruth: false,
              hardwareSyncedAt: null,
              connectivity: simOffline ? 'offline' : 'online',
              connectionDetail: null,
              deviceInfo: {
                ...state.deviceInfo,
                transportMode: 'local-mock',
                signalStrength: simOffline ? 'Offline' : 'Excellent',
              },
            }));
            void flushPersistentStorage('smartpower-device-v1');
            return;
          }

          setDeviceTransport(env);

          // If already connected to live hardware, preserve active session without resetting status
          if (
            get().transportEnvironment === 'hardware' &&
            !get().isDemoMode &&
            deviceRepository.getConnectionLifecycle() === 'connected'
          ) {
            set((state) => ({
              isDemoMode: false,
              transportEnvironment: 'hardware',
              manualDemoOverride: false,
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
            return;
          }

          // Hardware mode selected explicitly — clear manual Demo lock
          const hasEndpoint = await credentialStorage.hasConfiguredEndpoint();
          const cfg = await credentialStorage.getConnectionConfig();
          const liveRepoStates = deviceRepository.getLastKnownChannelStates();
          set((state) => ({
            isDemoMode: false,
            transportEnvironment: 'hardware',
            manualDemoOverride: false,
            autoFallbackActive: false,
            isProbingHardware: false,
            outlets:
              state.isDemoMode || state.transportEnvironment === 'mock'
                ? restoreRealHardwareOutlets(
                    state.outlets,
                    state.savedHardwareOutletsBackup,
                    liveRepoStates
                  )
                : state.outlets,
            savedHardwareOutletsBackup: null,
            hasLiveHardwareTruth: Object.keys(liveRepoStates).length > 0,
            ...(hasEndpoint ? {} : buildOfflineTelemetryResetPatch(state)),
            connectivity: hasEndpoint ? 'syncing' : 'offline',
            connectionLifecycle: hasEndpoint ? 'connecting' : 'unconfigured',
            connectionDetail: hasEndpoint
              ? translate('common:status.connecting')
              : translate('common:errors.hwUnconfigured'),
            deviceInfo: {
              ...state.deviceInfo,
              transportMode: !hasEndpoint
                ? 'production-unconfigured'
                : mapProtocolToTransportMode(cfg.protocol),
              signalStrength: 'Offline',
            },
          }));
          savedLiveSnapshotBeforeDemo = null;
          void flushPersistentStorage('smartpower-device-v1');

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
          const liveRepoStates = deviceRepository.getLastKnownChannelStates();
          const isSmartnest = config.protocol === 'smartnest';
          const normalizedMap = normalizeSmartnestOutletMap(
            config.smartnestOutletDeviceIds
          );
          const effectiveSmartnestMap: SmartnestOutletMap =
            isSmartnest &&
            config.smartnestOutletDeviceIds === undefined &&
            !Object.values(normalizedMap).some((id) => id.length > 0) &&
            config.deviceId?.trim() &&
            !isElectroNovaStripSerial(config.deviceId)
              ? { ...normalizedMap, '1': config.deviceId.trim() }
              : normalizedMap;
          const dynamicPrimary = isSmartnest
            ? getPrimarySmartnestDeviceId(effectiveSmartnestMap)
            : null;
          const resolvedConfig: HardwareConnectionConfig = isSmartnest
            ? {
                ...config,
                deviceId: dynamicPrimary ?? '',
                topicPrefix: `smartpower/${dynamicPrimary || 'sp-strip-s4-01'}`,
                smartnestOutletDeviceIds: effectiveSmartnestMap,
              }
            : config;
          const resolvedPairedId = isSmartnest
            ? dynamicPrimary
            : config.deviceId || get().pairedDeviceId;

          setDeviceTransport('hardware');
          set((state) => {
            const baseOutlets =
              state.isDemoMode || state.transportEnvironment === 'mock'
                ? restoreRealHardwareOutlets(
                    state.outlets,
                    state.savedHardwareOutletsBackup,
                    liveRepoStates
                  )
                : state.outlets;
            const cleanedOutlets =
              isSmartnest && !dynamicPrimary
                ? baseOutlets.map((o) => ({
                    ...o,
                    isOn: false,
                    commandStatus: 'idle' as CommandStatus,
                    lastError: null,
                  }))
                : baseOutlets;
            return {
              isDemoMode: false,
              transportEnvironment: 'hardware',
              manualDemoOverride: false,
              autoFallbackActive: false,
              isProbingHardware: false,
              outlets: cleanedOutlets,
              savedHardwareOutletsBackup: null,
              connectivity: 'syncing',
              connectionLifecycle: 'connecting',
              connectionDetail: translate('common:status.connecting'),
              pairedDeviceId: resolvedPairedId,
              smartnestOutletDeviceIds: isSmartnest
                ? effectiveSmartnestMap
                : state.smartnestOutletDeviceIds,
              connectionMode: resolvedConfig.protocol,
              deviceInfo: {
                ...state.deviceInfo,
                id: resolvedPairedId || DEFAULT_DEVICE_INFO.id,
                transportMode: mapProtocolToTransportMode(
                  resolvedConfig.protocol
                ),
              },
            };
          });

          const result = await deviceRepository.connectWithConfig(
            resolvedConfig,
            credentials,
            rememberCredentials
          );

          if (result.ok) {
            const mqttConnected = deviceRepository.isMqttConnected();
            const espOnline = deviceRepository.isEspOnline();
            set((state) => ({
              isDemoMode: false,
              transportEnvironment: 'hardware',
              manualDemoOverride: false,
              autoFallbackActive: false,
              mqttConnected,
              espOnline,
              isHardwareOnline: mqttConnected && espOnline,
              lastSeenTimestamp:
                mqttConnected && espOnline
                  ? (deviceRepository.getLastEspHeartbeatMs() ??
                    state.lastSeenTimestamp ??
                    Date.now())
                  : state.lastSeenTimestamp,
              hasStructuredPortsTelemetry:
                deviceConnectionService.hasReceivedStructuredPortsTelemetry(),
              lastEspHeartbeatMs: deviceRepository.getLastEspHeartbeatMs(),
              connectivity: mqttConnected && espOnline ? 'online' : 'syncing',
              connectionLifecycle: 'connected',
              connectionDetail: null,
              pairedDeviceId: resolvedPairedId,
              smartnestOutletDeviceIds: isSmartnest
                ? effectiveSmartnestMap
                : state.smartnestOutletDeviceIds,
              connectionMode: resolvedConfig.protocol,
              deviceInfo: {
                ...state.deviceInfo,
                id: resolvedPairedId || DEFAULT_DEVICE_INFO.id,
                signalStrength: espOnline ? 'Excellent' : 'Offline',
              },
            }));
            pushNotice(
              'success',
              translate('common:notices.hwConnectedTitle'),
              translate('common:notices.hwConnectedMsg', {
                deviceId: resolvedPairedId || resolvedConfig.deviceId,
              })
            );
            void get().syncDevice({ silent: true });
          } else {
            const lastAttempt = deviceConnectionService.getLastConnectAttempt();
            const attemptSummary = formatMqttConnectAttemptSummary(lastAttempt);
            const presented = pushPresentedError({
              subsystem: 'MQTT',
              userTitle: translate('common:notices.hwConnectFailedTitle'),
              userMessage:
                result.errorMessage ?? translate('common:errors.hwDisconnected'),
              rawError: attemptSummary
                ? `${result.errorMessage ?? 'MQTT_CONNECT_FAILED'} | ${attemptSummary}`
                : result.errorMessage,
              code: lastAttempt?.returnCode ?? result.errorCode,
              payload: attemptSummary || undefined,
            });
            set((state) => ({
              mqttConnected: false,
              espOnline: false,
              connectivity: 'offline',
              connectionLifecycle:
                result.errorCode === 'UNCONFIGURED' ? 'unconfigured' : 'error',
              connectionDetail: presented.userMessage,
              deviceInfo: {
                ...state.deviceInfo,
                signalStrength: 'Offline',
              },
            }));
          }

          return result;
        },

        pairSmartnestDevice: async ({
          deviceId,
          name,
          firmwareVersion,
          endpointUrl,
          smartnestOutletDeviceIds,
        }) => {
          const cleanId = deviceId.trim();
          const existingConfig = await credentialStorage.getConnectionConfig();
          const rawStoredCreds = await credentialStorage.getCredentials();
          const allowFallbackDefaults =
            !credentialStorage.wasCredentialsExplicitlyCleared();
          const storedCreds = resolveSmartnestCredentialsWithDefaults(
            rawStoredCreds,
            {
              allowFallbackDefaults,
            }
          );
          const dynamicOutletMap = resolveDynamicSmartnestOutletMap({
            userInput: smartnestOutletDeviceIds,
            persistedStorage: existingConfig.smartnestOutletDeviceIds,
            runtimeState: get().smartnestOutletDeviceIds,
            allowInitialDefaultFallback: allowFallbackDefaults,
          });
          const smartnestConfig = buildSmartnestConnectionConfig({
            deviceId: cleanId,
            smartnestOutletDeviceIds: dynamicOutletMap,
            endpointUrlOverride:
              endpointUrl?.trim() ||
              (existingConfig.protocol === 'smartnest'
                ? existingConfig.endpointUrl.trim()
                : ''),
            useDefaultOutletIdsWhenEmpty: allowFallbackDefaults,
          });
          const dynamicPrimary = getPrimarySmartnestDeviceId(
            smartnestConfig.smartnestOutletDeviceIds
          );

          set((state) => ({
            pairedDeviceId: dynamicPrimary,
            smartnestOutletDeviceIds: normalizeSmartnestOutletMap(
              smartnestConfig.smartnestOutletDeviceIds
            ),
            connectionMode: 'smartnest',
            deviceInfo: {
              ...state.deviceInfo,
              id: dynamicPrimary || DEFAULT_DEVICE_INFO.id,
              name: name?.trim() || state.deviceInfo.name,
              firmwareVersion:
                firmwareVersion?.trim() || state.deviceInfo.firmwareVersion,
              transportMode: 'hardware-smartnest',
            },
          }));

          await credentialStorage.saveConnectionConfig(smartnestConfig);
          const hasStoredSecret = Boolean(
            storedCreds.username?.trim() && storedCreds.passwordOrToken?.trim()
          );
          return get().connectHardware(
            smartnestConfig,
            storedCreds,
            hasStoredSecret
          );
        },

        updateSmartnestSlotIds: async (
          outletMap,
          credentials,
          rememberCredentials
        ) => {
          const normalizedMap = normalizeSmartnestOutletMap(outletMap);
          const idsTuple = smartnestOutletMapToArray(normalizedMap);
          const nextPrimary = getPrimarySmartnestDeviceId(idsTuple);
          const existingConfig = await credentialStorage.getConnectionConfig();
          const storedCreds =
            credentials ?? (await credentialStorage.getCredentials());
          const hasStoredSecret =
            rememberCredentials ??
            Boolean(
              storedCreds.username?.trim() &&
                storedCreds.passwordOrToken?.trim()
            );

          // If currently connected over Smartnest MQTT, publish SET_DEVICES:<id0>,<id1>,<id2>,<id3>
          // to the active primaryDeviceId/directive/status BEFORE reconnecting so ESP32 updates its NVS.
          if (
            nextPrimary &&
            deviceRepository.isMqttConnected() &&
            deviceRepository.getActiveConnectionConfig()?.protocol === 'smartnest'
          ) {
            await deviceRepository
              .publishSmartnestSetDevices(idsTuple)
              .catch(() => {});
          }

          const nextConfig: HardwareConnectionConfig = {
            ...existingConfig,
            protocol: 'smartnest',
            endpointUrl:
              existingConfig.protocol === 'smartnest' &&
              existingConfig.endpointUrl.trim()
                ? existingConfig.endpointUrl.trim()
                : buildSmartnestConnectionConfig({
                    deviceId: nextPrimary ?? '',
                    smartnestOutletDeviceIds: normalizedMap,
                  }).endpointUrl,
            deviceId: nextPrimary ?? '',
            topicPrefix: `smartpower/${nextPrimary || 'sp-strip-s4-01'}`,
            smartnestOutletDeviceIds: normalizedMap,
          };

          set((state) => ({
            pairedDeviceId: nextPrimary,
            smartnestOutletDeviceIds: normalizedMap,
            connectionMode: 'smartnest',
            outlets: !nextPrimary
              ? state.outlets.map((o) => ({
                  ...o,
                  isOn: false,
                  commandStatus: 'idle' as CommandStatus,
                  lastError: null,
                }))
              : state.outlets,
            deviceInfo: {
              ...state.deviceInfo,
              id: nextPrimary || DEFAULT_DEVICE_INFO.id,
              transportMode: 'hardware-smartnest',
            },
          }));

          await credentialStorage.saveConnectionConfig(nextConfig);
          flushDevicePersistenceIfLive(get());

          if (!nextPrimary) {
            deviceRepository.disconnectHardware(
              translate('common:errors.smartnestOutletRequired')
            );
            set((state) => ({
              mqttConnected: false,
              espOnline: false,
              connectivity: 'offline',
              connectionLifecycle: 'unconfigured',
              connectionDetail: translate(
                'common:errors.smartnestOutletRequired'
              ),
              deviceInfo: {
                ...state.deviceInfo,
                id: DEFAULT_DEVICE_INFO.id,
                signalStrength: 'Offline',
              },
            }));
            return {
              ok: false,
              errorCode: 'UNCONFIGURED',
              errorMessage: translate('common:errors.smartnestOutletRequired'),
              timestamp: new Date().toISOString(),
            };
          }

          return get().connectHardware(nextConfig, storedCreds, hasStoredSecret);
        },

        relinkSmartnestAccount: async (result) => {
          // Unconditionally replace all 4 stored outlet Device IDs (including slot 4) with
          // the live Device IDs freshly fetched from the authenticated Smartnest account,
          // while ALWAYS preserving the dedicated 5th Smartnest app clientId.
          const freshOutletMap = normalizeSmartnestOutletMap(
            result.config.smartnestOutletDeviceIds
          );
          const nextPrimary = getPrimarySmartnestDeviceId(freshOutletMap);
          const dedicatedAppClientId = SMARTNEST_APP_DEFAULT_CLIENT_ID;
          const cleanUsername = result.username.trim();
          const cleanApiKey = result.apiKey.trim();

          // Tear down any previous MQTT session / cooldown so reconnect fires immediately
          deviceRepository.disconnectHardware('smartnest_relink');

          const nextConfig: HardwareConnectionConfig = {
            ...result.config,
            protocol: 'smartnest',
            endpointUrl:
              result.config.endpointUrl.trim() || SMARTNEST_DEFAULT_ENDPOINT,
            deviceId: nextPrimary ?? '',
            topicPrefix: `smartpower/${nextPrimary || 'sp-strip-s4-01'}`,
            smartnestOutletDeviceIds: freshOutletMap,
          };

          // Persist refreshed 4 outlet Device IDs FIRST, then persist credentials with dedicated 5th app clientId in SecureStore
          await credentialStorage.saveConnectionConfig(nextConfig);
          await credentialStorage.saveCredentials(
            {
              username: cleanUsername,
              passwordOrToken: cleanApiKey,
              clientId: dedicatedAppClientId,
            },
            { rememberOnDevice: true }
          );

          set((state) => ({
            pairedDeviceId: nextPrimary,
            smartnestOutletDeviceIds: freshOutletMap,
            connectionMode: 'smartnest',
            mqttConnected: false,
            espOnline: false,
            isHardwareOnline: false,
            outlets: !nextPrimary
              ? state.outlets.map((o) => ({
                  ...o,
                  isOn: false,
                  commandStatus: 'idle' as CommandStatus,
                  lastError: null,
                }))
              : state.outlets,
            deviceInfo: {
              ...state.deviceInfo,
              id: nextPrimary || DEFAULT_DEVICE_INFO.id,
              transportMode: 'hardware-smartnest',
            },
          }));
          flushDevicePersistenceIfLive(get());

          if (!nextPrimary) {
            set((state) => ({
              connectivity: 'offline',
              connectionLifecycle: 'unconfigured',
              connectionDetail: translate(
                'common:errors.smartnestOutletRequired'
              ),
              deviceInfo: {
                ...state.deviceInfo,
                id: DEFAULT_DEVICE_INFO.id,
                signalStrength: 'Offline',
              },
            }));
            return {
              ok: false,
              errorCode: 'UNCONFIGURED',
              errorMessage: translate('common:errors.smartnestOutletRequired'),
              timestamp: new Date().toISOString(),
            };
          }

          return get().connectHardware(
            nextConfig,
            {
              username: cleanUsername,
              passwordOrToken: cleanApiKey,
              clientId: dedicatedAppClientId,
            },
            true
          );
        },

        getVisibleLiveOutlets: () => {
          const state = get();
          return getVisibleOutletsForHome({
            outlets: state.outlets,
            isDemoMode: state.isDemoMode,
            transportEnvironment: state.transportEnvironment,
            connectionMode: state.connectionMode,
            smartnestOutletDeviceIds: state.smartnestOutletDeviceIds,
          });
        },

        pairElectronovaCloudDevice: async ({
          deviceId,
          name,
          firmwareVersion,
          endpointUrl,
        }) => {
          const cleanId = deviceId.trim();
          const cloudConfig = buildElectronovaCloudConnectionConfig(
            cleanId,
            endpointUrl
          );
          if (name?.trim() || firmwareVersion?.trim()) {
            set((state) => ({
              pairedDeviceId: cleanId,
              connectionMode: 'electronova_cloud',
              deviceInfo: {
                ...state.deviceInfo,
                id: cleanId,
                name: name?.trim() || state.deviceInfo.name,
                firmwareVersion:
                  firmwareVersion?.trim() || state.deviceInfo.firmwareVersion,
                transportMode: 'hardware-electronova-cloud',
              },
            }));
          }
          // Broker credentials come from app-level .env and are NEVER persisted to storage
          await credentialStorage.saveConnectionConfig({
            ...cloudConfig,
            endpointUrl: endpointUrl?.trim() || '',
          });
          return get().connectHardware(cloudConfig, undefined, false);
        },

        clearPairedDevice: async () => {
          deviceRepository.disconnectHardware(
            translate('common:notices.hwDisconnectedTitle')
          );
          const devModeEnabled = usePreferencesStore.getState().developerMode;
          if (devModeEnabled && get().manualDemoOverride) {
            setDeviceTransport('mock');
            set((state) => ({
              pairedDeviceId: null,
              connectionMode: 'demo',
              isDemoMode: true,
              transportEnvironment: 'mock',
              manualDemoOverride: true,
              autoFallbackActive: false,
              connectionLifecycle: 'unconfigured',
              connectionDetail: null,
              connectivity: 'online',
              telemetry: { ...INITIAL_TELEMETRY },
              sensorsReady: false,
              currentAmps: null,
              powerWatts: null,
              totalCurrentAmps: null,
              totalAmps: 0,
              totalWatts: 0,
              temperature: null,
              temperatureC: null,
              voltage: null,
              overcurrentCut: false,
              safetyAlert: 'OK',
              deviceInfo: {
                ...state.deviceInfo,
                transportMode: 'local-mock',
              },
            }));
            return;
          }

          setDeviceTransport('hardware');
          set((state) => ({
            pairedDeviceId: null,
            connectionMode: 'smartnest',
            isDemoMode: false,
            transportEnvironment: 'hardware',
            manualDemoOverride: false,
            autoFallbackActive: false,
            connectionLifecycle: 'unconfigured',
            connectionDetail: translate('common:errors.hwUnconfigured'),
            connectivity: 'offline',
            telemetry: { ...INITIAL_TELEMETRY },
            sensorsReady: false,
            currentAmps: null,
            powerWatts: null,
            totalCurrentAmps: null,
            totalAmps: 0,
            totalWatts: 0,
            totalKwh: 0,
            maxTotalAmps: MAX_TOTAL_STRIP_AMPS,
            totalOverload: false,
            temperature: null,
            temperatureC: null,
            voltage: null,
            overcurrentCut: false,
            safetyAlert: 'OK',
            deviceInfo: {
              ...state.deviceInfo,
              signalStrength: 'Offline',
              transportMode: 'production-unconfigured',
            },
          }));
        },

        disconnectHardware: () => {
          get().stopHardwareHeartbeatMonitor();
          deviceRepository.disconnectHardware(
            translate('common:notices.hwDisconnectedTitle')
          );
          set((state) => ({
            connectionLifecycle: 'disconnected',
            connectionDetail: translate('common:status.disconnected'),
            mqttConnected: false,
            espOnline: false,
            isHardwareOnline: false,
            lastSeenTimestamp: null,
            hasStructuredPortsTelemetry: false,
            ...(state.transportEnvironment === 'hardware'
              ? buildOfflineTelemetryResetPatch(state)
              : {}),
            connectivity:
              state.transportEnvironment === 'hardware'
                ? 'offline'
                : state.connectivity,
            deviceInfo:
              state.transportEnvironment === 'hardware'
                ? { ...state.deviceInfo, signalStrength: 'Offline' }
                : state.deviceInfo,
          }));
          pushNotice('info', translate('common:notices.hwDisconnectedTitle'));
        },

        recordHardwareHeartbeat: (timestampMs = Date.now()) => {
          const curr = get();
          if (curr.isDemoMode || curr.transportEnvironment !== 'hardware') {
            set({ lastSeenTimestamp: timestampMs });
            return;
          }
          const mqttConnected = deviceRepository.isMqttConnected();
          set((state) => ({
            lastSeenTimestamp: timestampMs,
            lastEspHeartbeatMs: timestampMs,
            mqttConnected: mqttConnected || state.mqttConnected,
            espOnline: true,
            isHardwareOnline: true,
            connectivity: 'online',
            connectionLifecycle: 'connected',
            connectionDetail: null,
            hardwareOfflineReason: null,
            telemetry: {
              ...state.telemetry,
              online: true,
            },
            deviceInfo: {
              ...state.deviceInfo,
              signalStrength: 'Excellent',
            },
          }));
        },

        evaluateHardwareHeartbeatTimeout: (options) => {
          const curr = get();
          if (curr.isDemoMode || curr.transportEnvironment !== 'hardware') {
            return curr.isHardwareOnline;
          }
          const isForeground =
            options?.isForeground !== undefined
              ? options.isForeground
              : !AppState.currentState || AppState.currentState === 'active';
          if (!isForeground) {
            return curr.isHardwareOnline;
          }

          const nowMs = options?.nowMs ?? Date.now();
          if (
            curr.lastSeenTimestamp !== null &&
            nowMs > curr.lastSeenTimestamp + HARDWARE_HEARTBEAT_TIMEOUT_MS
          ) {
            const stoppedReason = translate(
              'dashboard:header.offlineStripStopped'
            );
            if (
              curr.isHardwareOnline ||
              curr.espOnline ||
              curr.connectivity === 'online'
            ) {
              const wasHardwareOnline = curr.isHardwareOnline;
              if (deviceRepository.isMqttConnected()) {
                deviceRepository.markHardwareHeartbeatTimedOut(stoppedReason);
              }
              set((state) => ({
                ...buildOfflineTelemetryResetPatch(state),
                isHardwareOnline: false,
                espOnline: false,
                connectivity: 'offline',
                hardwareOfflineReason: stoppedReason,
                connectionDetail: stoppedReason,
                deviceInfo: {
                  ...state.deviceInfo,
                  signalStrength: 'Offline',
                },
              }));
              if (wasHardwareOnline && !deviceRepository.isMqttConnected()) {
                useActivityStore.getState().recordEvent({
                  source: 'hardware',
                  type: 'connection_changed',
                  outcome: 'failure',
                  title: translate('dashboard:activity.events.hwDisconnectedTitle'),
                  description: stoppedReason,
                });
              }
            }

            if (
              deviceRepository.isMqttConnected() &&
              nowMs - lastHeartbeatRecoveryPollAtMs >=
                HEARTBEAT_RECOVERY_POLL_COOLDOWN_MS
            ) {
              lastHeartbeatRecoveryPollAtMs = nowMs;
              void deviceRepository
                .publishStatusCheck({ force: true })
                .catch(() => {});
            }
            return false;
          }

          return curr.isHardwareOnline;
        },

        startHardwareHeartbeatMonitor: () => {
          if (hardwareHeartbeatMonitorTimer !== null) {
            return;
          }
          const timer = setInterval(() => {
            const st = get();
            if (st.isDemoMode || st.transportEnvironment !== 'hardware') {
              st.stopHardwareHeartbeatMonitor();
              return;
            }
            const isForeground =
              !AppState.currentState || AppState.currentState === 'active';
            if (!isForeground) {
              return;
            }
            const nowMs = Date.now();
            st.evaluateHardwareHeartbeatTimeout({ nowMs, isForeground: true });

            // Keep polling STATUS periodically while broker is connected and hardware is offline
            // so the dashboard self-recovers as soon as Wokwi / ESP32 resumes.
            const latest = get();
            if (
              !latest.isHardwareOnline &&
              deviceRepository.isMqttConnected() &&
              latest.pendingOutletIds.length === 0 &&
              latest.masterCommandStatus !== 'pending' &&
              nowMs - lastHeartbeatRecoveryPollAtMs >=
                HEARTBEAT_RECOVERY_POLL_COOLDOWN_MS
            ) {
              lastHeartbeatRecoveryPollAtMs = nowMs;
              void deviceRepository
                .publishStatusCheck({ force: true })
                .catch(() => {});
            }
          }, HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS);

          // Ensure background heartbeat interval never prevents Node test runners from exiting
          if (
            typeof timer === 'object' &&
            timer !== null &&
            'unref' in timer &&
            typeof (timer as { unref?: () => void }).unref === 'function'
          ) {
            (timer as { unref: () => void }).unref();
          }
          hardwareHeartbeatMonitorTimer = timer;
        },

        stopHardwareHeartbeatMonitor: () => {
          if (hardwareHeartbeatMonitorTimer !== null) {
            clearInterval(hardwareHeartbeatMonitorTimer);
            hardwareHeartbeatMonitorTimer = null;
          }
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
          const portIdx = (outlet.channelNumber - 1) as 0 | 1 | 2 | 3;

          // 14A Master Strip Overload Gate (`v3.2.0-esp32` & Demo Mode): block turning ON sockets while `totalOverload` or `totalA > 14.0A` is active
          const liveStripTotals = computeStripTotals(state.ports, {
            reportedTotalA: state.telemetry.totalA > 0 ? state.telemetry.totalA : undefined,
            reportedMaxTotalA: state.maxTotalAmps,
            reportedTotalOverload: state.totalOverload,
            lastTrip: state.telemetry.lastTrip,
            voltage: state.voltage,
          });
          if (targetState && (state.totalOverload || liveStripTotals.totalOverload)) {
            const overloadMsg = formatTotalOverloadWarning(liveStripTotals.maxTotalA);
            const overloadTitle = translate(
              'dashboard:totalCurrent.overloadBannerTitle',
              { maxAmps: liveStripTotals.maxTotalA.toFixed(0) }
            );
            const safeTitle =
              overloadTitle &&
              !overloadTitle.includes('totalCurrent.overloadBannerTitle')
                ? overloadTitle
                : 'Master Strip Trip — Total Current > 14A';
            const overloadPresented = pushPresentedError({
              subsystem: 'Protection',
              userTitle: safeTitle,
              userMessage: overloadMsg,
              rawError: `Total strip overload lockout active (${liveStripTotals.totalA}A / ${liveStripTotals.maxTotalA}A)`,
              code: 'OVERLOAD_16A',
              lastTrip: 'OVERLOAD_16A',
            });
            if (!state.totalOverload) {
              set((curr) => ({
                totalOverload: true,
                totalAmps: liveStripTotals.totalA,
                totalWatts: liveStripTotals.totalW,
                overcurrentCut: true,
                safetyAlert: 'OVERLOAD',
                telemetry: {
                  ...curr.telemetry,
                  totalA: liveStripTotals.totalA,
                  totalW: liveStripTotals.totalW,
                  totalOverload: true,
                  lastTrip: 'OVERLOAD_16A',
                  overcurrentCut: true,
                  alert: 'OVERLOAD',
                },
                outlets: curr.outlets.map((o) => ({
                  ...o,
                  isOn: false,
                  commandStatus: 'error',
                  lastError: overloadMsg,
                })),
              }));
            }
            return {
              ok: false,
              errorCode: 'HARDWARE_REJECTED',
              errorMessage: overloadPresented.userMessage,
              timestamp: new Date().toISOString(),
            };
          }

          if (service.mode === 'hardware') {
            // In Smartnest mode, all 4 relays remain controllable as long as at least 1 primary Device ID exists
            // Every toggle publishes deterministic `RELAY:<channel-1>:<ON|OFF>` to <primaryId>/directive/status
            // (relay index comes from the physical outlet channel, never from Device ID order).
            const activeCfg = deviceRepository.getActiveConnectionConfig();
            const isSmartnestMode =
              activeCfg?.protocol === 'smartnest' ||
              (!activeCfg && state.connectionMode === 'smartnest');
            if (isSmartnestMode) {
              const slotMap = normalizeSmartnestOutletMap(
                activeCfg?.smartnestOutletDeviceIds ??
                  state.smartnestOutletDeviceIds
              );
              const candidateCfgId = activeCfg?.deviceId ?? state.pairedDeviceId ?? '';
              const primaryAnchor =
                getPrimarySmartnestDeviceId(slotMap) ||
                (!isElectroNovaStripSerial(candidateCfgId)
                  ? candidateCfgId.trim()
                  : '');
              if (!primaryAnchor) {
                const reqPrompt = translate(
                  'common:errors.smartnestOutletRequired'
                );
                pushNotice(
                  'warning',
                  translate('common:errors.smartnestBindDialogTitle'),
                  reqPrompt
                );
                return {
                  ok: false,
                  errorCode: 'UNCONFIGURED',
                  errorMessage: reqPrompt,
                  timestamp: new Date().toISOString(),
                };
              }
            }

            // Check strict 8-second foreground heartbeat fail-safe before allowing command dispatch
            get().evaluateHardwareHeartbeatTimeout();
            const readiness = deviceRepository.evaluateCommandReadiness();

            if (!readiness.allowed) {
              const offlineText = translate('common:errors.stripCurrentlyOffline');
              const offlinePresented = pushPresentedError({
                subsystem: 'MQTT',
                userTitle: offlineText,
                userMessage: offlineText,
                rawError: !readiness.mqttConnected
                  ? 'MQTT broker transport is not connected'
                  : 'ESP32 is offline or has not sent a live heartbeat within 8s',
                code: !readiness.mqttConnected
                  ? 'MQTT_DISCONNECTED'
                  : 'ESP32_OFFLINE',
              });
              set((curr) => ({
                mqttConnected: readiness.mqttConnected,
                espOnline: readiness.espOnline,
                isHardwareOnline: false,
                hardwareOfflineReason: readiness.hardwareOfflineReason,
                connectivity: 'offline',
                deviceInfo: {
                  ...curr.deviceInfo,
                  signalStrength: 'Offline',
                },
              }));
              return {
                ok: false,
                errorCode: 'OFFLINE',
                errorMessage: offlinePresented.userMessage,
                timestamp: new Date().toISOString(),
              };
            }

            if (readiness.shouldProbeStatus) {
              void deviceRepository.publishStatusCheck().catch(() => {});
            }

            // Requirement 4: Enforce 65°C Over-Temperature Protection & 3-Second Mandatory Cooldown
            const activeTemp =
              state.temperatureC ??
              state.telemetry.temp ??
              state.telemetry.tempExt;
            const isThermalLocked =
              state.thermalCut ||
              state.thermalCooldownSec > 0 ||
              (activeTemp !== null && activeTemp > 65.0);

            if (isThermalLocked) {
              const thermalPresented = pushPresentedError({
                subsystem: 'Protection',
                userTitle: translate(
                  'dashboard:liveTelemetry.thermalEmergencyTitle'
                ),
                userMessage: getThermalCutoutWarning(),
                rawError: `Thermal lockout active (temp=${activeTemp ?? 65}°C, cooldown=${state.thermalCooldownSec}s)`,
                code: 'THERMAL_CUT_65C',
                lastTrip: state.telemetry.lastTrip,
              });
              return {
                ok: false,
                errorCode: 'HARDWARE_REJECTED',
                errorMessage: thermalPresented.userMessage,
                timestamp: new Date().toISOString(),
              };
            }

            // Requirement 1: Enforce Per-Port Overcurrent Trip Lock
            const portState = state.ports[portIdx];
            if (portState?.tripped) {
              const tripMsg = formatOvercurrentTripWarning(portState.maxA);
              const tripPresented = pushPresentedError({
                subsystem: 'Protection',
                userTitle: translate(
                  'dashboard:liveTelemetry.portLockedTitle',
                  { number: outlet.channelNumber }
                ),
                userMessage: tripMsg,
                rawError: `Port ${portIdx} is locked due to overcurrent trip (limit=${portState.maxA}A)`,
                code: `OVERCURRENT_PORT_${portIdx}`,
                lastTrip: state.telemetry.lastTrip,
              });
              return {
                ok: false,
                errorCode: 'HARDWARE_REJECTED',
                errorMessage: tripPresented.userMessage,
                timestamp: new Date().toISOString(),
              };
            }
          }

          const simulationSnapshot = { ...state.simulation };
          const displayName = getOutletDisplayName(outlet);
          const chCode = formatChannelCode(outlet.channelNumber);
          const previousPortMetrics = {
            a: state.ports[portIdx]?.a ?? null,
            w: state.ports[portIdx]?.w ?? null,
          };

          // Synchronous fast-path in Demo Mode ONLY when no latency or failure simulation is active
          const useMockWhileProbing =
            state.isProbingHardware &&
            state.autoFallbackEnabled &&
            !state.pairedDeviceId &&
            deviceRepository.getConnectionLifecycle() !== 'connected';
          const isInstantMock =
            (service.mode === 'mock' || useMockWhileProbing) &&
            simulationSnapshot.latencyMs <= 0 &&
            !simulationSnapshot.offlineMode &&
            !simulationSnapshot.failNextCommand &&
            !simulationSnapshot.alwaysFailCommands;

          if (isInstantMock) {
            const timestamp = new Date().toISOString();
            set((curr) => ({
              connectivity: 'online',
              lastSyncedAt: timestamp,
              masterError: null,
              ...(!targetState
                ? applyOptimisticPortCurrentOverrides(
                    curr,
                    new Map([[portIdx, { a: 0, w: 0 }]])
                  )
                : null),
              outlets: curr.outlets.map((o) =>
                o.id === outletId
                  ? {
                      ...o,
                      isOn: targetState,
                      commandStatus: 'idle',
                      lastError: null,
                      lastChangedAt: timestamp,
                    }
                  : o
              ),
            }));

            setTimeout(() => {
              useActivityStore.getState().recordEvent({
                source: 'demo',
                type: targetState ? 'outlet_on' : 'outlet_off',
                outcome: 'success',
                title: translate(
                  targetState
                    ? 'dashboard:activity.events.outletTurnedOnTitle'
                    : 'dashboard:activity.events.outletTurnedOffTitle',
                  { name: displayName }
                ),
                description: translate(
                  targetState
                    ? 'dashboard:activity.events.outletEnergizedDesc'
                    : 'dashboard:activity.events.outletStandbyDesc',
                  { channel: chCode }
                ),
                outletId: outlet.id,
                channelNumber: outlet.channelNumber,
                timestamp,
              });
            }, 0);

            return {
              ok: true,
              data: { outletId, isOn: targetState },
              timestamp,
            };
          }

          // Optimistic UI: immediately flip outlet.isOn synchronously on tap (0ms perceived latency)
          // and guard for 2500ms against stale telemetry while dispatching MQTT in the background.
          const optimisticTimestamp = new Date().toISOString();
          setOptimisticOutletGuard(outletId, targetState);
          set((curr) => ({
            pendingOutletIds: [...curr.pendingOutletIds, outletId],
            masterError: null,
            ...(!targetState
              ? applyOptimisticPortCurrentOverrides(
                  curr,
                  new Map([[portIdx, { a: 0, w: 0 }]])
                )
              : null),
            outlets: curr.outlets.map((o) =>
              o.id === outletId
                ? {
                    ...o,
                    isOn: targetState,
                    commandStatus: 'pending',
                    lastError: null,
                    lastChangedAt: optimisticTimestamp,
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
            clearOptimisticOutletGuard(outletId);
            const latestState = get();
            const forcedOffByProtection =
              latestState.thermalCut ||
              Boolean(latestState.ports[portIdx]?.tripped);
            const appliedState = forcedOffByProtection
              ? false
              : result.data.isOn;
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
            flushDevicePersistenceIfLive(get());

            queueMicrotask(() => {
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

          // Non-destructive ACK grace expiration while MQTT stays connected & hardware is healthy:
          // Keep optimistic state intact, avoid error banner/toast, trigger background STATUS reconciliation,
          // and log a non-intrusive diagnostic entry in DEV · MQTT logs only.
          clearOptimisticOutletGuard(outletId);
          const latestBeforeSettle = get();
          const isHardwareFaulted =
            latestBeforeSettle.thermalCut ||
            Boolean(latestBeforeSettle.ports[portIdx]?.tripped);
          const isNonDestructiveAckTimeout =
            !result.ok &&
            result.errorCode === 'TIMEOUT' &&
            service.mode === 'hardware' &&
            deviceRepository.isMqttConnected() &&
            !isHardwareFaulted;

          if (isNonDestructiveAckTimeout) {
            deviceConnectionService.logDiagnostic(
              'CONN',
              `ACK grace window elapsed (${outlet.id}, CH${outlet.channelNumber} -> ${targetState ? 'ON' : 'OFF'}) while MQTT connected — keeping optimistic state and probing STATUS`
            );
            void deviceRepository
              .publishStatusCheck({ force: true })
              .catch(() => {});
            set((curr) => ({
              lastSyncedAt: result.timestamp,
              pendingOutletIds: curr.pendingOutletIds.filter(
                (id) => id !== outletId
              ),
              outlets: curr.outlets.map((o) =>
                o.id === outletId
                  ? {
                      ...o,
                      isOn: targetState,
                      commandStatus: 'idle',
                      lastError: null,
                      lastChangedAt: result.timestamp,
                    }
                  : o
              ),
            }));
            flushDevicePersistenceIfLive(get());

            queueMicrotask(() => {
              useActivityStore.getState().recordEvent({
                source,
                type: targetState ? 'outlet_on' : 'outlet_off',
                outcome: 'success',
                title: translate(
                  targetState
                    ? 'dashboard:activity.events.outletTurnedOnTitle'
                    : 'dashboard:activity.events.outletTurnedOffTitle',
                  { name: displayName }
                ),
                description: translate(
                  targetState
                    ? 'dashboard:activity.events.outletEnergizedDesc'
                    : 'dashboard:activity.events.outletStandbyDesc',
                  { channel: chCode }
                ),
                outletId: outlet.id,
                channelNumber: outlet.channelNumber,
                timestamp: result.timestamp,
              });
            });

            return {
              ok: true,
              data: { outletId, isOn: targetState },
              timestamp: result.timestamp,
            };
          }

          // Real failure (mqtt publish failed/threw, transport disconnected, hardware NACK/trip, or Demo simulation):
          // Roll back outlet.isOn and surface user error notice.
          const presented = pushPresentedError({
            subsystem: 'MQTT',
            userTitle: translate('dashboard:activity.events.outletFailedTitle', {
              name: displayName,
            }),
            userMessage:
              result.errorMessage ??
              translate('common:errors.outletCommandFailed'),
            rawError: result.errorMessage,
            code: result.errorCode,
          });
          const errorMsg = presented.userMessage;

          set((curr) => ({
            connectivity:
              result.errorCode === 'OFFLINE' ||
              result.errorCode === 'UNCONFIGURED'
                ? 'offline'
                : curr.connectivity,
            pendingOutletIds: curr.pendingOutletIds.filter(
              (id) => id !== outletId
            ),
            ...(!targetState
              ? applyOptimisticPortCurrentOverrides(
                  curr,
                  new Map([[portIdx, previousPortMetrics]])
                )
              : null),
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

          const service = getDeviceService();
          const source = service.mode === 'mock' ? 'demo' : 'hardware';

          const masterLiveTotals = computeStripTotals(state.ports, {
            reportedTotalA: state.telemetry.totalA > 0 ? state.telemetry.totalA : undefined,
            reportedMaxTotalA: state.maxTotalAmps,
            reportedTotalOverload: state.totalOverload,
            lastTrip: state.telemetry.lastTrip,
            voltage: state.voltage,
          });
          if (targetState && (state.totalOverload || masterLiveTotals.totalOverload)) {
            const overloadMsg = formatTotalOverloadWarning(masterLiveTotals.maxTotalA);
            const overloadTitle = translate(
              'dashboard:totalCurrent.overloadBannerTitle',
              { maxAmps: masterLiveTotals.maxTotalA.toFixed(0) }
            );
            const safeTitle =
              overloadTitle &&
              !overloadTitle.includes('totalCurrent.overloadBannerTitle')
                ? overloadTitle
                : 'Master Strip Trip — Total Current > 14A';
            const overloadPresented = pushPresentedError({
              subsystem: 'Protection',
              userTitle: safeTitle,
              userMessage: overloadMsg,
              rawError: `Master turn-on blocked by 14A total strip overload (${masterLiveTotals.totalA}A)`,
              code: 'OVERLOAD_16A',
              lastTrip: 'OVERLOAD_16A',
            });
            return {
              ok: false,
              errorCode: 'HARDWARE_REJECTED',
              errorMessage: overloadPresented.userMessage,
              timestamp: new Date().toISOString(),
            };
          }

          if (service.mode === 'hardware') {
            get().evaluateHardwareHeartbeatTimeout();
            const readiness = deviceRepository.evaluateCommandReadiness();

            if (!readiness.allowed) {
              const offlineText = translate('common:errors.stripCurrentlyOffline');
              const offlinePresented = pushPresentedError({
                subsystem: 'MQTT',
                userTitle: offlineText,
                userMessage: offlineText,
                rawError: !readiness.mqttConnected
                  ? 'MQTT broker transport is not connected'
                  : 'ESP32 is offline or has not sent a live heartbeat within 8s',
                code: !readiness.mqttConnected
                  ? 'MQTT_DISCONNECTED'
                  : 'ESP32_OFFLINE',
              });
              set((curr) => ({
                mqttConnected: readiness.mqttConnected,
                espOnline: readiness.espOnline,
                isHardwareOnline: false,
                hardwareOfflineReason: readiness.hardwareOfflineReason,
                connectivity: 'offline',
                deviceInfo: {
                  ...curr.deviceInfo,
                  signalStrength: 'Offline',
                },
              }));
              return {
                ok: false,
                errorCode: 'OFFLINE',
                errorMessage: offlinePresented.userMessage,
                timestamp: new Date().toISOString(),
              };
            }

            if (readiness.shouldProbeStatus) {
              void deviceRepository.publishStatusCheck().catch(() => {});
            }

            const activeTemp =
              state.temperatureC ??
              state.telemetry.temp ??
              state.telemetry.tempExt;
            const isThermalLocked =
              state.thermalCut ||
              state.thermalCooldownSec > 0 ||
              (activeTemp !== null && activeTemp > 65.0);

            if (isThermalLocked) {
              const thermalPresented = pushPresentedError({
                subsystem: 'Protection',
                userTitle: translate(
                  'dashboard:liveTelemetry.thermalEmergencyTitle'
                ),
                userMessage: getThermalCutoutWarning(),
                rawError: `Thermal lockout active (temp=${activeTemp ?? 65}°C, cooldown=${state.thermalCooldownSec}s)`,
                code: 'THERMAL_CUT_65C',
                lastTrip: state.telemetry.lastTrip,
              });
              return {
                ok: false,
                errorCode: 'HARDWARE_REJECTED',
                errorMessage: thermalPresented.userMessage,
                timestamp: new Date().toISOString(),
              };
            }
          }

          const visibleLiveOutlets = get().getVisibleLiveOutlets();
          const visibleIdsSet = new Set(visibleLiveOutlets.map((o) => o.id));
          const overrideProtected = options?.overrideProtected ?? false;
          const eligibleOutlets = state.outlets.filter((o) => {
            if (!visibleIdsSet.has(o.id)) {
              return false;
            }
            if (
              !targetState &&
              o.settings.protectedFromMasterOff &&
              !overrideProtected
            ) {
              return false;
            }
            // Requirement 1: Never auto-turn ON a port that is currently tripped due to overcurrent
            const portIdx = (o.channelNumber - 1) as 0 | 1 | 2 | 3;
            if (targetState && state.ports[portIdx]?.tripped) {
              return false;
            }
            return true;
          });

          if (targetState && eligibleOutlets.length === 0) {
            const tripPresented = pushPresentedError({
              subsystem: 'Protection',
              userTitle: translate('common:notices.allPortsTrippedTitle'),
              userMessage: translate('common:notices.allPortsTrippedMsg'),
              rawError: 'All eligible ports are currently in tripped state',
              code: 'ALL_PORTS_TRIPPED',
              lastTrip: state.telemetry.lastTrip,
            });
            return {
              ok: false,
              errorCode: 'HARDWARE_REJECTED',
              errorMessage: tripPresented.userMessage,
              timestamp: new Date().toISOString(),
            };
          }

          const eligibleIds = eligibleOutlets.map((o) => o.id);
          const skippedProtected = state.outlets.filter(
            (o) =>
              visibleIdsSet.has(o.id) &&
              !targetState &&
              o.settings.protectedFromMasterOff &&
              !overrideProtected
          );

          const previousOutletStates = new Map<string, boolean>(
            state.outlets.map((o) => [o.id, o.isOn])
          );
          const previousMasterPortMetrics = new Map<
            0 | 1 | 2 | 3,
            { a: number | null; w: number | null }
          >();
          const zeroMasterPortMetrics = new Map<
            0 | 1 | 2 | 3,
            { a: number | null; w: number | null }
          >();
          for (const o of eligibleOutlets) {
            const pIdx = ((o.channelNumber - 1) & 3) as 0 | 1 | 2 | 3;
            previousMasterPortMetrics.set(pIdx, {
              a: state.ports[pIdx]?.a ?? null,
              w: state.ports[pIdx]?.w ?? null,
            });
            zeroMasterPortMetrics.set(pIdx, { a: 0, w: 0 });
          }
          const simulationSnapshot = { ...state.simulation };
          const optimisticMasterTs = new Date().toISOString();

          for (const id of eligibleIds) {
            setOptimisticOutletGuard(id, targetState);
          }

          // Optimistic UI: flip all eligible visible sockets immediately on tap
          set((curr) => ({
            masterCommandStatus: 'pending',
            masterError: null,
            pendingOutletIds: eligibleIds,
            ...(!targetState
              ? applyOptimisticPortCurrentOverrides(
                  curr,
                  zeroMasterPortMetrics
                )
              : null),
            outlets: curr.outlets.map((o) =>
              eligibleIds.includes(o.id)
                ? {
                    ...o,
                    isOn: targetState,
                    commandStatus: 'pending',
                    lastError: null,
                    lastChangedAt: optimisticMasterTs,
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

          for (const id of eligibleIds) {
            clearOptimisticOutletGuard(id);
          }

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
            flushDevicePersistenceIfLive(get());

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

          const latestMasterBeforeSettle = get();
          const isMasterHardwareFaulted = latestMasterBeforeSettle.thermalCut;
          const isMasterNonDestructiveTimeout =
            !result.ok &&
            result.errorCode === 'TIMEOUT' &&
            service.mode === 'hardware' &&
            deviceRepository.isMqttConnected() &&
            !isMasterHardwareFaulted;

          if (isMasterNonDestructiveTimeout) {
            deviceConnectionService.logDiagnostic(
              'CONN',
              `Master ACK grace window elapsed (${targetState ? 'ON' : 'OFF'}, ${eligibleIds.length} outlets) while MQTT connected — keeping optimistic states and probing STATUS`
            );
            void deviceRepository
              .publishStatusCheck({ force: true })
              .catch(() => {});
            set((curr) => ({
              lastSyncedAt: result.timestamp,
              masterCommandStatus: 'idle',
              masterError: null,
              pendingOutletIds: [],
              outlets: curr.outlets.map((o) =>
                eligibleIds.includes(o.id)
                  ? {
                      ...o,
                      isOn: targetState,
                      commandStatus: 'idle',
                      lastError: null,
                      lastChangedAt: result.timestamp,
                    }
                  : o
              ),
            }));
            flushDevicePersistenceIfLive(get());
            return {
              ok: true,
              data: { updatedOutletIds: eligibleIds, isOn: targetState },
              timestamp: result.timestamp,
            };
          }

          const presented = pushPresentedError({
            subsystem: 'MQTT',
            userTitle: translate('dashboard:activity.events.masterFailedTitle'),
            userMessage:
              result.errorMessage ??
              translate('common:errors.masterCommandFailed'),
            rawError: result.errorMessage,
            code: result.errorCode,
          });
          const errorMsg = presented.userMessage;

          set((curr) => ({
            connectivity:
              result.errorCode === 'OFFLINE' ||
              result.errorCode === 'UNCONFIGURED'
                ? 'offline'
                : curr.connectivity,
            masterCommandStatus: 'error',
            masterError: errorMsg,
            pendingOutletIds: [],
            ...(!targetState
              ? applyOptimisticPortCurrentOverrides(
                  curr,
                  previousMasterPortMetrics
                )
              : null),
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

          return result;
        },

        setPortCurrentLimit: async (portIndex, maxAmps) => {
          const curr = get();
          const nextLimits: [number, number, number, number] = [
            ...curr.portLimits,
          ];
          nextLimits[portIndex] = clampPortLimitAmps(maxAmps);
          return get().setAllPortCurrentLimits(nextLimits);
        },

        setAllPortCurrentLimits: async (limits) => {
          const timestamp = new Date().toISOString();
          const normalized = normalizePortLimitsTuple(limits);

          set((state) => {
            const nextPorts = state.ports.map((p, idx) => ({
              ...p,
              maxA: normalized[idx as 0 | 1 | 2 | 3],
            })) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];
            return {
              portLimits: normalized,
              ports: nextPorts,
              telemetry: {
                ...state.telemetry,
                ports: nextPorts,
              },
            };
          });

          void savePersistedPortLimits(normalized).catch(() => {});

          const curr = get();
          if (
            curr.transportEnvironment === 'hardware' &&
            !curr.isDemoMode &&
            deviceRepository.isMqttConnected()
          ) {
            const pubRes = await deviceRepository.publishPortLimits(normalized);
            if (!pubRes.ok) {
              pushPresentedError({
                subsystem: 'MQTT',
                userTitle: translate('common:notices.limitsSendFailedTitle'),
                userMessage:
                  pubRes.errorMessage ??
                  translate('common:notices.limitsSavedLocallyMsg'),
                rawError: pubRes.errorMessage,
                code: pubRes.errorCode,
              });
              return {
                ok: false,
                errorCode: pubRes.errorCode,
                errorMessage: pubRes.errorMessage,
                timestamp: pubRes.timestamp,
              };
            }
          }

          pushNotice(
            'success',
            translate('common:notices.limitsUpdatedTitle'),
            translate('common:notices.limitsUpdatedMsg', {
              limits: normalized.map((n) => `${n.toFixed(1)}A`).join(' · '),
            })
          );

          return {
            ok: true,
            data: { limits: normalized },
            timestamp,
          };
        },

        unlockTrippedPort: async (portIndex, options) => {
          const timestamp = new Date().toISOString();
          const outletId = `outlet-${portIndex + 1}`;

          set((state) => {
            const nextPorts = state.ports.map((p, idx) =>
              idx === portIndex
                ? { ...p, tripped: false, tripAmps: null }
                : p
            ) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];
            const stillTripped = nextPorts.some((p) => p.tripped);
            const nextAlert: HardwareSafetyAlert = state.thermalCut
              ? 'OVERHEAT'
              : stillTripped
                ? 'OVERCURRENT'
                : 'OK';

            return {
              ports: nextPorts,
              overcurrentCut: stillTripped,
              safetyAlert: nextAlert,
              telemetry: {
                ...state.telemetry,
                ports: nextPorts,
                overcurrentCut: stillTripped,
                alert: nextAlert,
              },
              outlets: state.outlets.map((o) =>
                o.id === outletId
                  ? { ...o, commandStatus: 'idle', lastError: null }
                  : o
              ),
            };
          });

          const curr = get();
          if (
            curr.transportEnvironment === 'hardware' &&
            !curr.isDemoMode &&
            deviceRepository.isMqttConnected()
          ) {
            const unlockRes = await deviceRepository.publishUnlockPort(portIndex);
            if (!unlockRes.ok) {
              pushPresentedError({
                subsystem: 'Protection',
                userTitle: translate('common:notices.unlockPortFailedTitle'),
                userMessage:
                  unlockRes.errorMessage ??
                  translate('common:errors.stripCurrentlyOfflineSentence'),
                rawError: unlockRes.errorMessage,
                code: unlockRes.errorCode,
              });
              return unlockRes;
            }
          }

          if (options?.turnOnAfterUnlock) {
            const toggleRes = await get().toggleOutlet(outletId, true);
            return {
              ok: toggleRes.ok,
              errorCode: toggleRes.errorCode,
              errorMessage: toggleRes.errorMessage,
              timestamp: toggleRes.timestamp,
            };
          }

          const unlockTitle = translate('common:notices.portUnlockedTitle', {
            number: portIndex + 1,
          });
          const unlockMsg = translate('common:notices.portUnlockedMsg');
          useActivityStore.getState().recordEvent({
            source:
              get().transportEnvironment === 'hardware' && !get().isDemoMode
                ? 'hardware'
                : 'demo',
            type: 'protection_unlock',
            outcome: 'success',
            title: unlockTitle,
            description: unlockMsg,
            outletId,
            channelNumber: portIndex + 1,
            timestamp,
          });

          pushNotice('info', unlockTitle, unlockMsg);

          return { ok: true, timestamp };
        },

        unlockTotalOverload: async () => {
          const timestamp = new Date().toISOString();
          set((state) => {
            const resetDemoCurrents = state.isDemoMode || state.transportEnvironment === 'mock';
            const nextPorts = state.ports.map((p) =>
              resetDemoCurrents && (p.a ?? 0) > 0 && state.outlets.every((o) => !o.isOn)
                ? { ...p, a: 0, w: 0, tripped: false, tripAmps: null }
                : p
            ) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];
            const recomputed = computeStripTotals(nextPorts, {
              reportedMaxTotalA: state.maxTotalAmps,
              reportedTotalOverload: false,
              lastTrip: 'NONE',
              voltage: state.voltage,
            });
            const anyPortStillTripped = nextPorts.some((p) => p.tripped);
            const nextAlert: HardwareSafetyAlert = state.thermalCut
              ? 'OVERHEAT'
              : anyPortStillTripped
                ? 'OVERCURRENT'
                : 'OK';
            const prevTripUpper = (state.telemetry.lastTrip ?? '').toUpperCase();
            const nextLastTrip =
              prevTripUpper === 'OVERLOAD_16A' ||
              prevTripUpper === 'OVERLOAD_15A' ||
              prevTripUpper === 'OVERLOAD_14A'
                ? 'NONE'
                : state.telemetry.lastTrip;

            return {
              ports: nextPorts,
              totalOverload: false,
              totalCurrentAmps: state.sensorsReady ? recomputed.totalA : null,
              totalAmps: recomputed.totalA,
              totalWatts: recomputed.totalW,
              totalKwh: recomputed.totalKwh,
              overcurrentCut: anyPortStillTripped,
              safetyAlert: nextAlert,
              masterError: null,
              telemetry: {
                ...state.telemetry,
                ports: nextPorts,
                totalA: recomputed.totalA,
                totalW: recomputed.totalW,
                totalKwh: recomputed.totalKwh,
                totalOverload: false,
                lastTrip: nextLastTrip,
                overcurrentCut: anyPortStillTripped,
                alert: nextAlert,
              },
              outlets: state.outlets.map((o) => {
                const pIdx = (o.channelNumber - 1) as 0 | 1 | 2 | 3;
                if (nextPorts[pIdx]?.tripped) return o;
                return { ...o, commandStatus: 'idle', lastError: null };
              }),
            };
          });

          const curr = get();
          if (
            curr.transportEnvironment === 'hardware' &&
            !curr.isDemoMode &&
            deviceRepository.isMqttConnected()
          ) {
            const unlockRes = await deviceRepository.publishUnlockAll();
            if (!unlockRes.ok) {
              pushPresentedError({
                subsystem: 'Protection',
                userTitle: translate('common:notices.unlockAllFailedTitle'),
                userMessage:
                  unlockRes.errorMessage ??
                  translate('common:errors.stripCurrentlyOfflineSentence'),
                rawError: unlockRes.errorMessage,
                code: unlockRes.errorCode,
              });
              return unlockRes;
            }
          }

          const unlockedTitle = translate(
            'dashboard:totalCurrent.unlockedNoticeTitle'
          );
          const unlockedMsg = translate(
            'dashboard:totalCurrent.unlockedNoticeMsg'
          );
          const resolvedUnlockTitle =
            unlockedTitle &&
            !unlockedTitle.includes('totalCurrent.unlockedNoticeTitle')
              ? unlockedTitle
              : 'Strip Protection Re-enabled (14A)';
          const resolvedUnlockMsg =
            unlockedMsg &&
            !unlockedMsg.includes('totalCurrent.unlockedNoticeMsg')
              ? unlockedMsg
              : 'Master overload lock cleared — you can safely turn sockets back ON.';
          useActivityStore.getState().recordEvent({
            source:
              curr.transportEnvironment === 'hardware' && !curr.isDemoMode
                ? 'hardware'
                : 'demo',
            type: 'protection_unlock',
            outcome: 'success',
            title: resolvedUnlockTitle,
            description: resolvedUnlockMsg,
            timestamp,
          });
          pushNotice('success', resolvedUnlockTitle, resolvedUnlockMsg);

          return { ok: true, timestamp };
        },

        setDemoPortCurrents: (currents) => {
          const timestamp = new Date().toISOString();
          set((state) => {
            const v = state.voltage || DEFAULT_LINE_VOLTAGE;
            const nextPorts = state.ports.map((p, idx) => {
              const rawA = currents[idx as 0 | 1 | 2 | 3];
              const a =
                typeof rawA === 'number' && Number.isFinite(rawA)
                  ? Math.max(0, Math.round(rawA * 100) / 100)
                  : 0;
              const maxA = clampPortLimitAmps(p.maxA);
              const w = Math.round(a * v);
              const portTripped = a > maxA;
              return {
                ...p,
                a,
                w,
                currentAmps: a,
                powerWatts: w,
                energyKwh: p.kwh,
                maxA,
                tripped: portTripped,
                tripAmps: portTripped ? a : null,
                sensorOk: true,
              };
            }) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];

            const totals = computeStripTotals(nextPorts, {
              reportedMaxTotalA: state.maxTotalAmps,
              voltage: v,
            });
            const overloadTriggered = totals.totalOverload;
            const overloadMsg = formatTotalOverloadWarning(totals.maxTotalA);
            const anyPortTripped = nextPorts.some((p) => p.tripped);
            const nextAlert: HardwareSafetyAlert = state.thermalCut
              ? 'OVERHEAT'
              : overloadTriggered
                ? 'OVERLOAD'
                : anyPortTripped
                  ? 'OVERCURRENT'
                  : 'OK';

            const nextOutlets = state.outlets.map((o) => {
              const pIdx = (o.channelNumber - 1) as 0 | 1 | 2 | 3;
              if (overloadTriggered) {
                return {
                  ...o,
                  isOn: false,
                  commandStatus: 'error' as CommandStatus,
                  lastError: overloadMsg,
                  lastChangedAt: o.isOn ? timestamp : o.lastChangedAt,
                };
              }
              if (nextPorts[pIdx].tripped) {
                return {
                  ...o,
                  isOn: false,
                  commandStatus: 'error' as CommandStatus,
                  lastError: formatOvercurrentTripWarning(nextPorts[pIdx].maxA),
                  lastChangedAt: o.isOn ? timestamp : o.lastChangedAt,
                };
              }
              return o;
            });

            return {
              sensorsReady: true,
              ports: nextPorts,
              currentAmps: totals.totalA,
              powerWatts: totals.totalW,
              totalCurrentAmps: totals.totalA,
              totalAmps: totals.totalA,
              totalWatts: totals.totalW,
              totalKwh: totals.totalKwh,
              totalOverload: overloadTriggered,
              overcurrentCut: anyPortTripped || overloadTriggered,
              safetyAlert: nextAlert,
              outlets: nextOutlets,
              telemetry: {
                ...state.telemetry,
                sensorsReady: true,
                ports: nextPorts,
                amps: totals.totalA,
                watts: totals.totalW,
                totalA: totals.totalA,
                totalW: totals.totalW,
                totalKwh: totals.totalKwh,
                maxTotalA: totals.maxTotalA,
                totalOverload: overloadTriggered,
                lastTrip: overloadTriggered
                  ? 'OVERLOAD_16A'
                  : state.telemetry.lastTrip,
                overcurrentCut: anyPortTripped || overloadTriggered,
                alert: nextAlert,
                updatedAt: timestamp,
              },
            };
          });
        },

        syncDevice: async (options) => {
          const isSilent = Boolean(options?.silent);
          const state = get();
          if (state.isSyncing || (isSilent && silentSyncInFlight)) {
            return {
              ok: false,
              errorCode: 'CONFLICT',
              errorMessage: translate('common:errors.syncAlreadyInProgress'),
              timestamp: new Date().toISOString(),
            };
          }

          const service = getDeviceService();
          const simulationSnapshot = { ...state.simulation };

          if (isSilent) {
            silentSyncInFlight = true;
          } else {
            set((curr) => ({
              isSyncing: true,
              connectivity:
                curr.transportEnvironment === 'mock' &&
                curr.simulation.offlineMode
                  ? 'offline'
                  : 'syncing',
              simulation: simulationSnapshot.failNextCommand
                ? { ...curr.simulation, failNextCommand: false }
                : curr.simulation,
            }));
          }

          try {
            const currentStates: Record<string, boolean> = {};
            for (const outlet of state.outlets) {
              currentStates[outlet.id] = outlet.isOn;
            }

            const result = await service.syncDeviceState(
              currentStates,
              simulationSnapshot,
              { manual: !isSilent }
            );

            if (result.ok && result.data) {
              const infoResult = await service.getDeviceInfo(
                get().deviceInfo,
                simulationSnapshot
              );
              const liveRepoStates =
                service.mode === 'hardware'
                  ? deviceRepository.getLastKnownChannelStates()
                  : {};
              const hasAnyRepoState = Object.keys(liveRepoStates).length > 0;

              set((curr) => ({
                isSyncing: isSilent ? curr.isSyncing : false,
                connectivity: 'online',
                lastSyncedAt: result.data!.syncedAt,
                hasLiveHardwareTruth:
                  curr.hasLiveHardwareTruth || hasAnyRepoState,
                hardwareSyncedAt: hasAnyRepoState
                  ? (deviceRepository.getLastHardwareSyncedAt() ??
                    result.data!.syncedAt)
                  : curr.hardwareSyncedAt,
                masterError: null,
                deviceInfo: infoResult.data ?? curr.deviceInfo,
                outlets: curr.outlets.map((o) => {
                  const isPendingInFlight =
                    curr.pendingOutletIds.includes(o.id) ||
                    o.commandStatus === 'pending';
                  if (isPendingInFlight) {
                    return o;
                  }
                  const liveChVal = liveRepoStates[o.channelNumber];
                  const nextIsOn =
                    service.mode === 'hardware'
                      ? liveChVal !== undefined
                        ? liveChVal
                        : curr.hasLiveHardwareTruth
                          ? o.isOn
                          : (result.data!.outletStates[o.id] ?? o.isOn)
                      : (result.data!.outletStates[o.id] ?? o.isOn);
                  return {
                    ...o,
                    isOn: nextIsOn,
                    lastError: null,
                    commandStatus:
                      o.commandStatus === 'error' ? 'idle' : o.commandStatus,
                  };
                }),
              }));
              flushDevicePersistenceIfLive(get());
              // Routine STATUS / heartbeat sync polls are intentionally NOT recorded
              // into the user-facing activity timeline so meaningful events stay visible.
              return result;
            }

            const errorMsg =
              result.errorMessage ?? translate('common:errors.syncFailed');
            set((curr) => ({
              isSyncing: isSilent ? curr.isSyncing : false,
              connectivity:
                result.errorCode === 'OFFLINE' ||
                result.errorCode === 'UNCONFIGURED'
                  ? 'offline'
                  : curr.transportEnvironment === 'hardware' &&
                      curr.connectionLifecycle !== 'connected'
                    ? 'offline'
                    : 'online',
            }));

            if (!isSilent) {
              const lastAttempt =
                service.mode === 'hardware'
                  ? deviceConnectionService.getLastConnectAttempt()
                  : null;
              const attemptSummary =
                formatMqttConnectAttemptSummary(lastAttempt);

              if (service.mode === 'hardware' && attemptSummary) {
                pushPresentedError({
                  subsystem: 'MQTT',
                  userTitle: translate('common:notices.syncFailedTitle'),
                  userMessage: errorMsg,
                  rawError: `${errorMsg} | ${attemptSummary}`,
                  code: lastAttempt?.returnCode ?? result.errorCode,
                  payload: attemptSummary,
                });
              } else {
                pushNotice(
                  'error',
                  translate('common:notices.syncFailedTitle'),
                  errorMsg
                );
              }
            }
            return result;
          } finally {
            if (isSilent) {
              silentSyncInFlight = false;
            }
          }
        },

        renameOutlet: (outletId, name) => {
          const trimmed = name.trim();
          if (!trimmed) return;

          const prev = get().outlets.find((o) => o.id === outletId);
          set((state) => ({
            outlets: state.outlets.map((o) =>
              o.id === outletId
                ? { ...o, name: trimmed, isConfigured: true }
                : o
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
                oldName: getOutletDisplayName(prev),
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
            ...(offline ? buildOfflineTelemetryResetPatch(state) : {}),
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
          const preservedHardwareBackup = captureHardwareBackup(get());
          if (thermalCooldownInterval) {
            clearInterval(thermalCooldownInterval);
            thermalCooldownInterval = null;
          }
          setDeviceTransport('mock');
          deviceRepository.disconnectHardware(
            translate('common:notices.demoResetTitle')
          );
          const freshPorts = createInitialPortsTelemetry(DEFAULT_PORT_LIMITS);
          set({
            deviceInfo: {
              ...DEFAULT_DEVICE_INFO,
              name: translate('common:defaults.deviceName'),
              room: translate('common:defaults.roomName'),
            },
            outlets: createInitialOutlets(),
            savedHardwareOutletsBackup: preservedHardwareBackup,
            connectivity: 'online',
            isDemoMode: true,
            transportEnvironment: 'mock',
            manualDemoOverride: true,
            autoFallbackActive: false,
            isProbingHardware: false,
            connectionLifecycle: 'unconfigured',
            connectionDetail: null,
            pairedDeviceId: null,
            connectionMode: 'demo',
            mqttConnected: false,
            espOnline: false,
            isHardwareOnline: false,
            lastSeenTimestamp: null,
            lastEspHeartbeatMs: null,
            telemetry: { ...INITIAL_TELEMETRY, ports: freshPorts },
            ports: freshPorts,
            portLimits: [...DEFAULT_PORT_LIMITS],
            sensorsReady: false,
            sensorFault: false,
            thermalCut: false,
            thermalCooldownSec: 0,
            currentAmps: null,
            powerWatts: null,
            totalCurrentAmps: null,
            totalAmps: 0,
            totalWatts: 0,
            totalKwh: 0,
            maxTotalAmps: MAX_TOTAL_STRIP_AMPS,
            totalOverload: false,
            temperature: null,
            temperatureC: null,
            voltage: null,
            overcurrentCut: false,
            safetyAlert: 'OK',
            lastPresentedError: null,
            hasLiveHardwareTruth: false,
            hardwareSyncedAt: null,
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

        exitDeveloperSimulationMode: async () => {
          const curr = get();
          const snapshot = savedLiveSnapshotBeforeDemo;
          savedLiveSnapshotBeforeDemo = null;

          const restoredPairedId =
            snapshot?.pairedDeviceId !== undefined
              ? snapshot.pairedDeviceId
              : curr.pairedDeviceId && !isElectroNovaStripSerial(curr.pairedDeviceId)
                ? curr.pairedDeviceId
                : curr.pairedDeviceId === 'EN-ESP32-S4-8A4F'
                  ? null
                  : curr.pairedDeviceId;

          const restoredConnectionMode =
            snapshot?.connectionMode && snapshot.connectionMode !== 'demo'
              ? snapshot.connectionMode
              : curr.connectionMode === 'demo'
                ? 'smartnest'
                : curr.connectionMode;

          const liveRepoStates = deviceRepository.getLastKnownChannelStates();
          const restoredOutlets = restoreRealHardwareOutlets(
            curr.outlets,
            curr.savedHardwareOutletsBackup ?? snapshot?.outlets ?? null,
            liveRepoStates
          );

          const baseDeviceInfo = snapshot?.deviceInfo ?? curr.deviceInfo;
          const cleanDeviceInfo: DeviceInfo = {
            ...baseDeviceInfo,
            id:
              baseDeviceInfo.id === 'EN-ESP32-S4-8A4F'
                ? DEFAULT_DEVICE_INFO.id
                : baseDeviceInfo.id,
            firmwareVersion: /\(mock\)/i.test(baseDeviceInfo.firmwareVersion)
              ? DEFAULT_DEVICE_INFO.firmwareVersion
              : baseDeviceInfo.firmwareVersion,
            networkName:
              baseDeviceInfo.networkName === 'Studio-5G-Local' ||
              baseDeviceInfo.networkName === 'Studio-2.4G'
                ? ''
                : baseDeviceInfo.networkName,
            ipAddress:
              baseDeviceInfo.ipAddress === '192.168.1.42'
                ? ''
                : baseDeviceInfo.ipAddress,
            transportMode:
              baseDeviceInfo.transportMode === 'local-mock'
                ? mapProtocolToTransportMode(restoredConnectionMode)
                : baseDeviceInfo.transportMode,
          };

          const alreadyConnectedLive =
            deviceRepository.getConnectionLifecycle() === 'connected';
          setDeviceTransport('hardware');

          set({
            ...(alreadyConnectedLive ? {} : buildOfflineTelemetryResetPatch(curr)),
            deviceInfo: {
              ...cleanDeviceInfo,
              signalStrength: alreadyConnectedLive ? 'Excellent' : 'Offline',
            },
            outlets: restoredOutlets,
            savedHardwareOutletsBackup: null,
            isDemoMode: false,
            transportEnvironment: 'hardware',
            manualDemoOverride: false,
            autoFallbackEnabled: false,
            autoFallbackActive: false,
            isProbingHardware: false,
            pairedDeviceId: restoredPairedId,
            connectionMode: restoredConnectionMode,
            connectionLifecycle: alreadyConnectedLive
              ? 'connected'
              : 'unconfigured',
            connectionDetail: alreadyConnectedLive
              ? null
              : translate('common:errors.hwUnconfigured'),
            connectivity: alreadyConnectedLive ? 'online' : 'offline',
            simulation: { ...DEFAULT_SIMULATION_CONFIG },
            masterCommandStatus: 'idle',
            masterError: null,
            pendingOutletIds: [],
          });
          void flushPersistentStorage('smartpower-device-v1');

          if (!alreadyConnectedLive) {
            const hasEndpoint = await credentialStorage.hasConfiguredEndpoint();
            if (hasEndpoint) {
              void get().initializeConnection();
            }
          }
        },

        applyAccountDeviceSnapshot: (snapshot, options) => {
          const curr = get();
          if (options?.disconnectHardware !== false) {
            deviceRepository.disconnectHardware('account_switch');
          }

          const devModeEnabled = Boolean(
            usePreferencesStore.getState().developerMode
          );

          const liveRepoStates = deviceRepository.getLastKnownChannelStates();
          const hasLiveRepoStates = Object.keys(liveRepoStates).length > 0;
          const hasLiveHardwareConnection =
            options?.disconnectHardware === false &&
            !curr.isDemoMode &&
            (curr.hasLiveHardwareTruth ||
              hasLiveRepoStates ||
              curr.connectionLifecycle === 'connected' ||
              deviceRepository.getConnectionLifecycle() === 'connected');

          const preserveActiveTransport =
            options?.disconnectHardware === false &&
            (hasLiveHardwareConnection ||
              (devModeEnabled && curr.autoFallbackActive) ||
              (devModeEnabled && curr.isDemoMode) ||
              curr.connectionLifecycle === 'connected' ||
              curr.isProbingHardware);

          const nextManualOverride =
            !devModeEnabled || hasLiveHardwareConnection
              ? false
              : Boolean(snapshot.manualDemoOverride);
          const nextIsDemoMode =
            !devModeEnabled || hasLiveHardwareConnection
              ? false
              : nextManualOverride
                ? true
                : preserveActiveTransport
                  ? curr.isDemoMode
                  : false;
          const nextTransportEnv: TransportEnvironment = nextIsDemoMode
            ? 'mock'
            : 'hardware';
          const nextAutoFallbackActive =
            devModeEnabled &&
            !hasLiveHardwareConnection &&
            !nextManualOverride &&
            preserveActiveTransport
              ? curr.autoFallbackActive
              : false;
          const nextConnectionLifecycle = hasLiveHardwareConnection
            ? 'connected'
            : options?.disconnectHardware === false
              ? curr.connectionLifecycle
              : 'disconnected';
          const nextConnectivity: ConnectivityState = hasLiveHardwareConnection
            ? 'online'
            : nextIsDemoMode
              ? snapshot.simulation?.offlineMode
                ? 'offline'
                : 'online'
              : options?.disconnectHardware === false
                ? curr.connectivity
                : 'offline';

          if (nextIsDemoMode) {
            deviceRepository.disconnectHardware(
              translate('common:notices.demoModeActiveTitle')
            );
          }
          setDeviceTransport(nextTransportEnv);
          set({
            deviceInfo: {
              ...snapshot.deviceInfo,
              transportMode: hasLiveHardwareConnection
                ? curr.deviceInfo.transportMode
                : nextIsDemoMode
                  ? 'local-mock'
                  : snapshot.deviceInfo.transportMode,
              signalStrength: hasLiveHardwareConnection
                ? 'Excellent'
                : snapshot.deviceInfo.signalStrength,
            },
            outlets: snapshot.outlets.map((o) => {
              const liveOutlet = hasLiveHardwareConnection
                ? curr.outlets.find((co) => co.id === o.id)
                : undefined;
              const repoState = hasLiveHardwareConnection
                ? liveRepoStates[o.channelNumber]
                : undefined;
              return {
                ...o,
                isOn:
                  repoState !== undefined
                    ? repoState
                    : liveOutlet
                      ? liveOutlet.isOn
                      : o.isOn,
                settings: { ...o.settings },
                commandStatus: 'idle',
                lastError: null,
              };
            }),
            hasLiveHardwareTruth:
              options?.disconnectHardware === false
                ? curr.hasLiveHardwareTruth || hasLiveRepoStates
                : false,
            hardwareSyncedAt:
              options?.disconnectHardware === false
                ? curr.hardwareSyncedAt
                : null,
            manualDemoOverride: nextManualOverride,
            autoFallbackEnabled: devModeEnabled
              ? Boolean(snapshot.autoFallbackEnabled)
              : false,
            pairedDeviceId: snapshot.pairedDeviceId ?? null,
            connectionMode:
              !devModeEnabled && snapshot.connectionMode === 'demo'
                ? 'smartnest'
                : (snapshot.connectionMode ??
                  (nextManualOverride ? 'demo' : 'smartnest')),
            telemetry:
              options?.disconnectHardware === false
                ? curr.telemetry
                : { ...INITIAL_TELEMETRY },
            sensorsReady:
              options?.disconnectHardware === false ? curr.sensorsReady : false,
            currentAmps:
              options?.disconnectHardware === false ? curr.currentAmps : null,
            powerWatts:
              options?.disconnectHardware === false ? curr.powerWatts : null,
            totalCurrentAmps:
              options?.disconnectHardware === false
                ? curr.totalCurrentAmps
                : null,
            totalAmps:
              options?.disconnectHardware === false ? curr.totalAmps : 0,
            totalWatts:
              options?.disconnectHardware === false ? curr.totalWatts : 0,
            temperature:
              options?.disconnectHardware === false ? curr.temperature : null,
            temperatureC:
              options?.disconnectHardware === false ? curr.temperatureC : null,
            voltage:
              options?.disconnectHardware === false ? curr.voltage : null,
            overcurrentCut:
              options?.disconnectHardware === false
                ? curr.overcurrentCut
                : false,
            safetyAlert:
              options?.disconnectHardware === false ? curr.safetyAlert : 'OK',
            simulation: {
              ...DEFAULT_SIMULATION_CONFIG,
              ...snapshot.simulation,
              latencyMs: 0,
              failNextCommand: false,
            },
            isDemoMode: nextIsDemoMode,
            transportEnvironment: nextTransportEnv,
            autoFallbackActive: nextAutoFallbackActive,
            isProbingHardware:
              options?.disconnectHardware === false
                ? curr.isProbingHardware
                : false,
            connectionLifecycle: nextConnectionLifecycle,
            connectionDetail:
              options?.disconnectHardware === false
                ? curr.connectionDetail
                : null,
            connectivity: nextConnectivity,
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
      version: 5,
      storage: createJSONStorage(() => persistentStorage),
      migrate: (persistedState: unknown, version: number) => {
        const prev = (persistedState ?? {}) as Partial<DeviceState>;
        const devModeActive = Boolean(
          usePreferencesStore.getState().developerMode
        );
        const sanitizedOutlets = Array.isArray(prev.outlets)
          ? prev.outlets.map((o) => {
              const cleaned = (o.name ?? '').replace(/\s{2,}/g, ' ').trim();
              const isConfigured =
                o.isConfigured === false ? false : cleaned.length > 0;
              return {
                ...o,
                isConfigured,
                name: isConfigured
                  ? /^coffee\s+machein$/i.test(cleaned)
                    ? 'Coffee Machine'
                    : cleaned
                  : '',
              };
            })
          : prev.outlets;
        const sanitizedDeviceInfo = prev.deviceInfo
          ? {
              ...prev.deviceInfo,
              name: (prev.deviceInfo.name ?? '').replace(/\s{2,}/g, ' ').trim(),
              room: (prev.deviceInfo.room ?? '').replace(/\s{2,}/g, ' ').trim(),
              firmwareVersion:
                !devModeActive &&
                /\(mock\)/i.test(prev.deviceInfo.firmwareVersion ?? '')
                  ? DEFAULT_DEVICE_INFO.firmwareVersion
                  : prev.deviceInfo.firmwareVersion,
              transportMode:
                !devModeActive && prev.deviceInfo.transportMode === 'local-mock'
                  ? ('hardware-smartnest' as const)
                  : prev.deviceInfo.transportMode,
            }
          : prev.deviceInfo;

        const keepDemoFlags = version >= 5 && devModeActive;
        return {
          ...prev,
          deviceInfo: sanitizedDeviceInfo,
          outlets: sanitizedOutlets,
          isDemoMode: keepDemoFlags ? Boolean(prev.isDemoMode) : false,
          transportEnvironment: keepDemoFlags
            ? (prev.transportEnvironment ?? 'hardware')
            : ('hardware' as const),
          manualDemoOverride: keepDemoFlags
            ? (prev.manualDemoOverride ?? false)
            : false,
          autoFallbackEnabled: keepDemoFlags
            ? (prev.autoFallbackEnabled ?? false)
            : false,
          connectionMode:
            !keepDemoFlags && prev.connectionMode === 'demo'
              ? ('smartnest' as const)
              : (prev.connectionMode ?? 'smartnest'),
          simulation: {
            ...DEFAULT_SIMULATION_CONFIG,
            ...(keepDemoFlags ? (prev.simulation ?? {}) : {}),
            latencyMs: 0,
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
        savedHardwareOutletsBackup: state.savedHardwareOutletsBackup
          ? cloneOutletsSnapshot(state.savedHardwareOutletsBackup)
          : null,
        lastSyncedAt: state.lastSyncedAt,
        manualDemoOverride: state.manualDemoOverride,
        autoFallbackEnabled: state.autoFallbackEnabled,
        pairedDeviceId: state.pairedDeviceId,
        smartnestOutletDeviceIds: state.smartnestOutletDeviceIds,
        connectionMode: state.connectionMode,
        // Persist non-volatile port limits & daily kWh only; never persist stale live readings
        // (`temperatureC`, `voltage`, `totalCurrentAmps`, `amps`, `watts`) across offline boots.
        telemetry: {
          ...INITIAL_TELEMETRY,
          maxTotalA: state.telemetry.maxTotalA,
          totalKwh: state.telemetry.totalKwh,
          ports: state.telemetry.ports.map((p) => ({
            ...p,
            a: null,
            w: null,
            currentAmps: null,
            powerWatts: null,
          })) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry],
        },
        currentAmps: null,
        powerWatts: null,
        totalCurrentAmps: null,
        temperature: null,
        temperatureC: null,
        voltage: null,
        overcurrentCut: state.overcurrentCut,
        safetyAlert: state.safetyAlert,
        simulation: {
          ...state.simulation,
          failNextCommand: false,
        },
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
      merge: (persistedState, currentState) => {
        const rawPersisted = (persistedState ?? {}) as Partial<DeviceState>;
        const liveRepoStates = deviceRepository.getLastKnownChannelStates();
        const hasLiveTruth =
          currentState.hasLiveHardwareTruth ||
          deviceRepository.hasReceivedLiveHardwareState() ||
          Object.keys(liveRepoStates).length > 0;
        const clampedPersistedPorts = Array.isArray(rawPersisted.telemetry?.ports)
          ? (rawPersisted.telemetry.ports.map((p) => ({
              ...p,
              a: hasLiveTruth ? (p?.a ?? null) : null,
              w: hasLiveTruth ? (p?.w ?? null) : null,
              currentAmps: hasLiveTruth ? (p?.currentAmps ?? p?.a ?? null) : null,
              powerWatts: hasLiveTruth ? (p?.powerWatts ?? p?.w ?? null) : null,
              maxA: clampPortLimitAmps(p?.maxA ?? DEFAULT_PORT_LIMIT_AMPS),
            })) as [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry])
          : undefined;
        const persisted: Partial<DeviceState> = {
          ...rawPersisted,
          ...(!hasLiveTruth
            ? {
                isHardwareOnline: false,
                lastSeenTimestamp: null,
                sensorsReady: false,
                currentAmps: null,
                powerWatts: null,
                totalCurrentAmps: null,
                totalAmps: 0,
                totalWatts: 0,
                temperature: null,
                temperatureC: null,
                voltage: null,
              }
            : {}),
          ...(rawPersisted.telemetry && clampedPersistedPorts
            ? {
                telemetry: hasLiveTruth
                  ? {
                      ...INITIAL_TELEMETRY,
                      ...rawPersisted.telemetry,
                      ports: clampedPersistedPorts,
                    }
                  : {
                      ...INITIAL_TELEMETRY,
                      maxTotalA:
                        rawPersisted.telemetry.maxTotalA ?? MAX_TOTAL_STRIP_AMPS,
                      totalKwh: rawPersisted.telemetry.totalKwh ?? 0,
                      ports: clampedPersistedPorts,
                    },
                ports: clampedPersistedPorts,
                portLimits: normalizePortLimitsTuple(
                  clampedPersistedPorts.map((p) => p.maxA)
                ),
              }
            : {}),
        };

        if (!hasLiveTruth || !Array.isArray(persisted.outlets)) {
          return {
            ...currentState,
            ...persisted,
          };
        }

        const mergedOutlets = persisted.outlets.map((po) => {
          const liveCurr = currentState.outlets.find((co) => co.id === po.id);
          const repoVal = liveRepoStates[po.channelNumber];
          return {
            ...po,
            isOn:
              repoVal !== undefined
                ? repoVal
                : liveCurr
                  ? liveCurr.isOn
                  : po.isOn,
          };
        });

        return {
          ...currentState,
          ...persisted,
          outlets: mergedOutlets,
          hasLiveHardwareTruth: true,
          hardwareSyncedAt:
            currentState.hardwareSyncedAt ??
            deviceRepository.getLastHardwareSyncedAt(),
        };
      },
    }
  )
);

// Keep useDeviceStore.developerModeEnabled strictly synchronized with persisted usePreferencesStore.developerMode
usePreferencesStore.subscribe((prefsState) => {
  const nextDevEnabled = Boolean(prefsState.developerMode);
  if (useDeviceStore.getState().developerModeEnabled !== nextDevEnabled) {
    useDeviceStore.setState({ developerModeEnabled: nextDevEnabled });
  }
});
