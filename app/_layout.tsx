import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
  useFonts,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import {
  SplashScreen,
  Stack,
  useRootNavigationState,
  useRouter,
  useSegments,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import React, { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from 'react';
import {
  I18nManager,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BrandedSplashScreen } from '../components/ui/BrandedSplashScreen';
import { ToastOverlay } from '../components/ui/ToastOverlay';
import { useAutomationScheduler } from '../hooks/useAutomationScheduler';
import { useTheme } from '../hooks/useTheme';
import { translate } from '../i18n';
import { subscribeToPhoneNetworkMonitor } from '../services/wifiReconnectService';
import { useAuthStore } from '../store/authStore';
import { useDeviceStore } from '../store/useDeviceStore';
import {
  applyPlatformDirection,
  usePreferencesStore,
} from '../store/usePreferencesStore';
import { getWebDirProp } from '../utils/direction';

function safePreventAutoHideSplash(): void {
  try {
    void SplashScreen.preventAutoHideAsync().catch(() => {});
  } catch {
    // Ignore if native splash screen module is unavailable
  }
}

export function safeHideSplashScreen(): void {
  try {
    void SplashScreen.hideAsync().catch(() => {});
  } catch {
    // Ignore if splash screen is already hidden or unavailable
  }
}

safePreventAutoHideSplash();

try {
  WebBrowser.maybeCompleteAuthSession();
} catch {
  // Ignore if running in an environment without WebBrowser auth session support
}

if (Platform.OS !== 'web') {
  try {
    I18nManager.allowRTL(false);
    I18nManager.forceRTL(false);
  } catch {
    // Ignore if restricted by environment
  }
}

interface RootErrorBoundaryProps {
  children: ReactNode;
}

interface RootErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class RootErrorBoundary extends Component<
  RootErrorBoundaryProps,
  RootErrorBoundaryState
> {
  constructor(props: RootErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: null,
    };
  }

  static getDerivedStateFromError(error: unknown): RootErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : 'Unexpected application error';
    return {
      hasError: true,
      errorMessage: message,
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    safeHideSplashScreen();
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.error('[RootErrorBoundary]', error, errorInfo);
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <View style={styles.errorContainer}>
          <StatusBar style="light" />
          <View style={styles.errorCard}>
            <Text style={styles.errorBrand}>ELECTRONOVA</Text>
            <Text style={styles.errorTitle}>
              {translate('common:errorBoundary.unexpectedTitle')}
            </Text>
            <Text style={styles.errorSubtitle}>
              {translate('common:errorBoundary.unexpectedMessage')}
            </Text>
            {this.state.errorMessage ? (
              <Text numberOfLines={3} style={styles.errorDetail}>
                {this.state.errorMessage}
              </Text>
            ) : null}
            <Pressable
              onPress={this.handleReset}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.errorButton,
                pressed ? { opacity: 0.82 } : null,
              ]}
            >
              <Text style={styles.errorButtonText}>
                {translate('common:errorBoundary.tryAgainBtn')}
              </Text>
            </Pressable>
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

function RootNavigationShell() {
  const theme = useTheme();
  const router = useRouter();
  const segments = useSegments();
  const rootNavigationState = useRootNavigationState();

  const [fontsLoaded, fontError] = useFonts({
    IBMPlexSansArabic_400Regular,
    IBMPlexSansArabic_500Medium,
    IBMPlexSansArabic_600SemiBold,
    IBMPlexSansArabic_700Bold,
  });

  const hasHydrated = usePreferencesStore((s) => s.hasHydrated);
  const deviceHydrated = useDeviceStore((s) => s.hasHydrated);
  const hasRestoredSession = useAuthStore((s) => s.hasRestoredSession);
  const language = usePreferencesStore((s) => s.language);
  const hasCompletedOnboarding = usePreferencesStore(
    (s) => s.hasCompletedOnboarding
  );

  // Safety fallback so a slow font or storage adapter on a physical device never hangs startup
  const [startupTimeoutReached, setStartupTimeoutReached] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setStartupTimeoutReached(true);
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const isReady =
    (hasHydrated &&
      deviceHydrated &&
      hasRestoredSession &&
      (fontsLoaded || Boolean(fontError))) ||
    startupTimeoutReached;
  const [splashDismissed, setSplashDismissed] = useState(false);

  // Global routine scheduler: checks enabled routines every 5s across all tabs
  useAutomationScheduler(isReady);

  // Requirement 8.1: Global Phone Network Monitor (NetInfo + native ConnectivityManager)
  useEffect(() => {
    const unsub = subscribeToPhoneNetworkMonitor();
    return () => {
      unsub();
    };
  }, []);

  useEffect(() => {
    try {
      applyPlatformDirection(language);
    } catch {
      // Ignore direction errors
    }
  }, [language]);

  useEffect(() => {
    if ((!hasHydrated || !deviceHydrated) && !startupTimeoutReached) return;
    try {
      void useAuthStore.getState().restoreSession().catch(() => {});
    } catch {
      // Ignore session restore errors
    }
  }, [hasHydrated, deviceHydrated, startupTimeoutReached]);

  const hasTriggeredBootConnectRef = useRef(false);

  useEffect(() => {
    if ((!deviceHydrated || !hasRestoredSession) && !startupTimeoutReached) {
      return;
    }
    if (hasTriggeredBootConnectRef.current) {
      return;
    }
    hasTriggeredBootConnectRef.current = true;
    try {
      void useDeviceStore
        .getState()
        .initializeConnection({ applySmartnestHardwareDefaults: true })
        .catch(() => {});
    } catch {
      // Ignore connection probe errors
    }
  }, [deviceHydrated, hasRestoredSession, startupTimeoutReached]);

  // Dismiss native splash screen safely once fonts and initial store hydration are ready,
  // revealing the BrandedSplashScreen JS overlay which crossfades out smoothly (~650ms).
  const fontsReady = fontsLoaded || Boolean(fontError) || startupTimeoutReached;
  useEffect(() => {
    if (!fontsReady || (!hasHydrated && !startupTimeoutReached)) return;
    const frameId = requestAnimationFrame(() => {
      safeHideSplashScreen();
    });
    return () => cancelAnimationFrame(frameId);
  }, [fontsReady, hasHydrated, startupTimeoutReached]);

  // Inject preferred Arabic font stack (IBM Plex Sans Arabic -> Cairo -> Tajawal) on Web
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const id = 'smartpower-arabic-fonts';
      if (!document.getElementById(id)) {
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href =
          'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Tajawal:wght@400;500;700&display=swap';
        document.head.appendChild(link);
      }
    }
  }, []);

  // Safely route between Onboarding and Tabs only AFTER the root navigation container is mounted
  useEffect(() => {
    if (!isReady || !rootNavigationState?.key) return;

    const frameId = requestAnimationFrame(() => {
      try {
        const inOnboarding = segments[0] === 'onboarding';
        if (!hasCompletedOnboarding && !inOnboarding) {
          router.replace('/onboarding');
        } else if (hasCompletedOnboarding && inOnboarding) {
          router.replace('/(tabs)');
        }
      } catch {
        // Prevent any premature navigation race from crashing standalone APK builds
      }
    });

    return () => cancelAnimationFrame(frameId);
  }, [
    isReady,
    rootNavigationState?.key,
    hasCompletedOnboarding,
    segments,
    router,
  ]);

  return (
    <View
      {...getWebDirProp(language === 'ar' ? 'rtl' : 'ltr')}
      style={[
        styles.flex,
        { backgroundColor: theme.colors.canvas },
      ]}
    >
      <StatusBar
        style={splashDismissed ? (theme.isDark ? 'light' : 'dark') : 'light'}
      />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.canvas },
          animation: 'fade_from_bottom',
          animationDuration: 220,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="onboarding"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen
          name="outlet/[id]"
          options={{
            headerShown: false,
            animation: 'ios_from_right',
            animationDuration: 220,
          }}
        />
        <Stack.Screen
          name="total-current"
          options={{
            headerShown: false,
            animation: 'ios_from_right',
            animationDuration: 220,
          }}
        />
        <Stack.Screen
          name="about"
          options={{
            headerShown: false,
            animation: 'ios_from_right',
            animationDuration: 220,
          }}
        />
        <Stack.Screen
          name="release-notes"
          options={{
            headerShown: false,
            animation: 'ios_from_right',
            animationDuration: 220,
          }}
        />
        <Stack.Screen
          name="diagnostics"
          options={{
            headerShown: false,
            animation: 'ios_from_right',
            animationDuration: 220,
          }}
        />
        <Stack.Screen
          name="oauthredirect"
          options={{
            headerShown: false,
            animation: 'none',
          }}
        />
      </Stack>
      <ToastOverlay />
      {!splashDismissed ? (
        <BrandedSplashScreen
          isReady={isReady}
          minDurationMs={1450}
          onFinish={() => {
            safeHideSplashScreen();
            setSplashDismissed(true);
          }}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <RootErrorBoundary>
      <GestureHandlerRootView style={styles.flex}>
        <SafeAreaProvider>
          <RootNavigationShell />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#0B0F19',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  errorCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#121826',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(41, 151, 255, 0.35)',
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  errorBrand: {
    color: '#2997FF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 2,
  },
  errorTitle: {
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  errorSubtitle: {
    color: '#94A3B8',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
  },
  errorDetail: {
    color: '#64748B',
    fontSize: 12,
    textAlign: 'center',
  },
  errorButton: {
    marginTop: 8,
    backgroundColor: '#2997FF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  errorButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
