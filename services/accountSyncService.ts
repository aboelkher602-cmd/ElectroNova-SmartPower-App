import { AppState, Platform } from 'react-native';
import {
  createInitialOutlets,
  createInitialPreviewAutomations,
  DEFAULT_DEVICE_INFO,
  DEFAULT_SIMULATION_CONFIG,
} from '../constants/defaults';
import { translate } from '../i18n';
import { useAutomationStore } from '../store/useAutomationStore';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type {
  AccountAppPreferences,
  AccountConnectionPreferences,
  AccountDeviceSettings,
  AccountProfile,
  AccountProfileVersionInfo,
  AccountSmartNestSettings,
  AccountSyncCacheMeta,
  CloudSyncStatus,
  GoogleUser,
} from '../types';
import {
  credentialStorage,
  getDefaultHardwareConnectionConfig,
} from './credentialStorage';
import { normalizeSmartnestOutletMap } from '../constants/smartnest';
import { googleAuthService } from './googleAuthService';
import { persistentStorage } from './storage';
import {
  getSupabaseClient,
  resolveSupabaseAuthUserId,
  type SupabaseUserProfileRow,
} from './supabaseClient';

export const ACCOUNT_PROFILE_SCHEMA_VERSION = 1;
export const DEBOUNCE_SYNC_MS = 500;
const ACTIVE_PROFILE_KEY_STORAGE = 'sps_active_profile_key_v1';

export function getProfileKey(
  user: Pick<GoogleUser, 'id'> | null | undefined
): string {
  return user && user.id ? `sps_profile_${user.id}` : 'sps_profile_guest';
}

function getSyncMetaKey(profileKey: string): string {
  return `sps_sync_meta_${profileKey}`;
}

export function isSecureCloudUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    // Allow plain HTTP strictly for local development / Android emulator loopback
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '10.0.2.2')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface SyncStatusSnapshot {
  profileKey: string;
  syncStatus: CloudSyncStatus;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  revision: number;
  dirty: boolean;
}

export interface AccountSyncResult {
  ok: boolean;
  status: CloudSyncStatus;
  revision: number;
  lastSyncedAt: string | null;
  error: string | null;
  sessionInvalid?: boolean;
}

type SyncStateListener = (snapshot: SyncStatusSnapshot) => void;

class AccountSyncService {
  private activeProfileKey = 'sps_profile_guest';
  private activeUser: GoogleUser | null = null;
  private isApplyingSnapshot = false;
  private syncGeneration = 0;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastSavedDigestByKey = new Map<string, string>();
  private switchChain: Promise<void> = Promise.resolve();
  private inFlightSync: Promise<AccountSyncResult> | null = null;
  private cloudBaseUrlOverride: string | null = null;
  private listenersSetup = false;
  private cleanupFns: (() => void)[] = [];
  private statusListeners = new Set<SyncStateListener>();
  private currentStatus: SyncStatusSnapshot = {
    profileKey: 'sps_profile_guest',
    syncStatus: 'idle',
    isSyncing: false,
    lastSyncedAt: null,
    syncError: null,
    revision: 0,
    dirty: false,
  };

  setCloudBaseUrlOverride(url: string | null): void {
    this.cloudBaseUrlOverride = url ? url.trim() : null;
  }

  getCloudBaseUrl(): string {
    if (this.cloudBaseUrlOverride !== null) {
      return this.cloudBaseUrlOverride;
    }
    const envUrl =
      (typeof process !== 'undefined' &&
        process.env?.EXPO_PUBLIC_CLOUD_SYNC_URL) ||
      '';
    return envUrl.trim().replace(/\/+$/, '');
  }

  getActiveProfileKey(): string {
    return this.activeProfileKey;
  }

  getStatusSnapshot(): SyncStatusSnapshot {
    return { ...this.currentStatus };
  }

  onStatusChange(listener: SyncStateListener): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private emitStatus(patch: Partial<SyncStatusSnapshot>): void {
    this.currentStatus = {
      ...this.currentStatus,
      ...patch,
      profileKey: this.activeProfileKey,
    };
    const snapshot = this.getStatusSnapshot();
    for (const listener of this.statusListeners) {
      listener(snapshot);
    }
  }

  private computeProfileDigest(profile: AccountProfile): string {
    return JSON.stringify({
      schemaVersion: profile.schemaVersion,
      deviceSettings: {
        ...profile.deviceSettings,
        outlets: profile.deviceSettings.outlets.map((o) => ({
          id: o.id,
          channelNumber: o.channelNumber,
          order: o.order,
          isConfigured: o.isConfigured,
          name: o.name,
          category: o.category,
          icon: o.icon,
          accentColor: o.accentColor,
          isOn: o.isOn,
          powerRatingWatts: o.powerRatingWatts,
          settings: o.settings,
        })),
      },
      routines: profile.routines,
      connectionPreferences: profile.connectionPreferences,
      smartNestSettings: profile.smartNestSettings,
      appPreferences: profile.appPreferences,
    });
  }

  createDefaultProfile(
    user: GoogleUser | null,
    options?: {
      revision?: number;
      hasCompletedOnboarding?: boolean;
      language?: 'ar' | 'en';
    }
  ): AccountProfile {
    const lang = options?.language ?? usePreferencesStore.getState().language ?? 'ar';
    const isGuest = !user;
    const hwDefault = getDefaultHardwareConnectionConfig();
    const deviceSettings: AccountDeviceSettings = {
      deviceInfo: {
        ...DEFAULT_DEVICE_INFO,
        name: translate('common:defaults.deviceName', undefined, lang),
        room: translate('common:defaults.roomName', undefined, lang),
      },
      outlets: createInitialOutlets().map((o) => ({
        ...o,
        commandStatus: 'idle',
        lastError: null,
      })),
      manualDemoOverride: false,
      autoFallbackEnabled: false,
      simulation: { ...DEFAULT_SIMULATION_CONFIG },
    };

    const connectionPreferences: AccountConnectionPreferences = {
      protocol: hwDefault.protocol,
      endpointUrl: hwDefault.endpointUrl,
      restBaseUrl: hwDefault.restBaseUrl,
      deviceId: hwDefault.deviceId,
      topicPrefix: hwDefault.topicPrefix,
      connectTimeoutMs: hwDefault.connectTimeoutMs,
      commandTimeoutMs: hwDefault.commandTimeoutMs,
      autoReconnect: hwDefault.autoReconnect,
      reconnectBaseDelayMs: hwDefault.reconnectBaseDelayMs,
    };

    const smartNestSettings: AccountSmartNestSettings = {
      username: undefined,
      outletDeviceIds: normalizeSmartnestOutletMap(
        hwDefault.smartnestOutletDeviceIds
      ),
      autoSyncState: true,
    };

    const appPreferences: AccountAppPreferences = {
      hasCompletedOnboarding:
        options?.hasCompletedOnboarding !== undefined
          ? options.hasCompletedOnboarding
          : !isGuest,
      language: lang,
      themeMode: 'dark',
      accentColor: 'amber',
      haptics: 'crisp',
      confirmations: {
        confirmMasterOff: true,
        confirmIndividualOff: false,
        confirmProtectedOverride: true,
      },
      profile: {
        displayName:
          user?.name?.trim() ||
          translate('common:defaults.displayName', undefined, lang),
        homeName: translate('common:defaults.homeName', undefined, lang),
      },
      profileAvatar: 'smart-home',
      dismissedReleaseVersion: null,
    };

    return {
      userId: user ? user.id : 'guest',
      schemaVersion: ACCOUNT_PROFILE_SCHEMA_VERSION,
      revision: options?.revision ?? 0,
      updatedAt: new Date().toISOString(),
      deviceSettings,
      routines: createInitialPreviewAutomations(),
      connectionPreferences,
      smartNestSettings,
      appPreferences,
    };
  }

