import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { APPLIANCE_ICON_OPTIONS } from '../../constants/defaults';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import type { ApplianceIconId } from '../../types';
import { ApplianceIcon } from '../device/ApplianceIcon';
import { Typography } from './Typography';

export interface IconPickerProps {
  value: ApplianceIconId;
  accentColor?: string;
  onChange: (icon: ApplianceIconId) => void;
}

export function IconPicker({ value, accentColor, onChange }: IconPickerProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, rowDirection } = useTranslation();
  const activeColor = accentColor ?? theme.colors.accent;

  return (
    <View style={[styles.grid, { flexDirection: rowDirection }]}>
      {APPLIANCE_ICON_OPTIONS.map((option) => {
        const selected = option.id === value;
        const localizedLabel = t(`common:icons.${option.id}`);
        return (
          <Pressable
            key={option.id}
            onPress={() => {
              haptics.triggerSelection();
              onChange(option.id);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={localizedLabel}
            style={[
              styles.cell,
              {
                backgroundColor: selected
                  ? theme.colors.surfaceElevated
                  : theme.colors.surfaceRecessed,
                borderColor: selected
                  ? activeColor
                  : theme.colors.borderSubtle,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <ApplianceIcon
              name={option.id}
              size={30}
              isOn={selected}
              accentColor={activeColor}
              instanceId={`picker_${option.id}`}
            />
            <Typography
              variant="caption"
              color={
                selected
                  ? theme.colors.textPrimary
                  : theme.colors.textTertiary
              }
              align="center"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              allowFontScaling={false}
              style={styles.cellLabel}
            >
              {localizedLabel}
            </Typography>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexWrap: 'wrap',
    gap: 8,
  },
  cell: {
    width: '23%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderWidth: 1,
    gap: 6,
  },
  cellLabel: {
    width: '100%',
    fontSize: 10.5,
  },
});
