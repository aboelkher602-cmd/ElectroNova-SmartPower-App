import {
  Clock,
  Plus,
  Power,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import React, { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { ApplianceIcon } from '../../components/device/ApplianceIcon';
import { Badge } from '../../components/ui/Badge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Switch } from '../../components/ui/Switch';
import { TimePickerField } from '../../components/ui/TimePickerField';
import { Typography } from '../../components/ui/Typography';
import { ALL_WEEKDAYS } from '../../constants/defaults';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import {
  MAX_AUTOMATION_RULES,
  useAutomationStore,
} from '../../store/useAutomationStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import { resolveAccentColor } from '../../theme';
import type {
  AppLanguage,
  AutomationAction,
  AutomationRule,
  Outlet,
  Weekday,
} from '../../types';
import {
  addMinutesToTime,
  computeDurationMinutes,
  formatChannelCode,
  formatDurationLabel,
  formatTime12Hour,
  getOutletDisplayName,
  isOutletConfigured,
  localizeDefaultLabel,
} from '../../utils/format';
import { localizeDisplayText } from '../../utils/localizeDisplayText';

const DURATION_PRESETS = [30, 60, 120, 180, 240] as const;
const WORKDAYS: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'];

interface RoutineCardProps {
  rule: AutomationRule;
  targetOutlet?: Outlet;
  language: AppLanguage;
  isRTL: boolean;
  rowDirection: 'row' | 'row-reverse';
  alignStart: 'flex-start' | 'flex-end';
  onEdit: (rule: AutomationRule) => void;
  onToggle: (ruleId: string) => void;
  onDelete: (ruleId: string, ruleName: string) => void;
}

const RoutineCard = memo(function RoutineCard({
  rule,
  targetOutlet,
  language,
  isRTL,
  rowDirection,
  alignStart,
  onEdit,
  onToggle,
  onDelete,
}: RoutineCardProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const activeAccent = resolveAccentColor(theme.accentId, theme.mode);

  const isWindow = rule.action === 'time_window' && Boolean(rule.endTime);
  const isTurnOn = rule.action === 'turn_on' || isWindow;

  const statusBarColor = !rule.enabled
    ? theme.colors.ledOff
    : activeAccent.color;

  const windowDurationText = isWindow
    ? formatDurationLabel(
        computeDurationMinutes(rule.time, rule.endTime!),
        language
      )
    : '';

  const badgeLabel = isWindow
    ? t('dashboard:automation.windowBadge', {
        duration: windowDurationText,
      })
    : isTurnOn
      ? t('common:actions.turnOn')
      : t('common:actions.turnOff');

  const targetLabel =
    rule.targetType === 'master'
      ? t('dashboard:automation.masterBusTarget')
      : targetOutlet
        ? isOutletConfigured(targetOutlet)
          ? `${formatChannelCode(targetOutlet.channelNumber)} · ${localizeDefaultLabel(
              targetOutlet.name
            )}`
          : getOutletDisplayName(targetOutlet)
        : t('dashboard:automation.channelTarget');
  const localizedRuleName = localizeDisplayText(rule.name, {
    lang: language,
    kind: 'routine',
  });

  return (
    <Surface
      variant="default"
      padding="none"
      radius="lg"
      style={[
        styles.ruleShell,
        {
          backgroundColor: theme.colors.surface,
          borderColor: rule.enabled
            ? theme.colors.borderDefault
            : theme.colors.borderSubtle,
        },
      ]}
    >
      <View style={[styles.cardInner, { flexDirection: rowDirection }]}>
        {/* Vertical Reactive Accent Status Rail */}
        <View
          style={[
            styles.statusRail,
            { backgroundColor: statusBarColor },
          ]}
        />

        <View style={styles.cardContent}>
          <View style={[styles.ruleTop, { flexDirection: rowDirection }]}>
            <Pressable
              onPress={() => onEdit(rule)}
              style={[styles.primaryInfo, { alignItems: alignStart }]}
            >
              <View
                style={[
                  styles.timeActionRow,
                  { flexDirection: rowDirection },
                ]}
              >
                <Typography
                  variant="display"
                  color={
                    rule.enabled
                      ? theme.colors.textPrimary
                      : theme.colors.textTertiary
                  }
                  style={[
                    styles.timeText,
                    isWindow ? styles.windowTimeText : null,
                    { writingDirection: 'ltr' },
                  ]}
                >
                  {isWindow
                    ? `${formatTime12Hour(rule.time, language)} → ${formatTime12Hour(rule.endTime!, language)}`
                    : formatTime12Hour(rule.time, language)}
                </Typography>

                <Badge
                  label={badgeLabel}
                  tone={
                    !rule.enabled
                      ? 'neutral'
                      : isTurnOn
                        ? 'online'
                        : 'warning'
                  }
                  showDot={rule.enabled}
                />
              </View>

              {/* Target Outlet / Master Bus Row */}
              <View
                style={[
                  styles.targetRow,
                  { flexDirection: rowDirection },
                ]}
              >
                <View
                  style={[
                    styles.targetIconWell,
                    {
                      backgroundColor: rule.enabled
                        ? theme.accentMuted
                        : theme.colors.surfaceRecessed,
                      borderColor: rule.enabled
                        ? theme.accentBorder
                        : theme.colors.borderSubtle,
                    },
                  ]}
                >
                  {targetOutlet ? (
                    <ApplianceIcon
                      name={targetOutlet.icon}
                      size={22}
                      isOn={rule.enabled}
                      accentColor={theme.accent}
                      instanceId={`rule_${rule.id}`}
                    />
                  ) : (
                    <Power
                      size={15}
                      color={
                        rule.enabled
                          ? theme.accent
                          : theme.colors.textTertiary
                      }
                    />
                  )}
                </View>

                <View
                  style={[
                    styles.targetTextCol,
                    { alignItems: alignStart },
                  ]}
                >
                  <Typography
                    variant="subheadline"
                    color={
                      rule.enabled
                        ? theme.colors.textPrimary
                        : theme.colors.textSecondary
                    }
                    numberOfLines={1}
                    align={isRTL ? 'right' : 'left'}
                    style={styles.fullWidth}
                  >
                    {targetLabel}
                  </Typography>
                  <Typography
                    variant="small"
                    tone="secondary"
                    numberOfLines={1}
                    align={isRTL ? 'right' : 'left'}
                    style={styles.fullWidth}
                  >
                    {localizedRuleName}
                  </Typography>
                </View>
              </View>
            </Pressable>

            <Switch
              value={rule.enabled}
              onValueChange={() => onToggle(rule.id)}
              accentColor={theme.accent}
              accessibilityLabel={localizedRuleName}
            />
          </View>

          {/* Footer: Visual 7-Day Schedule Strip & Delete Action */}
          <View
            style={[
              styles.ruleFooter,
              {
                flexDirection: rowDirection,
                borderTopColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <View
              style={[
                styles.weekdayStrip,
                { flexDirection: rowDirection },
              ]}
            >
              {rule.days.length === 0 ? (
                <Badge
                  label={t('dashboard:automation.repeatOneTime')}
                  tone={rule.enabled ? 'accent' : 'neutral'}
                />
              ) : (
                ALL_WEEKDAYS.map((day) => {
                  const activeDay = rule.days.includes(day);
                  return (
                    <View
                      key={day}
                      style={[
                        styles.dayPill,
                        {
                          backgroundColor:
                            activeDay && rule.enabled
                              ? theme.accentMuted
                              : theme.colors.surfaceRecessed,
                          borderColor:
                            activeDay && rule.enabled
                              ? theme.accentBorder
                              : theme.colors.borderSubtle,
                        },
                      ]}
                    >
                      <Typography
                        variant="caption"
                        color={
                          activeDay
                            ? rule.enabled
                              ? theme.accent
                              : theme.colors.textSecondary
                            : theme.colors.textTertiary
                        }
                        align="center"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        style={styles.dayPillText}
                      >
                        {t(`common:weekdays.${day}`)}
                      </Typography>
                    </View>
                  );
                })
              )}
            </View>

            <Pressable
              onPress={() => onDelete(rule.id, localizedRuleName)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('common:actions.delete')}
              style={styles.deleteBtn}
            >
              <Trash2 size={16} color={theme.colors.textTertiary} />
            </Pressable>
          </View>
        </View>
      </View>
    </Surface>
  );
});

export default function AutomationScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, isRTL, rowDirection, alignStart, textAlign } =
    useTranslation();

  const outlets = useDeviceStore((s) => s.outlets);
  const showNotice = useDeviceStore((s) => s.showNotice);
  const rules = useAutomationStore((s) => s.rules);
  const toggleRule = useAutomationStore((s) => s.toggleRule);
  const addPreviewRule = useAutomationStore((s) => s.addPreviewRule);
  const updatePreviewRule = useAutomationStore((s) => s.updatePreviewRule);
  const deletePreviewRule = useAutomationStore((s) => s.deletePreviewRule);
  const resetPreviewRules = useAutomationStore((s) => s.resetPreviewRules);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<'outlet' | 'master'>('outlet');
  const [targetOutletId, setTargetOutletId] = useState<string>('outlet-1');
  const [action, setAction] = useState<AutomationAction>('turn_on');
  const [time, setTime] = useState('08:30');
  const [endTime, setEndTime] = useState('10:30');
  const [days, setDays] = useState<Weekday[]>([
    'Mon',
    'Tue',
    'Wed',
    'Thu',
    'Fri',
  ]);

  const isAtLimit = rules.length >= MAX_AUTOMATION_RULES;

  const toggleDay = (day: Weekday) => {
    haptics.triggerSelection();
    setDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleOpenBuilder = () => {
    if (rules.length >= MAX_AUTOMATION_RULES) {
      haptics.triggerError();
      showNotice(
        'warning',
        t('dashboard:automation.limitReachedTitle'),
        t('dashboard:automation.limitReachedMsg')
      );
      return;
    }
    setEditingRuleId(null);
    setName('');
    setTargetType('outlet');
    setTargetOutletId(outlets[0]?.id ?? 'outlet-1');
    setAction('turn_on');
    setTime('08:30');
    setEndTime('10:30');
    setDays(WORKDAYS);
    setBuilderOpen(true);
  };

  const handleEditRule = useCallback(
    (rule: AutomationRule) => {
      haptics.triggerSelection();
      setEditingRuleId(rule.id);
      setName(rule.name);
      setTargetType(rule.targetType);
      setTargetOutletId(rule.targetOutletId ?? outlets[0]?.id ?? 'outlet-1');
      setAction(rule.action);
      setTime(rule.time);
      setEndTime(rule.endTime ?? addMinutesToTime(rule.time, 120));
      setDays(rule.days);
      setBuilderOpen(true);
    },
    [haptics, outlets]
  );

  const handleSaveRule = () => {
    const targetOutlet = outlets.find((o) => o.id === targetOutletId);
    const outletName = targetOutlet
      ? getOutletDisplayName(targetOutlet)
      : t('dashboard:automation.channelTarget');

    const targetDisplayName =
      targetType === 'master'
        ? t('dashboard:automation.masterBusTarget')
        : outletName;

    const actionDisplayName =
      action === 'turn_off'
        ? t('common:actions.turnOff')
        : t('common:actions.turnOn');

    const finalName =
      name.trim() || `${actionDisplayName} ${targetDisplayName}`;

    const displayStart = formatTime12Hour(time, language);
    const displayEnd = formatTime12Hour(endTime, language);

    const desc =
      action === 'time_window'
        ? targetType === 'master'
          ? t('dashboard:automation.generatedMasterWindowDesc', {
              start: displayStart,
              end: displayEnd,
            })
          : t('dashboard:automation.generatedWindowDesc', {
              name: outletName,
              start: displayStart,
              end: displayEnd,
            })
        : targetType === 'master'
          ? t(
              action === 'turn_on'
                ? 'dashboard:automation.generatedMasterOnDesc'
                : 'dashboard:automation.generatedMasterOffDesc',
              { time: displayStart }
            )
          : t(
              action === 'turn_on'
                ? 'dashboard:automation.generatedOutletOnDesc'
                : 'dashboard:automation.generatedOutletOffDesc',
              { name: outletName, time: displayStart }
            );

    const payload = {
      name: finalName,
      description: desc,
      targetType,
      targetOutletId: targetType === 'outlet' ? targetOutletId : undefined,
      action,
      time,
      endTime: action === 'time_window' ? endTime : undefined,
      days,
    };

    if (editingRuleId) {
      updatePreviewRule(editingRuleId, payload);
    } else {
      const created = addPreviewRule(payload);
      if (!created) {
        haptics.triggerError();
        showNotice(
          'warning',
          t('dashboard:automation.limitReachedTitle'),
          t('dashboard:automation.limitReachedMsg')
        );
        setBuilderOpen(false);
        return;
      }
    }

    haptics.triggerSuccess();
    showNotice(
      'success',
      t('common:notices.scheduleSavedTitle'),
      t('common:notices.scheduleSavedMsg')
    );
    setBuilderOpen(false);
    setEditingRuleId(null);
  };

  const handleDeleteRule = useCallback(
    (ruleId: string, ruleName: string) => {
      haptics.triggerSelection();
      deletePreviewRule(ruleId);
      showNotice(
        'info',
        t('common:notices.scheduleDeletedTitle'),
        t('common:notices.scheduleDeletedMsg', { name: ruleName })
      );
    },
    [deletePreviewRule, haptics, showNotice, t]
  );

  return (
    <ScreenContainer>
      <PageHeader
        kicker={t('dashboard:automation.kicker')}
        title={t('dashboard:automation.title')}
        subtitle={t('dashboard:automation.subtitle')}
      />

      <SectionHeader
        title={t('dashboard:automation.routinesHeader', {
          count: rules.length,
          max: MAX_AUTOMATION_RULES,
        })}
        subtitle={t('dashboard:automation.routinesSub')}
        right={
          <Button
            label={t('dashboard:automation.newRoutineBtn')}
            variant="primary"
            size="sm"
            disabled={isAtLimit}
            icon={<Plus size={15} color={theme.colors.onAccent} />}
            onPress={handleOpenBuilder}
          />
        }
      />

      {isAtLimit ? (
        <StatusBanner
          tone="warning"
          title={t('dashboard:automation.limitReachedTitle')}
          message={t('dashboard:automation.limitReachedMsg')}
          style={styles.limitBanner}
        />
      ) : null}

      {rules.length === 0 ? (
        <EmptyState
          icon={<Clock size={24} color={theme.colors.accent} />}
          title={t('dashboard:automation.emptyTitle')}
          description={t('dashboard:automation.emptyDesc')}
          actionLabel={t('dashboard:automation.restoreSampleBtn')}
          onAction={() => {
            haptics.triggerSelection();
            resetPreviewRules();
          }}
        />
      ) : (
        <View style={styles.list}>
          {rules.map((rule) => {
            const targetOutlet = outlets.find(
              (o) => o.id === rule.targetOutletId
            );
            return (
              <RoutineCard
                key={rule.id}
                rule={rule}
                targetOutlet={targetOutlet}
                language={language}
                isRTL={isRTL}
                rowDirection={rowDirection}
                alignStart={alignStart}
                onEdit={handleEditRule}
                onToggle={toggleRule}
                onDelete={handleDeleteRule}
              />
            );
          })}
        </View>
      )}

      {rules.length > 0 ? (
        <Button
          label={t('dashboard:automation.restoreSampleBtn')}
          variant="ghost"
          size="sm"
          icon={<RotateCcw size={14} color={theme.colors.textSecondary} />}
          onPress={() => {
            haptics.triggerSelection();
            resetPreviewRules();
          }}
          style={styles.resetBtn}
        />
      ) : null}

      {/* New / Edit Schedule Builder Sheet */}
      <BottomSheet
        visible={builderOpen}
        onClose={() => {
          setBuilderOpen(false);
          setEditingRuleId(null);
        }}
        title={
          editingRuleId
            ? t('dashboard:automation.editSheetTitle')
            : t('dashboard:automation.sheetTitle')
        }
        subtitle={t('dashboard:automation.sheetSub')}
      >
        <View style={styles.sheetStack}>
          <View style={styles.field}>
            <Typography variant="overline" tone="secondary">
              {t('dashboard:automation.routineNameLabel')}
            </Typography>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={t('dashboard:automation.routineNamePlaceholder')}
              placeholderTextColor={theme.colors.textTertiary}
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

          <View style={styles.field}>
            <Typography variant="overline" tone="secondary">
              {t('dashboard:automation.targetScopeLabel')}
            </Typography>
            <SegmentedControl
              options={[
                {
                  value: 'outlet',
                  label: t('dashboard:automation.singleOutlet'),
                },
                {
                  value: 'master',
                  label: t('dashboard:automation.masterBus'),
                },
              ]}
              value={targetType}
              onChange={setTargetType}
            />
          </View>

          {targetType === 'outlet' ? (
            <View style={styles.field}>
              <Typography variant="overline" tone="secondary">
                {t('dashboard:automation.selectChannelLabel')}
              </Typography>
              <View style={[styles.chipGrid, { flexDirection: rowDirection }]}>
                {outlets.map((o) => {
                  const selected = o.id === targetOutletId;
                  return (
                    <Pressable
                      key={o.id}
                      onPress={() => {
                        haptics.triggerSelection();
                        setTargetOutletId(o.id);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: selected
                            ? theme.colors.accentMuted
                            : theme.colors.surfaceRecessed,
                          borderColor: selected
                            ? theme.colors.accent
                            : theme.colors.borderSubtle,
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    >
                      <Typography
                        variant="small"
                        color={
                          selected
                            ? theme.colors.accent
                            : theme.colors.textSecondary
                        }
                      >
                        {isOutletConfigured(o)
                          ? `${formatChannelCode(o.channelNumber)} · ${localizeDefaultLabel(o.name)}`
                          : getOutletDisplayName(o)}
                      </Typography>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View style={styles.field}>
            <Typography variant="overline" tone="secondary">
              {t('dashboard:automation.powerActionLabel')}
            </Typography>
            <SegmentedControl<AutomationAction>
              options={[
                { value: 'turn_on', label: t('common:actions.turnOn') },
                { value: 'turn_off', label: t('common:actions.turnOff') },
                {
                  value: 'time_window',
                  label: t('dashboard:automation.timeWindow'),
                },
              ]}
              value={action}
              onChange={setAction}
            />
          </View>

          {action === 'time_window' ? (
            <View style={styles.field}>
              <TimePickerField
                label={t('dashboard:automation.startTimeLabel')}
                value={time}
                onChange={setTime}
              />

              <Typography variant="overline" tone="secondary">
                {t('dashboard:automation.durationPresetsLabel')}
              </Typography>
              <View style={[styles.chipGrid, { flexDirection: rowDirection }]}>
                {DURATION_PRESETS.map((mins) => {
                  const currentDur = computeDurationMinutes(time, endTime);
                  const selected = currentDur === mins;
                  return (
                    <Pressable
                      key={mins}
                      onPress={() => {
                        haptics.triggerSelection();
                        setEndTime(addMinutesToTime(time, mins));
                      }}
                      style={[
                        styles.timeChip,
                        {
                          backgroundColor: selected
                            ? theme.colors.accentMuted
                            : theme.colors.surfaceRecessed,
                          borderColor: selected
                            ? theme.colors.accent
                            : theme.colors.borderSubtle,
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    >
                      <Typography
                        variant="mono"
                        color={
                          selected
                            ? theme.colors.accent
                            : theme.colors.textSecondary
                        }
                      >
                        {formatDurationLabel(mins, language)}
                      </Typography>
                    </Pressable>
                  );
                })}
              </View>

              <TimePickerField
                label={t('dashboard:automation.endTimeLabel')}
                value={endTime}
                onChange={setEndTime}
              />

              <View
                style={[
                  styles.summaryPill,
                  {
                    backgroundColor: theme.colors.accentMuted,
                    borderColor: theme.colors.accent,
                    borderRadius: theme.radii.sm,
                  },
                ]}
              >
                <Typography
                  variant="small"
                  color={theme.colors.accent}
                  align="center"
                >
                  {t('dashboard:automation.windowSummary', {
                    duration: formatDurationLabel(
                      computeDurationMinutes(time, endTime),
                      language
                    ),
                    start: formatTime12Hour(time, language),
                    end: formatTime12Hour(endTime, language),
                  })}
                </Typography>
              </View>
            </View>
          ) : (
            <View style={styles.field}>
              <TimePickerField
                label={t('dashboard:automation.triggerTimeLabel')}
                value={time}
                onChange={setTime}
              />
            </View>
          )}

          <View style={styles.field}>
            <Typography variant="overline" tone="secondary">
              {t('dashboard:automation.activeDaysLabel')}
            </Typography>
            <View style={[styles.chipGrid, { flexDirection: rowDirection }]}>
              {[
                {
                  key: 'everyday',
                  label: t('dashboard:automation.repeatEveryDay'),
                  target: ALL_WEEKDAYS,
                  active: days.length === ALL_WEEKDAYS.length,
                },
                {
                  key: 'workdays',
                  label: t('dashboard:automation.repeatWorkdays'),
                  target: WORKDAYS,
                  active:
                    days.length === WORKDAYS.length &&
                    WORKDAYS.every((d) => days.includes(d)),
                },
                {
                  key: 'onetime',
                  label: t('dashboard:automation.repeatOneTime'),
                  target: [] as Weekday[],
                  active: days.length === 0,
                },
              ].map((preset) => (
                <Pressable
                  key={preset.key}
                  onPress={() => {
                    haptics.triggerSelection();
                    setDays([...preset.target]);
                  }}
                  style={[
                    styles.repeatChip,
                    {
                      backgroundColor: preset.active
                        ? theme.colors.accentMuted
                        : theme.colors.surfaceRecessed,
                      borderColor: preset.active
                        ? theme.colors.accent
                        : theme.colors.borderSubtle,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                >
                  <Typography
                    variant="small"
                    color={
                      preset.active
                        ? theme.colors.accent
                        : theme.colors.textSecondary
                    }
                  >
                    {preset.label}
                  </Typography>
                </Pressable>
              ))}
            </View>
            <View style={[styles.daysGrid, { flexDirection: rowDirection }]}>
              {ALL_WEEKDAYS.map((day) => {
                const selected = days.includes(day);
                return (
                  <Pressable
                    key={day}
                    onPress={() => toggleDay(day)}
                    style={[
                      styles.dayCircle,
                      {
                        backgroundColor: selected
                          ? theme.colors.accent
                          : theme.colors.surfaceRecessed,
                        borderColor: selected
                          ? theme.colors.accent
                          : theme.colors.borderSubtle,
                      },
                    ]}
                  >
                      <Typography
                        variant="caption"
                        color={
                          selected
                            ? theme.colors.onAccent
                            : theme.colors.textSecondary
                        }
                        align="center"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                        style={styles.dayCircleText}
                      >
                        {t(`common:weekdays.${day}`)}
                      </Typography>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button
            label={
              editingRuleId
                ? t('dashboard:automation.updateScheduleBtn')
                : t('dashboard:automation.saveScheduleBtn')
            }
            variant="primary"
            icon={<Power size={15} color={theme.colors.onAccent} />}
            onPress={handleSaveRule}
          />
        </View>
      </BottomSheet>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  limitBanner: {
    marginBottom: 14,
  },
  list: {
    gap: 16,
    marginBottom: 16,
  },
  ruleShell: {
    overflow: 'hidden',
  },
  cardInner: {
    alignItems: 'stretch',
  },
  statusRail: {
    width: 5,
  },
  cardContent: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 12,
  },
  ruleTop: {
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  primaryInfo: {
    flex: 1,
    gap: 10,
  },
  timeActionRow: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  timeText: {
    fontSize: 26,
    lineHeight: 34,
  },
  windowTimeText: {
    fontSize: 18,
    lineHeight: 26,
  },
  targetRow: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  targetIconWell: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetTextCol: {
    flex: 1,
    gap: 1,
  },
  fullWidth: {
    width: '100%',
  },
  ruleFooter: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 6,
  },
  weekdayStrip: {
    flex: 1,
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: 3,
  },
  dayPill: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 2,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPillText: {
    width: '100%',
    fontSize: 9,
    lineHeight: 13,
  },
  dayCircleText: {
    width: '100%',
    fontSize: 9.5,
  },
  deleteBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetBtn: {
    alignSelf: 'center',
    marginTop: 8,
  },
  sheetStack: {
    gap: 16,
  },
  field: {
    gap: 8,
  },
  input: {
    height: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    fontSize: 15,
  },
  chipGrid: {
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  timeChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  repeatChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 1,
  },
  summaryPill: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    alignItems: 'center',
  },
  daysGrid: {
    justifyContent: 'space-between',
    gap: 4,
  },
  dayCircle: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
});