  /**
   * Captures a complete, strictly non-secret AccountProfile snapshot from all
   * live Zustand stores + scoped non-secret hardware connection config.
   */
  async captureLiveProfile(
    user: GoogleUser | null,
    revision = 0
  ): Promise<AccountProfile> {
    const dev = useDeviceStore.getState();
    const auto = useAutomationStore.getState();
    const pref = usePreferencesStore.getState();
    const hwConfig = await credentialStorage.getConnectionConfig();

    const deviceSettings: AccountDeviceSettings = {
      deviceInfo: { ...dev.deviceInfo },
      outlets: dev.outlets.map((o) => ({
        ...o,
        settings: { ...o.settings },
        commandStatus: 'idle',
        lastError: null,
      })),
      manualDemoOverride: Boolean(dev.manualDemoOverride),
      autoFallbackEnabled: Boolean(dev.autoFallbackEnabled),
      pairedDeviceId: dev.pairedDeviceId ?? null,
      connectionMode: dev.connectionMode ?? 'demo',
      simulation: {
        ...DEFAULT_SIMULATION_CONFIG,
        ...dev.simulation,
        latencyMs: 0,
        failNextCommand: false,
      },
    };

    const connectionPreferences: AccountConnectionPreferences = {
      protocol: hwConfig.protocol,
      endpointUrl:
        hwConfig.protocol === 'electronova_cloud' ? '' : hwConfig.endpointUrl,
      restBaseUrl: hwConfig.restBaseUrl,
      deviceId: hwConfig.deviceId,
      topicPrefix: hwConfig.topicPrefix,
      connectTimeoutMs: hwConfig.connectTimeoutMs,
      commandTimeoutMs: hwConfig.commandTimeoutMs,
      autoReconnect: hwConfig.autoReconnect,
      reconnectBaseDelayMs: hwConfig.reconnectBaseDelayMs,
      pairedDeviceId: dev.pairedDeviceId ?? (hwConfig.deviceId || null),
      connectionMode: dev.connectionMode ?? hwConfig.protocol,
    };

    // Broker credentials (username / password / API keys / tokens) are NEVER
    // placed in AccountProfile or synced into settings_snapshot.
    const smartNestSettings: AccountSmartNestSettings = {
      username: undefined,
      outletDeviceIds: normalizeSmartnestOutletMap(
        hwConfig.smartnestOutletDeviceIds
      ),
      autoSyncState: true,
    };

    const appPreferences: AccountAppPreferences = {
      hasCompletedOnboarding: Boolean(pref.hasCompletedOnboarding),
      language: pref.language,
      themeMode: pref.themeMode,
      accentColor: pref.accentColor,
      hasLocalOverride: Boolean(pref.hasLocalOverride),
      updatedAt: pref.updatedAt ?? null,
      haptics: pref.haptics,
      confirmations: { ...pref.confirmations },
      profile: { ...pref.profile },
      profileAvatar: pref.profileAvatar,
      dismissedReleaseVersion: pref.dismissedReleaseVersion,
    };

    return {
      userId: user ? user.id : 'guest',
      schemaVersion: ACCOUNT_PROFILE_SCHEMA_VERSION,
      revision,
      updatedAt: new Date().toISOString(),
      deviceSettings,
      routines: auto.rules.map((r) => ({ ...r, days: [...(r.days ?? [])] })),
      connectionPreferences,
      smartNestSettings,
      appPreferences,
    };
  }

  /**
   * Reconciles local user theme & accent preferences (`themeMode`, `accentColor`,
   * `hasLocalOverride`, `updatedAt`) with a cached or remote account profile so valid
   * local selections (e.g., Light mode + Blue accent selected before or during login)
   * are NEVER overwritten by empty, default, or older cloud values.
   */
  private reconcileThemePreferences(
    localPrefs: Pick<
      AccountAppPreferences,
      'themeMode' | 'accentColor' | 'hasLocalOverride' | 'updatedAt'
    >,
    targetProfile: AccountProfile
  ): { profile: AccountProfile; shouldPushLocalTheme: boolean } {
    const localHasOverride =
      Boolean(localPrefs.hasLocalOverride) ||
      (localPrefs.themeMode !== undefined && localPrefs.themeMode !== 'dark') ||
      (localPrefs.accentColor !== undefined &&
        localPrefs.accentColor !== 'amber');

    if (!localHasOverride) {
      return { profile: targetProfile, shouldPushLocalTheme: false };
    }

    const remotePrefs = targetProfile.appPreferences;
    const remoteHasCustomTheme =
      Boolean(remotePrefs?.hasLocalOverride) ||
      (remotePrefs?.themeMode !== undefined &&
        remotePrefs.themeMode !== 'dark') ||
      (remotePrefs?.accentColor !== undefined &&
        remotePrefs.accentColor !== 'amber');

    const localMs = localPrefs.updatedAt
      ? Date.parse(localPrefs.updatedAt) || 0
      : 0;
    const remoteMs = remotePrefs?.updatedAt
      ? Date.parse(remotePrefs.updatedAt) || 0
      : 0;

    const localThemeWins =
      !remoteHasCustomTheme ||
      (localMs > 0 && (remoteMs === 0 || localMs >= remoteMs));

    if (!localThemeWins) {
      return { profile: targetProfile, shouldPushLocalTheme: false };
    }

    const effectiveUpdatedAt =
      localPrefs.updatedAt ?? new Date().toISOString();
    const differedFromTarget =
      remotePrefs?.themeMode !== localPrefs.themeMode ||
      remotePrefs?.accentColor !== localPrefs.accentColor ||
      !remotePrefs?.hasLocalOverride;

    return {
      profile: {
        ...targetProfile,
        appPreferences: {
          ...targetProfile.appPreferences,
          themeMode: localPrefs.themeMode,
          accentColor: localPrefs.accentColor,
          hasLocalOverride: true,
          updatedAt: effectiveUpdatedAt,
        },
      },
      shouldPushLocalTheme: differedFromTarget,
    };
  }

