import { useRouter } from 'expo-router';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Gauge,
  LockOpen,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';
import { Typography } from '../components/ui/Typography';
import { useDeviceController } from '../hooks/useDeviceController';
import { useHaptics } from '../hooks/useHaptics';
import { useLiveTelemetryRefresh } from '../hooks/useLiveTelemetryRefresh';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import {
  calculatePortPowerWatts,
  clampPortLimitAmps,
  computeStripTotals,
  DEFAULT_PORT_LIMIT_AMPS,
  MAX_TOTAL_STRIP_AMPS,
  resolvePortLoadBarStatus,
  resolveTotalStripLoadStatus,
} from '../services/dailyEnergyService';
import { useDeviceStore } from '../store/useDeviceStore';
import {
  formatChannelCode,
  getOutletDisplayName,
} from '../utils/format';
import { safeGoBack, safeNavigate } from '../utils/safeNavigate';

function polarToCartesian(
  cx: number,
  cy: number,
  r: number,
  angleDeg: number
): { x: number; y: number } {
  const rad = ((angleDeg - 180) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSemiArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const clampedEnd = Math.max(startDeg, Math.min(180, endDeg));
  if (clampedEnd - startDeg <= 0.2) {
    return '';
  }
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, clampedEnd);
  const largeArcFlag = clampedEnd - startDeg > 180 ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export default function TotalCurrentScreen() {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const controller = useDeviceController();
  const allOutlets = useDeviceStore((s) => s.outlets);
  const [unlockBusy, setUnlockBusy] = useState(false);

  useLiveTelemetryRefresh();

  const {
    connectivity,
    ports,
    telemetry,
    sensorsReady,
    voltage,
    totalAmps,
    totalWatts,
    totalKwh,
    maxTotalAmps,
    totalOverload: storeTotalOverload,
    isSyncing,
    executeSync,
    executeUnlockAll,
    executeUnlockPort,
  } = controller;

  const isConnected = connectivity === 'online';
  const canShowLiveTelemetry = isConnected && sensorsReady;
  const displayVoltage = voltage ?? telemetry.voltage ?? 220;

  const totals = computeStripTotals(ports, {
    reportedTotalA:
      canShowLiveTelemetry && totalAmps > 0
        ? totalAmps
        : canShowLiveTelemetry && telemetry.totalA > 0
          ? telemetry.totalA
          : undefined,
    reportedTotalW:
      canShowLiveTelemetry && totalWatts > 0
        ? totalWatts
        : canShowLiveTelemetry && telemetry.totalW > 0
          ? telemetry.totalW
          : undefined,
    reportedTotalKwh:
      totalKwh > 0
        ? totalKwh
        : telemetry.totalKwh > 0
          ? telemetry.totalKwh
          : undefined,
    reportedMaxTotalA: maxTotalAmps || MAX_TOTAL_STRIP_AMPS,
    reportedTotalOverload: storeTotalOverload || telemetry.totalOverload,
    lastTrip: telemetry.lastTrip,
    voltage: displayVoltage,
  });

  const isOverloadTripped = storeTotalOverload || totals.totalOverload;
  const loadStatus = resolveTotalStripLoadStatus(
    canShowLiveTelemetry ? totals.totalA : null,
    totals.maxTotalA,
    isOverloadTripped
  );

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  const ChevronIcon = isRTL ? ChevronLeft : ChevronRight;

  const handleGoBack = useCallback(() => {
    void haptics.triggerSelection();
    safeGoBack(router, '/(tabs)');
  }, [haptics, router]);

  const handleRefresh = useCallback(() => {
    void executeSync();
  }, [executeSync]);

  const handleUnlockMasterOverload = useCallback(async () => {
    if (unlockBusy) return;
    setUnlockBusy(true);
    void haptics.triggerLightImpact();
    try {
      await executeUnlockAll();
    } finally {
      setUnlockBusy(false);
    }
  }, [executeUnlockAll, haptics, unlockBusy]);

  const zoneBadgeLabel = isOverloadTripped
    ? t('dashboard:totalCurrent.badgeTripped')
    : loadStatus.tone === 'red'
      ? t('dashboard:totalCurrent.badgeDanger')
      : loadStatus.tone === 'amber'
        ? t('dashboard:totalCurrent.badgeWarn')
        : t('dashboard:totalCurrent.badgeSafe');

  const zoneSubtitle = isOverloadTripped
    ? t('dashboard:totalCurrent.zoneTripped')
    : loadStatus.tone === 'red'
      ? t('dashboard:totalCurrent.zoneDanger')
      : loadStatus.tone === 'amber'
        ? t('dashboard:totalCurrent.zoneWarn')
        : t('dashboard:totalCurrent.zoneSafe');

  const zoneBg =
    loadStatus.tone === 'red'
      ? 'rgba(239, 68, 68, 0.16)'
      : loadStatus.tone === 'amber'
        ? 'rgba(245, 158, 11, 0.16)'
        : 'rgba(16, 185, 129, 0.16)';

  const zoneBorder =
    loadStatus.tone === 'red'
      ? 'rgba(239, 68, 68, 0.42)'
      : loadStatus.tone === 'amber'
        ? 'rgba(245, 158, 11, 0.38)'
        : 'rgba(16, 185, 129, 0.35)';

  // SVG semi-circular arc geometry (cx=130, cy=122, r=98)
  const gaugeCx = 130;
  const gaugeCy = 122;
  const gaugeR = 98;
  const activeSweepDeg = (loadStatus.percentage / 100) * 180;
  const fullArcD = describeSemiArc(gaugeCx, gaugeCy, gaugeR, 0, 180);
  const safeTrackD = describeSemiArc(gaugeCx, gaugeCy, gaugeR, 0, 141.4); // 0..11A (78.6%)
  const warnTrackD = describeSemiArc(gaugeCx, gaugeCy, gaugeR, 141.4, 167.1); // 11..13A (92.9%)
  const dangerTrackD = describeSemiArc(gaugeCx, gaugeCy, gaugeR, 167.1, 180); // 13..14A
  const activeArcD = describeSemiArc(gaugeCx, gaugeCy, gaugeR, 0, activeSweepDeg);
  const tipPoint =
    activeSweepDeg > 0.5
      ? polarToCartesian(gaugeCx, gaugeCy, gaugeR, Math.min(180, activeSweepDeg))
      : null;

  const sortedOutlets = [...allOutlets].sort(
    (a, b) => a.channelNumber - b.channelNumber
  );

  const headroomColor = isOverloadTripped || totals.headroomA <= 1.5
    ? '#EF4444'
    : totals.headroomA <= 4.0
      ? '#F59E0B'
      : '#10B981';

  return (
    <ScreenContainer refreshing={isSyncing} onRefresh={handleRefresh}>
      {/* Top Back Bar */}
      <View style={[styles.topNavRow, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={handleGoBack}
          unstable_pressDelay={0}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('dashboard:totalCurrent.backToHome')}
          style={({ pressed }) => [
            styles.backBtn,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: theme.colors.borderDefault,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <BackIcon size={16} color={theme.colors.textPrimary} strokeWidth={2} />
          <Typography
            variant="small"
            color={theme.colors.textPrimary}
            allowFontScaling={false}
            style={styles.backBtnText}
          >
            {t('dashboard:totalCurrent.backToHome')}
          </Typography>
        </Pressable>

        <Badge
          label={`\u2066MAX ${totals.maxTotalA.toFixed(0)}A\u2069`}
          tone={isOverloadTripped ? 'error' : 'accent'}
        />
      </View>

      <PageHeader
        kicker={t('dashboard:totalCurrent.kicker')}
        title={t('dashboard:totalCurrent.screenTitle')}
        subtitle={t('dashboard:totalCurrent.screenSubtitle')}
        accentDotColor={loadStatus.color}
      />

      {/* 1. Hero Total Current Gauge / Progress Meter */}
      <Surface
        variant="default"
        padding="lg"
        radius="xl"
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: isOverloadTripped
              ? 'rgba(239, 68, 68, 0.55)'
              : theme.colors.borderDefault,
          },
        ]}
      >
        <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
          <View style={[styles.heroZoneChip, { flexDirection: rowDirection, backgroundColor: zoneBg, borderColor: zoneBorder }]}>
            <Gauge size={14} color={loadStatus.color} strokeWidth={1.9} />
            <Typography
              variant="caption"
              color={loadStatus.color}
              allowFontScaling={false}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={styles.heroZoneText}
            >
              {zoneSubtitle}
            </Typography>
          </View>

          <Badge
            label={zoneBadgeLabel}
            tone={
              isOverloadTripped || loadStatus.tone === 'red'
                ? 'error'
                : loadStatus.tone === 'amber'
                  ? 'warning'
                  : 'online'
            }
            showDot
            style={styles.statusBadgePill}
          />
        </View>

        {/* Precision Semi-Circular Arc Gauge */}
        <View style={styles.gaugeWrap}>
          <Svg width={260} height={142} viewBox="0 0 260 142">
            <Defs>
              <LinearGradient id="totalLoadGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <Stop offset="0%" stopColor="#10B981" stopOpacity="1" />
                <Stop
                  offset="70%"
                  stopColor={loadStatus.tone === 'green' ? '#10B981' : '#F59E0B'}
                  stopOpacity="1"
                />
                <Stop offset="100%" stopColor={loadStatus.color} stopOpacity="1" />
              </LinearGradient>
            </Defs>

            {/* Recessed Track + Subtle Threshold Zone Guides */}
            <Path
              d={fullArcD}
              stroke={theme.isDark ? 'rgba(255, 255, 255, 0.07)' : theme.colors.surfaceRecessed}
              strokeWidth={14}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d={safeTrackD}
              stroke="rgba(16, 185, 129, 0.16)"
              strokeWidth={4}
              fill="none"
            />
            <Path
              d={warnTrackD}
              stroke="rgba(245, 158, 11, 0.22)"
              strokeWidth={4}
              fill="none"
            />
            <Path
              d={dangerTrackD}
              stroke="rgba(239, 68, 68, 0.28)"
              strokeWidth={4}
              fill="none"
            />

            {/* Live Fill Arc */}
            {activeArcD ? (
              <Path
                d={activeArcD}
                stroke={isOverloadTripped ? '#EF4444' : 'url(#totalLoadGrad)'}
                strokeWidth={14}
                strokeLinecap="round"
                fill="none"
              />
            ) : null}

            {tipPoint ? (
              <Circle
                cx={tipPoint.x}
                cy={tipPoint.y}
                r={6}
                fill={loadStatus.color}
                stroke={theme.colors.surface}
                strokeWidth={2}
              />
            ) : null}
          </Svg>

          {/* Center Numeric Readout */}
          <View style={styles.gaugeCenterReadout} pointerEvents="none">
            <Typography
              variant="display"
              color={isOverloadTripped ? theme.colors.statusError : theme.colors.textPrimary}
              allowFontScaling={false}
              style={styles.heroAmpsValue}
            >
              {canShowLiveTelemetry
                ? `\u2066${totals.totalA.toFixed(2)} A\u2069`
                : '\u2066-- A\u2069'}
            </Typography>
            <Typography
              variant="caption"
              tone="secondary"
              align="center"
              style={styles.heroCapacitySub}
            >
              {t('dashboard:totalCurrent.heroCapacityLabel', {
                maxAmps: totals.maxTotalA.toFixed(1),
              })}
            </Typography>
          </View>
        </View>

        {/* Accessible Labeled Threshold Legend (<11A · 11-13A · >13A) */}
        <View style={[styles.zoneLegendRow, { flexDirection: rowDirection }]}>
          <View style={[styles.zoneLegendItem, { flexDirection: rowDirection }]}>
            <View style={[styles.zoneDot, { backgroundColor: '#10B981' }]} />
            <Typography variant="caption" tone="secondary" allowFontScaling={false}>
              {'\u2066< 11A\u2069'}
            </Typography>
          </View>
          <View style={[styles.zoneLegendItem, { flexDirection: rowDirection }]}>
            <View style={[styles.zoneDot, { backgroundColor: '#F59E0B' }]} />
            <Typography variant="caption" tone="secondary" allowFontScaling={false}>
              {'\u206611–13A\u2069'}
            </Typography>
          </View>
          <View style={[styles.zoneLegendItem, { flexDirection: rowDirection }]}>
            <View style={[styles.zoneDot, { backgroundColor: '#EF4444' }]} />
            <Typography variant="caption" tone="secondary" allowFontScaling={false}>
              {'\u2066> 13A / 14A\u2069'}
            </Typography>
          </View>
        </View>
      </Surface>

      {/* 2. Key Strip Metrics 2x2 Grid (Power W, Daily kWh, Voltage 220V, Safe Headroom A) */}
      <View style={[styles.metricsGrid, { flexDirection: rowDirection }]}>
        <Surface variant="default" padding="md" radius="lg" style={styles.metricTile}>
          <View style={[styles.metricTileHeader, { flexDirection: rowDirection }]}>
            <Zap size={14} color={theme.accent} strokeWidth={1.85} />
            <Typography variant="caption" tone="secondary" numberOfLines={1} style={styles.flex1}>
              {t('dashboard:totalCurrent.metricPower')}
            </Typography>
          </View>
          <Typography variant="monoLarge" color={theme.colors.textPrimary} style={styles.tabularMetricVal}>
            {canShowLiveTelemetry ? `\u2066${totals.totalW} W\u2069` : '\u2066-- W\u2069'}
          </Typography>
        </Surface>

        <Surface variant="default" padding="md" radius="lg" style={styles.metricTile}>
          <View style={[styles.metricTileHeader, { flexDirection: rowDirection }]}>
            <Activity size={14} color={theme.accent} strokeWidth={1.85} />
            <Typography variant="caption" tone="secondary" numberOfLines={1} style={styles.flex1}>
              {t('dashboard:totalCurrent.metricDailyEnergy')}
            </Typography>
          </View>
          <Typography variant="monoLarge" color={theme.colors.textPrimary} style={styles.tabularMetricVal}>
            {`\u2066${totals.totalKwh.toFixed(2)} kWh\u2069`}
          </Typography>
        </Surface>

        <Surface variant="default" padding="md" radius="lg" style={styles.metricTile}>
          <View style={[styles.metricTileHeader, { flexDirection: rowDirection }]}>
            <Cpu size={14} color={theme.colors.textSecondary} strokeWidth={1.85} />
            <Typography variant="caption" tone="secondary" numberOfLines={1} style={styles.flex1}>
              {t('dashboard:totalCurrent.metricVoltage')}
            </Typography>
          </View>
          <Typography variant="monoLarge" color={theme.colors.textPrimary} style={styles.tabularMetricVal}>
            {`\u2066${Math.round(displayVoltage)} V\u2069`}
          </Typography>
        </Surface>

        <Surface variant="default" padding="md" radius="lg" style={styles.metricTile}>
          <View style={[styles.metricTileHeader, { flexDirection: rowDirection }]}>
            <ShieldCheck size={14} color={headroomColor} strokeWidth={1.85} />
            <Typography variant="caption" tone="secondary" numberOfLines={1} style={styles.flex1}>
              {t('dashboard:totalCurrent.metricHeadroom')}
            </Typography>
          </View>
          <Typography variant="monoLarge" color={headroomColor} style={styles.tabularMetricVal}>
            {canShowLiveTelemetry
              ? `\u2066${totals.headroomA.toFixed(2)} A\u2069`
              : '\u2066-- A\u2069'}
          </Typography>
        </Surface>
      </View>

      {/* 3. 14A Master Protection Status Card + UNLOCK Action */}
      <Surface
        variant="default"
        padding="md"
        radius="lg"
        style={[
          styles.protectionCard,
          {
            backgroundColor: isOverloadTripped
              ? theme.colors.statusErrorMuted
              : theme.colors.surface,
            borderColor: isOverloadTripped
              ? 'rgba(239, 68, 68, 0.48)'
              : theme.colors.borderDefault,
          },
        ]}
      >
        <View style={[styles.protectionHeaderRow, { flexDirection: rowDirection }]}>
          <View style={[styles.protectionTitleGroup, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.protectionIconWrap,
                {
                  backgroundColor: isOverloadTripped
                    ? 'rgba(239, 68, 68, 0.2)'
                    : 'rgba(16, 185, 129, 0.16)',
                },
              ]}
            >
              {isOverloadTripped ? (
                <ShieldAlert size={18} color="#EF4444" strokeWidth={1.9} />
              ) : (
                <ShieldCheck size={18} color="#10B981" strokeWidth={1.9} />
              )}
            </View>
            <View style={[styles.protectionTitleCol, { alignItems: alignStart }]}>
              <Typography variant="subheadline" style={styles.fullWidth}>
                {t('dashboard:totalCurrent.protectionCardTitle')}
              </Typography>
              <Typography
                variant="caption"
                color={isOverloadTripped ? '#EF4444' : '#10B981'}
              >
                {isOverloadTripped
                  ? t('dashboard:totalCurrent.protectionTrippedStatus')
                  : t('dashboard:totalCurrent.protectionSafeStatus')}
              </Typography>
            </View>
          </View>
        </View>

        <Typography
          variant="small"
          tone="secondary"
          align={isRTL ? 'right' : 'left'}
          style={styles.protectionDesc}
        >
          {isOverloadTripped
            ? t('dashboard:totalCurrent.protectionTrippedDesc')
            : t('dashboard:totalCurrent.protectionSafeDesc')}
        </Typography>

        {isOverloadTripped ? (
          <View style={styles.unlockBtnWrap}>
            <Button
              label={t('dashboard:totalCurrent.unlockAllBtn')}
              variant="danger"
              fullWidth
              loading={unlockBusy}
              icon={<LockOpen size={16} color="#FFFFFF" strokeWidth={2} />}
              onPress={() => {
                void handleUnlockMasterOverload();
              }}
            />
          </View>
        ) : null}
      </Surface>

      {/* 4. Per-Socket Contribution Breakdown (All 4 Sockets) */}
      <SectionHeader
        title={t('dashboard:totalCurrent.socketsSectionTitle')}
        subtitle={t('dashboard:totalCurrent.socketsSectionSub')}
      />

      <View style={styles.socketBreakdownStack}>
        {sortedOutlets.map((outlet) => {
          const portIdx = (outlet.channelNumber - 1) as 0 | 1 | 2 | 3;
          const port = ports[portIdx];
          const portA =
            typeof port?.a === 'number' && Number.isFinite(port.a) && port.a > 0
              ? port.a
              : 0;
          const portMaxA = clampPortLimitAmps(
            port?.maxA ?? DEFAULT_PORT_LIMIT_AMPS
          );
          const portW = calculatePortPowerWatts(portA, displayVoltage, port?.w);
          const portTripped = Boolean(port?.tripped);
          const portBar = resolvePortLoadBarStatus(portA, portMaxA, portTripped);
          const sharePct =
            totals.maxTotalA > 0
              ? Math.min(100, Math.round((portA / totals.maxTotalA) * 100))
              : 0;
          const displayName = getOutletDisplayName(outlet);

          return (
            <Pressable
              key={outlet.id}
              unstable_pressDelay={0}
              onPress={() => {
                void haptics.triggerSelection();
                safeNavigate(router, `/outlet/${outlet.id}`);
              }}
              accessibilityRole="button"
              accessibilityLabel={displayName}
              style={({ pressed }) => [{ opacity: pressed ? 0.84 : 1 }]}
            >
              <Surface
                variant="default"
                padding="md"
                radius="lg"
                style={[
                  styles.socketRowCard,
                  {
                    borderColor: portTripped
                      ? 'rgba(239, 68, 68, 0.42)'
                      : theme.colors.borderDefault,
                  },
                ]}
              >
                <View style={[styles.socketTopRow, { flexDirection: rowDirection }]}>
                  <View style={[styles.socketNameGroup, { flexDirection: rowDirection }]}>
                    <View
                      style={[
                        styles.channelCodePill,
                        {
                          backgroundColor: theme.colors.surfaceElevated,
                          borderColor: theme.colors.borderDefault,
                        },
                      ]}
                    >
                      <Typography variant="mono" color={theme.accent} allowFontScaling={false}>
                        {formatChannelCode(outlet.channelNumber)}
                      </Typography>
                    </View>

                    <View style={[styles.socketTitleCol, { alignItems: alignStart }]}>
                      <Typography variant="subheadline" numberOfLines={1} style={styles.fullWidth}>
                        {displayName}
                      </Typography>
                      <Typography variant="caption" tone="secondary" allowFontScaling={false}>
                        {t('dashboard:totalCurrent.shareOfStrip', { pct: sharePct })}
                      </Typography>
                    </View>
                  </View>

                  <View style={[styles.socketRightGroup, { flexDirection: rowDirection }]}>
                    <View style={{ alignItems: isRTL ? 'flex-start' : 'flex-end' }}>
                      <Typography
                        variant="mono"
                        color={portTripped ? '#EF4444' : theme.colors.textPrimary}
                        allowFontScaling={false}
                        style={styles.tabularSocketAmps}
                      >
                        {`\u2066${portA.toFixed(2)} A · ${portW} W\u2069`}
                      </Typography>
                      <Typography variant="caption" tone="tertiary" allowFontScaling={false}>
                        {portTripped
                          ? t('dashboard:totalCurrent.portTrippedTag', {
                              max: portMaxA.toFixed(1),
                            })
                          : `${outlet.isOn ? t('dashboard:totalCurrent.portActiveTag') : t('dashboard:totalCurrent.portStandbyTag')} · ${t('dashboard:totalCurrent.portLimitBadge', { max: portMaxA.toFixed(1) })}`}
                      </Typography>
                    </View>
                    <ChevronIcon size={15} color={theme.colors.textTertiary} />
                  </View>
                </View>

                {/* Individual 9A Limit Progress Bar */}
                <View
                  style={[
                    styles.socketProgressTrack,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.07)'
                        : theme.colors.surfaceRecessed,
                    },
                  ]}
                >
                  {portBar.percentage > 0 ? (
                    <View
                      style={[
                        styles.socketProgressFill,
                        {
                          width: `${portBar.percentage}%`,
                          backgroundColor: portBar.color,
                        },
                      ]}
                    />
                  ) : null}
                </View>

                {portTripped ? (
                  <View style={[styles.portUnlockRow, { flexDirection: rowDirection }]}>
                    <Pressable
                      unstable_pressDelay={0}
                      hitSlop={6}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        void haptics.triggerLightImpact();
                        void executeUnlockPort(portIdx);
                      }}
                      style={[
                        styles.portUnlockPill,
                        {
                          flexDirection: rowDirection,
                          borderColor: theme.colors.statusError,
                          backgroundColor: theme.colors.surfaceElevated,
                        },
                      ]}
                    >
                      <LockOpen size={12} color={theme.colors.statusError} strokeWidth={2} />
                      <Typography
                        variant="caption"
                        color={theme.colors.statusError}
                        allowFontScaling={false}
                      >
                        {t('dashboard:totalCurrent.unlockAllBtn')}
                      </Typography>
                    </Pressable>
                  </View>
                ) : null}
              </Surface>
            </Pressable>
          );
        })}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topNavRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 10,
  },
  backBtn: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  backBtnText: {
    includeFontPadding: false,
  },
  heroCard: {
    marginBottom: 14,
    borderWidth: 1,
  },
  heroTopRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  heroZoneChip: {
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroZoneText: {
    flexShrink: 1,
    includeFontPadding: false,
  },
  statusBadgePill: {
    flexShrink: 0,
    minWidth: 64,
    paddingHorizontal: 14,
  },
  gaugeWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 8,
    minHeight: 146,
  },
  gaugeCenterReadout: {
    position: 'absolute',
    bottom: 8,
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  heroAmpsValue: {
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  heroCapacitySub: {
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  zoneLegendRow: {
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(148, 163, 184, 0.16)',
    gap: 8,
  },
  zoneLegendItem: {
    alignItems: 'center',
    gap: 6,
  },
  zoneDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  metricsGrid: {
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginBottom: 14,
  },
  metricTile: {
    width: '48.5%',
    gap: 8,
  },
  metricTileHeader: {
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  tabularMetricVal: {
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  protectionCard: {
    marginBottom: 20,
    borderWidth: 1,
    gap: 10,
  },
  protectionHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  protectionTitleGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 10,
  },
  protectionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  protectionTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  protectionDesc: {
    lineHeight: 20,
  },
  unlockBtnWrap: {
    marginTop: 4,
  },
  socketBreakdownStack: {
    gap: 10,
    paddingBottom: 20,
  },
  socketRowCard: {
    borderWidth: 1,
    gap: 10,
  },
  socketTopRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  socketNameGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 10,
  },
  channelCodePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  socketTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  socketRightGroup: {
    alignItems: 'center',
    gap: 6,
  },
  tabularSocketAmps: {
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  socketProgressTrack: {
    width: '100%',
    height: 5,
    borderRadius: 999,
    overflow: 'hidden',
  },
  socketProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  portUnlockRow: {
    justifyContent: 'flex-end',
  },
  portUnlockPill: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fullWidth: {
    width: '100%',
  },
});
