import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Flame,
  Info,
  LockOpen,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react-native';
import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Typography } from '../../components/ui/Typography';
import {
  classifyActivityEventCategory,
  filterActivityEvents,
  filterMeaningfulActivityEvents,
  getActivityCategoryBadge,
  groupActivityByDate,
  localizeActivityDescription,
  localizeActivityTitle,
  type ActivityCategoryFilter,
  type ActivityFilter,
} from '../../features/activity/helpers';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useActivityStore } from '../../store/useActivityStore';
import {
  formatOvercurrentTripWarning,
  getThermalCutoutWarning,
  useDeviceStore,
} from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { ActivityEvent, AppLanguage } from '../../types';
import {
  formatChannelCode,
  formatRelativeTime,
  formatTimeStamp,
  getOutletShortName,
} from '../../utils/format';

type ActivityFlatItem =
  | {
      kind: 'section_header';
      key: string;
      title: string;
      isFirst: boolean;
    }
  | {
      kind: 'event';
      key: string;
      event: ActivityEvent;
    };

interface ActivityEventCardProps {
  evt: ActivityEvent;
  language: AppLanguage;
  rowDirection: 'row' | 'row-reverse';
  accent: string;
  statusOnline: string;
  statusError: string;
  textTertiary: string;
  systemBusLabel: string;
}

const ActivityEventCard = memo(function ActivityEventCard({
  evt,
  language,
  rowDirection,
  accent,
  statusOnline,
  statusError,
  textTertiary,
  systemBusLabel,
}: ActivityEventCardProps) {
  const OutcomeIcon =
    evt.outcome === 'success'
      ? CheckCircle2
      : evt.outcome === 'failure'
        ? AlertCircle
        : Info;

  const iconColor =
    evt.outcome === 'success'
      ? statusOnline
      : evt.outcome === 'failure'
        ? statusError
        : accent;

  const categoryBadge = getActivityCategoryBadge(evt, language);

  return (
    <Surface
      variant="default"
      padding="md"
      radius="md"
      style={styles.eventCard}
    >
      <View style={[styles.eventTop, { flexDirection: rowDirection }]}>
        <View style={[styles.leftTitle, { flexDirection: rowDirection }]}>
          <OutcomeIcon size={15} color={iconColor} strokeWidth={1.75} />
          <Typography
            variant="subheadline"
            numberOfLines={1}
            style={styles.eventTitle}
          >
            {localizeActivityTitle(evt.title, language)}
          </Typography>
        </View>

        <Badge
          label={categoryBadge.label}
          tone={categoryBadge.tone}
        />
      </View>

      <Typography
        variant="caption"
        tone="secondary"
        numberOfLines={2}
        style={styles.eventDesc}
      >
        {localizeActivityDescription(evt.description, language)}
      </Typography>

      <View style={[styles.eventFooter, { flexDirection: rowDirection }]}>
        <View style={[styles.metaChips, { flexDirection: rowDirection }]}>
          {evt.channelNumber ? (
            <Typography
              variant="mono"
              color={accent}
              numberOfLines={1}
              style={styles.metaMono}
            >
              {formatChannelCode(evt.channelNumber)}
            </Typography>
          ) : (
            <View style={[styles.sysTag, { flexDirection: rowDirection }]}>
              <Cpu size={11} color={textTertiary} strokeWidth={1.75} />
              <Typography
                variant="mono"
                tone="tertiary"
                numberOfLines={1}
                style={styles.metaMono}
              >
                {systemBusLabel}
              </Typography>
            </View>
          )}
        </View>

        <Typography
          variant="mono"
          tone="tertiary"
          numberOfLines={1}
          style={styles.metaMono}
        >
          {`${formatTimeStamp(evt.timestamp)} · ${formatRelativeTime(evt.timestamp)}`}
        </Typography>
      </View>
    </Surface>
  );
});

