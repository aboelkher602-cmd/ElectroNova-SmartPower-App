import { I18nManager, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { translate } from '../i18n';
import { persistentStorage } from '../services/storage';
import type {
  AccentColorId,
  AccountAppPreferences,
  AppLanguage,
  ConfirmationPreferences,
  HapticPreference,
  ProfileAvatarId,
  ThemeMode,
  UserProfilePreferences,
} from '../types';

export function applyPlatformDirection(language: AppLanguage): {
  nativeReloadSuggested: boolean;
} {
  const shouldBeRtl = language === 'ar';

  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dir = shouldBeRtl ? 'rtl' : 'ltr';
      document.documentElement.lang = language;
    }
    return { nativeReloadSuggested: false };
  }

  // Disable native I18nManager mirroring so JS styles control RTL/LTR 100%
  // without double-mirroring on Android/iOS.
  try {
    I18nManager.allowRTL(false);
    I18nManager.forceRTL(false);
  } catch {
    // ignore if restricted by environment
  }

  return {
    nativeReloadSuggested: false,
  };
}

interface PreferencesState {
  hasHydrated: boolean;
  hasCompletedOnboarding: boolean;
  /** Default initial language is always Arabic ('ar') */
  language: AppLanguage;
  nativeRtlReloadSuggested: boolean;
  themeMode: ThemeMode;
  accentColor: AccentColorId;
  /** True once the user has explicitly modified themeMode or accentColor locally */
  hasLocalOverride: boolean;
  /** ISO timestamp of the latest explicit local preference modification */
  updatedAt: string | null;
  haptics: HapticPreference;
  confirmations: ConfirmationPreferences;
  profile: UserProfilePreferences;
  profileAvatar: ProfileAvatarId;
  dismissedReleaseVersion: string | null;
  /** Gates all Demo / Simulation controls, mock device IDs, and diagnostics (off by default) */
  developerMode: boolean;
  /** True once unlocked via the Settings version tap gesture in production/presentation builds */
  developerModeUnlocked: boolean;

  setHasHydrated: (hydrated: boolean) => void;
  setLanguage: (language: AppLanguage) => void;
  dismissRtlReloadNotice: () => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
  setThemeMode: (mode: ThemeMode) => void;
  setAccentColor: (accent: AccentColorId) => void;
  setHaptics: (pref: HapticPreference) => void;
  updateConfirmations: (patch: Partial<ConfirmationPreferences>) => void;
  updateProfile: (patch: Partial<UserProfilePreferences>) => void;
  setProfileAvatar: (avatar: ProfileAvatarId) => void;
  dismissReleaseVersion: (version: string) => void;
  setDeveloperMode: (enabled: boolean) => void;
  unlockDeveloperMode: () => void;
  lockDeveloperMode: () => void;
  resetPreferences: () => void;
  applyAccountPreferences: (prefs: AccountAppPreferences) => void;
}

const INITIAL_PREFERENCES = {
  hasCompletedOnboarding: false,
  language: 'ar' as AppLanguage,
  nativeRtlReloadSuggested: false,
  themeMode: 'dark' as ThemeMode,
  accentColor: 'amber' as AccentColorId,
  hasLocalOverride: false,
  updatedAt: null as string | null,
  haptics: 'crisp' as HapticPreference,
  confirmations: {
    confirmMasterOff: true,
    confirmIndividualOff: false,
    confirmProtectedOverride: true,
  },
  profile: {
    displayName: translate('common:defaults.displayName', undefined, 'ar'),
    homeName: translate('common:defaults.homeName', undefined, 'ar'),
  },
  profileAvatar: 'smart-home' as ProfileAvatarId,
  dismissedReleaseVersion: null as string | null,
  developerMode: false,
  developerModeUnlocked: false,
};

