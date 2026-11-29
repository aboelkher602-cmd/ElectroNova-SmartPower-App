import React from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { Typography } from './Typography';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  badge?: string;
}

export interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  style?: ViewStyle;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
}: SegmentedControlProps<T>) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { rowDirection } = useTranslation();

  return (
    <View
      style={[
        styles.track,
        {
          flexDirection: rowDirection,
          backgroundColor: theme.isDark ? '#0E121B' : theme.colors.surfaceRecessed,
          borderColor: theme.isDark
            ? 'rgba(255, 255, 255, 0.08)'
            : theme.colors.borderSubtle,
          borderRadius: theme.radii.md,
        },
        style,
      ]}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => {
              if (!selected) {
                haptics.triggerSelection();
                onChange(opt.value);
              }
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              {
                flexDirection: rowDirection,
                borderRadius: theme.radii.sm,
                backgroundColor: selected
                  ? theme.colors.accentMuted
                  : 'transparent',
                borderColor: selected
                  ? theme.colors.accentBorder
                  : 'transparent',
              },
            ]}
          >
            <Typography
              variant="caption"
              color={
                selected
                  ? theme.colors.accent
                  : theme.colors.textSecondary
              }
              align="center"
              allowFontScaling={false}
              style={selected ? styles.activeText : undefined}
            >
              {opt.label}
            </Typography>
            {opt.badge !== undefined ? (
              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: selected
                      ? theme.colors.accent
                      : theme.colors.surface,
                  },
                ]}
              >
                <Typography
                  variant="mono"
                  color={
                    selected
                      ? theme.colors.onAccent
                      : theme.colors.textTertiary
                  }
                  align="center"
                  allowFontScaling={false}
                  style={styles.badgeText}
                >
                  {opt.badge}
                </Typography>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    padding: 3,
    borderWidth: 1,
    gap: 4,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderWidth: 1,
    gap: 6,
  },
  activeText: {
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
  },
});
