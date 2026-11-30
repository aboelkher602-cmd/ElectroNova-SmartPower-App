import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  X,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import { copyTextToClipboard } from '../../utils/errorPresenter';
import { localizeDisplayText } from '../../utils/localizeDisplayText';
import { Typography } from './Typography';

export function ToastOverlay() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { t, language, isRTL, rowDirection } = useTranslation();
  const notice = useDeviceStore((s) => s.notice);
  const dismissNotice = useDeviceStore((s) => s.dismissNotice);
  const developerMode = usePreferencesStore((s) => s.developerMode);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!notice) return null;

  const safeTitle = localizeDisplayText(notice.title, {
    lang: language,
    kind: 'error',
  });
  const safeMessage = notice.message
    ? localizeDisplayText(notice.message, { lang: language, kind: 'error' })
    : undefined;

  const toneMap = {
    success: {
      Icon: CheckCircle2,
      color: theme.colors.statusOnline,
    },
    error: {
      Icon: AlertCircle,
      color: theme.colors.statusError,
    },
    warning: {
      Icon: AlertTriangle,
      color: theme.colors.statusWarning,
    },
    info: {
      Icon: Info,
      color: theme.colors.accent,
    },
  }[notice.tone];

  const Icon = toneMap.Icon;
  const showDevDiag = Boolean(developerMode && notice.diagnostic);
  const isCopied = copiedId === notice.id;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        {
          top: insets.top + 10,
        },
      ]}
    >
      <View
        style={[
          styles.toastContainer,
          {
            backgroundColor: theme.colors.surfaceElevated,
            borderColor: theme.colors.borderStrong,
            borderLeftColor: isRTL
              ? theme.colors.borderStrong
              : toneMap.color,
            borderRightColor: isRTL
              ? toneMap.color
              : theme.colors.borderStrong,
            borderLeftWidth: isRTL ? 1 : 3,
            borderRightWidth: isRTL ? 3 : 1,
            borderRadius: theme.radii.md,
          },
          theme.shadows.elevated,
        ]}
      >
        <View style={[styles.toastTopRow, { flexDirection: rowDirection }]}>
          <Icon size={18} color={toneMap.color} />
          <View style={styles.textCol}>
            <Typography variant="bodyMedium">{safeTitle}</Typography>
            {safeMessage ? (
              <Typography variant="caption" tone="secondary" numberOfLines={3}>
                {safeMessage}
              </Typography>
            ) : null}
          </View>
          <Pressable onPress={dismissNotice} hitSlop={8}>
            <X size={15} color={theme.colors.textTertiary} />
          </Pressable>
        </View>

        {showDevDiag && notice.diagnostic ? (
          <View
            style={[
              styles.devPanel,
              {
                backgroundColor: theme.colors.surfaceRecessed,
                borderColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <View
              style={[styles.devHeaderRow, { flexDirection: rowDirection }]}
            >
              <Typography variant="mono" tone="accent" style={styles.devTitle}>
                {`DEV · ${notice.diagnostic.subsystem}`}
              </Typography>
              <Pressable
                onPress={() => {
                  if (!notice.diagnostic) return;
                  void copyTextToClipboard(
                    notice.diagnostic.formattedText
                  ).then(() => {
                    setCopiedId(notice.id);
                  });
                }}
                hitSlop={6}
                style={[
                  styles.copyBtn,
                  {
                    flexDirection: rowDirection,
                    borderColor: theme.colors.borderDefault,
                  },
                ]}
              >
                <Copy size={11} color={theme.colors.accent} />
                <Typography variant="caption" tone="accent">
                  {t(isCopied ? 'common:actions.copied' : 'common:actions.copy')}
                </Typography>
              </Pressable>
            </View>
            <Typography
              variant="mono"
              tone="secondary"
              numberOfLines={4}
              style={styles.devMonoText}
            >
              {notice.diagnostic.formattedText}
            </Typography>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
    alignItems: 'center',
  },
  toastContainer: {
    width: '100%',
    maxWidth: 520,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    gap: 8,
  },
  toastTopRow: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  textCol: {
    flex: 1,
  },
  devPanel: {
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
  copyBtn: {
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
