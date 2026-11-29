import { BlurView } from 'expo-blur';
import { Tabs } from 'expo-router';
import {
  Activity,
  Clock,
  Palette,
  Power,
  Settings,
} from 'lucide-react-native';
import React, { memo, useId } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';

export default function TabsLayout() {
  const theme = useTheme();
  const haptics = useHaptics();
  const insets = useSafeAreaInsets();
  const { t, isRTL, rowDirection } = useTranslation();

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 10);
  const labelFontFamily =
    Platform.OS === 'web'
      ? '"IBM Plex Sans Arabic", sans-serif'
      : 'IBMPlexSansArabic_500Medium';

  const tabBarBg = theme.isDark
    ? Platform.OS === 'ios'
      ? 'rgba(11, 14, 21, 0.88)'
      : 'rgba(11, 14, 21, 0.96)'
    : 'rgba(255, 255, 255, 0.96)';

  return (
    <Tabs
      tabBar={({ state, descriptors, emitter, navigateToTab }) => (
        <View
          accessibilityRole="tablist"
          style={[
            styles.tabBarShell,
            {
              backgroundColor: tabBarBg,
              borderTopColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.08)'
                : theme.colors.borderSubtle,
              height: 64 + bottomInset,
              paddingBottom: bottomInset,
            },
          ]}
        >
          {Platform.OS === 'ios' ? (
            <BlurView
              intensity={30}
              tint={theme.isDark ? 'dark' : 'light'}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          <View style={[styles.tabRow, { flexDirection: rowDirection }]}>
            {state.routes.map((route, index) => {
              const descriptor = descriptors[route.key];
              const { options } = descriptor;
              const focused = state.index === index;
              const color = focused
                ? theme.accent
                : theme.colors.textTertiary;
              const label =
                typeof options.title === 'string' ? options.title : route.name;

              const onPress = () => {
                const event = emitter.emit({
                  type: 'tabPress',
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!focused && !event.defaultPrevented) {
                  haptics.triggerSelection();
                  navigateToTab(route.key);
                }
              };

              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={focused ? { selected: true } : {}}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  onPress={onPress}
                  style={styles.tabItem}
                >
                  {options.tabBarIcon
                    ? options.tabBarIcon({ focused, color, size: 19 })
                    : null}
                  <Text
                    allowFontScaling={false}
                    textBreakStrategy="simple"
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.78}
                    style={[
                      styles.tabLabel,
                      {
                        color,
                        fontFamily: labelFontFamily,
                        letterSpacing: isRTL ? 0 : undefined,
                        writingDirection: isRTL ? 'rtl' : 'ltr',
                      },
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      screenOptions={{
        headerShown: false,
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('common:tabs.control'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.accent}>
              <Power
                size={19}
                color={color}
                strokeWidth={focused ? 2.15 : 1.75}
              />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="automation"
        options={{
          title: t('common:tabs.schedule'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.accent}>
              <Clock
                size={19}
                color={color}
                strokeWidth={focused ? 2.15 : 1.75}
              />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: t('common:tabs.activity'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.accent}>
              <Activity
                size={19}
                color={color}
                strokeWidth={focused ? 2.15 : 1.75}
              />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="customize"
        options={{
          title: t('common:tabs.customize'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.accent}>
              <Palette
                size={19}
                color={color}
                strokeWidth={focused ? 2.15 : 1.75}
              />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t('common:tabs.settings'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.accent}>
              <Settings
                size={19}
                color={color}
                strokeWidth={focused ? 2.15 : 1.75}
              />
            </TabIcon>
          ),
        }}
      />
    </Tabs>
  );
}

const TabIcon = memo(function TabIcon({
  focused,
  accent,
  children,
}: {
  focused: boolean;
  accent: string;
  children: React.ReactNode;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '_');
  const gradId = `tabGlow_${uid}`;

  return (
    <View style={styles.iconWrap} pointerEvents="none">
      {focused ? (
        <>
          <View
            pointerEvents="none"
            style={[styles.activeIndicator, { backgroundColor: accent }]}
          />
          <View style={styles.radialGlowBackdrop} pointerEvents="none">
            <Svg
              width={52}
              height={44}
              viewBox="0 0 52 44"
              pointerEvents="none"
            >
              <Defs>
                <RadialGradient id={gradId} cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor={accent} stopOpacity="0.32" />
                  <Stop offset="45%" stopColor={accent} stopOpacity="0.11" />
                  <Stop offset="75%" stopColor={accent} stopOpacity="0" />
                  <Stop offset="100%" stopColor={accent} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="52" height="44" fill={`url(#${gradId})`} />
            </Svg>
          </View>
        </>
      ) : null}
      {children}
    </View>
  );
});

const styles = StyleSheet.create({
  tabBarShell: {
    borderTopWidth: 1,
    paddingTop: 6,
    elevation: 0,
    overflow: 'hidden',
    position: 'relative',
  },
  tabRow: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  tabItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
    gap: 2,
  },
  tabLabel: {
    width: '100%',
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 0,
    ...(Platform.OS === 'web' ? { fontWeight: '500' as const } : {}),
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : {}),
    marginTop: 2,
    textAlign: 'center',
  },
  iconWrap: {
    width: 44,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  radialGlowBackdrop: {
    position: 'absolute',
    width: 52,
    height: 44,
    top: -8,
    left: -4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeIndicator: {
    position: 'absolute',
    top: -6,
    width: 18,
    height: 2.5,
    borderRadius: 2,
  },
});