  async loadCachedProfile(profileKey: string): Promise<AccountProfile | null> {
    try {
      const raw = await persistentStorage.getItem(profileKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AccountProfile>;
      if (!parsed || typeof parsed !== 'object' || !parsed.deviceSettings) {
        return null;
      }
      return parsed as AccountProfile;
    } catch {
      return null;
    }
  }

  async loadSyncMeta(profileKey: string): Promise<AccountSyncCacheMeta> {
    try {
      const raw = await persistentStorage.getItem(getSyncMetaKey(profileKey));
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AccountSyncCacheMeta>;
        return {
          profileKey,
          schemaVersion: parsed.schemaVersion ?? ACCOUNT_PROFILE_SCHEMA_VERSION,
          revision: Number(parsed.revision ?? 0),
          baseRevision: Number(parsed.baseRevision ?? parsed.revision ?? 0),
          dirty: Boolean(parsed.dirty),
          dirtyAt: parsed.dirtyAt ?? null,
          lastSyncedAt: parsed.lastSyncedAt ?? null,
        };
      }
    } catch {
      // ignore corrupted cache meta
    }
    return {
      profileKey,
      schemaVersion: ACCOUNT_PROFILE_SCHEMA_VERSION,
      revision: 0,
      baseRevision: 0,
      dirty: false,
      dirtyAt: null,
      lastSyncedAt: null,
    };
  }

  private async saveLocalProfileAndMeta(
    profileKey: string,
    profile: AccountProfile,
    meta: AccountSyncCacheMeta
  ): Promise<void> {
    await persistentStorage.setItem(profileKey, JSON.stringify(profile));
    await persistentStorage.setItem(
      getSyncMetaKey(profileKey),
      JSON.stringify(meta)
    );
    this.lastSavedDigestByKey.set(
      profileKey,
      this.computeProfileDigest(profile)
    );
  }

  /**
   * Atomically hydrates all live stores and scoped credential config without
   * triggering feedback auto-save loops.
   */
  private async applyProfileToLiveStores(
    profileKey: string,
    profile: AccountProfile,
    options?: { disconnectHardware?: boolean }
  ): Promise<void> {
    this.isApplyingSnapshot = true;
    try {
      await credentialStorage.applyScopedConnectionConfig(profileKey, {
        ...profile.connectionPreferences,
        smartnestOutletDeviceIds: profile.smartNestSettings?.outletDeviceIds,
      });

      if (profile.smartNestSettings?.username) {
        const existingCreds = await credentialStorage.getCredentials();
        if (!existingCreds.username) {
          await credentialStorage.saveCredentials(
            {
              ...existingCreds,
              username: profile.smartNestSettings.username,
            },
            { rememberOnDevice: Boolean(existingCreds.passwordOrToken) }
          );
        }
      }

      usePreferencesStore
        .getState()
        .applyAccountPreferences(profile.appPreferences);
      useAutomationStore.getState().applyAccountRules(profile.routines);
      useDeviceStore.getState().applyAccountDeviceSnapshot(
        profile.deviceSettings,
        {
          syncTimestamp: profile.updatedAt,
          disconnectHardware: options?.disconnectHardware ?? true,
        }
      );

      this.lastSavedDigestByKey.set(
        profileKey,
        this.computeProfileDigest(profile)
      );
    } finally {
      this.isApplyingSnapshot = false;
    }
  }

  private localPersistTimer: ReturnType<typeof setTimeout> | null = null;

