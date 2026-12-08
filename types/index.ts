export type AppLanguage = 'ar' | 'en';

export type ThemeMode = 'dark' | 'light' | 'system';

export type ResolvedThemeMode = 'dark' | 'light';

export type AccentColorId =
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'cobalt'
  | 'coral'
  | 'violet';

export type HapticPreference = 'off' | 'subtle' | 'crisp';

export type ApplianceIconId =
  | 'monitor'
  | 'lamp'
  | 'coffee'
  | 'fan'
  | 'tv'
  | 'speaker'
  | 'router'
  | 'laptop'
  | 'printer'
  | 'gamepad'
  | 'plug'
  | 'air-vent'
  | 'refrigerator'
  | 'cpu'
  | 'lightbulb'
  | 'shield';

export type ApplianceCategory =
  | 'Workstation'
  | 'Lighting'
  | 'Kitchen'
  | 'Climate'
  | 'Entertainment'
  | 'Networking'
  | 'Audio'
  | 'General';

export type CommandStatus = 'idle' | 'pending' | 'success' | 'error';

export type ConnectivityState = 'online' | 'offline' | 'syncing';

export interface OutletSettings {
  /** Require confirmation dialog before turning this outlet OFF */
  confirmBeforeOff: boolean;
  /** Keep outlet ON when Master OFF is triggered (protected equipment) */
  protectedFromMasterOff: boolean;
  /** Preview: intended state when hardware power restores */
  powerRestoreBehavior: 'last-state' | 'always-off' | 'always-on';
}

export interface Outlet {
  id: string;
  /** Fixed hardware channel index (1..4) */
  channelNumber: 1 | 2 | 3 | 4;
  /** Display sort order (0..3) customizable by user */
  order: number;
  /** Whether a device has been assigned/named on this outlet slot */
  isConfigured?: boolean;
  name: string;
  category: ApplianceCategory;
  icon: ApplianceIconId;
  accentColor: AccentColorId;
  isOn: boolean;
  /** Optional nominal appliance load rating in watts (preserved across sync) */
  powerRatingWatts?: number;
  commandStatus: CommandStatus;
  lastError: string | null;
  lastChangedAt: string;
  settings: OutletSettings;
}

export interface DeviceInfo {
  id: string;
  name: string;
  room: string;
  model: string;
  serialNumber: string;
  firmwareVersion: string;
  hardwareRevision: string;
  networkName: string;
  ipAddress: string;
  signalStrength: 'Excellent' | 'Good' | 'Fair' | 'Offline';
  transportMode:
    | 'local-mock'
    | 'production-unconfigured'
    | 'hardware-electronova-cloud'
    | 'hardware-mqtt-wss'
    | 'hardware-bridge'
    | 'hardware-smartnest';
}

export type TransportEnvironment = 'mock' | 'hardware';

export type HardwareProtocol =
  | 'electronova_cloud'
  | 'mqtt-wss'
  | 'backend-bridge-wss'
  | 'smartnest';

export type HardwareSafetyAlert =
  | 'OK'
  | 'OVERHEAT'
  | 'OVERCURRENT'
  | 'OVERLOAD';

export type ErrorSubsystem =
  | 'MQTT'
  | 'Provisioning'
  | 'WiFi'
  | 'Supabase'
  | 'Protection'
  | 'Sensor';

export interface DeveloperDiagnosticInfo {
  subsystem: ErrorSubsystem;
  rawError: string;
  code?: string | number;
  topic?: string;
  payload?: string;
  lastTrip?: string;
  timestamp: string;
  formattedText: string;
}

export interface PortTelemetry {
  /** 0-based port index (0..3) corresponding to channelNumber 1..4 */
  i: 0 | 1 | 2 | 3;
  /** Live relay ON/OFF state reported in `report/status` (`ports[0..3].on`) */
  on?: boolean;
  /** Live current in Amps from dedicated ACS712 sensor (null when sensor not ready/faulty) */
  a: number | null;
  /** Live power in Watts (a * voltage, or reported w) */
  w: number | null;
  /** Daily energy consumption in kWh (from ESP32 or local YYYY-MM-DD accumulator fallback) */
  kwh: number;
  /** Synchronized alias for `a` (live current in Amps) */
  currentAmps?: number | null;
  /** Synchronized alias for `w` (live power in Watts) */
  powerWatts?: number | null;
  /** Synchronized alias for `kwh` (daily energy in kWh) */
  energyKwh?: number;
  /** Configured software overcurrent trip threshold (0.5 A .. 9.0 A, default 9.0 A) */
  maxA: number;
  /** True when this specific port tripped due to overcurrent and is locked OFF */
  tripped: boolean;
  /** Recorded current (A) at the moment of overcurrent trip */
  tripAmps?: number | null;
  /** True when this port's ACS712 current sensor is healthy */
  sensorOk: boolean;
}

