import React from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { BreathingDot } from './BreathingDot';
import { Typography } from './Typography';

export type BadgeTone =
  | 'online'
  | 'offline'
  | 'warning'
  | 'error'
  | 'accent'
  | 'neutral';

export interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  showDot?: boolean;
  style?: ViewStyle;
}

export function Badge({
  label,
  tone = 'neutral',
  showDot = false,
  style,
}: BadgeProps) {
  const theme = useTheme();
  const { rowDirection, alignStart } = useTranslation();

  const palette = {
    online: {
      bg: theme.colors.statusOnlineMuted,
      text: theme.colors.statusOnline,
      dot: theme.colors.statusOnline,
      border: theme.isDark
        ? 'rgba(16, 185, 129, 0.32)'
        : 'rgba(11, 122, 75, 0.24)',
    },
    offline: {
      bg: theme.colors.statusOfflineMuted,
      text: theme.colors.statusOffline,
      dot: theme.colors.statusOffline,
      border: theme.colors.borderSubtle,
    },
    warning: {
      bg: theme.colors.statusWarningMuted,
      text: theme.colors.statusWarning,
      dot: theme.colors.statusWarning,
      border: theme.isDark
        ? 'rgba(245, 176, 65, 0.34)'
        : 'rgba(180, 105, 0, 0.24)',
    },
    error: {
      bg: theme.colors.statusErrorMuted,
      text: theme.colors.statusError,
      dot: theme.colors.statusError,
      border: theme.isDark
        ? 'rgba(244, 63, 94, 0.34)'
        : 'rgba(200, 40, 52, 0.24)',
    },
    accent: {
      bg: theme.colors.accentMuted,
      text: theme.colors.accent,
      dot: theme.colors.accent,
      border: theme.colors.accentGlow,
    },
    neutral: {
      bg: theme.colors.surfaceElevated,
      text: theme.colors.textSecondary,
      dot: theme.colors.textTertiary,
      border: theme.colors.borderSubtle,
    },
  }[tone];

  return (
    <View
      style={[
        styles.container,
        {
          alignSelf: alignStart,
          flexDirection: rowDirection,
          backgroundColor: palette.bg,
          borderRadius: theme.radii.pill,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      {showDot ? (
        <BreathingDot
          color={palette.dot}
          active={tone === 'online' || tone === 'warning' || tone === 'accent'}
          fast={tone === 'warning'}
        />
      ) : null}
      <Typography
        variant="caption"
        color={palette.text}
        align="center"
        allowFontScaling={false}
        style={styles.text}
      >
        {label}
      </Typography>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexShrink: 0,
    minHeight: 28,
    minWidth: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderWidth: 1,
    gap: 6,
  },
  text: {
    flexShrink: 0,
    fontSize: 12,
    lineHeight: 18,
    paddingHorizontal: 3,
    includeFontPadding: false,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
});
