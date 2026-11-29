# ElectroNova Smart Power Strip (`D:\sps`) — Architecture & Data Flow Map

> Companion deep-reference to [`AGENTS.md`](./AGENTS.md). Documents state shapes, exported functions, service pipelines, hooks, components, and verification suites across `D:\sps`.

---

## 1. End-to-End Architecture & Data Flows

```
┌────────────────────────────────────────────────────────────────────────────┐
│                           UI & Screen Layer (app/)                         │
│  _layout.tsx -> (tabs)/_layout.tsx -> index.tsx | automation | activity    │
│                                       customize | settings | outlet/[id]   │
└───────────────┬─────────────────────────────────────────┬──────────────────┘
                │                                         │
                ▼                                         ▼
┌───────────────────────────────────────┐ ┌──────────────────────────────────┐
│   Controller, Scheduler & Scenes      │ │       Theme & I18n Engine        │
│  useDeviceController | quickScenes    │ │  useTheme | useTranslation (RTL) │
│  useAutomationScheduler               │ │                                  │
└───────┬───────────────────────────────┘ └───────────────┬──────────────────┘
        │                                                 │
        ▼                                                 ▼
┌─────────────────────┐                     ┌────────────────────────────────┐
│  useDeviceStore     │                     │  usePreferencesStore           │
│  useActivityStore   │                     │  authStore                     │
│  useAutomationStore │                     │  accountSyncService            │
└─────────┬───────────┘                     └─────────────┬──────────────────┘
          │                                               │
          ▼                                               ▼
┌─────────────────────┐                     ┌────────────────────────────────┐
│  DeviceRepository   │                     │  Google OAuth (PKCE)           │
│  DeviceConnectionSvc│                     │  + SecureVault (Tokens)        │
│  (MQTT-WSS / Bridge │                     │  + Supabase user_profiles      │
│   / Smartnest /     │                     │    (Snapshot Pull/Push)        │
│   Mock Simulator)   │                     │                                │
└─────────────────────┘                     └────────────────────────────────┘
```

---

## 2. Zustand Stores (`store/`)

### 2.1 `store/useDeviceStore.ts`
Manages the 4 smart power strip channels, hardware vs. demo transport lifecycle, concurrency locks, and Demo Lab failure simulations.
- **Persistence Key**: `'smartpower-device-store-v2'` (via `services/storage.ts`; excludes transient locks, notices, and hardware secrets).
- **State Shape (`DeviceState`)**:
  - `hasHydrated: boolean`
  - `deviceInfo: DeviceInfo` (`id`, `name`, `room`, `model`, `serialNumber`, `firmwareVersion`, `hardwareRevision`, `networkName`, `ipAddress`, `signalStrength`, `transportMode`)
  - `outlets: Outlet[]` (4 channels: `id: 'outlet-1'..'outlet-4'`, `channelNumber: 1..4`, `order: 0..3`, `isConfigured?: boolean`, `name`, `category`, `icon`, `accentColor`, `isOn`, `commandStatus: 'idle' | 'pending' | 'success' | 'error'`, `lastError`, `lastChangedAt`, `settings: { confirmBeforeOff, protectedFromMasterOff, powerRestoreBehavior }`). Default seed pre-configures only `outlet-1` (`Desk Lamp`) and leaves `outlet-2`..`outlet-4` unassigned (`isConfigured: false`).
  - `connectivity: ConnectivityState` (`'online' | 'offline' | 'syncing'`)
  - `lastSyncedAt: string`
  - `transportEnvironment: TransportEnvironment` (`'mock' | 'hardware'`)
  - `isDemoMode: boolean` (synced with `transportEnvironment === 'mock'`)
  - `manualDemoOverride: boolean` (true when user explicitly locks Demo Mode)
  - `autoFallbackEnabled: boolean` (default `true`)
  - `autoFallbackActive: boolean` (true when boot hardware probe timed out and fell back to Demo Mode while background reconnect continues listening)
  - `isProbingHardware: boolean`
  - `connectionLifecycle: ConnectionLifecycleState` (`'unconfigured' | 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'error'`)
  - `connectionDetail: string | null`
  - `masterCommandStatus: CommandStatus`, `masterError: string | null`, `pendingOutletIds: string[]`, `isSyncing: boolean`
  - `simulation: SimulationConfig` (`offlineMode`, `failNextCommand`, `alwaysFailCommands`, `latencyMs`)
  - `notice: ToastNotice | null`
