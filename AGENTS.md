# ElectroNova Smart Power Strip (`D:\sps`) — Master Agent Context

> **AGENT EFFICIENCY RULE (MANDATORY)**
> 1. Read **this file first**. It is the project memory and fast-start map.
> 2. Jump **directly** to the exact file paths listed below. Do **NOT** scan unrelated directories, `node_modules/`, `android/build/`, or re-read the whole repo.
> 3. Big files — open only the line range you need (use `Select-String` / grep for the symbol first):
>    `services/deviceConnectionService.ts` (~3.7k lines), `store/useDeviceStore.ts` (~3.9k), `services/smartnestService.ts` (~2.4k), `tests/qaVerification.test.ts` (~5.9k), `services/deviceRepository.ts` (~1.1k).
> 4. For deep signatures / state shapes / service flows see [`ARCHITECTURE_MAP.md`](./ARCHITECTURE_MAP.md); for IoT background see [`IOT_INTEGRATION_ARCHITECTURE.md`](./IOT_INTEGRATION_ARCHITECTURE.md); design tokens in [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md).
> 5. When you change an architectural contract (topics, commands, IDs, timeouts, file locations), **update this file in the same turn**.
> 6. There is no `AGENT.md`; this `AGENTS.md` is the single source of truth.

---

## 1. Project Overview & Tech Stack

- **Product**: **ElectroNova SmartPower S4** (`com.smartpower.stripmobile`) — mobile command center for a 4-channel ESP32 smart power strip. Arabic-first RTL UI, interactive 3D strip schematic, Quick Scenes, routines, per-port current limits/overcurrent trips, thermal cut, Google + Supabase cloud profile sync, live MQTT hardware control with Demo Mode fallback.
- **Framework**: Expo SDK 58 (`~58.0.26`), React Native `0.88.1` (New Architecture / Fabric), React `19.3.0`, TypeScript `~6.0.3`, Expo Router `~58.0.32`.
- **State**: Zustand `^5.1.0` + AsyncStorage persistence (`services/storage.ts`); secrets isolated in `expo-secure-store` (`services/secureVault.ts`, `services/credentialStorage.ts`).
- **i18n**: i18next AR/EN (`i18n/index.ts`, `locales/{ar,en}/{common,dashboard,settings}.json`, 100% key parity). Default language `ar`.
- **Auth & Sync**: Google OAuth PKCE (`expo-auth-session`) → `supabase.auth.signInWithIdToken` → Supabase `user_profiles` (profile sync) + `public.devices` (ownership registry, RLS by `auth.uid()`).
- **IoT transports** (`HardwareProtocol`):
  - `'smartnest'` — **primary live path**. Smartnest broker (`tcp://smartnest.cz:1883` via native Android TCP module; WSS fallback `wss://smartnest.cz/mqtt`). Topics anchored on 24-char Smartnest Device IDs.
  - `'electronova_cloud'` — EMQX Cloud over WSS (`electronova/${deviceId}/cmd|state|status`) with `.env` app-level credentials.
  - `'mqtt-wss'` / bridge — generic MQTT-over-WSS and local LAN bridge (`bridge/smartnest-bridge.js`, `ws://0.0.0.0:8088`, Android emulator `ws://10.0.2.2:8088`).
  - `'demo'` / mock — `services/mockDeviceService.ts` (Demo Mode, Demo Lab simulation).
- **Native Android**: Kotlin `MqttTcpModule` (Eclipse Paho `mqttv3:1.2.5`) exposed to JS via `services/nativeMqttTcpTransport.ts`; injected by Expo config plugin `plugins/withNativeMqttTcp.js`.

---

## 2. Complete Directory & File Map

