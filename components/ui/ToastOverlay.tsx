import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { Typography } from './Typography';

export function ToastOverlay() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { isRTL, rowDirection } = useTranslation();
  const notice = useDeviceStore((s) => s.notice);
  const dismissNotice = useDeviceStore((s) => s.dismissNotice);

  if (!notice) return null;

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
          styles.toast,
          {
            flexDirection: rowDirection,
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
        <Icon size={18} color={toneMap.color} />
        <View style={styles.textCol}>
          <Typography variant="bodyMedium">{notice.title}</Typography>
          {notice.message ? (
            <Typography variant="caption" tone="secondary" numberOfLines={2}>
              {notice.message}
            </Typography>
          ) : null}
        </View>
        <Pressable onPress={dismissNotice} hitSlop={8}>
          <X size={15} color={theme.colors.textTertiary} />
        </Pressable>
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
  toast: {
    width: '100%',
    maxWidth: 520,
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    gap: 10,
  },
  textCol: {
    flex: 1,
  },
});
