import {
  AlertCircle,
  AlertTriangle,
  Info,
  WifiOff,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { Typography } from './Typography';

export type BannerTone = 'info' | 'warning' | 'error' | 'offline';

export interface StatusBannerProps {
  tone: BannerTone;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
}

export function StatusBanner({
  tone,
  title,
  message,
  actionLabel,
  onAction,
  style,
}: StatusBannerProps) {
  const theme = useTheme();
  const { rowDirection } = useTranslation();

  const config = {
    info: {
      Icon: Info,
      color: theme.colors.accent,
      bg: theme.colors.accentMuted,
      border: theme.colors.accent,
    },
    warning: {
      Icon: AlertTriangle,
      color: theme.colors.statusWarning,
      bg: theme.colors.statusWarningMuted,
      border: theme.colors.statusWarning,
    },
    error: {
      Icon: AlertCircle,
      color: theme.colors.statusError,
      bg: theme.colors.statusErrorMuted,
      border: theme.colors.statusError,
    },
    offline: {
      Icon: WifiOff,
      color: theme.colors.statusWarning,
      bg: theme.colors.statusWarningMuted,
      border: theme.colors.statusWarning,
    },
  }[tone];

  const IconComp = config.Icon;

  return (
    <View
      style={[
        styles.banner,
        {
          flexDirection: rowDirection,
          backgroundColor: config.bg,
          borderColor: config.border,
          borderRadius: theme.radii.md,
        },
        style,
      ]}
    >
      <View style={styles.iconCol}>
        <IconComp size={18} color={config.color} />
      </View>
      <View style={styles.textCol}>
        <Typography variant="bodyMedium" color={config.color}>
          {title}
        </Typography>
        <Typography variant="caption" tone="secondary" style={styles.message}>
          {message}
        </Typography>
      </View>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={8}
          style={[
            styles.actionPill,
            {
              borderColor: config.color,
              borderRadius: theme.radii.sm,
            },
          ]}
        >
          <Typography variant="mono" color={config.color} align="center">
            {actionLabel}
          </Typography>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    alignItems: 'center',
    padding: 12,
    borderWidth: 1,
    gap: 10,
  },
  iconCol: {
    alignSelf: 'flex-start',
    marginTop: 1,
  },
  textCol: {
    flex: 1,
  },
  message: {
    marginTop: 2,
  },
  actionPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
  },
});