export interface HardwareTelemetrySnapshot {
  deviceId?: string;
  firmware?: string;
  sensorsReady: boolean;
  sensorFault: boolean;
  temp: number | null;
  tempExt: number | null;
  tempEsp: number | null;
  tempDanger: number;
  thermalCut: boolean;
  thermalCooldownSec: number;
  lastTrip: string;
  uptime: number | null;
  online: boolean;
  ports: [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry];
  amps: number | null;
  watts: number | null;
  /** Live total strip current across all 4 ports in Amps (`v3.2.0-esp32` or fallback sum) */
  totalA: number;
  /** Live total strip power across all 4 ports in Watts (`v3.2.0-esp32` or fallback sum) */
  totalW: number;
  /** Total daily strip energy in kWh (`v3.2.0-esp32` or fallback sum) */
  totalKwh: number;
  /** Master strip current capacity in Amps (default 14.0 A) */
  maxTotalA: number;
  /** True when total strip current exceeded `maxTotalA` (14A) and cut off all 4 sockets */
  totalOverload: boolean;
  voltage: number | null;
  overcurrentCut: boolean;
  alert: HardwareSafetyAlert;
  updatedAt: string | null;
}

export type SmartnestOutletMap = Record<'1' | '2' | '3' | '4', string>;

export type ConnectionLifecycleState =
  | 'unconfigured'
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface HardwareConnectionConfig {
  protocol: HardwareProtocol;
  /** Secure WebSocket endpoint (wss://...) for MQTT-over-WSS, Smartnest, or Backend Bridge */
  endpointUrl: string;
  /** Optional HTTPS REST base URL when using a secure backend bridge */
  restBaseUrl?: string;
  /** Target physical smart power strip identifier */
  deviceId: string;
  /** Base topic or resource prefix (e.g. smartpower/sp-strip-s4-01) */
  topicPrefix: string;
  /** Smartnest 1:1 mapping from strip channel ('1'..'4') to Smartnest Device ID */
  smartnestOutletDeviceIds?: SmartnestOutletMap;
  /** Connection handshake timeout in milliseconds */
  connectTimeoutMs: number;
  /** Command acknowledgment timeout in milliseconds */
  commandTimeoutMs: number;
  /** Automatically reconnect with exponential backoff on drop */
  autoReconnect: boolean;
  /** Optional base reconnect backoff delay in ms (default: 3000ms) */
  reconnectBaseDelayMs?: number;
  /** Optional minimum spacing between outbound MQTT publishes in ms (default: 500ms for Smartnest rate-limit protection) */
  publishSpacingMs?: number;
  /** Optional ESP32 heartbeat watchdog timeout in ms (default: 35000ms) */
  heartbeatWatchdogMs?: number;
}

export interface HardwareCredentials {
  username?: string;
  passwordOrToken?: string;
  clientId?: string;
}

export type HardwareEventOrigin =
  | 'physical_button'
  | 'remote_command'
  | 'boot_restore'
  | 'telemetry_sync';

export interface HardwareInboundMessage {
  type:
    | 'outlet_state_changed'
    | 'full_state_snapshot'
    | 'command_ack'
    | 'command_nack'
    | 'device_online'
    | 'device_offline';
  commandId?: string;
  origin?: HardwareEventOrigin;
  channelNumber?: 1 | 2 | 3 | 4;
  isOn?: boolean;
  /** Map of channelNumber (1..4) to actual relay state */
  channelStates?: Partial<Record<1 | 2 | 3 | 4, boolean>>;
  firmwareVersion?: string;
  ipAddress?: string;
  networkName?: string;
  signalStrength?: 'Excellent' | 'Good' | 'Fair' | 'Offline';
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
  authFailed?: boolean;
  returnCode?: number;
  errorMessage?: string;
  topic?: string;
  rawPayload?: string;
  retained?: boolean;
  isLiveHeartbeat?: boolean;
  timestamp: string;
}

export interface SimulationConfig {
  /** Simulates device disconnected / unreachable */
  offlineMode: boolean;
  /** Fail the next command once, then auto-reset */
  failNextCommand: boolean;
  /** Persistent failure mode: every command fails */
  alwaysFailCommands: boolean;
  /** Simulated round-trip network latency in ms */
  latencyMs: number;
}

export type ActivityEventSource = 'demo' | 'hardware';

export type ActivityEventType =
  | 'outlet_on'
  | 'outlet_off'
  | 'master_on'
  | 'master_off'
  | 'protection_trip'
  | 'protection_unlock'
  | 'sync'
  | 'command_failed'
  | 'connection_changed'
  | 'customization';

