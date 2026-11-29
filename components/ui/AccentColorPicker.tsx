import { Check } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { ACCENT_LIST, resolveAccentColor } from '../../theme';
import type { AccentColorId } from '../../types';
import { Typography } from './Typography';

export interface AccentColorPickerProps {
  value: AccentColorId;
  onChange: (accent: AccentColorId) => void;
  showLabels?: boolean;
}

export function AccentColorPicker({
  value,
  onChange,
  showLabels = true,
}: AccentColorPickerProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, rowDirection } = useTranslation();

  return (
    <View style={[styles.grid, { flexDirection: rowDirection }]}>
      {ACCENT_LIST.map((preset) => {
        const resolved = resolveAccentColor(preset.id, theme.mode);
        const selected = preset.id === value;
        const localizedLabel = t(`common:accents.${preset.id}`);

        return (
          <Pressable
            key={preset.id}
            onPress={() => {
              haptics.triggerSelection();
              onChange(preset.id);
            }}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={localizedLabel}
            style={[
              styles.item,
              {
                flexDirection: rowDirection,
                backgroundColor: selected
                  ? resolved.muted
                  : theme.colors.surfaceRecessed,
                borderColor: selected
                  ? resolved.color
                  : theme.colors.borderSubtle,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <View
              style={[
                styles.swatch,
                {
                  backgroundColor: resolved.color,
                },
              ]}
            >
              {selected ? (
                <Check size={14} color={resolved.onAccent} strokeWidth={2.8} />
              ) : null}
            </View>
            {showLabels ? (
              <Typography
                variant="caption"
                color={
                  selected
                    ? theme.colors.textPrimary
                    : theme.colors.textSecondary
                }
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                allowFontScaling={false}
                style={styles.label}
              >
                {localizedLabel}
              </Typography>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexWrap: 'wrap',
    gap: 10,
  },
  item: {
    width: '30.5%',
    flexGrow: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    gap: 8,
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    flex: 1,
  },
});