- **Key Actions**:
  - `initializeConnection(options?)`: Probes default/saved hardware endpoint (`ws://10.0.2.2:8088` on Android within `INITIAL_BOOT_PROBE_TIMEOUT_MS = 2800ms`); falls back to interactive Demo Mode on timeout and auto-recovers to Live Mode when background reconnect succeeds.
  - `toggleOutlet(outletId, explicitTarget?)`: Enforces per-outlet concurrency lock (`CONFLICT` if already pending), dispatches to active service (`HardwareDeviceService` or `MockDeviceService`), awaits hardware ACK before committing in hardware mode, and logs to `useActivityStore`.
  - `setMasterPower(targetState, { overrideProtected })`: Switches all outlets (skipping channels with `settings.protectedFromMasterOff === true` on Master OFF unless `overrideProtected === true`).
  - `syncDevice({ silent })`, `connectHardware(config, credentials, remember)`, `disconnectHardware()`, `setTransportEnvironment(env)`.
  - Customization & Sync: `renameOutlet`, `updateOutletCategory`, `updateOutletIcon`, `updateOutletAccent`, `updateOutletSettings`, `reorderOutlet`, `updateDeviceIdentity`, `applyAccountDeviceSnapshot`.

### 2.2 `store/usePreferencesStore.ts`
Manages localization, RTL/LTR direction, Dark/Light/System theme, LED accent color, confirmation policies, and user profile identity.
- **Persistence Key**: `'smartpower-preferences-v1'`
- **State Shape (`PreferencesState`)**:
  - `language: AppLanguage` (defaults to `'ar'`)
  - `themeMode: ThemeMode` (defaults to `'dark'`)
  - `accentColor: AccentColorId` (defaults to `'amber'`; 6 presets: `'cobalt' | 'cyan' | 'amber' | 'emerald' | 'coral' | 'violet'`)
  - `hasLocalOverride: boolean` & `updatedAt: string | null` (tracks explicit local theme/accent changes so cloud sync never overwrites newer local choices)
  - `haptics: HapticPreference` (`'crisp' | 'subtle' | 'off'`)
  - `confirmations: ConfirmationPreferences` (`confirmMasterOff`, `confirmIndividualOff`, `confirmProtectedOverride`)
  - `profile: UserProfilePreferences` (`displayName`, `homeName`) & `profileAvatar: ProfileAvatarId`
  - `hasCompletedOnboarding: boolean`, `dismissedReleaseVersion: string | null`
- **Key Exports**:
  - `applyPlatformDirection(language)`: Updates `document.documentElement.dir` on Web and enforces `I18nManager.allowRTL(false)` / `forceRTL(false)` on native so JS directional styles (`rowDirection`) control layout without double-mirroring.
  - `setThemeMode`, `setAccentColor`, `setLanguage`, `applyAccountPreferences(prefs)`.

### 2.3 `store/authStore.ts`
Manages Google OAuth authentication state and bridges `accountSyncService` status snapshots to the UI.
- **State Shape (`AuthState`)**:
  - `user: GoogleUser | null` (`id`, `email`, `name`, `givenName`, `familyName`, `avatarUrl`, `emailVerified`)
  - `isAuthenticated: boolean`, `isGuestMode: boolean`, `isLoading: boolean`, `hasRestoredSession: boolean`
  - `isSyncing: boolean`, `syncStatus: CloudSyncStatus` (`'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'conflict'`), `lastSyncedAt: string | null`, `syncError: string | null`, `authError: string | null`, `cloudRevision: number`, `dirty: boolean`
- **Key Actions**:
  - `signInWithGoogle()`, `signOut()`, `continueAsGuest()`, `restoreSession()`, `refreshSession()`, `syncNow()`, `clearErrors()`.