// Apply Arabic RTL immediately at module load before first render
applyPlatformDirection('ar');

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      hasHydrated: false,
      ...INITIAL_PREFERENCES,

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),

      setLanguage: (language) => {
        const { nativeReloadSuggested } = applyPlatformDirection(language);
        set({
          language,
          nativeRtlReloadSuggested: nativeReloadSuggested,
        });
      },

      dismissRtlReloadNotice: () => set({ nativeRtlReloadSuggested: false }),

      completeOnboarding: () => set({ hasCompletedOnboarding: true }),

      resetOnboarding: () => set({ hasCompletedOnboarding: false }),

      setThemeMode: (themeMode) =>
        set({
          themeMode,
          hasLocalOverride: true,
          updatedAt: new Date().toISOString(),
        }),

      setAccentColor: (accentColor) =>
        set({
          accentColor,
          hasLocalOverride: true,
          updatedAt: new Date().toISOString(),
        }),

      setHaptics: (haptics) => set({ haptics }),

      updateConfirmations: (patch) =>
        set((state) => ({
          confirmations: { ...state.confirmations, ...patch },
        })),

      updateProfile: (patch) =>
        set((state) => ({
          profile: { ...state.profile, ...patch },
        })),

      setProfileAvatar: (profileAvatar) => set({ profileAvatar }),

      dismissReleaseVersion: (version) =>
        set({ dismissedReleaseVersion: version }),

      setDeveloperMode: (enabled) =>
        set((state) => ({
          developerMode: Boolean(enabled),
          developerModeUnlocked:
            Boolean(enabled) || state.developerModeUnlocked,
        })),

      unlockDeveloperMode: () =>
        set({
          developerModeUnlocked: true,
          developerMode: true,
        }),

      lockDeveloperMode: () =>
        set({
          developerMode: false,
          developerModeUnlocked: false,
        }),

      resetPreferences: () => {
        const currentLanguage = get().language;
        applyPlatformDirection(currentLanguage);
        set({
          ...INITIAL_PREFERENCES,
          language: currentLanguage,
          hasCompletedOnboarding: true,
          hasLocalOverride: false,
          updatedAt: null,
        });
      },

      applyAccountPreferences: (prefs) => {
        const current = get();
        const nextLang = prefs.language ?? 'ar';
        const { nativeReloadSuggested } = applyPlatformDirection(nextLang);

        const incomingHasCustomTheme =
          Boolean(prefs.hasLocalOverride) ||
          (prefs.themeMode !== undefined &&
            prefs.themeMode !== INITIAL_PREFERENCES.themeMode) ||
          (prefs.accentColor !== undefined &&
            prefs.accentColor !== INITIAL_PREFERENCES.accentColor);

        const localMs = current.updatedAt
          ? Date.parse(current.updatedAt) || 0
          : 0;
        const incomingMs = prefs.updatedAt
          ? Date.parse(prefs.updatedAt) || 0
          : 0;

        // Never overwrite valid local themeMode / accentColor override with empty or default server values,
        // or with an older cloud preference timestamp.
        const preserveLocalTheme =
          current.hasLocalOverride &&
          (!incomingHasCustomTheme ||
            (localMs > 0 && incomingMs > 0 && localMs >= incomingMs));

        const resolvedThemeMode = preserveLocalTheme
          ? current.themeMode
          : (prefs.themeMode ?? INITIAL_PREFERENCES.themeMode);
        const resolvedAccentColor = preserveLocalTheme
          ? current.accentColor
          : (prefs.accentColor ?? INITIAL_PREFERENCES.accentColor);
        const resolvedHasLocalOverride =
          preserveLocalTheme ||
          Boolean(prefs.hasLocalOverride) ||
          incomingHasCustomTheme;
        const resolvedUpdatedAt = preserveLocalTheme
          ? current.updatedAt
          : (prefs.updatedAt ??
            (incomingHasCustomTheme ? new Date().toISOString() : null));

        set({
          hasCompletedOnboarding: Boolean(prefs.hasCompletedOnboarding),
          language: nextLang,
          nativeRtlReloadSuggested: nativeReloadSuggested,
          themeMode: resolvedThemeMode,
          accentColor: resolvedAccentColor,
          hasLocalOverride: resolvedHasLocalOverride,
          updatedAt: resolvedUpdatedAt,
          haptics: prefs.haptics ?? INITIAL_PREFERENCES.haptics,
          confirmations: {
            ...INITIAL_PREFERENCES.confirmations,
            ...(prefs.confirmations ?? {}),
          },
          profile: {
            ...INITIAL_PREFERENCES.profile,
            ...(prefs.profile ?? {}),
          },
          profileAvatar: prefs.profileAvatar ?? INITIAL_PREFERENCES.profileAvatar,
          dismissedReleaseVersion: prefs.dismissedReleaseVersion ?? null,
          // Preserve local Developer Mode state across account switches & cloud sync
          developerMode: current.developerMode,
          developerModeUnlocked: current.developerModeUnlocked,
        });
      },
    }),
    {
      name: 'smartpower-preferences-v1',
      version: 2,
      storage: createJSONStorage(() => persistentStorage),
      migrate: (persistedState: unknown, version: number) => {
        const prev = (persistedState ?? {}) as Partial<PreferencesState>;
        if (version < 2) {
          // Ensure legacy v1 default accent migrates to Energy Gold ('amber')
          return {
            ...prev,
            accentColor: 'amber' as AccentColorId,
          };
        }
        return prev;
      },
      partialize: (state) => ({
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        language: state.language,
        themeMode: state.themeMode,
        accentColor: state.accentColor,
        hasLocalOverride: state.hasLocalOverride,
        updatedAt: state.updatedAt,
        haptics: state.haptics,
        confirmations: state.confirmations,
        profile: state.profile,
        profileAvatar: state.profileAvatar,
        dismissedReleaseVersion: state.dismissedReleaseVersion,
        developerMode: state.developerMode,
        developerModeUnlocked: state.developerModeUnlocked,
      }),
      onRehydrateStorage: () => (state) => {
        try {
          const lang = state?.language ?? 'ar';
          applyPlatformDirection(lang);
        } catch {
          // Ignore platform direction errors during rehydration
        }
        state?.setHasHydrated(true);
      },
    }
  )
);