  private clearDebounceTimer(): void {
    if (this.localPersistTimer) {
      clearTimeout(this.localPersistTimer);
      this.localPersistTimer = null;
    }
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  /**
   * Captures current live changes into the currently active account's local
   * cache if anything changed since the last snapshot.
   */
  async persistCurrentLiveChanges(): Promise<boolean> {
    const key = this.activeProfileKey;
    const meta = await this.loadSyncMeta(key);
    const snapshot = await this.captureLiveProfile(
      this.activeUser,
      meta.revision
    );
    const nextDigest = this.computeProfileDigest(snapshot);
    const prevDigest = this.lastSavedDigestByKey.get(key);

    if (prevDigest === nextDigest) {
      return false;
    }

    const nowIso = new Date().toISOString();
    const nextMeta: AccountSyncCacheMeta = {
      ...meta,
      dirty: true,
      dirtyAt: nowIso,
    };
    await this.saveLocalProfileAndMeta(key, snapshot, nextMeta);
    this.emitStatus({
      dirty: true,
      revision: nextMeta.revision,
    });
    return true;
  }

  /**
   * Executes the strict 7-step safe account switch sequence:
   * 1. Stop pending saves for the previous account.
   * 2. Wait for / invalidate any in-flight sync.
   * 3. Save unsaved changes under the previous account.
   * 4. Clear previous in-memory credentials & hardware transport.
   * 5. Switch active scope to the new account.
   * 6. Load cached + cloud profile for the new account before UI reveal.
   * 7. Atomically restore settings into live stores.
   */
  async switchAccount(
    nextUser: GoogleUser | null,
    options?: {
      isStartupRestore?: boolean;
      bearerToken?: string | null;
      skipRemote?: boolean;
    }
  ): Promise<AccountSyncResult> {
    let result: AccountSyncResult = {
      ok: true,
      status: 'idle',
      revision: 0,
      lastSyncedAt: null,
      error: null,
    };

    const run = async () => {
      const prevKey = this.activeProfileKey;
      const prevUser = this.activeUser;
      const nextKey = getProfileKey(nextUser);
      const isInitialStartup = Boolean(options?.isStartupRestore);

      // If factory-resetting in tests (startup restore to guest with cleared storage),
      // clear any leftover in-memory preference override from a prior test.
      if (isInitialStartup && !nextUser) {
        const persistedPrefRaw = await persistentStorage.getItem(
          'smartpower-preferences-v1'
        );
        const persistedGuestRaw = await persistentStorage.getItem(nextKey);
        if (!persistedPrefRaw && !persistedGuestRaw) {
          usePreferencesStore.getState().resetPreferences();
        }
      }

      const preSwitchPrefs = usePreferencesStore.getState();
      const localThemeSnapshot: Pick<
        AccountAppPreferences,
        'themeMode' | 'accentColor' | 'hasLocalOverride' | 'updatedAt'
      > = {
        themeMode: preSwitchPrefs.themeMode,
        accentColor: preSwitchPrefs.accentColor,
        hasLocalOverride: preSwitchPrefs.hasLocalOverride,
        updatedAt: preSwitchPrefs.updatedAt,
      };

      // Step 1: Stop pending debounced saves for previous account
      this.clearDebounceTimer();

      // Step 2: Invalidate stale sync generation & await any in-flight push
      this.syncGeneration += 1;
      if (this.inFlightSync) {
        try {
          await this.inFlightSync;
        } catch {
          // ignore
        }
      }

      // Step 3: Save valid unsaved changes for previous account before clearing
      if (!isInitialStartup && prevKey !== nextKey) {
        const hadExisting = await this.loadCachedProfile(prevKey);
        if (hadExisting || this.lastSavedDigestByKey.has(prevKey)) {
          await this.persistCurrentLiveChanges();
        } else if (prevUser === null) {
          // Migrate legacy guest settings on first switch out of guest mode
          const guestSnapshot = await this.captureLiveProfile(null, 0);
          const guestMeta = await this.loadSyncMeta(prevKey);
          await this.saveLocalProfileAndMeta(prevKey, guestSnapshot, guestMeta);
        }
      }

      // Step 4: Clear previous account's in-memory credentials & active transport
      if (!isInitialStartup && prevKey !== nextKey) {
        credentialStorage.resetInMemoryCache();
      }

      // Step 5: Activate target account scope
      this.activeProfileKey = nextKey;
      this.activeUser = nextUser ? { ...nextUser } : null;
      credentialStorage.setActiveScope(nextKey);
      await persistentStorage.setItem(ACTIVE_PROFILE_KEY_STORAGE, nextKey);

      // Step 6: Load cached profile for next account (or migrate legacy guest on boot)
      let localProfile = await this.loadCachedProfile(nextKey);
      let meta = await this.loadSyncMeta(nextKey);

      if (!localProfile) {
        if (!nextUser) {
          // Preserve existing Guest settings from legacy store persistence!
          localProfile = await this.captureLiveProfile(null, 0);
        } else {
          const devLang = usePreferencesStore.getState().language ?? 'ar';
          localProfile = this.createDefaultProfile(nextUser, {
            revision: 0,
            hasCompletedOnboarding: true,
            language: devLang,
          });
        }
        const reconciledInit = this.reconcileThemePreferences(
          localThemeSnapshot,
          localProfile
        );
        localProfile = reconciledInit.profile;
        await this.saveLocalProfileAndMeta(nextKey, localProfile, meta);
      } else {
        const reconciledCached = this.reconcileThemePreferences(
          localThemeSnapshot,
          localProfile
        );
        if (reconciledCached.shouldPushLocalTheme) {
          localProfile = reconciledCached.profile;
          await this.saveLocalProfileAndMeta(nextKey, localProfile, meta);
        }
      }

      // Guest mode stays 100% local & isolated
      if (!nextUser || options?.skipRemote) {
        await this.applyProfileToLiveStores(nextKey, localProfile, {
          disconnectHardware: !isInitialStartup && prevKey !== nextKey,
        });
        result = {
          ok: true,
          status: 'idle',
          revision: meta.revision,
          lastSyncedAt: meta.lastSyncedAt,
          error: null,
        };
        this.emitStatus({
          syncStatus: 'idle',
          isSyncing: false,
          lastSyncedAt: meta.lastSyncedAt,
          syncError: null,
          revision: meta.revision,
          dirty: meta.dirty,
        });
        return;
      }

      // Authenticated user: download cloud profile or reconcile before UI reveal
      this.emitStatus({
        syncStatus: 'syncing',
        isSyncing: true,
        syncError: null,
        lastSyncedAt: meta.lastSyncedAt,
        revision: meta.revision,
        dirty: meta.dirty,
      });

      const remoteOutcome = getSupabaseClient()
        ? await this.pullAccountFromCloud(nextUser)
        : await this.syncProfileWithBackend(
            nextUser,
            nextKey,
            localProfile,
            meta,
            options?.bearerToken
          );

      // Step 7: Apply resolved profile atomically into live stores
      const rawResolved =
        (await this.loadCachedProfile(nextKey)) ?? localProfile;
      const reconciledFinal = this.reconcileThemePreferences(
        localThemeSnapshot,
        rawResolved
      );
      const resolvedProfile = reconciledFinal.profile;
      await this.applyProfileToLiveStores(nextKey, resolvedProfile, {
        disconnectHardware: !isInitialStartup && prevKey !== nextKey,
      });
      result = remoteOutcome;
    };

    this.switchChain = this.switchChain.then(run, run);
    await this.switchChain;
    return result;
  }

  private sanitizeSnapshotForCloud(profile: AccountProfile): AccountProfile {
    return {
      ...profile,
      connectionPreferences: {
        protocol: profile.connectionPreferences.protocol,
        endpointUrl:
          profile.connectionPreferences.protocol === 'electronova_cloud'
            ? ''
            : profile.connectionPreferences.endpointUrl,
        restBaseUrl: profile.connectionPreferences.restBaseUrl,
        deviceId: profile.connectionPreferences.deviceId,
        topicPrefix: profile.connectionPreferences.topicPrefix,
        connectTimeoutMs: profile.connectionPreferences.connectTimeoutMs,
        commandTimeoutMs: profile.connectionPreferences.commandTimeoutMs,
        autoReconnect: profile.connectionPreferences.autoReconnect,
        reconnectBaseDelayMs:
          profile.connectionPreferences.reconnectBaseDelayMs,
        pairedDeviceId:
          profile.connectionPreferences.pairedDeviceId ??
          profile.deviceSettings.pairedDeviceId ??
          null,
        connectionMode:
          profile.connectionPreferences.connectionMode ??
          profile.deviceSettings.connectionMode ??
          profile.connectionPreferences.protocol,
      },
      smartNestSettings: {
        username: undefined,
        outletDeviceIds: normalizeSmartnestOutletMap(
          profile.smartNestSettings.outletDeviceIds
        ),
        autoSyncState: Boolean(profile.smartNestSettings.autoSyncState),
      },
      deviceSettings: {
        ...profile.deviceSettings,
        pairedDeviceId:
          profile.deviceSettings.pairedDeviceId ??
          profile.connectionPreferences.pairedDeviceId ??
          null,
        connectionMode:
          profile.deviceSettings.connectionMode ??
          profile.connectionPreferences.connectionMode ??
          (profile.deviceSettings.manualDemoOverride
            ? 'demo'
            : profile.connectionPreferences.protocol),
        outlets: profile.deviceSettings.outlets.map((o) => ({
          ...o,
          commandStatus: 'idle',
          lastError: null,
        })),
      },
    };
  }

  private formatSupabaseError(err: unknown): {
    status: CloudSyncStatus;
    message: string;
  } {
    const errObj =
      err && typeof err === 'object'
        ? (err as { message?: string; code?: string; details?: string; hint?: string })
        : null;
    const rawMsg =
      err instanceof Error
        ? err.message
        : errObj?.message || String(err || 'Supabase sync error');
    const codePrefix = errObj?.code ? `[${errObj.code}] ` : '';
    const hintSuffix = errObj?.hint ? ` (${errObj.hint})` : '';
    const fullMessage = `${codePrefix}${rawMsg}${hintSuffix}`.trim();

    const isNetworkError =
      !errObj?.code &&
      /network request failed|failed to fetch|fetch failed|econnrefused|enotfound|etimedout|timeout|unable to resolve host|offline/i.test(
        rawMsg
      );

    return {
      status: isNetworkError ? 'offline' : 'error',
      message: fullMessage,
    };
  }

  private warnSupabaseSync(context: string, detail: unknown): void {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.info(`[SupabaseSync] ${context}`, detail);
    }
  }

