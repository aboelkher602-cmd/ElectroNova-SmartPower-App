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
    | 'hardware-mqtt-wss'
    | 'hardware-bridge'
    | 'hardware-smartnest';
}

export type TransportEnvironment = 'mock' | 'hardware';

export type HardwareProtocol =
  | 'mqtt-wss'
  | 'backend-bridge-wss'
  | 'smartnest';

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
  errorMessage?: string;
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
  voiceFeedbackEnabled: boolean;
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
