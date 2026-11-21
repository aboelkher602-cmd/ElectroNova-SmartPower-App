import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { localizeDefaultLabel } from '../../utils/format';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Typography } from '../ui/Typography';

export interface DeviceRenameSheetProps {
  visible: boolean;
  onClose: () => void;
}

const ROOM_PRESET_KEYS = [
  'workspace',
  'livingRoom',
  'bedroom',
  'kitchen',
  'studio',
  'mediaRoom',
] as const;

export function DeviceRenameSheet({
  visible,
  onClose,
}: DeviceRenameSheetProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, rowDirection, textAlign } = useTranslation();

  const deviceInfo = useDeviceStore((s) => s.deviceInfo);
  const updateDeviceIdentity = useDeviceStore((s) => s.updateDeviceIdentity);

  const [name, setName] = useState('');
  const [room, setRoom] = useState('');

  useEffect(() => {
    if (visible) {
      setName(localizeDefaultLabel(deviceInfo.name, language));
      setRoom(localizeDefaultLabel(deviceInfo.room, language));
    }
  }, [visible, deviceInfo.name, deviceInfo.room, language]);

  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    updateDeviceIdentity({
      name: trimmedName,
      room: room.trim() || t('common:defaults.roomName'),
    });
    haptics.triggerSuccess();
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('dashboard:deviceRenameSheet.title')}
      subtitle={t('dashboard:deviceRenameSheet.subtitle')}
    >
      <View style={styles.section}>
        <Typography variant="overline" tone="secondary">
          {t('dashboard:deviceRenameSheet.nameLabel')}
        </Typography>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('dashboard:deviceRenameSheet.namePlaceholder')}
          placeholderTextColor={theme.colors.textTertiary}
          maxLength={32}
          style={[
            styles.input,
            {
              textAlign,
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderDefault,
              color: theme.colors.textPrimary,
              borderRadius: theme.radii.sm,
            },
          ]}
        />
      </View>

      <View style={styles.section}>
        <Typography variant="overline" tone="secondary">
          {t('dashboard:deviceRenameSheet.roomLabel')}
        </Typography>
        <TextInput
          value={room}
          onChangeText={setRoom}
          placeholder={t('dashboard:deviceRenameSheet.roomPlaceholder')}
          placeholderTextColor={theme.colors.textTertiary}
          maxLength={24}
          style={[
            styles.input,
            {
              textAlign,
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderDefault,
              color: theme.colors.textPrimary,
              borderRadius: theme.radii.sm,
            },
          ]}
        />
      </View>

      <View style={styles.section}>
        <Typography variant="overline" tone="secondary">
          {t('dashboard:deviceRenameSheet.quickRoomsLabel')}
        </Typography>
        <View style={[styles.presetsWrap, { flexDirection: rowDirection }]}>
          {ROOM_PRESET_KEYS.map((key) => {
            const label = t(`common:rooms.${key}`);
            const selected = room.trim() === label;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  haptics.triggerSelection();
                  setRoom(label);
                }}
                style={[
                  styles.roomChip,
                  {
                    backgroundColor: selected
                      ? theme.colors.accentMuted
                      : theme.colors.surfaceRecessed,
                    borderColor: selected
                      ? theme.colors.accent
                      : theme.colors.borderSubtle,
                    borderRadius: theme.radii.pill,
                  },
                ]}
              >
                <Typography
                  variant="small"
                  color={
                    selected ? theme.colors.accent : theme.colors.textSecondary
                  }
                >
                  {label}
                </Typography>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={[styles.footer, { flexDirection: rowDirection }]}>
        <Button
          label={t('common:actions.cancel')}
          variant="secondary"
          onPress={onClose}
          style={styles.flex1}
        />
        <Button
          label={t('common:actions.save')}
          variant="primary"
          disabled={!name.trim()}
          onPress={handleSave}
          style={styles.flex1}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 16,
    gap: 8,
  },
  input: {
    height: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    fontSize: 15,
  },
  presetsWrap: {
    flexWrap: 'wrap',
    gap: 8,
  },
  roomChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
  },
  footer: {
    gap: 12,
    marginTop: 8,
  },
  flex1: {
    flex: 1,
  },
});
