import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Info,
  RotateCcw,
  Trash2,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { PageHeader } from '../../components/ui/PageHeader';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Surface } from '../../components/ui/Surface';
import { Typography } from '../../components/ui/Typography';
import {
  filterActivityEvents,
  groupActivityByDate,
  localizeActivityDescription,
  type ActivityFilter,
} from '../../features/activity/helpers';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useActivityStore } from '../../store/useActivityStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import {
  formatChannelCode,
  formatRelativeTime,
  formatTimeStamp,
} from '../../utils/format';

export default function ActivityScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, isRTL, rowDirection } = useTranslation();
  const events = useActivityStore((s) => s.events);
  const clearLogsBySource = useActivityStore((s) => s.clearLogsBySource);
  const clearDemoEvents = useActivityStore((s) => s.clearDemoEvents);
  const resetDemoEvents = useActivityStore((s) => s.resetDemoEvents);
  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const isDemoMode = transportEnvironment === 'mock';

  const [filter, setFilter] = useState<ActivityFilter>(
    isDemoMode ? 'demo' : 'hardware'
  );

  useEffect(() => {
    setFilter(isDemoMode ? 'demo' : 'hardware');
  }, [isDemoMode]);

  const handleClearHardwareLogs = () => {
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
  };

  const demoCount = useMemo(
    () => events.filter((e) => e.source === 'demo').length,
    [events]
  );
  const hardwareCount = useMemo(
    () => events.filter((e) => e.source === 'hardware').length,
    [events]
  );

  const filtered = useMemo(
    () => filterActivityEvents(events, filter),
    [events, filter]
  );
  const sections = useMemo(
    () => groupActivityByDate(filtered),
    // Recompute date group headers when language changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, language]
  );

  return (
    <ScreenContainer>
      <PageHeader
        kicker={t('dashboard:activity.kicker')}
        title={t('dashboard:activity.title')}
        subtitle={t('dashboard:activity.subtitle')}
      />

      <SegmentedControl
        options={[
          {
            value: 'all',
            label: t('dashboard:activity.filterAll'),
            badge: String(events.length),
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
        value={filter}
        onChange={setFilter}
        style={styles.filterBar}
      />

      {sections.length === 0 ? (
        <EmptyState
          icon={<Activity size={22} color={theme.colors.accent} />}
          title={
            filter === 'hardware'
              ? t('dashboard:activity.emptyHardwareTitle')
              : t('dashboard:activity.emptyAllTitle')
          }
          description={
            filter === 'hardware'
              ? t('dashboard:activity.emptyHardwareDesc')
              : t('dashboard:activity.emptyAllDesc')
          }
          actionLabel={
            filter !== 'hardware'
              ? t('dashboard:activity.restoreDemoLogBtn')
              : undefined
          }
          onAction={filter !== 'hardware' ? resetDemoEvents : undefined}
        />
      ) : (
        <View style={styles.sectionsWrap}>
          {sections.map((section, sectionIndex) => (
            <View key={section.title} style={styles.dateGroup}>
              <SectionHeader
                title={isRTL ? section.title : section.title.toUpperCase()}
                right={
                  sectionIndex === 0 &&
                  filter === 'hardware' &&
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
                          borderColor: theme.colors.statusError,
                        },
                      ]}
                    >
                      <Trash2 size={13} color={theme.colors.statusError} />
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
              <View style={styles.cardStack}>
                {section.data.map((evt) => {
                  const OutcomeIcon =
                    evt.outcome === 'success'
                      ? CheckCircle2
                      : evt.outcome === 'failure'
                        ? AlertCircle
                        : Info;

                  const iconColor =
                    evt.outcome === 'success'
                      ? theme.colors.statusOnline
                      : evt.outcome === 'failure'
                        ? theme.colors.statusError
                        : theme.colors.accent;

                  return (
                    <Surface
                      key={evt.id}
                      variant="default"
                      padding="md"
                      radius="md"
                      style={styles.eventCard}
                    >
                      <View
                        style={[
                          styles.eventTop,
                          { flexDirection: rowDirection },
                        ]}
                      >
                        <View
                          style={[
                            styles.leftTitle,
                            { flexDirection: rowDirection },
                          ]}
                        >
                          <OutcomeIcon size={15} color={iconColor} />
                          <Typography
                            variant="subheadline"
                            numberOfLines={2}
                            style={styles.eventTitle}
                          >
                            {evt.title}
                          </Typography>
                        </View>

                        <Badge
                          label={
                            evt.source === 'hardware'
                              ? t('common:status.hardware')
                              : t('common:status.demo')
                          }
                          tone={evt.source === 'hardware' ? 'online' : 'neutral'}
                        />
                      </View>

                      <Typography
                        variant="caption"
                        tone="secondary"
                        style={styles.eventDesc}
                      >
                        {localizeActivityDescription(evt.description, language)}
                      </Typography>

                      <View
                        style={[
                          styles.eventFooter,
                          { flexDirection: rowDirection },
                        ]}
                      >
                        <View
                          style={[
                            styles.metaChips,
                            { flexDirection: rowDirection },
                          ]}
                        >
                          {evt.channelNumber ? (
                            <Typography
                              variant="mono"
                              tone="accent"
                              style={styles.metaMono}
                            >
                              {formatChannelCode(evt.channelNumber)}
                            </Typography>
                          ) : (
                            <View
                              style={[
                                styles.sysTag,
                                { flexDirection: rowDirection },
                              ]}
                            >
                              <Cpu
                                size={11}
                                color={theme.colors.textTertiary}
                              />
                              <Typography
                                variant="mono"
                                tone="tertiary"
                                style={styles.metaMono}
                              >
                                {t('dashboard:activity.systemBus')}
                              </Typography>
                            </View>
                          )}
                        </View>

                        <Typography
                          variant="mono"
                          tone="tertiary"
                          style={styles.metaMono}
                        >
                          {formatTimeStamp(evt.timestamp)} ·{' '}
                          {formatRelativeTime(evt.timestamp)}
                        </Typography>
                      </View>
                    </Surface>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      )}

      {demoCount > 0 ? (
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
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  filterBar: {
    marginBottom: 20,
  },
  sectionsWrap: {
    gap: 18,
  },
  dateGroup: {
    gap: 6,
  },
  cardStack: {
    gap: 10,
  },
  eventCard: {
    gap: 6,
  },
  eventDesc: {
    width: '100%',
  },
  eventTop: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  leftTitle: {
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  eventTitle: {
    flex: 1,
  },
  eventFooter: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  metaChips: {
    alignItems: 'center',
    gap: 6,
  },
  sysTag: {
    alignItems: 'center',
    gap: 4,
  },
  metaMono: {
    fontSize: 10.5,
  },
  clearHardwareBtn: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  clearHardwareText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  footerActions: {
    justifyContent: 'center',
    gap: 10,
    marginTop: 22,
  },
});