  private handleSupabaseFailure(
    action: 'pull' | 'push',
    err: unknown,
    meta: AccountSyncCacheMeta
  ): AccountSyncResult {
    this.warnSupabaseSync(`${action} failed:`, err);
    const { status, message } = this.formatSupabaseError(err);
    this.emitStatus({
      syncStatus: status,
      isSyncing: false,
      syncError: message,
    });
    return {
      ok: false,
      status,
      revision: meta.revision,
      lastSyncedAt: meta.lastSyncedAt,
      error: message,
    };
  }

  /**
   * Pulls the authenticated user's profile from Supabase `user_profiles`
   * (`google_user_id === user.id`).
   * - If a remote snapshot exists and is newer than the local cache (or local is empty),
   *   hydrates live stores (`deviceStore`, `automationStore`, `preferencesStore`, `credentialStorage`).
   * - If no remote snapshot exists or local edits are strictly newer, pushes local settings
   *   up to Supabase so initial configuration is preserved.
   * - Falls back cleanly to local cache when offline or unconfigured.
   */
  async pullAccountFromCloud(user: GoogleUser): Promise<AccountSyncResult> {
    const profileKey = getProfileKey(user);
    const localProfile = await this.loadCachedProfile(profileKey);
    const meta = await this.loadSyncMeta(profileKey);
    const supabase = getSupabaseClient();

    if (!supabase) {
      if (this.getCloudBaseUrl()) {
        return this.syncProfileWithBackend(
          user,
          profileKey,
          localProfile ?? this.createDefaultProfile(user),
          meta
        );
      }
      const offlineMsg = translate('settings:settings.googleSync.offlineError');
      this.emitStatus({
        syncStatus: 'offline',
        isSyncing: false,
        syncError: null,
      });
      return {
        ok: false,
        status: 'offline',
        revision: meta.revision,
        lastSyncedAt: meta.lastSyncedAt,
        error: offlineMsg,
      };
    }

    const genAtStart = this.syncGeneration;
    try {
      const targetUserId =
        (await resolveSupabaseAuthUserId(supabase, user.id)) ?? user.id;

      const { data, error } = await supabase
        .from('user_profiles')
        .select(
          'google_user_id, email, full_name, avatar_url, settings_snapshot, updated_at'
        )
        .eq('google_user_id', targetUserId)
        .maybeSingle();

      if (genAtStart !== this.syncGeneration) {
        return {
          ok: false,
          status: 'idle',
          revision: meta.revision,
          lastSyncedAt: meta.lastSyncedAt,
          error: null,
        };
      }

      if (error) {
        this.warnSupabaseSync('pull query error:', error);
        const errObj = Object.assign(
          new Error(error.message || 'SUPABASE_PULL_ERROR'),
          { code: error.code, hint: error.hint }
        );
        throw errObj;
      }

      const localIsEmpty =
        !localProfile ||
        (meta.revision === 0 && !meta.lastSyncedAt && !meta.dirty);

      const remoteSnapshot = data?.settings_snapshot;
      if (remoteSnapshot && remoteSnapshot.deviceSettings) {
        const remoteMs =
          Date.parse(data?.updated_at || remoteSnapshot.updatedAt || '') || 0;
        const localMs =
          Date.parse(meta.dirtyAt || localProfile?.updatedAt || '') || 0;

        if (localIsEmpty || !meta.dirty || remoteMs > localMs) {
          const nowIso = new Date().toISOString();
          const livePref = usePreferencesStore.getState();
          const localThemeCandidate = localProfile?.appPreferences
            ?.hasLocalOverride
            ? localProfile.appPreferences
            : {
                themeMode: livePref.themeMode,
                accentColor: livePref.accentColor,
                hasLocalOverride: livePref.hasLocalOverride,
                updatedAt: livePref.updatedAt,
              };

          const baseMerged = this.sanitizeSnapshotForCloud({
            ...remoteSnapshot,
            userId: user.id,
            schemaVersion:
              remoteSnapshot.schemaVersion ?? ACCOUNT_PROFILE_SCHEMA_VERSION,
            revision: Math.max(1, Number(remoteSnapshot.revision ?? 1)),
            updatedAt: data?.updated_at || remoteSnapshot.updatedAt || nowIso,
          });

          const reconciled = this.reconcileThemePreferences(
            localThemeCandidate,
            baseMerged
          );
          const mergedProfile = reconciled.profile;

          const syncedMeta: AccountSyncCacheMeta = {
            profileKey,
            schemaVersion: mergedProfile.schemaVersion,
            revision: mergedProfile.revision,
            baseRevision: mergedProfile.revision,
            dirty: false,
            dirtyAt: null,
            lastSyncedAt: nowIso,
          };

          await this.saveLocalProfileAndMeta(profileKey, mergedProfile, syncedMeta);
          if (this.activeProfileKey === profileKey) {
            await this.applyProfileToLiveStores(profileKey, mergedProfile, {
              disconnectHardware: false,
            });
          }

          if (reconciled.shouldPushLocalTheme) {
            return await this.pushAccountToCloud(user, mergedProfile);
          }

          this.emitStatus({
            syncStatus: 'synced',
            isSyncing: false,
            lastSyncedAt: nowIso,
            syncError: null,
            revision: syncedMeta.revision,
            dirty: false,
          });

          return {
            ok: true,
            status: 'synced',
            revision: syncedMeta.revision,
            lastSyncedAt: nowIso,
            error: null,
          };
        }

        // Local dirty edits are strictly newer than remote -> push up to Supabase
        return await this.pushAccountToCloud(user, localProfile ?? undefined);
      }

      // First-time user on cloud: push current local snapshot up to Supabase
      const seedProfile =
        localProfile ??
        (this.activeProfileKey === profileKey
          ? await this.captureLiveProfile(user, 0)
          : this.createDefaultProfile(user));
      return await this.pushAccountToCloud(user, seedProfile);
    } catch (err) {
      return this.handleSupabaseFailure('pull', err, meta);
    }
  }