### Root
- `app.json` (Expo config; `plugins` includes `./plugins/withNativeMqttTcp`), `eas.json`, `package.json`, `tsconfig.json`, `eslint.config.js`, `.env` / `.env.example`.
- Docs: `AGENTS.md` (this), `ARCHITECTURE_MAP.md`, `IOT_INTEGRATION_ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `PROJECT_STRUCTURE.md`, `GOOGLE_AUTH_SETUP.md`, `README.md`.

### Navigation & Screens (`app/`)
- `app/_layout.tsx` — Root layout: `useFonts` (`IBMPlexSansArabic_400Regular/500Medium/600SemiBold/700Bold`), `RootErrorBoundary`, `<Stack>` mounted **unconditionally from frame 0**, `BrandedSplashScreen` overlay, `ToastOverlay`, startup hydration / auth / connection init.
- `app/(tabs)/_layout.tsx` — Custom 5-tab bar (`المقابس`, `الروتين`, `النشاط`, `المظهر`, `الإعدادات`).
- `app/(tabs)/index.tsx` — Main dashboard: hero header, transport strip, status banners (including 14A master overload + `UNLOCK`), Master Power, compact `totalA / 14A` entry card → `/total-current`, outlet modules (live mode shows only **bound** sockets via `getVisibleLiveOutlets()`), safety/activity card, Quick Scenes modal. Toggles call `executeToggleOutlet(outlet.id)` (always by **id**).
- `app/(tabs)/automation.tsx` — Routines / time windows (`useAutomationStore`).
- `app/(tabs)/activity.tsx` — Hardware vs Demo activity timeline (`useActivityStore`).
- `app/(tabs)/customize.tsx` — Outlet order/identity editor (+ Add Device for unassigned slots), theme mode, 6 LED accents, haptics.
- `app/(tabs)/settings.tsx` — Google sync card, identity, language, Live Hardware vs Demo pairing (Smartnest / MQTT-WSS / Bridge / ElectroNova Cloud), Smartnest Device ID slots, Demo Lab.
- `app/outlet/[id].tsx` — Per-outlet detail (circuit schematic, power button, confirm-before-off, master-off protection, power-restore policy, `0.5A..9.0A` port limit, diagnostics).
- `app/total-current.tsx` — Dedicated Total Strip Current monitoring screen: `14.0A` semi-circular hero gauge (`<11A` green, `11–13A` amber, `>13A` red/tripped), 2×2 metrics (`W`, `kWh`, `220V`, safe headroom `A`), 14A Master Protection card + `UNLOCK` button, and 4-socket contribution breakdown (`9A` per-port progress + `%` share of `14A`).
- `app/onboarding.tsx`, `app/diagnostics.tsx` (DEV · MQTT logs), `app/about.tsx`, `app/release-notes.tsx`, `app/oauthredirect.tsx`.

### Zustand Stores (`store/`)
- `store/useDeviceStore.ts` — **Core device state**: `outlets` (4 fixed: `outlet-1..4` ↔ `channelNumber 1..4`; `order` is display-only), `deviceInfo`, `connectivity`, `transportEnvironment` (`'mock'|'hardware'`), `isDemoMode`, `manualDemoOverride`, `autoFallbackEnabled/Active`, `connectionLifecycle`, `connectionMode`, `pairedDeviceId`, `smartnestOutletDeviceIds` (fixed 4-slot map), `mqttConnected`, `espOnline`, `hardwareOfflineReason`, telemetry (`temp`, `ports[0..3]`, `totalAmps`, `totalWatts`, `totalKwh`, `maxTotalAmps = 14.0`, `totalOverload`, `thermalCut`, …), `safetyAlert`, concurrency locks (`pendingOutletIds`, `masterCommandStatus`). Key actions: `toggleOutlet(outletId, target?)`, `setMasterPower`, `getVisibleLiveOutlets`, `reorderOutlet`, `setPortCurrentLimit`, `unlockTrippedPort`, `unlockTotalOverload`, `setDemoPortCurrents`. Exports `OPTIMISTIC_IN_FLIGHT_GUARD_MS = 2500` and the optimistic guard helpers (`setOptimisticOutletGuard`, `shouldGuardOptimisticOutlet`). Inbound hardware events handled in `deviceRepository.onHardwareStateSync(...)` (~L706).
- `store/usePreferencesStore.ts` — `language` (`'ar'`), `themeMode` (`'dark'`), `accentColor` (`'amber'`), `hasLocalOverride`, `updatedAt`, `haptics`, `confirmations`, `profile`, `profileAvatar`.
- `store/authStore.ts` — Google session, `isAuthenticated`, `isGuestMode`, `syncStatus`, `cloudRevision`, `dirty`, `signInWithGoogle`, `signOut`, `syncNow`.
- `store/useAutomationStore.ts` — Routine `rules` CRUD.
- `store/useActivityStore.ts` — Activity log (`events`, max 150, `source: 'hardware'|'demo'`), `recordEvent`.

### Services (`services/`)
- `services/smartnestService.ts` — **Smartnest protocol adapter** (pure functions). Key exports: `resolvePrimarySmartnestDeviceId`, `resolveSmartnestClientId`, `buildSmartnestDirectiveStatusTopic`, `channelToRelayIndex`, `buildSmartnestRelayDirective`, **`buildSmartnestDirectivesForCommand`** (outlet/master → `RELAY:<i>`), `buildSmartnestRelayFallbackDirective`, `buildSmartnestStatusCheckDirective` (`STATUS`), `buildSmartnestSetDevicesDirective`, `buildSmartnestSetLimitsDirective` (`0.5..9.0A`), `buildSmartnestUnlockPortDirective` (`UNLOCK_PORT:<i>`), `buildSmartnestUnlockAllDirective` (`UNLOCK`), `buildSmartnestSubscriptionTopics`, `buildSmartnestReportStateDirectives`, **`parseSmartnestInboundMessage`** (report/online/powerState/ssid/… → `HardwareInboundMessage`), `validateSmartnestConfig`, watchdog constants (`ESP32_HEARTBEAT_PROBE_MS`, `ESP32_HEARTBEAT_WATCHDOG_MS`, `ESP32_TELEMETRY_WATCHDOG_GRACE_MS`, `ESP32_POST_PROBE_GRACE_MS`), `SMARTNEST_MIN_PUBLISH_SPACING_MS = 500`, plus the Smartnest WebView auto-connect capture helpers.
- `constants/smartnest.ts` — **ID & default rules**: `getPrimarySmartnestDeviceId`, `getAppSmartnestClientId` / `getOrCreateSmartnestMqttClientId` / `hydrateOrCreateSmartnestClientId` (persisted dynamic `electronova-<10chars>` MQTT `clientId`, `<= 23` safe ASCII chars), `isValidAppMqttClientId` (permits dynamic IDs and configured 24-hex registered Smartnest Device IDs), `isValidRegisteredSmartnestDeviceId`, `resolveRegisteredSmartnestFallbackClientId`, `inspectSmartnestOutletMap`, `resolveDynamicSmartnestOutletMap`, `normalizeSmartnestOutletMap`, `smartnestOutletMapToArray` (fixed 4-tuple), `isElectroNovaStripSerial` (`EN-ESP32-*`/`sp-strip-*` are never Smartnest IDs), `SMARTNEST_DEFAULT_USERNAME` (`nour`), `SMARTNEST_DEFAULT_API_KEY`, `SMARTNEST_ESP32_DEFAULT_OUTLET_IDS` (`6aff5889e52f7e8a70f6984f`, `6aff58e1e52f7e8a70f69851`, `6aff58f3e52f7e8a70f69852`, `6b0b3634e52f7e8a70f6988a` — initial empty-state fallback only), `resolveSmartnestCredentialsWithDefaults`, `resolveSmartnestOutletMapWithDefaults`, endpoints (`SMARTNEST_TCP_ENDPOINT`, `SMARTNEST_WSS_FALLBACK_ENDPOINT`).
- `services/deviceConnectionService.ts` — Transport engine: native TCP session vs WebSocket MQTT 3.1.1 codec (`encodeMqtt*Packet`, `decodeMqttFrames`), connect/reconnect, `clientId` resolution (~L2343 native, ~L2603 WS), subscriptions, 500ms publish rate-limiter (`transmitMqttPublish`), `publishCommand` (Smartnest branch ~L3450–3610, ElectroNova Cloud branch after), **`normalizeInboundHardwarePayload`** (JSON `report/status` → `channelStates` by `port.i` + `v3.2.0-esp32` `totalA/W/Kwh`, `maxTotalA`, `totalOverload`, `OVERLOAD_16A`/`OVERLOAD_15A`/`OVERLOAD_14A`), ESP32 heartbeat watchdog (`checkEspHeartbeatWatchdog`, `markEspHeartbeat`, `setEspOnline`), `logDiagnostic`, `buildElectronovaCloudTopics`.
- `services/deviceRepository.ts` — Command correlation: fixed `outletIdToChannel` / `channelToOutletId` maps, `setOutletState`, `setMasterPower` (filters to bound channels in Smartnest mode, keeps channel numbers), `syncDeviceState`, pending-command registry with `commandTimeoutMs`, `findMatchingPendingCommands` (resolves by `channelNumber` from powerState or `channelStates` from report/status), `onHardwareStateSync`, `publishStatusCheck`, `publishPortLimits`, `publishUnlockPort`, `publishUnlockAll`, `publishSmartnestSetDevices`.
- `services/credentialStorage.ts` — `DEFAULT_COMMAND_TIMEOUT_MS = 12000`, `buildSmartnestConnectionConfig`, `buildElectronovaCloudConnectionConfig`, `resolveBootHardwareConfig`, `CredentialStorageService` (SecureStore secrets, never synced).
- `services/nativeMqttTcpTransport.ts` — JS bridge to `MqttTcpModule` (`getNativeMqttTcpModule`, `isNativeMqttTcpAvailable`, `subscribeToNativeMqttEvents`, `setNativeMqttTcpModuleOverride` for tests).
- `services/hardwareDeviceService.ts` / `services/mockDeviceService.ts` / `services/serviceRegistry.ts` (`getDeviceService`, `setDeviceTransport`) / `services/deviceService.interface.ts` (`IDeviceService`).
- `services/esp32ProvisioningService.ts` — SoftAP pairing (`http://192.168.4.1/info|scan|provision`, `ESP32_PROVISION_TIMEOUT_MS = 12000`), `validateEsp32DiscoveryInfo`, `normalizeSmartnestDeviceIdsTuple`, `resolveEffectiveSmartnestProvisionBundle` (dynamic persisted → runtime → discovered → initial fallback), `buildEsp32ProvisionPayload`, mobile-data routing detection (`possibleMobileDataRouting`), `ElectroNova-*` self-AP scan filter, and SoftAP reboot/channel-switch transition recovery (`connectionDroppedDuringTransition` when `handlePostProvision` sets `shouldReboot = true`).
- `services/wifiReconnectService.ts` — Post-provision home Wi-Fi reconnect / SoftAP unbind (`HOME_WIFI_RECONNECT_TIMEOUT_MS = 20000`) + bounded 3-attempt MQTT reconnect retry + `ESP32_POST_PROVISION_VERIFY_MS = 20000` Smartnest online verification.
- `services/dailyEnergyService.ts` — Per-port limits (`MIN_PORT_LIMIT_AMPS = 0.5`, `MAX_PORT_LIMIT_AMPS = 9.0`, `DEFAULT_PORT_LIMIT_AMPS = 9.0`), master capacity (`MAX_TOTAL_STRIP_AMPS = 14.0`, safe margin below the 15A hardware fuse; warn `11A`, danger `13A`; legacy `OVERLOAD_16A`/`OVERLOAD_15A` trip labels still honored, incoming `maxTotalA` is clamped to 14.0), `computeStripTotals`, `resolveTotalStripLoadStatus`, daily kWh accumulation, `createInitialPortsTelemetry`.
- `services/accountSyncService.ts`, `services/googleAuthService.ts`, `services/supabaseClient.ts`, `services/deviceRegistryService.ts` (`claimDevice` w/ `23505` anti-duplicate), `services/storage.ts`, `services/secureVault.ts`.

