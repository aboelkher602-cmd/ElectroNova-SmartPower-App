import { Tabs } from 'expo-router';
import {
  Activity,
  Clock,
  Palette,
  Power,
  Settings,
} from 'lucide-react-native';
import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';

export default function TabsLayout() {
  const theme = useTheme();
  const haptics = useHaptics();
  const insets = useSafeAreaInsets();
  const { t, isRTL, rowDirection } = useTranslation();

  const bottomInset = Math.max(insets.bottom, Platform.OS === 'ios' ? 16 : 8);
  const labelFontFamily =
    Platform.OS === 'web'
      ? '"IBM Plex Sans Arabic", sans-serif'
      : 'IBMPlexSansArabic_600SemiBold';

  return (
    <Tabs
      screenListeners={{
        tabPress: () => {
          haptics.triggerSelection();
        },
      }}
      tabBar={({ state, descriptors }) => (
        <View
          accessibilityRole="tablist"
          style={[
            styles.tabBar,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surfaceRecessed,
              borderTopColor: theme.colors.borderSubtle,
              height: 58 + bottomInset,
              paddingBottom: bottomInset,
            },
          ]}
        >
          {state.routes.map((route, index) => {
            const descriptor = descriptors[route.key];
            const { options, navigation: tabNavigation } = descriptor;
            const focused = state.index === index;
            const color = focused
              ? theme.colors.accent
              : theme.colors.textTertiary;
            const label =
              typeof options.title === 'string' ? options.title : route.name;

            const onPress = () => {
              if (!focused) {
                haptics.triggerSelection();
                tabNavigation.navigate(route.name, route.params);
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
                  ? options.tabBarIcon({ focused, color, size: 20 })
                  : null}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.tabLabel,
                    {
                      color,
                      fontFamily: labelFontFamily,
                      letterSpacing: isRTL ? 0 : undefined,
                    },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('common:tabs.control'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.colors.accent}>
              <Power size={20} color={color} strokeWidth={focused ? 2.3 : 1.8} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="automation"
        options={{
          title: t('common:tabs.schedule'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.colors.accent}>
              <Clock size={20} color={color} strokeWidth={focused ? 2.3 : 1.8} />
            </TabIcon>
          ),
        }}
      />
      <Tabs.Screen
        name="activity"
        options={{
          title: t('common:tabs.activity'),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon focused={focused} accent={theme.colors.accent}>
              <Activity
                size={20}
                color={color}
                strokeWidth={focused ? 2.3 : 1.8}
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
            <TabIcon focused={focused} accent={theme.colors.accent}>
              <Palette
                size={20}
                color={color}
                strokeWidth={focused ? 2.3 : 1.8}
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
            <TabIcon focused={focused} accent={theme.colors.accent}>
              <Settings
                size={20}
                color={color}
                strokeWidth={focused ? 2.3 : 1.8}
              />
            </TabIcon>
          ),
        }}
      />
    </Tabs>
  );
}

function TabIcon({
  focused,
  accent,
  children,
}: {
  focused: boolean;
  accent: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.iconWrap}>
      {focused ? (
        <View style={[styles.activeIndicator, { backgroundColor: accent }]} />
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    borderTopWidth: 1,
    paddingTop: 8,
    alignItems: 'stretch',
    elevation: 0,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 2,
    textAlign: 'center',
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    paddingTop: 2,
  },
  activeIndicator: {
    position: 'absolute',
    top: -8,
    width: 18,
    height: 2.5,
    borderRadius: 2,
  },
});