export default function ActivityScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, isRTL, rowDirection, alignStart } = useTranslation();

  const events = useActivityStore((s) => s.events);
  const clearLogsBySource = useActivityStore((s) => s.clearLogsBySource);
  const clearDemoEvents = useActivityStore((s) => s.clearDemoEvents);
  const resetDemoEvents = useActivityStore((s) => s.resetDemoEvents);

  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const connectivity = useDeviceStore((s) => s.connectivity);
  const outlets = useDeviceStore((s) => s.outlets);
  const telemetry = useDeviceStore((s) => s.telemetry);
  const temperatureC = useDeviceStore((s) => s.temperatureC);
  const voltage = useDeviceStore((s) => s.voltage);
  const ports = useDeviceStore((s) => s.ports);
  const sensorsReady = useDeviceStore((s) => s.sensorsReady);
  const thermalCut = useDeviceStore((s) => s.thermalCut);
  const thermalCooldownSec = useDeviceStore((s) => s.thermalCooldownSec);
  const unlockTrippedPort = useDeviceStore((s) => s.unlockTrippedPort);
  const safetyAlert = useDeviceStore((s) => s.safetyAlert);
  const developerMode = usePreferencesStore((s) => s.developerMode);
  const isDemoMode = developerMode && transportEnvironment === 'mock';

  const activeCount = useMemo(
    () => outlets.filter((o) => o.isOn).length,
    [outlets]
  );
  const isOnline = connectivity === 'online';
  const rawTempC =
    temperatureC ?? telemetry.tempExt ?? telemetry.temp ?? telemetry.tempEsp;
  const displayVoltage = voltage ?? telemetry.voltage ?? 220;
  const canShowLiveTemp = isOnline && sensorsReady;

  const displayTempC: number | null = canShowLiveTemp
    ? rawTempC !== null
      ? rawTempC
      : isDemoMode
        ? Number((36.5 + activeCount * 1.4).toFixed(1))
        : null
    : null;

  const trippedPorts = useMemo(
    () => ports.filter((p) => p.tripped),
    [ports]
  );
  const hasAnyPortTripped = trippedPorts.length > 0;
  const isThermalLocked =
    thermalCut ||
    thermalCooldownSec > 0 ||
    (!isDemoMode &&
      (safetyAlert === 'OVERHEAT' || (rawTempC !== null && rawTempC > 65.0)));

  const [filter, setFilter] = useState<ActivityFilter>(
    isDemoMode ? 'demo' : 'hardware'
  );
  const [categoryFilter, setCategoryFilter] =
    useState<ActivityCategoryFilter>('all');
  const effectiveFilter: ActivityFilter = developerMode ? filter : 'hardware';

  const handleClearHardwareLogs = useCallback(() => {
    haptics.triggerSelection();
    Alert.alert(
      t('dashboard:activity.clearHardwareConfirmTitle'),
      t('dashboard:activity.clearHardwareConfirmMsg'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('common:actions.delete'),
          style: 'destructive',
          onPress: () => {
            haptics.triggerSuccess();
            clearLogsBySource('hardware');
          },
        },
      ]
    );
  }, [clearLogsBySource, haptics, t]);

  const meaningfulEvents = useMemo(
    () => filterActivityEvents(events, 'all'),
    [events]
  );
  const demoCount = useMemo(
    () => meaningfulEvents.filter((e) => e.source === 'demo').length,
    [meaningfulEvents]
  );
  const hardwareCount = useMemo(
    () => meaningfulEvents.filter((e) => e.source === 'hardware').length,
    [meaningfulEvents]
  );

  const sourceScopedEvents = useMemo(
    () => filterActivityEvents(events, effectiveFilter),
    [events, effectiveFilter]
  );

  const controlCount = useMemo(
    () =>
      sourceScopedEvents.filter(
        (e) => classifyActivityEventCategory(e) === 'control'
      ).length,
    [sourceScopedEvents]
  );
  const protectionCount = useMemo(
    () =>
      sourceScopedEvents.filter(
        (e) => classifyActivityEventCategory(e) === 'protection'
      ).length,
    [sourceScopedEvents]
  );

  const filtered = useMemo(
    () =>
      filterMeaningfulActivityEvents(events, {
        sourceFilter: effectiveFilter,
        categoryFilter,
      }),
    [events, effectiveFilter, categoryFilter]
  );

  const flatItems = useMemo<ActivityFlatItem[]>(() => {
    const grouped = groupActivityByDate(filtered);
    const out: ActivityFlatItem[] = [];
    grouped.forEach((section, sIdx) => {
      out.push({
        kind: 'section_header',
        key: `hdr_${section.title}_${sIdx}`,
        title: isRTL ? section.title : section.title.toUpperCase(),
        isFirst: sIdx === 0,
      });
      for (const evt of section.data) {
        out.push({
          kind: 'event',
          key: evt.id,
          event: evt,
        });
      }
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, isRTL, language]);

  const healthStatusLabel = hasAnyPortTripped
    ? t('dashboard:activity.statusPortTripBadge')
    : isThermalLocked
      ? t('dashboard:activity.statusThermalCutBadge')
      : t('dashboard:activity.statusActiveSafeBadge');

  const healthTone =
    hasAnyPortTripped || isThermalLocked ? 'error' : 'online';

  const systemBusLabel = t('dashboard:activity.systemBus');

  const keyExtractor = useCallback((item: ActivityFlatItem) => item.key, []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ActivityFlatItem>) => {
      if (item.kind === 'section_header') {
        return (
          <SectionHeader
            title={item.title}
            style={styles.sectionHdr}
            right={
              item.isFirst &&
              effectiveFilter === 'hardware' &&
              hardwareCount > 0 ? (
                <Pressable
                  onPress={handleClearHardwareLogs}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('dashboard:activity.clearLogBtn')}
                  style={[
                    styles.clearHardwareBtn,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: theme.colors.statusErrorMuted,
                      borderColor: 'rgba(239, 68, 68, 0.35)',
                    },
                  ]}
                >
                  <Trash2
                    size={13}
                    color={theme.colors.statusError}
                    strokeWidth={1.75}
                  />
                  <Typography
                    variant="caption"
                    color={theme.colors.statusError}
                    style={styles.clearHardwareText}
                  >
                    {t('dashboard:activity.clearLogBtn')}
                  </Typography>
                </Pressable>
              ) : undefined
            }
          />
        );
      }

      return (
        <ActivityEventCard
          evt={item.event}
          language={language}
          rowDirection={rowDirection}
          accent={theme.accent}
          statusOnline={theme.colors.statusOnline}
          statusError={theme.colors.statusError}
          textTertiary={theme.colors.textTertiary}
          systemBusLabel={systemBusLabel}
        />
      );
    },
    [
      effectiveFilter,
      handleClearHardwareLogs,
      hardwareCount,
      language,
      rowDirection,
      systemBusLabel,
      t,
      theme.accent,
      theme.colors.statusError,
      theme.colors.statusErrorMuted,
      theme.colors.statusOnline,
      theme.colors.textTertiary,
    ]
  );

  const listHeader = (
    <View style={styles.listHeaderWrap}>
      {/* Balanced Airy Activity Header: Title + Concise Subtitle on Right, Status Pill on Left */}
      <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
        <View style={[styles.headerTextCol, { alignItems: alignStart }]}>
          <Typography
            variant="sectionTitle"
            numberOfLines={1}
            align={isRTL ? 'right' : 'left'}
            style={styles.fullWidth}
          >
            {t('dashboard:activity.title')}
          </Typography>
          <Typography
            variant="caption"
            tone="secondary"
            numberOfLines={1}
            align={isRTL ? 'right' : 'left'}
            style={styles.fullWidth}
          >
            {t('dashboard:activity.headerLiveSub')}
          </Typography>
        </View>

        <Badge
          label={healthStatusLabel}
          tone={healthTone}
          showDot
          style={styles.headerStatusBadge}
        />
      </View>

      {isThermalLocked ? (
        <StatusBanner
          tone="error"
          title={t('dashboard:liveTelemetry.thermalBannerTitle')}
          message={
            thermalCooldownSec > 0
              ? t('dashboard:liveTelemetry.thermalBannerCooldownMsg', {
                  warning: getThermalCutoutWarning(language),
                  sec: thermalCooldownSec,
                })
              : getThermalCutoutWarning(language)
          }
          style={styles.protectionBanner}
        />
      ) : hasAnyPortTripped ? (
        <StatusBanner
          tone="error"
          title={t('dashboard:liveTelemetry.portTripBannerTitle', {
            number: trippedPorts[0].i + 1,
          })}
          message={formatOvercurrentTripWarning(trippedPorts[0].maxA, language)}
          actionLabel={t('common:actions.unlockPort')}
          onAction={() => {
            void unlockTrippedPort(trippedPorts[0].i);
          }}
          style={styles.protectionBanner}
        />
      ) : null}

      {/* Pure Neutral Obsidian Glass Summary Strip (Zero Dark-Teal Sub-Boxes) */}
      <Surface
        variant="default"
        padding="sm"
        radius="lg"
        style={[
          styles.obsidianSummaryCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor:
              hasAnyPortTripped || isThermalLocked
                ? 'rgba(239, 68, 68, 0.45)'
                : theme.colors.borderDefault,
          },
        ]}
      >
        <View style={[styles.summaryLineRow, { flexDirection: rowDirection }]}>
          <View style={[styles.summaryInlineLeft, { flexDirection: rowDirection }]}>
            <ShieldCheck
              size={15}
              color={
                hasAnyPortTripped
                  ? theme.colors.statusError
                  : theme.colors.statusOnline
              }
              strokeWidth={1.85}
            />
            <Typography
              variant="caption"
              color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
              numberOfLines={1}
              style={styles.shrinkText}
            >
              {t('dashboard:activity.protectionThresholdsLine')}
            </Typography>
          </View>

          <View style={[styles.summaryReadoutPill, { flexDirection: rowDirection }]}>
            <Flame
              size={13}
              color={
                isThermalLocked
                  ? theme.colors.statusError
                  : (displayTempC ?? 0) >= 58.0
                    ? '#F59E0B'
                    : '#10B981'
              }
              strokeWidth={1.8}
            />
            <Typography
              variant="mono"
              color={
                isThermalLocked
                  ? theme.colors.statusError
                  : theme.colors.textPrimary
              }
              allowFontScaling={false}
              style={styles.tabularValue}
            >
              {displayTempC !== null
                ? `\u2066${displayTempC.toFixed(1)}°C · ${Math.round(displayVoltage)}V\u2069`
                : `\u2066--°C · ${Math.round(displayVoltage)}V\u2069`}
            </Typography>
          </View>
        </View>

        {trippedPorts.length > 0 ? (
          <View style={styles.trippedInlineList}>
            {trippedPorts.map((port) => {
              const matchingOutlet = outlets.find(
                (o) => o.channelNumber === port.i + 1
              );
              const shortName = matchingOutlet
                ? getOutletShortName(matchingOutlet)
                : formatChannelCode(port.i + 1);
              return (
                <View
                  key={port.i}
                  style={[
                    styles.trippedInlineRow,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: theme.colors.statusErrorMuted,
                      borderColor: 'rgba(239, 68, 68, 0.35)',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.trippedInlineInfo,
                      { flexDirection: rowDirection },
                    ]}
                  >
                    <Zap
                      size={13}
                      color={theme.colors.statusError}
                      strokeWidth={1.75}
                    />
                    <Typography
                      variant="caption"
                      color={theme.colors.statusError}
                      numberOfLines={1}
                      style={styles.shrinkText}
                    >
                      {`${formatChannelCode(port.i + 1)} · ${shortName} (\u2066> ${port.maxA.toFixed(1)}A\u2069)`}
                    </Typography>
                  </View>
                  <Pressable
                    onPress={() => {
                      haptics.triggerLightImpact();
                      void unlockTrippedPort(port.i);
                    }}
                    hitSlop={6}
                    style={[
                      styles.unlockPortPill,
                      {
                        flexDirection: rowDirection,
                        borderColor: theme.colors.statusError,
                        backgroundColor: theme.colors.surface,
                      },
                    ]}
                  >
                    <LockOpen
                      size={11}
                      color={theme.colors.statusError}
                      strokeWidth={1.75}
                    />
                    <Typography
                      variant="caption"
                      color={theme.colors.statusError}
                      allowFontScaling={false}
                    >
                      {t('common:actions.unlockPort')}
                    </Typography>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : null}

        {developerMode ? (
          <View
            style={[
              styles.devSensorBar,
              {
                flexDirection: rowDirection,
                borderTopColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <Typography
              variant="mono"
              tone="tertiary"
              numberOfLines={1}
              style={styles.shrinkText}
            >
              {`DEV · ACS712 4CH · ${sensorsReady ? 'READY' : 'WAIT_GATE'}`}
            </Typography>
          </View>
        ) : null}
      </Surface>

      {developerMode ? (
        <SegmentedControl
          options={[
            {
              value: 'all',
              label: t('dashboard:activity.filterAll'),
              badge: String(meaningfulEvents.length),
            },
            {
              value: 'hardware',
              label: t('dashboard:activity.filterHardware'),
              badge: String(hardwareCount),
            },
            {
              value: 'demo',
              label: t('dashboard:activity.filterDemo'),
              badge: String(demoCount),
            },
          ]}
          value={effectiveFilter}
          onChange={setFilter}
          style={styles.filterBar}
        />
      ) : null}

      {/* Compact User-Facing Category Filter Chips (All / Switching / Protection) */}
      <View
        style={[
          styles.categoryChipRow,
          { flexDirection: rowDirection },
        ]}
      >
        {(
          [
            {
              key: 'all' as const,
              label: t('dashboard:activity.chipAll'),
              count: sourceScopedEvents.length,
            },
            {
              key: 'control' as const,
              label: t('dashboard:activity.chipControl'),
              count: controlCount,
            },
            {
              key: 'protection' as const,
              label: t('dashboard:activity.chipProtection'),
              count: protectionCount,
            },
          ] as const
        ).map((chip) => {
          const isActive = categoryFilter === chip.key;
          return (
            <Pressable
              key={chip.key}
              onPress={() => {
                haptics.triggerSelection();
                setCategoryFilter(chip.key);
              }}
              unstable_pressDelay={0}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              style={({ pressed }) => [
                styles.categoryChip,
                {
                  flexDirection: rowDirection,
                  backgroundColor: isActive
                    ? theme.accentMuted
                    : theme.colors.surface,
                  borderColor: isActive
                    ? theme.accentBorder
                    : theme.colors.borderDefault,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Typography
                variant="caption"
                color={
                  isActive ? theme.accent : theme.colors.textSecondary
                }
                allowFontScaling={false}
                style={styles.categoryChipLabel}
              >
                {chip.label}
              </Typography>
              {chip.count > 0 ? (
                <Typography
                  variant="mono"
                  color={isActive ? theme.accent : theme.colors.textTertiary}
                  allowFontScaling={false}
                  style={styles.categoryChipCount}
                >
                  {String(chip.count)}
                </Typography>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const emptyTitle =
    categoryFilter === 'protection'
      ? t('dashboard:activity.emptyProtectionTitle')
      : categoryFilter === 'control'
        ? t('dashboard:activity.emptyControlTitle')
        : effectiveFilter === 'hardware'
          ? t('dashboard:activity.emptyHardwareTitle')
          : t('dashboard:activity.emptyAllTitle');
  const emptyDescription =
    categoryFilter === 'protection'
      ? t('dashboard:activity.emptyProtectionDesc')
      : categoryFilter === 'control'
        ? t('dashboard:activity.emptyControlDesc')
        : effectiveFilter === 'hardware'
          ? t('dashboard:activity.emptyHardwareDesc')
          : t('dashboard:activity.emptyAllDesc');

  const listEmpty = (
    <EmptyState
      icon={
        categoryFilter === 'protection' ? (
          <ShieldCheck
            size={22}
            color={theme.colors.statusOnline}
            strokeWidth={1.75}
          />
        ) : (
          <Activity
            size={22}
            color={theme.accent}
            strokeWidth={1.75}
          />
        )
      }
      title={emptyTitle}
      description={emptyDescription}
      actionLabel={
        categoryFilter === 'all' &&
        developerMode &&
        effectiveFilter !== 'hardware'
          ? t('dashboard:activity.restoreDemoLogBtn')
          : undefined
      }
      onAction={
        categoryFilter === 'all' &&
        developerMode &&
        effectiveFilter !== 'hardware'
          ? resetDemoEvents
          : undefined
      }
    />
  );

  const listFooter =
    developerMode && demoCount > 0 ? (
      <View style={[styles.footerActions, { flexDirection: rowDirection }]}>
        <Button
          label={t('dashboard:activity.clearDemoBtn')}
          variant="secondary"
          size="sm"
          icon={<Trash2 size={14} color={theme.colors.textPrimary} />}
          onPress={clearDemoEvents}
        />
        <Button
          label={t('dashboard:activity.resetSampleLogBtn')}
          variant="ghost"
          size="sm"
          icon={<RotateCcw size={14} color={theme.colors.textSecondary} />}
          onPress={resetDemoEvents}
        />
      </View>
    ) : undefined;

  return (
    <ScreenContainer scroll={false} paddingBottom={0}>
      <FlatList
        data={flatItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        showsVerticalScrollIndicator={false}
        initialNumToRender={8}
        maxToRenderPerBatch={6}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={styles.flatListContent}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flatListContent: {
    paddingBottom: 36,
  },
  listHeaderWrap: {
    width: '100%',
    marginBottom: 4,
  },
  headerRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  headerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerStatusBadge: {
    flexShrink: 0,
    alignSelf: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  protectionBanner: {
    marginBottom: 12,
  },
  obsidianSummaryCard: {
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 8,
    marginBottom: 14,
  },
  summaryLineRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  summaryInlineLeft: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 7,
  },
  summaryReadoutPill: {
    flexShrink: 0,
    alignItems: 'center',
    gap: 5,
  },
  shrinkText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12.5,
    lineHeight: 18,
  },
  tabularValue: {
    fontSize: 12.5,
    lineHeight: 18,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  trippedInlineList: {
    gap: 6,
  },
  trippedInlineRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    gap: 8,
  },
  trippedInlineInfo: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 6,
  },
  unlockPortPill: {
    flexShrink: 0,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1,
  },
  devSensorBar: {
    paddingTop: 6,
    borderTopWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterBar: {
    marginBottom: 10,
  },
  categoryChipRow: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  categoryChip: {
    minHeight: 32,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  categoryChipLabel: {
    fontSize: 12.5,
    lineHeight: 16,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  categoryChipCount: {
    fontSize: 11,
    lineHeight: 14,
    fontVariant: ['tabular-nums'],
  },
  sectionHdr: {
    marginTop: 8,
    marginBottom: 8,
  },
  eventCard: {
    gap: 6,
    marginBottom: 8,
  },
  eventTop: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  leftTitle: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
  },
  eventTitle: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  eventDesc: {
    width: '100%',
    lineHeight: 18,
  },
  eventFooter: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 4,
    gap: 8,
  },
  metaChips: {
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
  },
  sysTag: {
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 4,
  },
  metaMono: {
    fontSize: 10.5,
    fontVariant: ['tabular-nums'],
  },
  clearHardwareBtn: {
    flexShrink: 0,
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  clearHardwareText: {
    fontSize: 11.5,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  footerActions: {
    marginTop: 14,
    gap: 10,
    flexWrap: 'wrap',
  },
});