  /**
   * Pushes the user's sanitized settings snapshot to Supabase `user_profiles`
   * (`onConflict: 'google_user_id'`) and updates `lastSyncedAt` cleanly.
   * Silently preserves local `AsyncStorage` cache when offline.
   */
  async pushAccountToCloud(
    user: GoogleUser,
    explicitProfile?: AccountProfile
  ): Promise<AccountSyncResult> {
    const profileKey = getProfileKey(user);
    const meta = await this.loadSyncMeta(profileKey);
    const supabase = getSupabaseClient();

    const baseProfile =
      explicitProfile ??
      (this.activeProfileKey === profileKey
        ? await this.captureLiveProfile(user, meta.revision)
        : await this.loadCachedProfile(profileKey)) ??
      this.createDefaultProfile(user);

    if (!supabase) {
      if (this.getCloudBaseUrl()) {
        return this.pushProfileWithConflictResolution(
          user,
          profileKey,
          baseProfile,
          meta,
          this.syncGeneration
        );
      }
      this.emitStatus({
        syncStatus: 'offline',
        isSyncing: false,
        syncError: null,
      });
      return {
        ok: false,
        status: 'offline',
        revision: meta.revision,
        lastSyncedAt: meta.lastSyncedAt,
        error: translate('settings:settings.googleSync.offlineError'),
      };
    }

    const genAtStart = this.syncGeneration;
    try {
      const targetUserId =
        (await resolveSupabaseAuthUserId(supabase, user.id)) ?? user.id;
      const nowIso = new Date().toISOString();
      const nextRevision = Math.max(1, Number(meta.revision || 0) + 1);
      const snapshot = this.sanitizeSnapshotForCloud({
        ...baseProfile,
        userId: targetUserId,
        schemaVersion: ACCOUNT_PROFILE_SCHEMA_VERSION,
        revision: nextRevision,
        updatedAt: nowIso,
      });

      const row: SupabaseUserProfileRow = {
        google_user_id: targetUserId,
        email: user.email,
        full_name: user.name,
        avatar_url: user.avatarUrl,
        settings_snapshot: snapshot,
        updated_at: nowIso,
      };

      const { error } = await supabase
        .from('user_profiles')
        .upsert(row, { onConflict: 'google_user_id' });

      if (genAtStart !== this.syncGeneration) {
        return {
          ok: false,
          status: 'idle',
          revision: meta.revision,
          lastSyncedAt: meta.lastSyncedAt,
          error: null,
        };
      }

      if (error) {
        this.warnSupabaseSync('push upsert error:', error);
        const errObj = Object.assign(
          new Error(error.message || 'SUPABASE_PUSH_ERROR'),
          { code: error.code, hint: error.hint }
        );
        throw errObj;
      }

      const syncedMeta: AccountSyncCacheMeta = {
        profileKey,
        schemaVersion: ACCOUNT_PROFILE_SCHEMA_VERSION,
        revision: nextRevision,
        baseRevision: nextRevision,
        dirty: false,
        dirtyAt: null,
        lastSyncedAt: nowIso,
      };
      await this.saveLocalProfileAndMeta(profileKey, snapshot, syncedMeta);

      this.emitStatus({
        syncStatus: 'synced',
        isSyncing: false,
        lastSyncedAt: nowIso,
        syncError: null,
        revision: nextRevision,
        dirty: false,
      });

      return {
        ok: true,
        status: 'synced',
        revision: nextRevision,
        lastSyncedAt: nowIso,
        error: null,
      };
    } catch (err) {
      return this.handleSupabaseFailure('push', err, meta);
    }
  }

