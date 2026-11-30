import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import {
  APPLIANCE_CATEGORIES,
  APPLIANCE_ICON_OPTIONS,
} from '../../constants/defaults';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { resolveAccentColor } from '../../theme';
import type {
  AccentColorId,
  ApplianceCategory,
  ApplianceIconId,
  Outlet,
} from '../../types';
import {
  formatChannelCode,
  isOutletConfigured,
  localizeDefaultLabel,
  resolvePresetDeviceLabel,
} from '../../utils/format';
import { AccentColorPicker } from '../ui/AccentColorPicker';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { IconPicker } from '../ui/IconPicker';
import { Typography } from '../ui/Typography';

export { resolvePresetDeviceLabel };

export interface OutletEditorSheetProps {
  outlet: Outlet | null;
  visible: boolean;
  onClose: () => void;
}

export function OutletEditorSheet({
  outlet,
  visible,
  onClose,
}: OutletEditorSheetProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, rowDirection, textAlign } = useTranslation();

  const renameOutlet = useDeviceStore((s) => s.renameOutlet);
  const updateOutletCategory = useDeviceStore((s) => s.updateOutletCategory);
  const updateOutletIcon = useDeviceStore((s) => s.updateOutletIcon);
  const updateOutletAccent = useDeviceStore((s) => s.updateOutletAccent);

  const syncKey = visible && outlet ? `${outlet.id}:${language}` : null;
  const [prevSyncKey, setPrevSyncKey] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<ApplianceCategory>('General');
  const [icon, setIcon] = useState<ApplianceIconId>('plug');
  const [accentColor, setAccentColor] = useState<AccentColorId>('cyan');

  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (outlet && visible) {
      setName(
        isOutletConfigured(outlet)
          ? localizeDefaultLabel(outlet.name, language)
          : ''
      );
      setCategory(outlet.category);
      setIcon(outlet.icon);
      setAccentColor(outlet.accentColor);
    }
  }

  if (!outlet) return null;

  const configured = isOutletConfigured(outlet);
  const resolvedAccent = resolveAccentColor(accentColor, theme.mode);

  const handleSelectIconPreset = (selectedIcon: ApplianceIconId) => {
    setIcon(selectedIcon);
    const presetName = resolvePresetDeviceLabel(selectedIcon, language);
    if (presetName) {
      setName(presetName);
    }
    const presetOption = APPLIANCE_ICON_OPTIONS.find(
      (opt) => opt.id === selectedIcon
    );
    if (presetOption) {
      setCategory(presetOption.defaultCategory);
    }
  };

  const handleSave = () => {
    const trimmed = name.trim();
    if (!trimmed) return;

    renameOutlet(outlet.id, trimmed);
    updateOutletCategory(outlet.id, category);
    updateOutletIcon(outlet.id, icon);
    updateOutletAccent(outlet.id, accentColor);
    haptics.triggerSuccess();
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t(
        configured
          ? 'dashboard:editorSheet.title'
          : 'dashboard:editorSheet.addTitle',
        {
          channel: formatChannelCode(outlet.channelNumber),
        }
      )}
      subtitle={t(
        configured
          ? 'dashboard:editorSheet.subtitle'
          : 'dashboard:editorSheet.addSubtitle'
      )}
    >
      <View style={styles.section}>
        <Typography variant="overline" tone="secondary" style={styles.label}>
          {t('dashboard:editorSheet.outletNameLabel')}
        </Typography>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('dashboard:editorSheet.outletNamePlaceholder')}
          placeholderTextColor={theme.colors.textTertiary}
          maxLength={28}
          style={[
            styles.input,
            {
              textAlign,
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderDefault,
              color: theme.colors.textPrimary,
              borderRadius: theme.radii.md,
            },
          ]}
        />
      </View>

      <View style={styles.section}>
        <Typography variant="overline" tone="secondary" style={styles.label}>
          {t('dashboard:editorSheet.categoryLabel')}
        </Typography>
        <View style={[styles.categoryWrap, { flexDirection: rowDirection }]}>
          {APPLIANCE_CATEGORIES.map((cat) => {
            const active = cat === category;
            return (
              <Pressable
                key={cat}
                onPress={() => {
                  haptics.triggerSelection();
                  setCategory(cat);
                }}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: active
                      ? resolvedAccent.muted
                      : theme.colors.surfaceRecessed,
                    borderColor: active
                      ? resolvedAccent.color
                      : theme.colors.borderSubtle,
                    borderRadius: theme.radii.pill,
                  },
                ]}
              >
                <Typography
                  variant="caption"
                  color={
                    active ? resolvedAccent.color : theme.colors.textSecondary
                  }
                >
                  {t(`common:categories.${cat}`)}
                </Typography>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.section}>
        <Typography variant="overline" tone="secondary" style={styles.label}>
          {t('dashboard:editorSheet.accentLabel')}
        </Typography>
        <AccentColorPicker value={accentColor} onChange={setAccentColor} />
      </View>

      <View style={styles.section}>
        <Typography variant="overline" tone="secondary" style={styles.label}>
          {t('dashboard:editorSheet.iconLabel')}
        </Typography>
        <IconPicker
          value={icon}
          accentColor={resolvedAccent.color}
          onChange={handleSelectIconPreset}
        />
      </View>

      <View style={[styles.footer, { flexDirection: rowDirection }]}>
        <Button
          label={t('common:actions.cancel')}
          variant="secondary"
          onPress={onClose}
          style={styles.flexBtn}
        />
        <Button
          label={t('common:actions.save')}
          variant="primary"
          disabled={!name.trim()}
          onPress={handleSave}
          style={styles.flexBtn}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: 18,
  },
  label: {
    marginBottom: 8,
  },
  input: {
    height: 46,
    paddingHorizontal: 14,
    borderWidth: 1,
    fontSize: 15,
    fontWeight: '500',
  },
  categoryWrap: {
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  footer: {
    gap: 10,
    marginTop: 6,
  },
  flexBtn: {
    flex: 1,
  },
});
