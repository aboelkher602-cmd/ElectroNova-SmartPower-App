import { create } from 'zustand';
import { translate } from '../i18n';
import { accountSyncService } from '../services/accountSyncService';
import {
  GoogleAuthError,
  googleAuthService,
} from '../services/googleAuthService';
import type { CloudSyncStatus, GoogleUser } from '../types';

export interface AuthState {
  user: GoogleUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  syncError: string | null;
  syncStatus: CloudSyncStatus;
  authError: string | null;
  isGuestMode: boolean;
  hasRestoredSession: boolean;
  cloudRevision: number;
  dirty: boolean;

  signInWithGoogle: () => Promise<boolean>;
  signOut: () => Promise<void>;
  continueAsGuest: () => Promise<void>;
  restoreSession: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  syncNow: () => Promise<boolean>;
  clearErrors: () => void;
}

function mapAuthErrorMessage(err: unknown): {
  isCancel: boolean;
  message: string;
} {
  if (err instanceof GoogleAuthError) {
    switch (err.code) {
      case 'CANCELLED':
        return {
          isCancel: true,
          message: translate('settings:settings.googleSync.authCancelled'),
        };
      case 'MISSING_CONFIG':
        return {
          isCancel: false,
          message: translate('settings:settings.googleSync.missingConfigError'),
        };
      case 'NETWORK_ERROR':
        return {
          isCancel: false,
          message: translate('settings:settings.googleSync.networkError'),
        };
      case 'INVALID_TOKEN':
        return {
          isCancel: false,
          message: translate('settings:settings.googleSync.invalidTokenError'),
        };
      case 'EXPIRED_TOKEN':
      case 'SESSION_REVOKED':
        return {
          isCancel: false,
          message: translate('settings:settings.googleSync.sessionExpiredError'),
        };
      default:
        return {
          isCancel: false,
          message:
            err.message ||
            translate('settings:settings.googleSync.oauthGenericError'),
        };
    }
  }
  return {
    isCancel: false,
    message:
      err instanceof Error
        ? err.message
        : translate('settings:settings.googleSync.oauthGenericError'),
  };
}

let activeSignInTask: Promise<boolean> | null = null;
let activeRestoreTask: Promise<void> | null = null;
let syncSubscribed = false;

export const useAuthStore = create<AuthState>((set, get) => {
  if (!syncSubscribed) {
    syncSubscribed = true;
    accountSyncService.onStatusChange((snap) => {
      set({
        isSyncing: snap.isSyncing,
        syncStatus: snap.syncStatus,
        lastSyncedAt: snap.lastSyncedAt,
        syncError: snap.syncError,
        cloudRevision: snap.revision,
        dirty: snap.dirty,
      });
    });
  }

  return {
    user: null,
    isAuthenticated: false,
    isLoading: false,
    isSyncing: false,
    lastSyncedAt: null,
    syncError: null,
    syncStatus: 'idle',
    authError: null,
    isGuestMode: true,
    hasRestoredSession: false,
    cloudRevision: 0,
    dirty: false,

    clearErrors: () => set({ authError: null, syncError: null }),

    restoreSession: async () => {
      if (activeRestoreTask) {
        return activeRestoreTask;
      }

      activeRestoreTask = (async () => {
        set({ isLoading: true, authError: null });
        try {
          const session = await googleAuthService.restoreSession();
          const restoredUser = session?.user ?? null;

          const syncOutcome = await accountSyncService.switchAccount(
            restoredUser,
            {
              isStartupRestore: true,
              bearerToken:
                session?.tokens.idToken || session?.tokens.accessToken || null,
            }
          );

          accountSyncService.startAutoSyncListeners();

          set({
            user: restoredUser,
            isAuthenticated: Boolean(restoredUser),
            isGuestMode: !restoredUser,
            hasRestoredSession: true,
            isLoading: false,
            syncStatus: restoredUser ? syncOutcome.status : 'idle',
            lastSyncedAt: syncOutcome.lastSyncedAt,
            syncError: syncOutcome.error,
            cloudRevision: syncOutcome.revision,
          });
        } catch (err) {
          const mapped = mapAuthErrorMessage(err);
          await accountSyncService.switchAccount(null, {
            isStartupRestore: true,
            skipRemote: true,
          });
          accountSyncService.startAutoSyncListeners();
          set({
            user: null,
            isAuthenticated: false,
            isGuestMode: true,
            hasRestoredSession: true,
            isLoading: false,
            authError: mapped.message,
          });
        }
      })();

      try {
        await activeRestoreTask;
      } finally {
        activeRestoreTask = null;
      }
    },

    signInWithGoogle: async () => {
      if (activeSignInTask) {
        return activeSignInTask;
      }

      activeSignInTask = (async () => {
        set({ isLoading: true, authError: null, syncError: null });
        try {
          const session = await googleAuthService.signInWithGoogle({
            selectAccount: true,
          });

          // Atomic switch completes BEFORE exposing new authenticated user in UI
          const syncOutcome = await accountSyncService.switchAccount(
            session.user,
            {
              bearerToken:
                session.tokens.idToken || session.tokens.accessToken || null,
            }
          );

          accountSyncService.startAutoSyncListeners();

          set({
            user: session.user,
            isAuthenticated: true,
            isGuestMode: false,
            hasRestoredSession: true,
            isLoading: false,
            authError: null,
            syncStatus: syncOutcome.status,
            lastSyncedAt: syncOutcome.lastSyncedAt,
            syncError: syncOutcome.error,
            cloudRevision: syncOutcome.revision,
          });
          return true;
        } catch (err) {
          const mapped = mapAuthErrorMessage(err);
          set({
            isLoading: false,
            authError: mapped.isCancel ? null : mapped.message,
          });
          return false;
        }
      })();

      try {
        return await activeSignInTask;
      } finally {
        activeSignInTask = null;
      }
    },

    signOut: async () => {
      set({ isLoading: true, authError: null, syncError: null });
      try {
        // Persist any pending local changes for the signed-in account before clearing
        await accountSyncService.switchAccount(null, { skipRemote: true });
        await googleAuthService.signOut();
      } finally {
        set({
          user: null,
          isAuthenticated: false,
          isGuestMode: true,
          isLoading: false,
          isSyncing: false,
          syncStatus: 'idle',
          lastSyncedAt: null,
          syncError: null,
          authError: null,
          cloudRevision: 0,
          dirty: false,
        });
      }
    },

    continueAsGuest: async () => {
      const current = get();
      if (current.isGuestMode && !current.isAuthenticated) {
        await accountSyncService.switchAccount(null, { skipRemote: true });
        return;
      }
      await get().signOut();
    },

    refreshSession: async () => {
      const current = get();
      if (!current.isAuthenticated) return false;
      try {
        const refreshed = await googleAuthService.refreshSession();
        set({
          user: refreshed.user,
          authError: null,
        });
        return true;
      } catch (err) {
        const mapped = mapAuthErrorMessage(err);
        if (
          err instanceof GoogleAuthError &&
          (err.code === 'SESSION_REVOKED' || err.code === 'EXPIRED_TOKEN')
        ) {
          await get().signOut();
          set({ authError: mapped.message });
          return false;
        }
        set({ authError: mapped.message });
        return false;
      }
    },

    syncNow: async () => {
      const current = get();
      if (!current.isAuthenticated || !current.user) {
        return false;
      }
      const outcome = await accountSyncService.syncNow();
      if (outcome.sessionInvalid) {
        set({
          syncError: outcome.error,
          syncStatus: 'error',
        });
        return false;
      }
      return outcome.ok;
    },
  };
});