### 2.4 `store/useAutomationStore.ts` & `store/useActivityStore.ts`
- **`useAutomationStore`** (`'smartpower-automation-preview-v1'`): Holds `rules: AutomationRule[]` (`id`, `name`, `description`, `isPreview: true`, `enabled`, `targetType: 'outlet' | 'master'`, `targetOutletId`, `action: 'turn_on' | 'turn_off'`, `time`, `endTime`, `days: Weekday[]`). Actions: `toggleRule`, `addPreviewRule`, `updatePreviewRule`, `deletePreviewRule`, `resetPreviewRules`, `applyAccountRules`.
- **`useActivityStore`** (`'smartpower-activity-v1'`): Holds up to 150 `events: ActivityEvent[]` tagged with `source: 'hardware' | 'demo'`. Actions: `recordEvent`, `clearLogsBySource`, `clearDemoEvents`, `resetDemoEvents`.

---

## 3. Features & Services Layer (`features/`, `services/`)

### 3.1 `features/scenes/quickScenes.ts`
Instant 1-tap preset scene planner and executor (`Work Mode`, `Sleep Mode`, `Gaming / Media`, `Eco Mode`).
- **`QUICK_SCENE_PRESETS`**: Metadata for `'work' | 'sleep' | 'entertainment' | 'eco'`.
- **`planQuickScene(sceneId, outlets)`**: Computes exact outlet transitions while respecting `isOutletConfigured` (ignoring unassigned slots for category-targeted presets) and `protectedFromMasterOff` (preserving all protected devices in `sleep`, and preserving the primary protected device in `eco`).
- **`executeQuickScene(sceneId)`**: Executes transitions via `useDeviceStore.toggleOutlet()`, logs a summary entry to `useActivityStore`, and triggers a localized toast notice.

### 3.2 `services/accountSyncService.ts`, `services/supabaseClient.ts` & `services/googleAuthService.ts`
- **`googleAuthService`**:
  - Implements Google OAuth 2.0 Authorization Code + PKCE flow via `expo-auth-session` and `expo-web-browser`.
  - Verifies ID tokens, fetches user profile, refreshes expired tokens with a 60s leeway, and stores sessions in `secureVault` (`electronova_google_auth_session_v1`).
- **`supabaseClient`**:
  - `getSupabaseClient()`: Lazily initializes `@supabase/supabase-js` targeting table `user_profiles` (`google_user_id`, `email`, `full_name`, `avatar_url`, `settings_snapshot`, `updated_at`), or returns `null` when unconfigured so local/offline mode works without errors.
- **`accountSyncService`**:
  - Isolates storage per user (`sps_profile_<google_user_id>` vs `sps_profile_guest`).
  - `switchAccount(user, options)`: Serializes live changes for the outgoing profile, loads or creates the incoming profile, reconciles with Supabase (`pullAccountFromCloud` / `pushAccountToCloud`), and hydrates `useDeviceStore`, `usePreferencesStore`, and `useAutomationStore`.
  - Strips all hardware credentials/secrets before writing `settings_snapshot`.

### 3.3 `services/deviceRegistryService.ts`, `services/esp32ProvisioningService.ts`, `services/deviceConnectionService.ts` & `services/deviceRepository.ts`
- **`deviceRegistryService`** (`services/deviceRegistryService.ts`):
  - Manages the Supabase `public.devices` table (`id`, `device_id` UNIQUE, `owner_user_id`, `name`, `firmware_version`, `claimed_at`).
  - `claimDevice({ deviceId, name?, firmwareVersion? })`: Inserts a row for `owner_user_id = session.user.id`. On PostgreSQL unique constraint violation (`code === '23505'`), queries ownership: returns `{ ok: true, status: 'already_owned', device }` if owned by the current user, or `{ ok: false, status: 'already_claimed_by_other', errorCode: 'ALREADY_CLAIMED_BY_OTHER' }` if owned by another account. Returns `errorCode: 'AUTH_REQUIRED'` when unauthenticated.
  - `getUserDevices()` & `unclaimDevice(deviceId)`: Multi-phone device discovery and unpairing for the authenticated account.
- **`esp32ProvisioningService`** (`services/esp32ProvisioningService.ts`) & **`Esp32PairingModal`** (`components/device/Esp32PairingModal.tsx`):
  - 4-step RTL-safe Arabic/English SoftAP pairing wizard (`192.168.4.1/info` with 4s `AbortController` timeout, `isClaimed === true` hardware duplicate-claim guard, `createSimulatedEsp32Info` test helper, `POST 192.168.4.1/provision` 2.4GHz Wi-Fi provisioning, and Supabase claiming + HiveMQ Cloud connection).