export type ActivityEventOutcome = 'success' | 'failure' | 'info';

export interface ActivityEvent {
  id: string;
  source: ActivityEventSource;
  type: ActivityEventType;
  outcome: ActivityEventOutcome;
  title: string;
  description: string;
  timestamp: string;
  outletId?: string;
  channelNumber?: number;
}

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type AutomationAction = 'turn_on' | 'turn_off' | 'time_window';

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  /** Explicitly marks that live hardware scheduling is not yet active */
  isPreview: true;
  enabled: boolean;
  targetType: 'outlet' | 'master';
  targetOutletId?: string;
  action: AutomationAction;
  time: string; // e.g. "07:30" (Start Time for time_window)
  endTime?: string; // e.g. "10:30" (End Time for time_window)
  days: Weekday[];
}

export interface CommandResult<T = void> {
  ok: boolean;
  data?: T;
  errorCode?:
    | 'OFFLINE'
    | 'TIMEOUT'
    | 'HARDWARE_REJECTED'
    | 'CONFLICT'
    | 'NOT_IMPLEMENTED'
    | 'UNCONFIGURED'
    | 'AUTH_FAILED';
  errorMessage?: string;
  timestamp: string;
}

export type ProfileAvatarId =
  | 'smart-home'
  | 'apartment'
  | 'studio'
  | 'gaming'
  | 'office'
  | 'energy'
  | 'user'
  | 'initials';

export interface UserProfilePreferences {
  displayName: string;
  homeName: string;
}

export interface ConfirmationPreferences {
  confirmMasterOff: boolean;
  confirmIndividualOff: boolean;
  confirmProtectedOverride: boolean;
}

export interface GoogleUser {
  /** Google OpenID `sub` identifier (stable immutable primary identity) */
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface GoogleAuthTokens {
  accessToken: string;
  idToken: string | null;
  refreshToken: string | null;
  expiresAt: number;
  issuedAt: number;
  tokenType?: string;
  scope?: string;
}

export interface GoogleAuthSession {
  user: GoogleUser;
  tokens: GoogleAuthTokens;
}

export type GoogleAuthErrorCode =
  | 'CANCELLED'
  | 'MISSING_CONFIG'
  | 'OAUTH_ERROR'
  | 'INVALID_TOKEN'
  | 'EXPIRED_TOKEN'
  | 'SESSION_REVOKED'
  | 'NETWORK_ERROR'
  | 'IN_FLIGHT';

export type CloudSyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error';

export interface AccountDeviceSettings {
  deviceInfo: DeviceInfo;
  outlets: Outlet[];
  manualDemoOverride: boolean;
  autoFallbackEnabled: boolean;
  simulation: SimulationConfig;
  pairedDeviceId?: string | null;
  connectionMode?: HardwareProtocol | 'demo';
}

export interface AccountConnectionPreferences {
  protocol: HardwareProtocol;
  endpointUrl: string;
  restBaseUrl?: string;
  deviceId: string;
  topicPrefix: string;
  connectTimeoutMs: number;
  commandTimeoutMs: number;
  autoReconnect: boolean;
  reconnectBaseDelayMs?: number;
  pairedDeviceId?: string | null;
  connectionMode?: HardwareProtocol | 'demo';
}

export interface AccountSmartNestSettings {
  username?: string;
  outletDeviceIds: SmartnestOutletMap;
  autoSyncState: boolean;
}

export interface AccountAppPreferences {
  hasCompletedOnboarding: boolean;
  language: AppLanguage;
  themeMode: ThemeMode;
  accentColor: AccentColorId;
  haptics: HapticPreference;
  confirmations: ConfirmationPreferences;
  profile: UserProfilePreferences;
  profileAvatar: ProfileAvatarId;
  dismissedReleaseVersion: string | null;
  hasLocalOverride?: boolean;
  updatedAt?: string | null;
}

export interface AccountProfile {
  userId: string;
  schemaVersion: number;
  revision: number;
  updatedAt: string;
  deviceSettings: AccountDeviceSettings;
  routines: AutomationRule[];
  connectionPreferences: AccountConnectionPreferences;
  smartNestSettings: AccountSmartNestSettings;
  appPreferences: AccountAppPreferences;
}

export interface AccountProfileVersionInfo {
  userId: string;
  schemaVersion: number;
  revision: number;
  updatedAt: string;
}

export interface AccountSyncCacheMeta {
  profileKey: string;
  schemaVersion: number;
  revision: number;
  baseRevision: number;
  dirty: boolean;
  dirtyAt: string | null;
  lastSyncedAt: string | null;
}