  private async fetchAuthorized(
    path: string,
    init: RequestInit,
    explicitToken?: string | null
  ): Promise<Response> {
    const baseUrl = this.getCloudBaseUrl();
    if (!baseUrl) {
      throw Object.assign(new Error('CLOUD_NOT_CONFIGURED'), {
        code: 'CLOUD_NOT_CONFIGURED',
      });
    }
    if (!isSecureCloudUrl(baseUrl)) {
      throw Object.assign(new Error('INSECURE_CLOUD_URL'), {
        code: 'INSECURE_CLOUD_URL',
      });
    }

    const token =
      explicitToken ?? (await googleAuthService.getValidBearerToken());
    if (!token) {
      throw Object.assign(new Error('MISSING_AUTH_TOKEN'), {
        code: 'UNAUTHORIZED',
      });
    }

    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    return fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
    });
  }

  private async handleHttpAuthRetry(
    path: string,
    init: RequestInit,
    explicitToken?: string | null
  ): Promise<Response> {
    const res = await this.fetchAuthorized(path, init, explicitToken);
    if (res.status === 401 && !explicitToken) {
      try {
        const refreshed = await googleAuthService.refreshSession();
        const nextToken =
          refreshed.tokens.idToken || refreshed.tokens.accessToken;
        return await this.fetchAuthorized(path, init, nextToken);
      } catch {
        return res;
      }
    }
    return res;
  }

  private async syncProfileWithBackend(
    user: GoogleUser,
    profileKey: string,
    localProfile: AccountProfile,
    meta: AccountSyncCacheMeta,
    explicitToken?: string | null
  ): Promise<AccountSyncResult> {
    const genAtStart = this.syncGeneration;

    try {
      if (meta.dirty) {
        return await this.pushProfileWithConflictResolution(
          user,
          profileKey,
          localProfile,
          meta,
          genAtStart,
          explicitToken
        );
      }

      // Clean local cache: check remote profile or version
      const getRes = await this.handleHttpAuthRetry(
        '/api/profile',
        { method: 'GET' },
        explicitToken
      );

      if (genAtStart !== this.syncGeneration) {
        return {
          ok: false,
          status: 'idle',
          revision: meta.revision,
          lastSyncedAt: meta.lastSyncedAt,
          error: null,
        };
      }

      if (getRes.status === 401 || getRes.status === 403) {
        const errMsg = translate('settings:settings.googleSync.sessionExpiredError');
        this.emitStatus({
          syncStatus: 'error',
          isSyncing: false,
          syncError: errMsg,
        });
        return {
          ok: false,
          status: 'error',
          revision: meta.revision,
          lastSyncedAt: meta.lastSyncedAt,
          error: errMsg,
          sessionInvalid: true,
        };
      }

      if (getRes.status === 404) {
        // First time this account reaches the cloud: upload clean profile cleanly
        return await this.pushProfileWithConflictResolution(
          user,
          profileKey,
          localProfile,
          { ...meta, baseRevision: 0, dirty: true },
          genAtStart,
          explicitToken
        );
      }

      if (!getRes.ok) {
        throw new Error(`HTTP_${getRes.status}`);
      }

      const data = (await getRes.json()) as { profile?: AccountProfile };
      if (!data.profile || !data.profile.deviceSettings) {
        // Never overwrite local settings on empty/malformed response
        throw new Error('EMPTY_SERVER_PROFILE');
      }

      const livePref = usePreferencesStore.getState();
      const localThemeCandidate = localProfile.appPreferences?.hasLocalOverride
        ? localProfile.appPreferences
        : {
            themeMode: livePref.themeMode,
            accentColor: livePref.accentColor,
            hasLocalOverride: livePref.hasLocalOverride,
            updatedAt: livePref.updatedAt,
          };

      const reconciled = this.reconcileThemePreferences(
        localThemeCandidate,
        data.profile
      );
      const resolvedServerProfile = reconciled.profile;
      const serverRevision = Number(data.profile.revision ?? 1);

      if (reconciled.shouldPushLocalTheme) {
        return await this.pushProfileWithConflictResolution(
          user,
          profileKey,
          resolvedServerProfile,
          {
            ...meta,
            revision: serverRevision,
            baseRevision: serverRevision,
            dirty: true,
            dirtyAt:
              localThemeCandidate.updatedAt ?? new Date().toISOString(),
          },
          genAtStart,
          explicitToken
        );
      }

      const nowIso = new Date().toISOString();
      const syncedMeta: AccountSyncCacheMeta = {
        profileKey,
        schemaVersion:
          resolvedServerProfile.schemaVersion ?? ACCOUNT_PROFILE_SCHEMA_VERSION,
        revision: serverRevision,
        baseRevision: serverRevision,
        dirty: false,
        dirtyAt: null,
        lastSyncedAt: nowIso,
      };
      await this.saveLocalProfileAndMeta(
        profileKey,
        resolvedServerProfile,
        syncedMeta
      );

      this.emitStatus({
        syncStatus: 'synced',
        isSyncing: false,
        lastSyncedAt: nowIso,
        syncError: null,
        revision: syncedMeta.revision,
        dirty: false,
      });

      return {
        ok: true,
        status: 'synced',
        revision: syncedMeta.revision,
        lastSyncedAt: nowIso,
        error: null,
      };
    } catch (err) {
      const code =
        (err as { code?: string })?.code ??
        (err instanceof Error ? err.message : 'SYNC_FAILED');
      const isOffline =
        code === 'CLOUD_NOT_CONFIGURED' ||
        /network|fetch|ECONNREFUSED|ENOTFOUND|timeout|Failed to fetch/i.test(
          code
        );
      const status: CloudSyncStatus = isOffline ? 'offline' : 'error';
      const errMsg =
        code === 'CLOUD_NOT_CONFIGURED'
          ? translate('settings:settings.googleSync.cloudUnconfiguredNote')
          : code === 'INSECURE_CLOUD_URL'
            ? translate('settings:settings.googleSync.insecureUrlError')
            : isOffline
              ? translate('settings:settings.googleSync.offlineError')
              : translate('settings:settings.googleSync.syncFailedError');

      this.emitStatus({
        syncStatus: status,
        isSyncing: false,
        syncError: status === 'error' ? errMsg : null,
      });

      return {
        ok: false,
        status,
        revision: meta.revision,
        lastSyncedAt: meta.lastSyncedAt,
        error: errMsg,
      };
    }
  }

  private async pushProfileWithConflictResolution(
    user: GoogleUser,
    profileKey: string,
    localProfile: AccountProfile,
    meta: AccountSyncCacheMeta,
    genAtStart: number,
    explicitToken?: string | null,
    attempt = 0
  ): Promise<AccountSyncResult> {
    const sanitizedProfile: AccountProfile = {
      ...localProfile,
      userId: user.id,
      schemaVersion: ACCOUNT_PROFILE_SCHEMA_VERSION,
      revision: meta.baseRevision,
    };

    const putRes = await this.handleHttpAuthRetry(
      '/api/profile',
      {
        method: 'PUT',
        headers: {
          'If-Match': String(meta.baseRevision),
        },
        body: JSON.stringify({
          baseRevision: meta.baseRevision,
          profile: sanitizedProfile,
        }),
      },
      explicitToken
    );

    if (genAtStart !== this.syncGeneration) {
      return {
        ok: false,
        status: 'idle',
        revision: meta.revision,
        lastSyncedAt: meta.lastSyncedAt,
        error: null,
      };
    }

    if (putRes.status === 401 || putRes.status === 403) {
      const errMsg = translate('settings:settings.googleSync.sessionExpiredError');
      this.emitStatus({
        syncStatus: 'error',
        isSyncing: false,
        syncError: errMsg,
      });
      return {
        ok: false,
        status: 'error',
        revision: meta.revision,
        lastSyncedAt: meta.lastSyncedAt,
        error: errMsg,
        sessionInvalid: true,
      };
    }

    if (putRes.status === 409 && attempt === 0) {
      const conflictBody = (await putRes.json()) as {
        serverProfile?: AccountProfile;
      };
      const serverProfile = conflictBody.serverProfile;
      if (serverProfile && serverProfile.deviceSettings) {
        const localDirtyMs = meta.dirtyAt ? Date.parse(meta.dirtyAt) : 0;
        const serverUpdatedMs = serverProfile.updatedAt
          ? Date.parse(serverProfile.updatedAt)
          : 0;

        // Deterministic conflict resolution:
        // Newer timestamp wins. If local pending edits happened after serverProfile.updatedAt,
        // rebase onto serverProfile.revision and retry once; otherwise adopt cloud profile cleanly.
        if (localDirtyMs > serverUpdatedMs) {
          const rebasedMeta: AccountSyncCacheMeta = {
            ...meta,
            revision: serverProfile.revision,
            baseRevision: serverProfile.revision,
          };
          return this.pushProfileWithConflictResolution(
            user,
            profileKey,
            localProfile,
            rebasedMeta,
            genAtStart,
            explicitToken,
            attempt + 1
          );
        }

        const nowIso = new Date().toISOString();
        const syncedMeta: AccountSyncCacheMeta = {
          profileKey,
          schemaVersion:
            serverProfile.schemaVersion ?? ACCOUNT_PROFILE_SCHEMA_VERSION,
          revision: serverProfile.revision,
          baseRevision: serverProfile.revision,
          dirty: false,
          dirtyAt: null,
          lastSyncedAt: nowIso,
        };
        await this.saveLocalProfileAndMeta(profileKey, serverProfile, syncedMeta);
        if (this.activeProfileKey === profileKey) {
          await this.applyProfileToLiveStores(profileKey, serverProfile, {
            disconnectHardware: false,
          });
        }
        this.emitStatus({
          syncStatus: 'synced',
          isSyncing: false,
          lastSyncedAt: nowIso,
          syncError: null,
          revision: syncedMeta.revision,
          dirty: false,
        });
        return {
          ok: true,
          status: 'synced',
          revision: syncedMeta.revision,
          lastSyncedAt: nowIso,
          error: null,
        };
      }
    }

    if (!putRes.ok) {
      throw new Error(`HTTP_${putRes.status}`);
    }

    const body = (await putRes.json()) as { profile?: AccountProfile };
    if (!body.profile) {
      throw new Error('EMPTY_PUT_RESPONSE');
    }

    const nowIso = new Date().toISOString();
    const syncedMeta: AccountSyncCacheMeta = {
      profileKey,
      schemaVersion: body.profile.schemaVersion ?? ACCOUNT_PROFILE_SCHEMA_VERSION,
      revision: Number(body.profile.revision),
      baseRevision: Number(body.profile.revision),
      dirty: false,
      dirtyAt: null,
      lastSyncedAt: nowIso,
    };
    await this.saveLocalProfileAndMeta(profileKey, body.profile, syncedMeta);

    this.emitStatus({
      syncStatus: 'synced',
      isSyncing: false,
      lastSyncedAt: nowIso,
      syncError: null,
      revision: syncedMeta.revision,
      dirty: false,
    });

    return {
      ok: true,
      status: 'synced',
      revision: syncedMeta.revision,
      lastSyncedAt: nowIso,
      error: null,
    };
  }

  /**
   * Synchronizes the active authenticated account immediately (first persists any
   * live store changes locally, then pushes or pulls updates from cloud).
   */
  async syncNow(options?: { bearerToken?: string | null }): Promise<AccountSyncResult> {
    if (!this.activeUser) {
      return {
        ok: true,
        status: 'idle',
        revision: 0,
        lastSyncedAt: null,
        error: null,
      };
    }

    if (this.inFlightSync) {
      return this.inFlightSync;
    }

    const run = async (): Promise<AccountSyncResult> => {
      const user = this.activeUser;
      const key = this.activeProfileKey;
      if (!user) {
        return {
          ok: true,
          status: 'idle',
          revision: 0,
          lastSyncedAt: null,
          error: null,
        };
      }

      await this.persistCurrentLiveChanges();
      const meta = await this.loadSyncMeta(key);
      const localProfile =
        (await this.loadCachedProfile(key)) ??
        (await this.captureLiveProfile(user, meta.revision));

      this.emitStatus({
        syncStatus: 'syncing',
        isSyncing: true,
        syncError: null,
      });

      if (getSupabaseClient()) {
        return await this.pullAccountFromCloud(user);
      }

      const genAtStart = this.syncGeneration;
      if (meta.dirty) {
        try {
          return await this.pushProfileWithConflictResolution(
            user,
            key,
            localProfile,
            meta,
            genAtStart,
            options?.bearerToken
          );
        } catch (err) {
          const code =
            (err as { code?: string })?.code ??
            (err instanceof Error ? err.message : 'SYNC_FAILED');
          const isOffline =
            code === 'CLOUD_NOT_CONFIGURED' ||
            /network|fetch|ECONNREFUSED|ENOTFOUND|timeout|Failed to fetch/i.test(
              code
            );
          const status: CloudSyncStatus = isOffline ? 'offline' : 'error';
          const errMsg =
            code === 'CLOUD_NOT_CONFIGURED'
              ? translate('settings:settings.googleSync.cloudUnconfiguredNote')
              : isOffline
                ? translate('settings:settings.googleSync.offlineError')
                : translate('settings:settings.googleSync.syncFailedError');
          this.emitStatus({
            syncStatus: status,
            isSyncing: false,
            syncError: status === 'error' ? errMsg : null,
          });
          return {
            ok: false,
            status,
            revision: meta.revision,
            lastSyncedAt: meta.lastSyncedAt,
            error: errMsg,
          };
        }
      }

      // Clean locally: check /api/profile/version first for lightweight delta sync
      try {
        const verRes = await this.handleHttpAuthRetry(
          '/api/profile/version',
          { method: 'GET' },
          options?.bearerToken
        );

        if (verRes.status === 200) {
          const ver = (await verRes.json()) as AccountProfileVersionInfo;
          if (ver.revision === meta.revision) {
            const nowIso = new Date().toISOString();
            const refreshedMeta: AccountSyncCacheMeta = {
              ...meta,
              lastSyncedAt: nowIso,
            };
            await persistentStorage.setItem(
              getSyncMetaKey(key),
              JSON.stringify(refreshedMeta)
            );
            this.emitStatus({
              syncStatus: 'synced',
              isSyncing: false,
              lastSyncedAt: nowIso,
              syncError: null,
              revision: ver.revision,
              dirty: false,
            });
            return {
              ok: true,
              status: 'synced',
              revision: ver.revision,
              lastSyncedAt: nowIso,
              error: null,
            };
          }
        }
      } catch {
        // Fall through to full syncProfileWithBackend error handling
      }

      const outcome = await this.syncProfileWithBackend(
        user,
        key,
        localProfile,
        meta,
        options?.bearerToken
      );
      if (outcome.ok) {
        const latest = await this.loadCachedProfile(key);
        if (latest && this.activeProfileKey === key) {
          await this.applyProfileToLiveStores(key, latest, {
            disconnectHardware: false,
          });
        }
      }
      return outcome;
    };

    const promise = run();
    this.inFlightSync = promise;
    try {
      return await promise;
    } finally {
      if (this.inFlightSync === promise) {
        this.inFlightSync = null;
      }
    }
  }

  /**
   * Starts automatic debounced persistence + cloud sync listeners across all
   * stores, AppState foreground transitions, and browser connectivity recovery.
   */
  startAutoSyncListeners(): () => void {
    if (this.listenersSetup) {
      return () => {};
    }
    this.listenersSetup = true;

    const handleLocalMutation = () => {
      if (this.isApplyingSnapshot) return;
      if (this.localPersistTimer) {
        clearTimeout(this.localPersistTimer);
      }
      this.localPersistTimer = setTimeout(() => {
        this.localPersistTimer = null;
        if (this.isApplyingSnapshot) return;
        const devState = useDeviceStore.getState();
        if (
          devState.pendingOutletIds.length > 0 ||
          devState.masterCommandStatus === 'pending' ||
          devState.isProbingHardware
        ) {
          return;
        }
        void (async () => {
          try {
            const changed = await this.persistCurrentLiveChanges();
            if (!changed || !this.activeUser) return;
            const targetUser = this.activeUser;
            if (this.debounceTimer) {
              clearTimeout(this.debounceTimer);
            }
            this.debounceTimer = setTimeout(() => {
              this.debounceTimer = null;
              const task = getSupabaseClient()
                ? this.pushAccountToCloud(targetUser)
                : this.syncNow();
              void task.catch((err) =>
                this.warnSupabaseSync('debounced sync failed:', err)
              );
            }, DEBOUNCE_SYNC_MS);
          } catch (err) {
            this.warnSupabaseSync('local mutation persist failed:', err);
          }
        })();
      }, 150);
    };

    this.cleanupFns.push(useDeviceStore.subscribe(handleLocalMutation));
    this.cleanupFns.push(useAutomationStore.subscribe(handleLocalMutation));
    this.cleanupFns.push(usePreferencesStore.subscribe(handleLocalMutation));
    this.cleanupFns.push(credentialStorage.onConfigChanged(handleLocalMutation));

    const flushIfPending = () => {
      if (!this.activeUser) return;
      void (async () => {
        try {
          const meta = await this.loadSyncMeta(this.activeProfileKey);
          if (meta.dirty || this.currentStatus.syncStatus === 'offline') {
            await this.syncNow();
          }
        } catch (err) {
          this.warnSupabaseSync('connectivity flush failed:', err);
        }
      })();
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('online', flushIfPending);
      this.cleanupFns.push(() =>
        window.removeEventListener('online', flushIfPending)
      );
    }

    const appSub = AppState?.addEventListener?.('change', (state) => {
      if (state === 'active') {
        flushIfPending();
      }
    });
    if (appSub?.remove) {
      this.cleanupFns.push(() => appSub.remove());
    }

    return () => {
      this.clearDebounceTimer();
      for (const fn of this.cleanupFns) {
        try {
          fn();
        } catch {
          // ignore
        }
      }
      this.cleanupFns = [];
      this.listenersSetup = false;
    };
  }
}

export const accountSyncService = new AccountSyncService();

export function pullAccountFromCloud(
  user: GoogleUser
): Promise<AccountSyncResult> {
  return accountSyncService.pullAccountFromCloud(user);
}

export function pushAccountToCloud(
  user: GoogleUser,
  profile?: AccountProfile
): Promise<AccountSyncResult> {
  return accountSyncService.pushAccountToCloud(user, profile);
}