- **`DeviceConnectionService`**:
  - Self-contained binary MQTT 3.1.1 over WebSocket codec (`encodeMqttConnectPacket`, `encodeMqttSubscribePacket`, `encodeMqttPublishPacket`, `decodeMqttFrames`) + first-class `'electronova_cloud'` HiveMQ Cloud mode (`buildElectronovaCloudTopics`: `electronova/${deviceId}/cmd`, `/state`, `/status`) + JSON Backend Bridge protocol + legacy Smartnest adapter.
  - In `'electronova_cloud'` mode, connects to HiveMQ Cloud over WSS using app-level `.env` credentials (`EXPO_PUBLIC_HIVEMQ_URL`, `EXPO_PUBLIC_HIVEMQ_USERNAME`, `EXPO_PUBLIC_HIVEMQ_PASSWORD`), publishes `{ "type": "outlet", "id": 1..4, "state": true|false }` and `{ "type": "all", "state": true|false }` to `electronova/${deviceId}/cmd`, parses `{ "outlets": [bool,bool,bool,bool], "temp": number, "amps": number, "watts": number, "alert": "OK"|"OVERHEAT"|"OVERLOAD" }` from `electronova/${deviceId}/state`, and tracks `"online"`/`"offline"` LWT presence on `electronova/${deviceId}/status`.
  - Never persists or syncs broker credentials (`username`/`password`) into `settings_snapshot`; persists only non-secret metadata (`pairedDeviceId`, `connectionMode`).
  - Enforces TLS (`wss://`) for remote hosts while permitting plain `ws://` strictly for local LAN / emulator bridge addresses (`localhost`, `127.0.0.1`, `10.0.2.2`, `192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`).
  - Supports command correlation IDs (`command_ack` / `command_nack`), connect/command timeouts, keepalive pings, and exponential backoff auto-reconnection.
- **`smartnestService`**:
  - Legacy adapter mapping the 4 outlets to Smartnest Device IDs (`<deviceId>/directive/powerState` and `<deviceId>/report/powerState`), collapsed inside `"خيارات متقدمة"` (`"Advanced Options"`) in Settings.

---

## 4. Hooks (`hooks/`)

- **`hooks/useDeviceController.ts`**:
  - Computes ordered outlets (`getOrderedOutlets`) and dashboard metrics (`deriveDashboardSummary`: `activeCount`, `standbyCount`, `protectedActiveCount`, `allOn`), checks confirmation policies (`needsOutletOffConfirmation`, `needsMasterOffConfirmation`), and wraps store actions with tactile haptics.
- **`hooks/useAutomationScheduler.ts`**:
  - Evaluates enabled `AutomationRule` entries on a 5-second interval and executes due outlet/master triggers without double-firing within the same minute.
- **`hooks/useTheme.ts`**:
  - Resolves `'dark' | 'light' | 'system'` against device color scheme and the active `AccentColorId` to return memoized `AppTheme` tokens (`colors`, `typography`, `spacing`, `radii`, `shadows`, `layout`, `animations`).

---

## 5. Key UI Components (`components/`)

- **`components/ui/Typography.tsx`**:
  - Global RTL-aware text primitive. On Android (`Platform.OS === 'android'`), maps any `style.fontWeight` to the matching `IBMPlexSansArabic_*` font family, strips `fontWeight`, `fontVariant`, and non-zero `letterSpacing`, sets `includeFontPadding: false`, `textBreakStrategy="simple"`, `allowFontScaling={false}`, and enables `adjustsFontSizeToFit` (`minimumFontScale={0.85}`) whenever `numberOfLines={1}` is passed.
- **`components/device/StripStatusHeader.tsx`**:
  - Hero command card displaying the `ElectronovaLogo` badge lockup, connection status `Badge` (`"وضع تجريبي"` in Demo Mode vs `"الجهاز متصل وجاهز"` only when physical ESP32 hardware is connected), environment chip, strip title, last-sync timestamp, 3-button command bar (`أوضاع سريعة` / `Quick Scenes`, `تعديل` / `Edit`, `تحديث` / `Refresh`), and embedded `InteractiveStripIllustration`.
