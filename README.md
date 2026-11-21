# SmartPower — 4-Channel IoT Smart Power Strip Mobile Controller

SmartPower (`SmartPowerStripMobile`) is a cross-platform Android, iOS, and Web mobile application built with **Expo SDK 58**, **React Native 0.88**, **TypeScript 6**, **Expo Router**, **React Native Reanimated 4**, **React Native SVG 15**, **Zustand 5**, and **Lucide React Native**.

Designed with an industrial hardware aesthetic inspired by precision audio and studio power equipment, it features:
- **Arabic-First Localization (`العربية` Default, RTL)** with instant runtime switching to **English (LTR)** and full persistence across app restarts.
- **Interactive Animated Hardware Illustrations** (4-socket power strip chassis schematic, live AC relay contact & 3-pin socket circuit diagram, 3-node WSS connection topology, and idle telemetry waveform).
- **Demo Simulation Mode** (preserved by default for immediate testing) and **Live IoT Hardware Integration** over **MQTT 3.1.1 over Secure WebSockets (`wss://`)** or a **Secure Backend Bridge (`wss://`)**.

---

## 1. Prerequisites

- **Node.js**: `v20.x` or `v22.x` / `v24.x` (`node -v`)
- **npm**: `v10+` or `v11+` (`npm -v`)
- **Expo Go** (for quick preview on Android/iOS) or **Android Studio / Android SDK** (for local emulator builds) or **EAS CLI** (`npx eas-cli@latest`) for cloud APK builds.

---

## 2. Installation Commands

```bash
cd "d:\power Strip\SmartPowerStripMobile"
npm install
```

---

## 3. Development Instructions

Start the Expo Metro development server:

```bash
# Start universal Expo development server (scan QR code with Expo Go or press w/a/i)
npx expo start

# Launch directly on Android emulator / connected Android device
npx expo start --android

# Launch directly on iOS simulator (macOS)
npx expo start --ios

# Launch in web browser
npx expo start --web
```

---

## 4. Localization Architecture (Arabic Default RTL & English LTR)

- **Default Language**: Arabic (`ar`) with Right-to-Left (`RTL`) layout is active on first launch regardless of the device's OS language.
- **Translation Files**:
  - `locales/ar/common.json`, `locales/ar/dashboard.json`, `locales/ar/settings.json`
  - `locales/en/common.json`, `locales/en/dashboard.json`, `locales/en/settings.json`
- **Engine**: [`i18n/index.ts`](./i18n/index.ts) provides `useTranslation()`, `translate()`, and reactive directional styles (`isRTL`, `rowDirection`, `textAlign`, `writingDirection`) backed by [`store/usePreferencesStore.ts`](./store/usePreferencesStore.ts).
- **Language Selector**: Accessible from **Settings (`الإعدادات`) -> Language & Interface Direction (`اللغة واتجاه الواجهة`)** as well as the Onboarding flow.

---

## 5. Testing & Quality Assurance Instructions

```bash
# 1. Run strict TypeScript typecheck
npm run typecheck

# 2. Run all 8 automated QA, IoT integration & AR/EN localization parity test suites
npm test

# 3. Validate production bundle compilation
npx expo export --platform android
npx expo export --platform web
```

---

## 6. Environment Variables

SmartPower **never hardcodes private credentials or undocumented broker URLs in source code**. You may optionally configure non-secret default connection parameters via `.env` (or configure them interactively at runtime in **Settings -> IoT Hardware Connection**):

```ini
# Optional non-secret defaults
EXPO_PUBLIC_IOT_PROTOCOL=mqtt-wss
EXPO_PUBLIC_IOT_WSS_ENDPOINT=wss://your-broker.example.com:8884/mqtt
EXPO_PUBLIC_IOT_REST_BASE_URL=https://your-bridge.example.com/api
EXPO_PUBLIC_IOT_DEVICE_ID=sp-strip-s4-01
EXPO_PUBLIC_IOT_TOPIC_PREFIX=smartpower/sp-strip-s4-01
```

Sensitive runtime credentials (`username`, `passwordOrToken`, `clientId`) are managed by [`CredentialStorageService`](./services/credentialStorage.ts) in volatile session memory by default, with optional user opt-in device storage and one-tap purge.

---

## 7. Android APK Build Instructions (EAS Build)

[`eas.json`](./eas.json) is pre-configured with internal testing profiles (`preview` and `apk`) that output an installable Android `.apk` (`"buildType": "apk"`).

```bash
# 1. Authenticate with your Expo account
npx eas-cli@latest login

# 2. Configure/link your EAS project ID (first time only)
npx eas-cli@latest build:configure

# 3. Trigger an installable Android APK build (does NOT upload to Google Play)
npx eas-cli@latest build --platform android --profile preview
```

---

## 8. Known Limitations

1. **No Undocumented Broker Pre-Filled**: Live Hardware Mode starts in an `UNCONFIGURED` state until you enter your `wss://` broker/bridge endpoint in **Settings -> IoT Hardware Connection** (or provide `EXPO_PUBLIC_IOT_WSS_ENDPOINT`). Demo Mode is active by default.
2. **React Native Transport Constraint**: Direct MQTT from React Native uses **MQTT 3.1.1 over Secure WebSockets (`wss://`)**.
3. **Automation & Power-Loss Restore Preview**: The **Schedule** tab and **Power-Loss Restore Policy** selector are explicitly badged as **Preview Mode** (`وضع المعاينة`).
4. **No Electrical Metering Hardware**: No fabricated wattage, voltage, or current telemetry is displayed.
