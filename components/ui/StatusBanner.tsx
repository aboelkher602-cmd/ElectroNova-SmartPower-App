import {
  AlertCircle,
  AlertTriangle,
  Copy,
  Info,
  WifiOff,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { DeveloperDiagnosticInfo } from '../../types';
import { copyTextToClipboard } from '../../utils/errorPresenter';
import { localizeDisplayText } from '../../utils/localizeDisplayText';
import { Typography } from './Typography';

export type BannerTone = 'info' | 'warning' | 'error' | 'offline';

export interface StatusBannerProps {
  tone: BannerTone;
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  diagnostic?: DeveloperDiagnosticInfo | null;
  style?: ViewStyle;
}

export function StatusBanner({
  tone,
  title,
  message,
  actionLabel,
  onAction,
  diagnostic,
  style,
}: StatusBannerProps) {
  const theme = useTheme();
  const { t, language, rowDirection } = useTranslation();
  const developerMode = usePreferencesStore((s) => s.developerMode);
  const [copied, setCopied] = useState(false);
  const safeTitle = localizeDisplayText(title, { lang: language, kind: 'error' });
  const safeMessage = localizeDisplayText(message, {
    lang: language,
    kind: 'error',
  });
  const safeActionLabel = actionLabel
    ? localizeDisplayText(actionLabel, { lang: language })
    : undefined;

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
  const showDevDiag = Boolean(developerMode && diagnostic);

  return (
    <View
      style={[
        styles.bannerShell,
        {
          backgroundColor: config.bg,
          borderColor: config.border,
          borderRadius: theme.radii.md,
        },
        style,
      ]}
    >
      <View style={[styles.banner, { flexDirection: rowDirection }]}>
        <View style={styles.iconCol}>
          <IconComp size={18} color={config.color} />
        </View>
        <View style={styles.textCol}>
          <Typography variant="bodyMedium" color={config.color}>
            {safeTitle}
          </Typography>
          <Typography variant="caption" tone="secondary" style={styles.message}>
            {safeMessage}
          </Typography>
        </View>
        {safeActionLabel && onAction ? (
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
              {safeActionLabel}
            </Typography>
          </Pressable>
        ) : null}
      </View>

      {showDevDiag && diagnostic ? (
        <View
          style={[
            styles.devDiagBox,
            {
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <View style={[styles.devHeaderRow, { flexDirection: rowDirection }]}>
            <Typography variant="mono" tone="accent" style={styles.devTitle}>
              {`DEV DIAG · ${diagnostic.subsystem}`}
            </Typography>
            <Pressable
              onPress={() => {
                void copyTextToClipboard(diagnostic.formattedText).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
              }}
              hitSlop={6}
              style={[
                styles.copyPill,
                {
                  flexDirection: rowDirection,
                  borderColor: theme.colors.borderDefault,
                },
              ]}
            >
              <Copy size={11} color={theme.colors.accent} />
              <Typography variant="caption" tone="accent">
                {t(copied ? 'common:actions.copiedDiag' : 'common:actions.copyDiag')}
              </Typography>
            </Pressable>
          </View>
          <Typography
            variant="mono"
            tone="secondary"
            style={styles.devMonoText}
          >
            {diagnostic.formattedText}
          </Typography>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bannerShell: {
    padding: 12,
    borderWidth: 1,
    gap: 8,
  },
  banner: {
    alignItems: 'center',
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
  devDiagBox: {
    width: '100%',
    borderRadius: 8,
    borderWidth: 1,
    padding: 8,
    gap: 4,
  },
  devHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  devTitle: {
    fontSize: 10.5,
  },
  copyPill: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    borderWidth: 1,
  },
  devMonoText: {
    fontSize: 10.5,
    lineHeight: 15,
    writingDirection: 'ltr',
  },
});
