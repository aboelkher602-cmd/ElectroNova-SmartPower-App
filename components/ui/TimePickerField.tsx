import { Minus, Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { getNativeDirectionStyle, getWebDirProp } from '../../utils/direction';
import {
  addMinutesToTime,
  formatTimeHHMM,
  from12HourParts,
  parseTimeHHMM,
  to12HourParts,
  type TimePeriod,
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
  const { language, rowDirection } = useTranslation();

  const parsed24 = parseTimeHHMM(value);
  const parts12 = to12HourParts(value);

  const [hourDraft, setHourDraft] = useState<string | null>(null);
  const [minuteDraft, setMinuteDraft] = useState<string | null>(null);

  const hourText = hourDraft ?? String(parts12.hour12).padStart(2, '0');
  const minuteText = minuteDraft ?? String(parts12.minute).padStart(2, '0');

  const stepHour = (delta: number) => {
    haptics.triggerSelection();
    setHourDraft(null);
    setMinuteDraft(null);
    // Stepping in 24h rolls 12 <-> 1 and flips AM/PM naturally
    onChange(formatTimeHHMM(parsed24.hour + delta, parsed24.minute));
  };

  const stepMinute = (delta: number) => {
    haptics.triggerSelection();
    setHourDraft(null);
    setMinuteDraft(null);
    // Rolling minutes across hour/noon/midnight flips 12 <-> 1 and AM <-> PM naturally
    onChange(addMinutesToTime(value, delta));
  };

  const selectPeriod = (nextPeriod: TimePeriod) => {
    if (nextPeriod === parts12.period) return;
    haptics.triggerSelection();
    setHourDraft(null);
    setMinuteDraft(null);
    onChange(from12HourParts(parts12.hour12, parts12.minute, nextPeriod));
  };

  const commitHourInput = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    setHourDraft(null);
    if (!cleaned) {
      return;
    }
    const num = Number(cleaned);
    const clamped12 = Number.isNaN(num)
      ? parts12.hour12
      : num === 0
        ? 12
        : Math.max(1, Math.min(12, num));
    onChange(from12HourParts(clamped12, parts12.minute, parts12.period));
  };

  const commitMinuteInput = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    setMinuteDraft(null);
    if (!cleaned) {
      return;
    }
    const num = Number(cleaned);
    const clamped = Number.isNaN(num)
      ? parts12.minute
      : Math.max(0, Math.min(59, num));
    onChange(formatTimeHHMM(parsed24.hour, clamped));
  };

  const periodOptions: { value: TimePeriod; label: string }[] = [
    { value: 'AM', label: language === 'ar' ? 'ص' : 'AM' },
    { value: 'PM', label: language === 'ar' ? 'م' : 'PM' },
  ];

  const digitFontStyle =
    Platform.OS === 'android'
      ? { fontFamily: 'IBMPlexSansArabic_700Bold' }
      : { fontWeight: '700' as const, fontVariant: ['tabular-nums' as const] };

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
      {/* Header Row: Label + Compact AM/PM (ص / م) Pill Toggle */}
      <View
        style={[
          styles.headerRow,
          { flexDirection: rowDirection },
          !label ? styles.headerRowCentered : null,
        ]}
      >
        {label ? (
          <Typography
            variant="overline"
            tone="secondary"
            style={styles.label}
          >
            {label}
          </Typography>
        ) : null}

        <View
          {...getWebDirProp('ltr')}
          style={[
            styles.periodToggle,
            getNativeDirectionStyle('ltr'),
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          {periodOptions.map((opt) => {
            const active = parts12.period === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => selectPeriod(opt.value)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={opt.value}
                style={[
                  styles.periodPill,
                  active
                    ? { backgroundColor: theme.colors.accent }
                    : null,
                ]}
              >
                <Typography
                  variant="small"
                  color={
                    active ? theme.colors.onAccent : theme.colors.textSecondary
                  }
                  align="center"
                  allowFontScaling={false}
                  style={styles.periodPillText}
                >
                  {opt.label}
                </Typography>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Forced LTR HH : MM Clock Row (Hours left, Minutes right) */}
      <View
        {...getWebDirProp('ltr')}
        style={[styles.clockRow, getNativeDirectionStyle('ltr')]}
      >
        {/* Hour Stepper + Input (01–12) */}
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

          <View
            style={[
              styles.digitBox,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <TextInput
              value={hourText}
              onChangeText={(txt) => {
                const digits = txt.replace(/\D/g, '').slice(0, 2);
                if (digits.length === 2) {
                  const n = Number(digits);
                  if (n >= 1 && n <= 12) {
                    setHourDraft(null);
                    onChange(from12HourParts(n, parts12.minute, parts12.period));
                    return;
                  }
                }
                setHourDraft(digits);
              }}
              onBlur={() => commitHourInput(hourText)}
              keyboardType="number-pad"
              maxLength={2}
              allowFontScaling={false}
              underlineColorAndroid="transparent"
              selectionColor={theme.colors.accent}
              style={[
                styles.digitInput,
                digitFontStyle,
                { color: theme.colors.textPrimary },
              ]}
            />
          </View>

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
          allowFontScaling={false}
          style={styles.colon}
        >
          :
        </Typography>

        {/* Minute Stepper + Input (00–59) */}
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

          <View
            style={[
              styles.digitBox,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <TextInput
              value={minuteText}
              onChangeText={(txt) => {
                const digits = txt.replace(/\D/g, '').slice(0, 2);
                if (digits.length === 2) {
                  const n = Number(digits);
                  if (n >= 0 && n <= 59) {
                    setMinuteDraft(null);
                    onChange(formatTimeHHMM(parsed24.hour, n));
                    return;
                  }
                }
                setMinuteDraft(digits);
              }}
              onBlur={() => commitMinuteInput(minuteText)}
              keyboardType="number-pad"
              maxLength={2}
              allowFontScaling={false}
              underlineColorAndroid="transparent"
              selectionColor={theme.colors.accent}
              style={[
                styles.digitInput,
                digitFontStyle,
                { color: theme.colors.textPrimary },
              ]}
            />
          </View>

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
    gap: 12,
  },
  headerRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerRowCentered: {
    justifyContent: 'center',
  },
  label: {
    flex: 1,
    minWidth: 0,
  },
  periodToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  periodPill: {
    minWidth: 42,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodPillText: {
    fontSize: 13,
    lineHeight: 18,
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
    width: 36,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitBox: {
    width: 54,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  digitInput: {
    width: '100%',
    height: '100%',
    paddingVertical: 0,
    paddingHorizontal: 0,
    margin: 0,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontSize: 22,
    lineHeight: 26,
  },
  colon: {
    fontSize: 24,
    lineHeight: 30,
    paddingHorizontal: 2,
  },
  deltaRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  deltaChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deltaText: {
    fontSize: 11,
  },
});
