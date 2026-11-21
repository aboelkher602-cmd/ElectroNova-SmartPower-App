import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
  useFonts,
} from '@expo-google-fonts/ibm-plex-sans-arabic';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as WebBrowser from 'expo-web-browser';
import React, { useEffect, useState } from 'react';
import { I18nManager, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BrandedSplashScreen } from '../components/ui/BrandedSplashScreen';
import { ToastOverlay } from '../components/ui/ToastOverlay';
import { useTheme } from '../hooks/useTheme';
import { useAuthStore } from '../store/authStore';
import { useDeviceStore } from '../store/useDeviceStore';
import {
  applyPlatformDirection,
  usePreferencesStore,
} from '../store/usePreferencesStore';
import { getWebDirProp } from '../utils/direction';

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
    // ignore if restricted by environment
  }
}

function RootNavigationShell() {
  const theme = useTheme();
  const router = useRouter();
  const segments = useSegments();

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
  const isReady =
    hasHydrated &&
    deviceHydrated &&
    hasRestoredSession &&
    (fontsLoaded || Boolean(fontError));
  const [splashDismissed, setSplashDismissed] = useState(false);

  useEffect(() => {
    applyPlatformDirection(language);
  }, [language]);

  useEffect(() => {
    if (!hasHydrated || !deviceHydrated) return;
    void useAuthStore.getState().restoreSession().catch(() => {});
  }, [hasHydrated, deviceHydrated]);

  useEffect(() => {
    if (!deviceHydrated || !hasRestoredSession) return;
    void useDeviceStore.getState().initializeConnection().catch(() => {});
  }, [deviceHydrated, hasRestoredSession]);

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

  useEffect(() => {
    if (!isReady) return;

    const inOnboarding = segments[0] === 'onboarding';
    if (!hasCompletedOnboarding && !inOnboarding) {
      router.replace('/onboarding');
    } else if (hasCompletedOnboarding && inOnboarding) {
      router.replace('/(tabs)');
    }
  }, [isReady, hasCompletedOnboarding, segments, router]);

  return (
    <View
      {...getWebDirProp(language === 'ar' ? 'rtl' : 'ltr')}
      style={[
        styles.flex,
        { backgroundColor: theme.colors.canvas },
      ]}
    >
      <StatusBar style={splashDismissed ? (theme.isDark ? 'light' : 'dark') : 'light'} />
      {isReady ? (
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: theme.colors.canvas },
            animation: 'fade_from_bottom',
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
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="about"
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="release-notes"
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="diagnostics"
            options={{
              headerShown: false,
              animation: 'slide_from_right',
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
      ) : null}
      <ToastOverlay />
      {!splashDismissed ? (
        <BrandedSplashScreen
          isReady={isReady}
          minDurationMs={1450}
          onFinish={() => setSplashDismissed(true)}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <RootNavigationShell />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
  },
  spinner: {
    marginTop: 8,
  },
});
