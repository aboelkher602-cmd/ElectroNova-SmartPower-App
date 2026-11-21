import { AlertTriangle, ShieldAlert } from 'lucide-react-native';
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { Button } from './Button';
import { Typography } from './Typography';

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  secondaryActionLabel,
  onSecondaryAction,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const theme = useTheme();
  const { t, rowDirection } = useTranslation();

  const resolvedConfirm = confirmLabel ?? t('common:actions.confirm');
  const resolvedCancel = cancelLabel ?? t('common:actions.cancel');
  const Icon = destructive ? AlertTriangle : ShieldAlert;
  const iconColor = destructive
    ? theme.colors.statusError
    : theme.colors.statusWarning;
  const iconBg = destructive
    ? theme.colors.statusErrorMuted
    : theme.colors.statusWarningMuted;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <View style={styles.root}>
        <Pressable
          style={[
            styles.backdrop,
            { backgroundColor: theme.colors.overlayBackdrop },
          ]}
          onPress={onCancel}
        />

        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
              borderRadius: theme.radii.xl,
            },
            theme.shadows.elevated,
          ]}
        >
          <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
            <Icon size={22} color={iconColor} />
          </View>

          <Typography variant="headline" style={styles.title}>
            {title}
          </Typography>
          <Typography variant="body" tone="secondary" style={styles.message}>
            {message}
          </Typography>

          <View style={styles.actions}>
            {secondaryActionLabel && onSecondaryAction ? (
              <Button
                label={secondaryActionLabel}
                variant="danger"
                onPress={onSecondaryAction}
                fullWidth
              />
            ) : null}

            <View style={[styles.row, { flexDirection: rowDirection }]}>
              <Button
                label={resolvedCancel}
                variant="secondary"
                onPress={onCancel}
                style={styles.flexBtn}
              />
              <Button
                label={resolvedConfirm}
                variant={destructive ? 'danger' : 'primary'}
                onPress={onConfirm}
                style={styles.flexBtn}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  card: {
    width: '100%',
    maxWidth: 390,
    padding: 22,
    borderWidth: 1,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    marginBottom: 6,
  },
  message: {
    marginBottom: 20,
    lineHeight: 20,
  },
  actions: {
    gap: 10,
  },
  row: {
    gap: 10,
  },
  flexBtn: {
    flex: 1,
  },
});
