import cloudSyncMod from '../server/cloudSyncServer.js';
import {
  accountSyncService,
  getProfileKey,
  isSecureCloudUrl,
} from '../services/accountSyncService';
import { credentialStorage } from '../services/credentialStorage';
import {
  buildGoogleRedirectUri,
  GoogleAuthError,
  googleAuthService,
  resolvePlatformClientId,
  type GoogleAuthTransport,
} from '../services/googleAuthService';
import { setSecureVaultTestAdapter } from '../services/secureVault';
import { persistentStorage } from '../services/storage';
import {
  resolveCurrentAuthenticatedUserId,
  setDeviceRegistryClientOverride,
  type SupabaseDevicesClientLike,
} from '../services/deviceRegistryService';
import {
  setSupabaseClientOverride,
  type SupabaseLikeClient,
  type SupabaseUserProfileRow,
} from '../services/supabaseClient';
import { useAuthStore } from '../store/authStore';
import { useAutomationStore } from '../store/useAutomationStore';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { GoogleAuthTokens, GoogleUser } from '../types';

const assert = {
  ok(cond: unknown, msg = 'Assertion failed'): void {
    if (!cond) throw new Error(msg);
  },
  equal<T>(actual: T, expected: T, msg?: string): void {
    if (actual !== expected) {
      throw new Error(
        msg ?? `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  },
  notEqual<T>(actual: T, unexpected: T, msg?: string): void {
    if (actual === unexpected) {
      throw new Error(
        msg ?? `Did not expect ${JSON.stringify(unexpected)}`
      );
    }
  },
};

const { createCloudSyncApp } = cloudSyncMod as {
  createCloudSyncApp: (opts: {
    dbPath: string;
    vaultMasterSecret: string;
    verifyToken: (token: string) => Promise<{ sub: string; email: string }>;
  }) => {
    server: {
      listen: (port: number, host: string, cb: () => void) => void;
      address: () => { port: number };
    };
    close: () => Promise<void>;
  };
};

const asyncStorageSpyMap = new Map<string, string>();
const secureVaultMap = new Map<string, string>();

// Install deterministic local storage + SecureVault test adapters
persistentStorage.getItem = async (k: string) => asyncStorageSpyMap.get(k) ?? null;
persistentStorage.setItem = async (k: string, v: string) => {
  asyncStorageSpyMap.set(k, v);
};
persistentStorage.removeItem = async (k: string) => {
  asyncStorageSpyMap.delete(k);
};

setSecureVaultTestAdapter({
  getItem: async (k) => secureVaultMap.get(k) ?? null,
  setItem: async (k, v) => {
    secureVaultMap.set(k, v);
  },
  deleteItem: async (k) => {
    secureVaultMap.delete(k);
  },
});

const USER_A: GoogleUser = {
  id: 'google_id_A',
  email: 'alice@electronova.dev',
  name: 'Alice Engineer',
  avatarUrl: 'https://example.com/alice.png',
};

const USER_B: GoogleUser = {
  id: 'google_id_B',
  email: 'bob@electronova.dev',
  name: 'Bob Builder',
  avatarUrl: 'https://example.com/bob.png',
};

function toBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u: string): string {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4;
  const full = pad === 0 ? b64 : b64 + '='.repeat(4 - pad);
  const binary = atob(full);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: unknown) => toBase64Url(JSON.stringify(obj));
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(payload)}.fakesig`;
}

function makeTokensForUser(
  user: GoogleUser,
  overrides?: Partial<GoogleAuthTokens>
): GoogleAuthTokens {
  const now = Date.now();
  return {
    accessToken: `access_${user.id}_${now}`,
    idToken: makeFakeJwt({
      sub: user.id,
      email: user.email,
      name: user.name,
      exp: Math.floor((now + 3600_000) / 1000),
    }),
    refreshToken: `refresh_${user.id}`,
    issuedAt: now,
    expiresAt: now + 3600_000,
    ...overrides,
  };
}

let activeOAuthMockUser: GoogleUser = USER_A;
let nextOAuthMode: 'success' | 'cancel' | 'mismatch' = 'success';
let refreshRevoked = false;

const mockTransport: GoogleAuthTransport = {
  async executeOAuth() {
    if (nextOAuthMode === 'cancel') {
      throw new GoogleAuthError('CANCELLED', 'User dismissed login');
    }
    if (nextOAuthMode === 'mismatch') {
      // Token belongs to USER_B while userinfo returns USER_A
      return makeTokensForUser(USER_B, { accessToken: 'access_mismatch' });
    }
    return makeTokensForUser(activeOAuthMockUser);
  },
  async fetchUserInfo(accessToken: string) {
    if (accessToken === 'access_mismatch') {
      return USER_A;
    }
    if (accessToken.includes(USER_B.id)) {
      return USER_B;
    }
    if (accessToken.includes(USER_A.id)) {
      return USER_A;
    }
    throw new GoogleAuthError('INVALID_TOKEN', 'Invalid token');
  },
  async refreshTokens(refreshToken: string) {
    if (refreshRevoked) {
      throw new GoogleAuthError('SESSION_REVOKED', 'Token revoked');
    }
    const targetUser = refreshToken.includes(USER_B.id) ? USER_B : USER_A;
    return makeTokensForUser(targetUser);
  },
  async revokeToken() {
    // no-op
  },
};

googleAuthService.setTransport(mockTransport);

async function resetClientDeviceState(): Promise<void> {
  asyncStorageSpyMap.clear();
  secureVaultMap.clear();
  credentialStorage.setActiveScope('sps_profile_guest');
  credentialStorage.resetInMemoryCache();
  await googleAuthService.signOut();
  await accountSyncService.switchAccount(null, {
    isStartupRestore: true,
    skipRemote: true,
  });
  useAuthStore.setState({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    isSyncing: false,
    lastSyncedAt: null,
    syncError: null,
    syncStatus: 'idle',
    authError: null,
    isGuestMode: true,
    hasRestoredSession: true,
    cloudRevision: 0,
    dirty: false,
  });
}

async function runSuite(): Promise<void> {
  console.log('\n=== Electronova Google Auth & Cloud Sync Verification Suite ===\n');

  // Boot real Cloud Sync Server (SQLite :memory: + strict token verifier)
  const cloudApp = createCloudSyncApp({
    dbPath: ':memory:',
    vaultMasterSecret: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    verifyToken: async (token: string) => {
      if (token === 'INVALID_TOKEN' || token === 'EXPIRED_TOKEN') {
        throw new Error('Rejected invalid or expired token');
      }
      const parts = token.split('.');
      if (parts.length !== 3) {
        throw new Error('Malformed bearer token');
      }
      const claims = JSON.parse(
        fromBase64Url(parts[1])
      ) as { sub?: string; email?: string; exp?: number };
      if (!claims.sub || (claims.exp && claims.exp * 1000 <= Date.now())) {
        throw new Error('Expired or missing sub');
      }
      return { sub: claims.sub, email: claims.email ?? '' };
    },
  });

  await new Promise<void>((resolve) => {
    cloudApp.server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = cloudApp.server.address() as { port: number };
  const serverUrl = `http://127.0.0.1:${addr.port}`;
  accountSyncService.setCloudBaseUrlOverride(serverUrl);

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Authentication flows (Success, Cancel, Token Mismatch, Restore, Revoke, Sign-Out, Guest)
    // -------------------------------------------------------------------------
    assert.equal(
      resolvePlatformClientId(
        {
          webClientId: 'web-id.apps.googleusercontent.com',
          androidClientId: 'android-id.apps.googleusercontent.com',
          iosClientId: 'ios-id.apps.googleusercontent.com',
        },
        'android'
      ),
      'android-id.apps.googleusercontent.com',
      'Android must strictly select EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID'
    );
    assert.equal(
      resolvePlatformClientId(
        {
          webClientId: 'web-id.apps.googleusercontent.com',
          androidClientId: 'android-id.apps.googleusercontent.com',
          iosClientId: 'ios-id.apps.googleusercontent.com',
        },
        'web'
      ),
      'web-id.apps.googleusercontent.com',
      'Web must strictly select EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'
    );
    assert.equal(
      buildGoogleRedirectUri('android-id.apps.googleusercontent.com', 'android'),
      'com.smartpower.stripmobile:/oauthredirect',
      'Android must use package custom scheme redirect URI'
    );

    await resetClientDeviceState();
    nextOAuthMode = 'cancel';
    const cancelledOk = await useAuthStore.getState().signInWithGoogle();
    assert.equal(cancelledOk, false, 'Cancelled login must return false');
    assert.equal(useAuthStore.getState().isAuthenticated, false);
    assert.equal(useAuthStore.getState().isGuestMode, true);
    assert.equal(useAuthStore.getState().authError, null, 'User cancel should not surface scary error');

    nextOAuthMode = 'mismatch';
    const mismatchOk = await useAuthStore.getState().signInWithGoogle();
    assert.equal(mismatchOk, false, 'Token sub mismatch must fail validation');
    assert.ok(useAuthStore.getState().authError, 'Token mismatch should expose auth error');

    nextOAuthMode = 'success';
    activeOAuthMockUser = USER_A;
    const okA = await useAuthStore.getState().signInWithGoogle();
    assert.equal(okA, true);
    assert.equal(useAuthStore.getState().user?.id, 'google_id_A');
    assert.equal(useAuthStore.getState().isAuthenticated, true);
    assert.equal(useAuthStore.getState().syncStatus, 'synced');

    // Verify OAuth session is in SecureVault, NEVER in plaintext AsyncStorage
    for (const [k, v] of asyncStorageSpyMap.entries()) {
      assert.ok(
        !v.includes(`refresh_${USER_A.id}`) && !v.includes(`access_${USER_A.id}`),
        `Secret OAuth token leaked into AsyncStorage key: ${k}`
      );
    }
    assert.ok(
      secureVaultMap.has('electronova_google_auth_session_v1'),
      'Auth session must be persisted in SecureVault'
    );

    // Session restore with expired token triggers refresh seamlessly
    const expiredSession = JSON.parse(
      secureVaultMap.get('electronova_google_auth_session_v1')!
    );
    expiredSession.tokens.expiresAt = Date.now() - 10_000;
    secureVaultMap.set(
      'electronova_google_auth_session_v1',
      JSON.stringify(expiredSession)
    );
    (googleAuthService as unknown as { cachedSession: unknown }).cachedSession = null;
    refreshRevoked = false;
    await useAuthStore.getState().restoreSession();
    assert.equal(useAuthStore.getState().isAuthenticated, true);
    assert.equal(useAuthStore.getState().user?.id, 'google_id_A');

    // Revoked session triggers clean sign-out when refreshing
    refreshRevoked = true;
    const refreshOk = await useAuthStore.getState().refreshSession();
    assert.equal(refreshOk, false);
    assert.equal(useAuthStore.getState().isAuthenticated, false);
    assert.equal(useAuthStore.getState().isGuestMode, true);
    assert.equal(secureVaultMap.has('electronova_google_auth_session_v1'), false);
    refreshRevoked = false;
    console.log('  [PASS] 1. Google Auth Flows, Token Verification, Refresh & SecureVault Isolation');

    // -------------------------------------------------------------------------
    // TEST 2: Complete Per-Account Isolation (Account A vs Account B vs Guest)
    // -------------------------------------------------------------------------
    await resetClientDeviceState();

    // Configure Guest settings first
    useDeviceStore.getState().renameOutlet('outlet-1', 'Guest Desk Lamp');
    await credentialStorage.saveConnectionConfig({
      protocol: 'backend-bridge-wss',
      endpointUrl: 'ws://192.168.1.99:8088',
      deviceId: 'guest-strip',
      topicPrefix: 'smartpower/guest-strip',
      connectTimeoutMs: 15000,
      commandTimeoutMs: 5000,
      autoReconnect: true,
    });
    await accountSyncService.persistCurrentLiveChanges();

    // Sign in as Account A
    activeOAuthMockUser = USER_A;
    assert.equal(await useAuthStore.getState().signInWithGoogle(), true);
    assert.equal(getProfileKey(USER_A), 'sps_profile_google_id_A');

    // Account A custom configuration
    useDeviceStore.getState().renameOutlet('outlet-1', 'Gaming PC');
    useDeviceStore.getState().renameOutlet('outlet-2', 'Monitor');
    useDeviceStore.getState().updateDeviceIdentity({ name: 'Account A Strip', room: 'Lab A' });
    useAutomationStore.getState().clearPreviewRules();
    useAutomationStore.getState().addPreviewRule({
      name: 'Custom Routine A',
      description: 'Gaming evening schedule',
      targetType: 'outlet',
      targetOutletId: 'outlet-1',
      action: 'turn_on',
      time: '18:00',
      days: ['Mon', 'Fri'],
    });
    await credentialStorage.saveConnectionConfig({
      protocol: 'backend-bridge-wss',
      endpointUrl: 'http://192.168.1.10',
      deviceId: 'strip-A',
      topicPrefix: 'smartpower/strip-A',
      connectTimeoutMs: 15000,
      commandTimeoutMs: 5000,
      autoReconnect: true,
    });
    await credentialStorage.saveCredentials(
      { username: 'alice_sn', passwordOrToken: 'alice_secret_api_key' },
      { rememberOnDevice: true }
    );
    assert.equal(await useAuthStore.getState().syncNow(), true);

    // Sign out -> Sign in as Account B
    await useAuthStore.getState().signOut();
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.name,
      'Guest Desk Lamp',
      'Sign-out must restore Guest settings cleanly'
    );

    activeOAuthMockUser = USER_B;
    assert.equal(await useAuthStore.getState().signInWithGoogle(), true);
    assert.equal(getProfileKey(USER_B), 'sps_profile_google_id_B');

    // Ensure Account A's settings did NOT leak into Account B!
    assert.notEqual(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.name,
      'Gaming PC',
      'Account A outlet name must never appear inside Account B'
    );
    assert.equal((await credentialStorage.getCredentials()).passwordOrToken, undefined);

    // Configure Account B completely differently
    useDeviceStore.getState().renameOutlet('outlet-1', 'TV');
    useDeviceStore.getState().renameOutlet('outlet-2', 'Router');
    useAutomationStore.getState().clearPreviewRules();
    useAutomationStore.getState().addPreviewRule({
      name: 'Custom Routine B',
      description: 'Router nightly reboot',
      targetType: 'outlet',
      targetOutletId: 'outlet-2',
      action: 'turn_on',
      time: '03:00',
      days: ['Sun'],
    });
    await credentialStorage.saveConnectionConfig({
      protocol: 'backend-bridge-wss',
      endpointUrl: 'http://192.168.1.20',
      deviceId: 'strip-B',
      topicPrefix: 'smartpower/strip-B',
      connectTimeoutMs: 15000,
      commandTimeoutMs: 5000,
      autoReconnect: false,
    });
    usePreferencesStore.getState().setLanguage('en');
    assert.equal(await useAuthStore.getState().syncNow(), true);

    // Sign out -> Sign back in as Account A -> Verify ALL A settings restore!
    await useAuthStore.getState().signOut();
    activeOAuthMockUser = USER_A;
    assert.equal(await useAuthStore.getState().signInWithGoogle(), true);
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.name,
      'Gaming PC'
    );
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-2')?.name,
      'Monitor'
    );
    assert.equal(
      (await credentialStorage.getConnectionConfig()).endpointUrl,
      'http://192.168.1.10'
    );
    assert.equal(useAutomationStore.getState().rules[0]?.name, 'Custom Routine A');
    assert.equal(
      (await credentialStorage.getCredentials()).passwordOrToken,
      'alice_secret_api_key'
    );

    // Sign out -> verify Guest stays independent!
    await useAuthStore.getState().signOut();
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.name,
      'Guest Desk Lamp'
    );
    assert.equal(
      (await credentialStorage.getConnectionConfig()).endpointUrl,
      'ws://192.168.1.99:8088'
    );
    console.log('  [PASS] 2. Complete Per-Account Isolation (Account A <-> Account B <-> Guest)');

    // -------------------------------------------------------------------------
    // TEST 3: Multi-Device Cloud Restore, Offline Queueing & 409 Conflict Resolution
    // -------------------------------------------------------------------------
    // Simulate brand-new Device 2 (clear local storage & memory, sign in as Account B!)
    await resetClientDeviceState();
    activeOAuthMockUser = USER_B;
    assert.equal(await useAuthStore.getState().signInWithGoogle(), true);
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.name,
      'TV',
      'New device must download and restore Account B outlet 1 from cloud SQLite'
    );
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-2')?.name,
      'Router'
    );
    assert.equal(
      (await credentialStorage.getConnectionConfig()).endpointUrl,
      'http://192.168.1.20'
    );
    assert.equal(useAutomationStore.getState().rules[0]?.name, 'Custom Routine B');
    assert.equal(usePreferencesStore.getState().language, 'en');

    // Offline edit queueing & recovery
    accountSyncService.setCloudBaseUrlOverride('http://127.0.0.1:1'); // closed port -> offline
    useDeviceStore.getState().renameOutlet('outlet-3', 'Apple TV 4K');
    await accountSyncService.persistCurrentLiveChanges();
    const offlineSync = await useAuthStore.getState().syncNow();
    assert.equal(offlineSync, false);
    assert.equal(useAuthStore.getState().syncStatus, 'offline');
    assert.equal(
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-3')?.name,
      'Apple TV 4K',
      'Offline failure must never discard local settings'
    );

    // Connectivity returns -> queued offline edit syncs automatically!
    accountSyncService.setCloudBaseUrlOverride(serverUrl);
    const recoveredOk = await useAuthStore.getState().syncNow();
    assert.equal(recoveredOk, true);
    assert.equal(useAuthStore.getState().syncStatus, 'synced');

    // Simulate 409 REVISION_CONFLICT (another device incremented revision on server)
    const serverBeforeRes = await fetch(`${serverUrl}/api/profile`, {
      headers: { Authorization: `Bearer ${makeTokensForUser(USER_B).idToken}` },
    });
    const { profile: currentCloudB } = (await serverBeforeRes.json()) as {
      profile: Record<string, unknown> & { revision: number; updatedAt: string };
    };
    const otherDeviceUpdated = {
      ...currentCloudB,
      deviceSettings: {
        ...(currentCloudB.deviceSettings as Record<string, unknown>),
      },
    };
    await fetch(`${serverUrl}/api/profile`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${makeTokensForUser(USER_B).idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseRevision: currentCloudB.revision,
        profile: otherDeviceUpdated,
      }),
    });

    // Wait 5ms so local dirtyAt is strictly newer than server update -> deterministic rebase wins!
    await new Promise((r) => setTimeout(r, 15));
    useDeviceStore.getState().renameOutlet('outlet-4', 'Fiber Modem Backup');
    await accountSyncService.persistCurrentLiveChanges();
    const conflictResolvedOk = await useAuthStore.getState().syncNow();
    assert.equal(
      conflictResolvedOk,
      true,
      'Client must resolve 409 Conflict cleanly via deterministic revision rebase'
    );
    assert.ok(useAuthStore.getState().cloudRevision > currentCloudB.revision);
    console.log('  [PASS] 3. Multi-Device Cloud Restore, Offline Queueing & 409 Conflict Resolution');

    // -------------------------------------------------------------------------
    // TEST 4: Security Enforcement (Cross-Account 403, Invalid Token 401, Secret Rejection, HTTPS)
    // -------------------------------------------------------------------------
    const tokenA = makeTokensForUser(USER_A).idToken!;
    const tokenB = makeTokensForUser(USER_B).idToken!;

    // Attempt reading Account B profile using Account A token -> 403
    const crossRead = await fetch(`${serverUrl}/api/profile?userId=google_id_B`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(crossRead.status, 403);

    // Attempt overwriting Account B profile using Account A token -> 403
    const crossWrite = await fetch(`${serverUrl}/api/profile`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseRevision: 0,
        profile: accountSyncService.createDefaultProfile(USER_B),
      }),
    });
    assert.equal(crossWrite.status, 403);

    // Invalid/expired bearer token -> 401
    const invalidReq = await fetch(`${serverUrl}/api/profile`, {
      headers: { Authorization: 'Bearer INVALID_TOKEN' },
    });
    assert.equal(invalidReq.status, 401);

    // Reject plaintext secrets inside cloud profile snapshot -> 400
    const pollutedProfile = accountSyncService.createDefaultProfile(USER_A);
    (pollutedProfile.smartNestSettings as unknown as Record<string, unknown>).apiKey =
      'super_secret_smartnest_key';
    const secretReject = await fetch(`${serverUrl}/api/profile`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        baseRevision: 100,
        profile: pollutedProfile,
      }),
    });
    assert.equal(secretReject.status, 400);

    // Authenticated AES-256-GCM /api/secrets isolation between Account A and B
    const putSecretA = await fetch(`${serverUrl}/api/secrets`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${tokenA}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ secrets: { smartnestApiKey: 'A-SECRET-KEY-999' } }),
    });
    assert.equal(putSecretA.status, 200);
    const getSecretB = await fetch(`${serverUrl}/api/secrets`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    assert.equal(getSecretB.status, 404, 'Account B must never access Account A vault secrets');

    // Enforce HTTPS for non-local URLs
    assert.equal(isSecureCloudUrl('https://sync.electronova.app'), true);
    assert.equal(isSecureCloudUrl('http://sync.electronova.app'), false);
    assert.equal(isSecureCloudUrl('http://10.0.2.2:8090'), true);
    console.log('  [PASS] 4. Security Verification (Cross-Account 403, Invalid Token 401, Secret Rejection, Vault & HTTPS)');

    // -------------------------------------------------------------------------
    // TEST 5: Theme (Light Mode) & Accent Color (Blue) Preservation Across Login, Logout & Restart
    // -------------------------------------------------------------------------
    await resetClientDeviceState();
    assert.equal(usePreferencesStore.getState().themeMode, 'dark');
    assert.equal(usePreferencesStore.getState().accentColor, 'amber');
    assert.equal(usePreferencesStore.getState().hasLocalOverride, false);

    // 5a. User selects Light mode + Blue ('cobalt') accent before logging into an existing account
    //     whose cloud profile still has default dark/amber preferences.
    usePreferencesStore.getState().setThemeMode('light');
    usePreferencesStore.getState().setAccentColor('cobalt');
    assert.equal(usePreferencesStore.getState().themeMode, 'light');
    assert.equal(usePreferencesStore.getState().accentColor, 'cobalt');
    assert.equal(usePreferencesStore.getState().hasLocalOverride, true);
    assert.ok(usePreferencesStore.getState().updatedAt, 'updatedAt timestamp must be recorded on local preference change');

    activeOAuthMockUser = USER_A;
    assert.equal(await useAuthStore.getState().signInWithGoogle(), true);

    assert.equal(
      usePreferencesStore.getState().themeMode,
      'light',
      'Signing in must NEVER reset local Light mode to default dark mode'
    );
    assert.equal(
      usePreferencesStore.getState().accentColor,
      'cobalt',
      'Signing in must NEVER reset local Blue (cobalt) accent to default amber'
    );

    // Verify the local Light mode + Blue accent were pushed up to the cloud profile
    const verifyCloudRes = await fetch(`${serverUrl}/api/profile`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(verifyCloudRes.status, 200);
    const verifyCloudBody = (await verifyCloudRes.json()) as {
      profile: { appPreferences: { themeMode: string; accentColor: string; hasLocalOverride?: boolean } };
    };
    assert.equal(
      verifyCloudBody.profile.appPreferences.themeMode,
      'light',
      'Local Light mode must be pushed to cloud when server had default preferences'
    );
    assert.equal(
      verifyCloudBody.profile.appPreferences.accentColor,
      'cobalt',
      'Local Blue accent must be pushed to cloud when server had default preferences'
    );

    // 5b. Verify persistence across app restart (restoreSession) and sign-out
    await useAuthStore.getState().restoreSession();
    assert.equal(usePreferencesStore.getState().themeMode, 'light');
    assert.equal(usePreferencesStore.getState().accentColor, 'cobalt');

    await useAuthStore.getState().signOut();
    assert.equal(
      usePreferencesStore.getState().themeMode,
      'light',
      'Signing out must preserve Light mode preference'
    );
    assert.equal(
      usePreferencesStore.getState().accentColor,
      'cobalt',
      'Signing out must preserve Blue accent preference'
    );
    console.log('  [PASS] 5. Theme (Light Mode) & Accent Color (Blue) Preserved Across Login, Cloud Sync, Logout & Restart');

    // -------------------------------------------------------------------------
    // TEST 6: Supabase Auth signInWithIdToken Bridge, signOut & auth.uid() RLS Ownership Alignment
    // -------------------------------------------------------------------------
    await resetClientDeviceState();
    let capturedIdTokenProvider = '';
    let capturedIdToken = '';
    let supabaseSignOutCount = 0;
    let activeSupabaseSessionUid: string | null = null;
    const supabaseProfileMap = new Map<string, SupabaseUserProfileRow>();

    const mockSupabaseWithAuth: SupabaseLikeClient = {
      auth: {
        async getSession() {
          return {
            data: {
              session: activeSupabaseSessionUid
                ? { user: { id: activeSupabaseSessionUid, email: USER_A.email } }
                : null,
            },
            error: null,
          };
        },
        async signInWithIdToken(creds) {
          capturedIdTokenProvider = creds.provider;
          capturedIdToken = creds.token;
          activeSupabaseSessionUid = 'supabase-auth-uid-alice-001';
          return {
            data: {
              session: {
                access_token: 'sb_access_1',
                refresh_token: 'sb_refresh_1',
                user: { id: activeSupabaseSessionUid, email: USER_A.email },
              },
              user: { id: activeSupabaseSessionUid, email: USER_A.email },
            },
            error: null,
          };
        },
        async signOut() {
          supabaseSignOutCount += 1;
          activeSupabaseSessionUid = null;
          return { error: null };
        },
      },
      from(table) {
        assert.equal(table, 'user_profiles');
        return {
          select() {
            return {
              eq(col, val) {
                assert.equal(col, 'google_user_id');
                return {
                  async maybeSingle() {
                    return { data: supabaseProfileMap.get(val) ?? null, error: null };
                  },
                };
              },
            };
          },
          upsert(values) {
            const exec = async () => {
              supabaseProfileMap.set(values.google_user_id, values);
              return { data: values, error: null };
            };
            const p = exec();
            return {
              then: p.then.bind(p),
              select() {
                return { single: () => exec() };
              },
            };
          },
        };
      },
    };

    try {
      setSupabaseClientOverride(mockSupabaseWithAuth);
      setDeviceRegistryClientOverride(
        mockSupabaseWithAuth as unknown as SupabaseDevicesClientLike
      );

      activeOAuthMockUser = USER_A;
      const supaLoginOk = await useAuthStore.getState().signInWithGoogle();
      assert.equal(supaLoginOk, true, 'Google sign-in with Supabase Auth bridge must succeed');
      assert.equal(
        capturedIdTokenProvider,
        'google',
        'supabase.auth.signInWithIdToken must be called with provider="google"'
      );
      assert.ok(
        capturedIdToken.length > 10,
        'supabase.auth.signInWithIdToken must receive Google idToken'
      );
      assert.ok(
        supabaseProfileMap.has('supabase-auth-uid-alice-001'),
        'user_profiles must key by authenticated Supabase session.user.id (auth.uid()) when active'
      );

      const resolvedOwnerId = await resolveCurrentAuthenticatedUserId(
        mockSupabaseWithAuth as unknown as SupabaseDevicesClientLike
      );
      assert.equal(
        resolvedOwnerId,
        'supabase-auth-uid-alice-001',
        'deviceRegistryService must prefer authenticated Supabase session.user.id (auth.uid())'
      );

      await useAuthStore.getState().signOut();
      assert.equal(
        supabaseSignOutCount,
        1,
        'signOut must invoke supabase.auth.signOut()'
      );
      assert.equal(activeSupabaseSessionUid, null);
    } finally {
      setSupabaseClientOverride(undefined);
      setDeviceRegistryClientOverride(undefined);
    }
    console.log('  [PASS] 6. Supabase Auth signInWithIdToken Bridge, signOut & auth.uid() RLS Ownership Alignment');

    console.log('\nALL GOOGLE AUTH & CLOUD SYNC VERIFICATION SUITES PASSED.\n');
  } finally {
    await cloudApp.close();
  }
}

runSuite().catch((err) => {
  console.error('\nAUTH & SYNC TEST FAILURE:', err);
  process.exit(1);
});
