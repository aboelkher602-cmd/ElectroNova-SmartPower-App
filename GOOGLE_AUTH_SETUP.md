# ELECTRONOVA – Google OAuth 2.0 & Cloud Sync Setup Guide

This guide explains how to configure Google Cloud OAuth 2.0 credentials and deploy the Cloud Profile Synchronization backend (`server/cloudSyncServer.js`) for **ELECTRONOVA SmartPower**.

---

## 1. Create a Google Cloud Project & OAuth Consent Screen

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select your project (e.g. `Electronova SmartPower`).
2. Navigate to **APIs & Services → OAuth consent screen** (or **Google Auth Platform → Branding / Audience**).
3. Choose **External** (or Internal for Workspace testing) and configure:
   - **App name**: `Electronova SmartPower`
   - **Authorized scopes**: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
4. Add test users while in Testing status, or publish for production.

---

## 2. Create OAuth 2.0 Client IDs (Android, iOS, Web)

Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:

### A. Android OAuth Client
- **Application type**: `Android`
- **Package name**: `com.smartpower.stripmobile` (matches `android.package` in `app.json`)
- **SHA-1 certificate fingerprint**:
  - **Debug / local dev APK** (`android/app/debug.keystore`):
    ```bash
    keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey -storepass android -keypass android
    ```
  - **Production / EAS Build**:
    Run `npx eas-cli credentials -p android` (or copy the SHA-1 from Google Play App Signing / Upload Key).
- **Redirect URI used by app**:
  `com.smartpower.stripmobile:/oauthredirect` (and app scheme `electronova://` registered in `app.json` & `AndroidManifest.xml`).

### B. iOS OAuth Client
- **Application type**: `iOS`
- **Bundle ID**: `com.smartpower.stripmobile` (matches `ios.bundleIdentifier` in `app.json`)
- **Redirect URI used by app**:
  `com.googleusercontent.apps.<IOS_CLIENT_ID_PREFIX>:/oauthredirect` (and app scheme `electronova://`).

### C. Web OAuth Client
- **Application type**: `Web application`
- **Authorized JavaScript origins** (add your local & production origins):
  - `http://localhost:8081`
  - `http://127.0.0.1:8081`
  - `https://app.electronova.example.com`
- **Authorized redirect URIs**:
  - `http://localhost:8081`
  - `http://127.0.0.1:8081`
  - `https://app.electronova.example.com`

---

## 3. Configure Frontend Environment Variables

Copy `.env.example` to `.env` (`.env` is gitignored — **never commit `.env`**):

```env
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=1234567890-web.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=1234567890-android.apps.googleusercontent.com
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=1234567890-ios.apps.googleusercontent.com

# Production MUST use HTTPS
EXPO_PUBLIC_CLOUD_SYNC_URL=https://sync.electronova.example.com
```

> **Security Note:** Never place Google OAuth `client_secret` values in `EXPO_PUBLIC_*` variables or frontend code. Native clients use Authorization Code + PKCE (`usePKCE: true`); Web uses OpenID Connect `id_token token` with nonce verification.

---

## 4. Deploy the Cloud Profile Synchronization Backend

The authenticated REST API (`server/cloudSyncServer.js`) uses Node 24's built-in `node:sqlite` database, cryptographic Google RS256 ID-token verification against Google JWKS, optimistic concurrency conflict detection (`revision` / `409 Conflict`), and AES-256-GCM encryption for the optional `/api/secrets` credential vault.

1. Set backend environment variables:
   ```env
   CLOUD_SYNC_PORT=8090
   CLOUD_SYNC_DB_PATH=/var/lib/electronova/electronova-cloud.db
   GOOGLE_ALLOWED_CLIENT_IDS=1234567890-web.apps.googleusercontent.com,1234567890-android.apps.googleusercontent.com,1234567890-ios.apps.googleusercontent.com
   CLOUD_SYNC_VAULT_KEY=<64-hex-char-random-secret>
   ```
2. Start the server behind an HTTPS reverse proxy (Nginx / Caddy / Cloudflare) or configure `CLOUD_SYNC_TLS_KEY` + `CLOUD_SYNC_TLS_CERT`:
   ```bash
   npm run cloud-server
   ```
3. Endpoints exposed:
   - `GET /api/health`
   - `GET /api/profile/version`
   - `GET /api/profile`
   - `PUT /api/profile`
   - `GET /api/secrets` / `PUT /api/secrets`

---

## 5. Rebuild Native Dev Client After Installing Expo Native Modules

Because `expo-web-browser` and `expo-secure-store` add native Android/iOS modules and `electronova` deep-link intent filters were added:

```bash
npx expo run:android
# or via EAS Cloud Build:
npx eas-cli@latest build --profile development --platform android
```