### Features, Hooks, Constants, Utils
- `features/scenes/quickScenes.ts` — `QUICK_SCENE_PRESETS`, `planQuickScene`, `executeQuickScene` (`work`/`sleep`/`entertainment`/`eco`; respects `isConfigured` + `protectedFromMasterOff`).
- `features/dashboard/selectors.ts`, `features/activity/helpers.ts` (`localizeActivityDescription`).
- `hooks/useDeviceController.ts` (UI facade: store + confirmations + haptics), `hooks/useLiveTelemetryRefresh.ts` (passive foreground fallback `STATUS` guard only when no `report/status` arrived in `>=20s`, throttled by `SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS = 25000`), `hooks/useAutomationScheduler.ts`, `hooks/useTheme.ts`, `hooks/useHaptics.ts`, `hooks/useReducedMotion.ts`.
- `constants/defaults.ts` (default outlets, `DEFAULT_DEVICE_INFO`), `constants/smartnest.ts`, `constants/developerMode.ts`.
- `utils/format.ts` (`isOutletConfigured`, `getOutletDisplayName`, `getOutletShortName`, `formatChannelCode`, `localizeDefaultLabel`), `utils/localizeDisplayText.ts` + `utils/localizedDisplayText.ts` (centralized AR→EN display localizer & zero-Arabic English-mode safeguard), `utils/direction.ts`, `utils/errorPresenter.ts`, `utils/safeNavigate.ts` (`safeTriggerAction`, `safeGoBack` w/ `canGoBack()` → `replace('/(tabs)')` fallback), `src/utils/errorPresenter.ts`.
- `types/index.ts` — `Outlet`, `DeviceInfo`, `HardwareConnectionConfig`, `HardwareCredentials`, `HardwareInboundMessage`, `SmartnestOutletMap`, `PortTelemetry`, `CommandResult`, …
- `i18n/index.ts` (`i18n`, `translate`, `useTranslation`, language-matched fallback bundle), `locales/ar/{common,dashboard,settings}.json`, `locales/en/{common,dashboard,settings}.json` (strict 100% AR/EN key parity, 0 Arabic chars in `locales/en/`).
- `theme/` (`colors.ts`, `typography.ts`, `spacing.ts`, `radii.ts`, `shadows.ts`, `animations.ts`, `index.ts` → `createTheme`, `ACCENT_LIST`).

