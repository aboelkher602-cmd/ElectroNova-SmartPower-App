import { I18nManager, Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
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
  haptics: HapticPreference;
  confirmations: ConfirmationPreferences;
  profile: UserProfilePreferences;
  profileAvatar: ProfileAvatarId;
  dismissedReleaseVersion: string | null;
  voiceFeedbackEnabled: boolean;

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
  setVoiceFeedbackEnabled: (enabled: boolean) => void;
  resetPreferences: () => void;
  applyAccountPreferences: (prefs: AccountAppPreferences) => void;
}

const INITIAL_PREFERENCES = {
  hasCompletedOnboarding: false,
  language: 'ar' as AppLanguage,
  nativeRtlReloadSuggested: false,
  themeMode: 'dark' as ThemeMode,
  accentColor: 'amber' as AccentColorId,
  haptics: 'crisp' as HapticPreference,
  confirmations: {
    confirmMasterOff: true,
    confirmIndividualOff: false,
    confirmProtectedOverride: true,
  },
  profile: {
    displayName: 'حساب رئيسي',
    homeName: 'منزلي الذكي',
  },
  profileAvatar: 'smart-home' as ProfileAvatarId,
  dismissedReleaseVersion: null as string | null,
  voiceFeedbackEnabled: true,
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

      setThemeMode: (themeMode) => set({ themeMode }),

      setAccentColor: (accentColor) => set({ accentColor }),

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

      setVoiceFeedbackEnabled: (voiceFeedbackEnabled) =>
        set({ voiceFeedbackEnabled }),

      resetPreferences: () => {
        const currentLanguage = get().language;
        applyPlatformDirection(currentLanguage);
        set({
          ...INITIAL_PREFERENCES,
          language: currentLanguage,
          hasCompletedOnboarding: true,
        });
      },

      applyAccountPreferences: (prefs) => {
        const nextLang = prefs.language ?? 'ar';
        const { nativeReloadSuggested } = applyPlatformDirection(nextLang);
        set({
          hasCompletedOnboarding: Boolean(prefs.hasCompletedOnboarding),
          language: nextLang,
          nativeRtlReloadSuggested: nativeReloadSuggested,
          themeMode: prefs.themeMode ?? INITIAL_PREFERENCES.themeMode,
          accentColor: prefs.accentColor ?? INITIAL_PREFERENCES.accentColor,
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
          voiceFeedbackEnabled:
            prefs.voiceFeedbackEnabled !== undefined
              ? Boolean(prefs.voiceFeedbackEnabled)
              : INITIAL_PREFERENCES.voiceFeedbackEnabled,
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
        haptics: state.haptics,
        confirmations: state.confirmations,
        profile: state.profile,
        profileAvatar: state.profileAvatar,
        dismissedReleaseVersion: state.dismissedReleaseVersion,
        voiceFeedbackEnabled: state.voiceFeedbackEnabled,
      }),
      onRehydrateStorage: () => (state) => {
        const lang = state?.language ?? 'ar';
        applyPlatformDirection(lang);
        state?.setHasHydrated(true);
      },
    }
  )
);
