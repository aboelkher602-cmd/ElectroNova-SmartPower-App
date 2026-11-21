import { Minus, Plus } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { getNativeDirectionStyle, getWebDirProp } from '../../utils/direction';
import {
  addMinutesToTime,
  formatTimeHHMM,
  parseTimeHHMM,
} from '../../utils/format';
import { Typography } from './Typography';

export interface TimePickerFieldProps {
  label?: string;
  value: string;
  onChange: (next: string) => void;
}

const MINUTE_DELTAS = [-15, -5, 5, 15] as const;

export function TimePickerField({
  label,
  value,
  onChange,
}: TimePickerFieldProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const parsed = parseTimeHHMM(value);

  const [hourText, setHourText] = useState(
    String(parsed.hour).padStart(2, '0')
  );
  const [minuteText, setMinuteText] = useState(
    String(parsed.minute).padStart(2, '0')
  );

  useEffect(() => {
    const next = parseTimeHHMM(value);
    setHourText(String(next.hour).padStart(2, '0'));
    setMinuteText(String(next.minute).padStart(2, '0'));
  }, [value]);

  const stepHour = (delta: number) => {
    haptics.triggerSelection();
    onChange(formatTimeHHMM(parsed.hour + delta, parsed.minute));
  };

  const stepMinute = (delta: number) => {
    haptics.triggerSelection();
    onChange(addMinutesToTime(value, delta));
  };

  const commitHourInput = (raw: string) => {
    const num = Number(raw.replace(/\D/g, ''));
    const clamped = Number.isNaN(num)
      ? parsed.hour
      : Math.max(0, Math.min(23, num));
    const formatted = formatTimeHHMM(clamped, parsed.minute);
    setHourText(formatted.slice(0, 2));
    onChange(formatted);
  };

  const commitMinuteInput = (raw: string) => {
    const num = Number(raw.replace(/\D/g, ''));
    const clamped = Number.isNaN(num)
      ? parsed.minute
      : Math.max(0, Math.min(59, num));
    const formatted = formatTimeHHMM(parsed.hour, clamped);
    setMinuteText(formatted.slice(3, 5));
    onChange(formatted);
  };

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.surfaceRecessed,
          borderColor: theme.colors.borderDefault,
          borderRadius: theme.radii.md,
        },
      ]}
    >
      {label ? (
        <Typography variant="overline" tone="secondary" style={styles.label}>
          {label}
        </Typography>
      ) : null}

      <View
        {...getWebDirProp('ltr')}
        style={[styles.clockRow, getNativeDirectionStyle('ltr')]}
      >
        {/* Hour Stepper + Input */}
        <View
          {...getWebDirProp('ltr')}
          style={[styles.unitGroup, getNativeDirectionStyle('ltr')]}
        >
          <Pressable
            onPress={() => stepHour(-1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Decrease hour"
            style={[
              styles.stepBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <Minus size={14} color={theme.colors.textSecondary} />
          </Pressable>

          <TextInput
            value={hourText}
            onChangeText={(txt) => {
              const digits = txt.replace(/\D/g, '').slice(0, 2);
              setHourText(digits);
              if (digits.length === 2) {
                const n = Number(digits);
                if (n >= 0 && n <= 23) {
                  onChange(formatTimeHHMM(n, parsed.minute));
                }
              }
            }}
            onBlur={() => commitHourInput(hourText)}
            keyboardType="number-pad"
            maxLength={2}
            selectTextOnFocus
            style={[
              styles.digitInput,
              {
                color: theme.colors.textPrimary,
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          />

          <Pressable
            onPress={() => stepHour(1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Increase hour"
            style={[
              styles.stepBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <Plus size={14} color={theme.colors.accent} />
          </Pressable>
        </View>

        <Typography
          variant="display"
          tone="secondary"
          align="center"
          style={styles.colon}
        >
          :
        </Typography>

        {/* Minute Stepper + Input */}
        <View
          {...getWebDirProp('ltr')}
          style={[styles.unitGroup, getNativeDirectionStyle('ltr')]}
        >
          <Pressable
            onPress={() => stepMinute(-1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Decrease minute"
            style={[
              styles.stepBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <Minus size={14} color={theme.colors.textSecondary} />
          </Pressable>

          <TextInput
            value={minuteText}
            onChangeText={(txt) => {
              const digits = txt.replace(/\D/g, '').slice(0, 2);
              setMinuteText(digits);
              if (digits.length === 2) {
                const n = Number(digits);
                if (n >= 0 && n <= 59) {
                  onChange(formatTimeHHMM(parsed.hour, n));
                }
              }
            }}
            onBlur={() => commitMinuteInput(minuteText)}
            keyboardType="number-pad"
            maxLength={2}
            selectTextOnFocus
            style={[
              styles.digitInput,
              {
                color: theme.colors.textPrimary,
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          />

          <Pressable
            onPress={() => stepMinute(1)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Increase minute"
            style={[
              styles.stepBtn,
              {
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <Plus size={14} color={theme.colors.accent} />
          </Pressable>
        </View>
      </View>

      {/* Quick Minute Jump Chips */}
      <View
        {...getWebDirProp('ltr')}
        style={[styles.deltaRow, getNativeDirectionStyle('ltr')]}
      >
        {MINUTE_DELTAS.map((delta) => (
          <Pressable
            key={delta}
            onPress={() => stepMinute(delta)}
            style={[
              styles.deltaChip,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <Typography
              variant="mono"
              color={
                delta > 0 ? theme.colors.accent : theme.colors.textSecondary
              }
              align="center"
              style={styles.deltaText}
            >
              {delta > 0 ? `+${delta}` : String(delta)}
            </Typography>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 12,
    borderWidth: 1,
    gap: 10,
  },
  label: {
    width: '100%',
  },
  clockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  unitGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    width: 34,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitInput: {
    width: 48,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  colon: {
    fontSize: 22,
    lineHeight: 28,
    paddingHorizontal: 2,
  },
  deltaRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  deltaChip: {
    flex: 1,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deltaText: {
    fontSize: 11,
  },
});