### Components (`components/`)
- `components/device/`: `OutletModule.tsx` (calls `onToggle(outlet)`), `MasterPowerControl.tsx`, `StripStatusHeader.tsx`, `OutletEditorSheet.tsx`, `DeviceRenameSheet.tsx`, `SimulationSheet.tsx`, `ApplianceIcon.tsx`, `Esp32PairingModal.tsx` (4-step SoftAP + Smartnest online auto-completion wizard that transitions automatically to `/(tabs)` once ESP32 comes online), `SmartnestWebViewModal.tsx` (Smartnest login capture).
- `components/illustrations/`: `InteractiveStripIllustration.tsx`, `DeviceIcon3D.tsx`, `OutletSocketIllustration.tsx`, `ConnectionStateIllustration.tsx`, `EmptyStateIllustration.tsx`.
- `components/settings/GoogleAccountSyncCard.tsx`, `components/QuickScenesModal.tsx`.
- `components/ui/`: `Typography.tsx`, `Button.tsx`, `Surface.tsx`, `Badge.tsx`, `BottomSheet.tsx`, `ConfirmDialog.tsx`, `StatusBanner.tsx`, `ToastOverlay.tsx`, `Switch.tsx`, `SegmentedControl.tsx`, `PageHeader.tsx`, `SectionHeader.tsx`, `ScreenContainer.tsx`, `TimePickerField.tsx`, `AccentColorPicker.tsx`, `IconPicker.tsx`, `ProfileAvatar.tsx`, `BrandedSplashScreen.tsx`, `ElectronovaLogo.tsx`, `BreathingDot.tsx`, `EmptyState.tsx`, `SkeletonCard.tsx`, `GoogleLogoIcon.tsx`.