- **`components/QuickScenesModal.tsx`**:
  - Sleek bottom sheet modal presenting the 4 instant presets (`Work Mode`, `Sleep Mode`, `Gaming / Media`, `Eco Mode`) with live affected-outlet counts and haptic feedback.
- **`components/illustrations/InteractiveStripIllustration.tsx`**:
  - Interactive 4-outlet brushed-aluminum chassis schematic with live animated power bus rails, 3D appliance icons (`DeviceIcon3D`), radial LED halos, and `CH 1`–`CH 4` channel labels.
- **`components/illustrations/OutletSocketIllustration.tsx`**:
  - Strictly visual, non-interactive AC relay & 3-pin socket schematic rendered on `app/outlet/[id].tsx` (`pointerEvents="none"`).
- **`components/device/OutletModule.tsx`** & **`components/device/MasterPowerControl.tsx`**:
  - Individual outlet cards (supporting configured appliances and dashed unassigned `+ Add Device` slots) and master bus actuator with optimistic tactile switches, protection badges, and inline error retry bars.
- **`components/ui/BrandedSplashScreen.tsx`**:
  - 60fps Obsidian splash screen with dual rotating orbital rings, 4-channel sequential power-on animation, and smooth 300ms exit transition.

---

## 6. Automated Verification Suites (`tests/`)

All tests run in Node.js via `npm test` using `tests/ts-loader.mjs` (which stubs React Native platform primitives and resolves TypeScript/JSON modules directly):

1. **`tests/qaVerification.test.ts` (12 Suites)**:
   - Suite 1: Theme & Design System tokens (Dark/Light palettes, 6 LED accents, typography hierarchy, 8pt spacing).
   - Suite 2: `CredentialStorageService` isolation & zero hardcoded secrets.
   - Suite 3: Transport URL validation (TLS enforcement + local LAN `ws://` bridge allowance) & handshake timeout handling.
   - Suite 4: MQTT 3.1.1 over WSS binary packet codec, command ACK correlation, and Smartnest protocol adapter verification.
   - Suite 5: Physical power strip button press real-time state synchronization.
   - Suite 6: Command timeout, hardware NACK rejection, mid-command disconnect, and exponential backoff reconnection.
   - Suite 7: Zustand store concurrency locks (`CONFLICT`), protected channel preservation during Master OFF, failure rollback, outlet reordering, and activity log source separation.
   - Suite 8: Arabic-first localization, RTL/LTR directional style computation, and 100% Arabic/English translation key parity across `common`, `dashboard`, and `settings` namespaces.
   - Suite 9: Quick Scenes presets (`planQuickScene` & `executeQuickScene` for `work`, `sleep`, `entertainment`, `eco`), unassigned outlet handling, and protected critical-device safety.
   - Suite 10: Smart automatic hardware boot probe (`ws://10.0.2.2:8088`), automatic Demo Mode fallback on timeout, seamless background recovery to Live Mode, and manual Demo override lock.
   - Suite 11: Supabase `user_profiles` cloud snapshot pull/push, secret stripping, first-time user seed, offline queue recovery, and database error surfacing.
   - Suite 12: ElectroNova Cloud (`'electronova_cloud'` HiveMQ WSS topic formatting & live telemetry/safety alerts), Supabase `public.devices` claiming & `23505` duplicate-claim rejection (`already_claimed_by_other`), and ESP32 SoftAP `isClaimed: true` hardware duplicate guard.

2. **`tests/authSyncVerification.test.ts` (5 Suites)**:
   - Suite 1: Google OAuth PKCE sign-in, ID token verification, token refresh, and `SecureVault` persistence.
   - Suite 2: Complete per-account isolation (`Account A <-> Account B <-> Guest`) across devices, outlets, preferences, and routines.
   - Suite 3: Multi-device cloud restore, offline dirty queueing, and `409` conflict resolution.
   - Suite 4: Security checks (`403` cross-account rejection, `401` invalid token handling, secret stripping, HTTPS enforcement).
   - Suite 5: Preservation of local Theme (`light`/`dark`) and Accent Color (`hasLocalOverride` + timestamp reconciliation) across login, cloud sync, logout, and app restart.