### Native, Firmware, Standalone, Backend
- `plugins/withNativeMqttTcp.js` — Expo config plugin: adds Paho dependency, permissions, ProGuard keep rules, registers `MqttTcpPackage`, copies Kotlin sources.
- `plugins/android-mqtt/MqttTcpModule.kt`, `plugins/android-mqtt/MqttTcpPackage.kt` — **source of truth** copied on prebuild.
- `android/app/src/main/java/com/smartpower/stripmobile/mqtt/MqttTcpModule.kt` + `MqttTcpPackage.kt` — generated/prebuilt copy used by `npx expo run:android`. **Keep both copies identical.** Methods: `connect`, `subscribe`, `publish`, `ping`, `isConnected`, `disconnect`, `unbindProcessFromSoftAp`, `reconnectToHomeWifi`, …
- `firmware/electronova_esp32_wokwi/sketch.ino` — Wokwi reference sketch (**legacy `v2.4.0-esp32`**: handles `<id>/directive/powerState` + `reportState`/`status` only; it does NOT parse `RELAY:`/`SET_*`). Production firmware is **`v3.1.0-esp32`** (contract in §3). Update the sketch before using it with the current app.
- `bridge/smartnest-bridge.js` (LAN WS↔MQTT bridge, JSON + binary passthrough), `server/cloudSyncServer.js` (reference REST sync).
- `supabase/user_profiles.sql`, `supabase/rls_security.sql`.
- `tests/qaVerification.test.ts`, `tests/authSyncVerification.test.ts`, `tests/ts-loader.mjs`.

---

## 3. Smartnest & MQTT Architecture Contract (DO NOT BREAK)

### 3.1 Device IDs — fixed 4-slot tuple
- `smartnestOutletDeviceIds` is ALWAYS a fixed map/tuple `{'1','2','3','4'}` ↔ `[slot0, slot1, slot2, slot3]` (exact 24-char Smartnest IDs, trimmed, may be `''`). Use `normalizeSmartnestOutletMap` / `smartnestOutletMapToArray`. **Never** `.filter(Boolean)`-compact the tuple when indexing slots.
- `primaryDeviceId = getPrimarySmartnestDeviceId(deviceIds)` — first non-empty trimmed, non-`EN-ESP32-*` ID. Used **only** as the ESP32 topic anchor: `directive/status`, `report/status`, `report/online`, `report/ssid`.
- `appClientId = getAppSmartnestClientId(deviceIds)` (`resolveSmartnestClientId` / `getDedicatedAppSmartnestDeviceId`) — uses the **dedicated 5th registered Smartnest Device ID (`SMARTNEST_APP_DEFAULT_CLIENT_ID = "6b149bd9e52f7e8a70f698aa"`)** as the mobile app's MQTT `clientId` on `smartnest.cz`, completely separate from ALL 4 ESP32 outlet Device IDs (`deviceIds[0..3]`). `isValidAppMqttClientId` and `deviceConnectionService` **strictly forbid all 4 outlet Device IDs (`deviceIds[0..3]`)** as `clientId`, and re-link/reconnect never overwrite this dedicated 5th app `clientId`. `HARDWARE_HEARTBEAT_TIMEOUT_MS = 25000` (25s) and `ESP32_POST_PROBE_GRACE_MS = 25000` prevent online/offline flapping during Wokwi slowness or transient socket reconnects.
- Default initial empty-state Smartnest profile (`tcp://smartnest.cz:1883`, username `nour`, API key `SMARTNEST_DEFAULT_API_KEY`, and initial fallback outlet IDs `6aff5889e52f7e8a70f6984f`, `6aff58e1e52f7e8a70f69851`, `6aff58f3e52f7e8a70f69852`, `6b0b3634e52f7e8a70f6988a`) is used only when user input, persisted storage, and runtime state contain zero configured IDs and credentials were not explicitly purged.
- `appClientId` is fully decoupled from relay addressing: reordering/changing IDs never changes which relay a card controls.

### 3.2 Topic table
| Topic | Direction | Purpose |
|---|---|---|
| `${primaryDeviceId}/directive/status` | app → ESP32 | All commands: `RELAY`, `STATUS`, `SET_DEVICES`, `SET_LIMITS`, `UNLOCK_PORT`, `UNLOCK` |
| `${primaryDeviceId}/report/status` | ESP32 → app | JSON telemetry (`v3.2.0-esp32`), **sole authoritative state source (`ports[0..3]`)** |
| `${primaryDeviceId}/report/online` | ESP32 → app | `true`/`false` LWT (only primary's `false` = ESP32 offline) |
| `${primaryDeviceId}/report/ssid` | ESP32 → app | Connected Wi-Fi SSID |
| `${deviceIds[i]}/report/powerState` | ESP32 → app | Legacy `v2.x` fallback **only** (ignored for `isOn` mutations once `report/status` `ports[0..3]` is active) |
| `${deviceIds[i]}/directive/powerState` | app & Smartnest/Alexa/Google → ESP32 | Per-slot powerState mirror (`ON`/`OFF`) published alongside `RELAY:<i>` for bound slots + third-party voice/web control |
| `${deviceIds[i]}/directive/reportState` | app → ESP32 | Legacy state poll (`"1"`) |
Subscriptions: `${id}/report/+` and `${id}/directive/#` for each unique non-empty slot (`buildSmartnestSubscriptionTopics`), QoS 1.

### 3.3 Command protocol (payloads on `${primaryDeviceId}/directive/status` + `${deviceIds[i]}/directive/powerState`)
- `RELAY:<0..3>:<ON|OFF>` on `${primaryDeviceId}/directive/status` **plus** `<ON|OFF>` on `${deviceIds[i]}/directive/powerState` (for bound slots) — **every app-originated toggle (single outlet AND Master Power)**. `relayIndex = channelNumber - 1` via `channelToRelayIndex`, where `channelNumber` comes from the fixed `outlet-N` id (`outletIdToChannel`), **never** from filtered/visible array position or Device ID order. Built by `buildSmartnestDirectivesForCommand`. The companion `/directive/powerState` mirror is dispatched immediately after `RELAY:<i>` with zero extra inter-topic stall so port 4 (index 3) and all 4 ports respond instantaneously.
- `STATUS` — presence/telemetry probe (on connect, foreground, watchdog).
- `SET_DEVICES:<id0>,<id1>,<id2>,<id3>` — push slot tuple to ESP32 NVS (empty slots kept as empty fields).
- `SET_LIMITS:<l0>,<l1>,<l2>,<l3>` — per-port amp limits, clamped strictly to `0.5..9.0` (`MAX_PORT_LIMIT_AMPS = 9.0`), 1 decimal.
- `UNLOCK_PORT:<idx>` — clear overcurrent lock on port `0..3`. `UNLOCK` — clear 14A master overload (`OVERLOAD_14A`, legacy `OVERLOAD_16A`) / all-ports lock (`buildSmartnestUnlockAllDirective`).
- Publishes go through the 500ms rate-limiter (`SMARTNEST_MIN_PUBLISH_SPACING_MS`), QoS 1, not retained.

### 3.4 `report/status` JSON schema (`v3.2.0-esp32`)
```json
{
  "online": true, "firmwareVersion": "v3.2.0-esp32",
  "temp": 34.2, "tempExt": 34.2, "tempEsp": 41.0, "tempDanger": 65.0,
  "thermalCut": false, "thermalCooldownSec": 0,
  "sensorsReady": true, "sensorFault": false, "lastTrip": "NONE", "uptime": 1234,
  "amps": 1.5, "watts": 330, "voltage": 220,
  "totalA": 1.5, "totalW": 330, "totalKwh": 0.42, "maxTotalA": 14.0, "totalOverload": false,
  "overcurrentCut": false, "alert": "OK",
  "ssid": "HomeWiFi", "ip": "192.168.1.50", "rssi": -58,
  "ports": [ { "i": 0, "on": true, "a": 0.4, "w": 88, "kwh": 0.12, "maxA": 9.0, "tripped": false, "tripAmps": null, "sensorOk": true }, "... i = 1..3" ]
}
```
- **Single Source of Truth (`v3.x`)**: Once structured `report/status` (`ports[0..3]`) telemetry has arrived in the active session (`hasStructuredPortsTelemetry`), `ports[0..3]` is the **sole authoritative state source** (`ports[]` entries map **strictly by `port.i`** `0..3` → `outlet-1..4`, falling back to array index only when `i` is absent, with `maxA` clamped to `[0.5, 9.0]`). Incoming `<deviceId>/report/powerState` payloads are **ignored** for `isOn` mutations (`isSmartnestPowerStateTopic` gate in `deviceConnectionService.emitInbound` + `useDeviceStore.onHardwareStateSync`) so a slot-order mismatch between the app and ESP32/Wokwi can never ghost-flicker another socket. `<deviceId>/report/powerState` is used only as a fallback when a legacy `v2.x` device has never sent structured `ports` telemetry.
- When `totalA`/`totalW`/`totalKwh` are absent (Demo mode or older firmware), `computeStripTotals` derives live fallback sums (`sum(a)`, `sum(w)`, `sum(kwh)`) across all 4 ports against `maxTotalA` (`14.0A`).
- `tripped: true` forces only that port OFF; `totalOverload: true`, `lastTrip` in `OVERLOAD_14A`/`OVERLOAD_15A`/`OVERLOAD_16A`, `totalA > 14.0`, `thermalCut`, or temp > `tempDanger` (65°C) forces **all 4** OFF and blocks turning sockets ON until cleared (`UNLOCK` for `totalOverload`).

### 3.5 Optimistic UI, timeouts & watchdog
- **0ms optimistic toggle**: store flips `isOn` instantly, sets `pendingOutletIds` + an optimistic guard (`OPTIMISTIC_IN_FLIGHT_GUARD_MS = 2500`). When optimistically turning an outlet OFF (`toggleOutlet` or `setMasterPower(false)`), `applyOptimisticPortCurrentOverrides` immediately sets that outlet's `currentAmps = 0` (`a = 0`) and `powerWatts = 0` (`w = 0`) and recomputes `totalAmps` / `totalWatts` in 0ms (restoring prior metrics if the command fails/rolls back). `OutletModule.tsx` scopes animation, tap-debounce, SVG gradient IDs, and `React.memo` props strictly per `outlet.id`.
- During the guard window, stale `telemetry_sync` frames AND any non-`remote_command` frame that disagrees with the target are ignored for that exact outlet; a matching frame clears the guard.
- ACK = matching `report/status ports[i].on` when `v3.x` structured `ports` telemetry is active (or `report/powerState` only on legacy `v2.x` devices without `ports`). No fake optimistic `command_ack` is emitted for Smartnest.
- `DEFAULT_COMMAND_TIMEOUT_MS = 12000` (`services/credentialStorage.ts`). **Non-destructive timeout**: if MQTT is still connected and the port isn't tripped/thermal-cut, keep the optimistic state, no error toast, force a `STATUS` probe and log to DEV · MQTT logs (`useDeviceStore` ~L2511).
- **ESP32_OFFLINE watchdog**: probe `STATUS` after 35s silence (`ESP32_HEARTBEAT_PROBE_MS`), wait ≥20s post-probe grace (`ESP32_POST_PROBE_GRACE_MS`), offline after 55s (`ESP32_HEARTBEAT_WATCHDOG_MS`) or 120s when live telemetry was seen (`ESP32_TELEMETRY_WATCHDOG_GRACE_MS`). Any live `report/status` immediately clears offline. Retained `report/online=false` while MQTT is connected is ignored.

---

## 4. Native Android & Build Notes
- `MqttTcpModule.kt` lives in **two places**: `plugins/android-mqtt/` (source of truth for prebuild) and `android/app/src/main/java/com/smartpower/stripmobile/mqtt/` (compiled). Edit both identically.
- **Metro reload (`r`) is enough** for any JS/TS change: `services/`, `store/`, `components/`, `app/`, `locales/`, `constants/`.
- **Native rebuild required** (`npx expo run:android` or `cd android ; .\gradlew assembleRelease`) after: any `.kt` change, `plugins/withNativeMqttTcp.js`, `app.json` plugins/permissions, new native deps, `android/gradle.properties`.
- Keep `android.enableMinifyInReleaseBuilds=false` in `android/gradle.properties` (R8 strips JSI/Reanimated/Expo reflection). ProGuard keeps `org.eclipse.paho.**` and `com.smartpower.stripmobile.mqtt.**`.
- Native `I18nManager.allowRTL(false)` / `forceRTL(false)` are locked; RTL is JS-driven.

---

## 5. UI/UX & Theme Conventions
- **Obsidian Glass** dark theme (default `themeMode: 'dark'`): deep obsidian canvas (`#080A0F` base, `#0E121B` recessed glass, splash `#0B0F19`/`#07090E`), hairline borders, accent LED presets (`amber` default). Tokens in `theme/colors.ts` + `DESIGN_SYSTEM.md`.
- **RTL Arabic & Strict 100% English-Only Mode**: direction from `useTranslation().rowDirection` (`'row-reverse'` in Arabic on native, `'row'` / LTR in English) / `computeDirectionalStyles`. **Zero hardcoded Arabic strings (`[\u0600-\u06FF]`) are allowed in source code** outside `locales/ar/*.json` — all UI, banners, toasts, errors, and alerts must use `t(...)` / `translate(...)` with 100% AR/EN key parity and 0 Arabic chars in `locales/en/*.json`. Persisted/dynamic labels (device, room, outlets, routines, activity logs, notices) pass through `utils/localizeDisplayText.ts` (`utils/localizedDisplayText.ts`) + `<Typography>` English child sanitization so literally zero Arabic characters ever render when `language === 'en'`.
- **Typography on Android**: never pass redundant `fontWeight` with a weighted `IBMPlexSansArabic_*` family (`Typography.tsx` maps it); keep `includeFontPadding: false`, `textBreakStrategy="simple"`; avoid `numberOfLines={1}`/`flexShrink` on short pills; when bounded, pair with `adjustsFontSizeToFit` + `allowFontScaling={false}`; icon+title rows: `flex: 1, minWidth: 0` on row and text.
- **Live vs Demo outlets**: Live Smartnest mode shows only bound sockets (`getVisibleLiveOutlets()` — slots with a Device ID) but each card keeps its **real** `channelNumber`. Demo Mode shows all 4 (only `outlet-1` pre-configured; `outlet-2..4` unassigned `isConfigured: false`).
- **Logging / LogBox**: use `console.info` (or `deviceConnectionService.logDiagnostic`) for diagnostics; no noisy `console.warn`/`console.error` for expected transient states (timeouts, reconnects, retained offline) — they trigger LogBox overlays.
- Preferences sync: preserve local `themeMode`/`accentColor` when `hasLocalOverride` and local `updatedAt` is newer. Hardware secrets never enter `settings_snapshot`.
- Quick Scenes respect `isConfigured` and `protectedFromMasterOff`.

---

## 6. Verification & QA Workflow (PowerShell, from `D:\sps`)
```powershell
npx tsc --noEmit                      # or: npm run typecheck — must be 0 errors
npx eslint <each modified file>       # e.g. npx eslint services/smartnestService.ts store/useDeviceStore.ts
npm test                              # QA suite + Auth/Sync suite — must print ALL ... PASSED
npm run test:auth                     # Auth/Sync only
npx expo start --dev-client -c        # Metro (clears cache)
npx expo run:android                  # native dev build
```
- `tests/qaVerification.test.ts` — single `runAllTests()` script (stops at first failing `assert`). Suites 1–19: stores/defaults, i18n parity, demo/mock transport, Smartnest adapter (topics, `RELAY`, `SET_*`, parsing), bridge (JSON + binary), persistent sessions, ESP32 SoftAP provisioning, device registry, quick scenes, automation, native TCP MQTT (Suite 14: `setNativeMqttTcpModuleOverride` mocks, watchdog, visible-socket mapping), **Suite 15: deterministic `RELAY:<0..3>` addressing across gap/reordered/single-ID layouts, `report/status` by `port.i`, slot-exact `report/powerState`, `appClientId` isolation**, **Suite 16: `9.0A` per-port cap clamping (`[0.5, 9.0]`), `14.0A` total strip current aggregation (`v3.2.0-esp32` + Demo fallback sums), and `totalOverload` (`OVERLOAD_16A`) lockout + `UNLOCK` recovery**, **Suite 17: single-source-of-truth `report/status` (`ports[0..3]`) anti-ghost-flicker regression when out-of-order/mismatched `<deviceId>/report/powerState` arrives before `report/status`**, **Suite 18: strict 100% English-only guardrail (0 Arabic chars in `locales/en/`, 100% AR/EN key parity, 0 hardcoded Arabic literals across source directories, and dynamic `localizeDisplayText` English rendering)**, **Suite 19: zero-delay live telemetry (`a`/`w`/`kwh`/`totalA`/`temp`) updates during active optimistic `isOn` guard windows, Outlet Detail & Total Current interpolation verification, and preset label auto-fill**.
- `tests/authSyncVerification.test.ts` — Google OAuth / Supabase bridge, per-account profile isolation, preference conflict resolution, secret exclusion.
- Tests run on Node with `--experimental-strip-types` via `tests/ts-loader.mjs` (no Jest).

---

## 7. Agent Working Rules
1. Read `AGENTS.md` first; open only the exact files/line ranges from §2. Grep for a symbol before opening a large file.
2. Outlet → relay mapping must stay `outlet-N` → `channelNumber N` → `RELAY:(N-1)`. Never index by visible/filtered position or Device ID order.
3. Never mix `primaryDeviceId` (topics) with `appClientId` (CONNECT). Never suffix IDs.
4. Run `npx tsc --noEmit`, `npx eslint` on modified files, and `npm test` before finishing; all must be 0 errors.
5. Update this file when contracts or file locations change. Never commit `.env` values.

---

## 8. Required `.env` Keys (names only)
`EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (optional), `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_EMQX_URL` (`wss://<deployment>.emqxsl.com:8084/mqtt`), `EXPO_PUBLIC_EMQX_USERNAME`, `EXPO_PUBLIC_EMQX_PASSWORD` (never synced), `EXPO_PUBLIC_CLOUD_SYNC_URL` (optional).
