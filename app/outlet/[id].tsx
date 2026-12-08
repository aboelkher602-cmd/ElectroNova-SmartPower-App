import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Edit3,
  LockOpen,
  Minus,
  Plus,
  Power,
  RotateCcw,
  Shield,
  Wifi,
  Zap,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { ApplianceIcon } from '../../components/device/ApplianceIcon';
import { OutletEditorSheet } from '../../components/device/OutletEditorSheet';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Switch } from '../../components/ui/Switch';
import { Typography } from '../../components/ui/Typography';
import { useHaptics } from '../../hooks/useHaptics';
import { useLiveTelemetryRefresh } from '../../hooks/useLiveTelemetryRefresh';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import {
  calculatePortPowerWatts,
  clampPortLimitAmps,
  PORT_MAX_LIMIT_AMPS,
  PORT_MIN_LIMIT_AMPS,
  resolvePortLoadBarStatus,
} from '../../services/dailyEnergyService';
import {
  formatOvercurrentTripWarning,
  getThermalCutoutWarning,
  useDeviceStore,
} from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { OutletSettings } from '../../types';
import {
  formatChannelCode,
  formatRelativeTime,
  formatTimeStamp,
  getOutletDisplayName,
  getOutletShortName,
  isOutletConfigured,
  localizeDefaultLabel,
} from '../../utils/format';
import { safeGoBack, safeTriggerAction } from '../../utils/safeNavigate';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function OutletDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, isRTL, rowDirection, alignStart } = useTranslation();
  const reduceMotion = useReducedMotion();

  const outlet = useDeviceStore(
    useCallback((s) => s.outlets.find((o) => o.id === id), [id])
  );
  const portIndex = (((outlet?.channelNumber ?? 1) - 1) & 3) as 0 | 1 | 2 | 3;
  const portTelemetry = useDeviceStore(
    useCallback((s) => s.ports[portIndex], [portIndex])
  );
  const storePortLimit = useDeviceStore(
    useCallback((s) => s.portLimits[portIndex], [portIndex])
  );
  const deviceName = useDeviceStore((s) => s.deviceInfo.name);
  const deviceSerialNumber = useDeviceStore((s) => s.deviceInfo.serialNumber);
  const deviceTransportMode = useDeviceStore((s) => s.deviceInfo.transportMode);
  const connectivity = useDeviceStore((s) => s.connectivity);
  const voltage = useDeviceStore((s) => s.voltage);
  const telemetryVoltage = useDeviceStore((s) => s.telemetry.voltage);
  const sensorsReady = useDeviceStore((s) => s.sensorsReady);
  const sensorFault = useDeviceStore((s) => s.sensorFault);
  const thermalCut = useDeviceStore((s) => s.thermalCut);
  const thermalCooldownSec = useDeviceStore((s) => s.thermalCooldownSec);
  const temperatureC = useDeviceStore((s) => s.temperatureC);
  const isSyncing = useDeviceStore((s) => s.isSyncing);
  const syncDeviceAction = useDeviceStore((s) => s.syncDevice);
  const toggleOutletAction = useDeviceStore((s) => s.toggleOutlet);
  const setPortCurrentLimit = useDeviceStore((s) => s.setPortCurrentLimit);
  const unlockTrippedPort = useDeviceStore((s) => s.unlockTrippedPort);
  const updateOutletSettings = useDeviceStore((s) => s.updateOutletSettings);

  useLiveTelemetryRefresh();

  const confirmIndividualOff = usePreferencesStore(
    (s) => s.confirmations.confirmIndividualOff
  );
  const developerMode = usePreferencesStore((s) => s.developerMode);

  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmOffOpen, setConfirmOffOpen] = useState(false);
  const [secondarySectionsReady, setSecondarySectionsReady] = useState(false);
  const dialScale = useSharedValue(1);

  const BackArrowIcon = isRTL ? ArrowRight : ArrowLeft;
  const portMaxAmps = clampPortLimitAmps(
    portTelemetry?.maxA ?? storePortLimit ?? PORT_MAX_LIMIT_AMPS
  );

  const [draftLimitOverride, setDraftLimitOverride] = useState<number | null>(
    null
  );
  const draftLimitAmps = draftLimitOverride ?? portMaxAmps;
  const [limitSavedSuccess, setLimitSavedSuccess] = useState(false);
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        setSecondarySectionsReady(true);
      }, 0);
    });
    return () => {
      cancelAnimationFrame(rafId);
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      if (saveDebounceRef.current) {
        clearTimeout(saveDebounceRef.current);
      }
    };
  }, []);

  const executeToggleOutlet = useCallback(
    async (outletId: string, explicitTarget?: boolean) => {
      const targetOutlet = useDeviceStore
        .getState()
        .outlets.find((o) => o.id === outletId);
      const nextState =
        explicitTarget !== undefined
          ? explicitTarget
          : !(targetOutlet?.isOn ?? false);
      void haptics.triggerToggle(nextState);
      const result = await toggleOutletAction(outletId, nextState);
      if (!result.ok && result.errorCode !== 'CONFLICT') {
        void haptics.triggerError();
      }
      return result;
    },
    [haptics, toggleOutletAction]
  );

  const dialAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: dialScale.value }],
  }));

  if (!outlet) {
    return (
      <ScreenContainer>
        <View style={[styles.topBar, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => safeGoBack(router)}
            unstable_pressDelay={0}
            style={[
              styles.navBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <BackArrowIcon size={18} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        <Surface variant="recessed" padding="lg">
          <Typography variant="headline">
            {t('dashboard:outletDetails.notFound')}
          </Typography>
          <Button
            label={t('dashboard:outletDetails.returnDashboard')}
            variant="secondary"
            onPress={() => router.replace('/(tabs)')}
            style={{ marginTop: 14 }}
          />
        </Surface>
      </ScreenContainer>
    );
  }

  const configured = isOutletConfigured(outlet);
  const portAmps = portTelemetry?.a ?? 0;
  const displayVoltage = voltage ?? telemetryVoltage ?? 220;
  const portWatts = calculatePortPowerWatts(
    portAmps,
    displayVoltage,
    portTelemetry?.w
  );
  const portKwh = portTelemetry?.kwh ?? 0;
  const isTripped = Boolean(portTelemetry?.tripped);
  const hasPortSensorFault =
    sensorFault || (portTelemetry ? !portTelemetry.sensorOk : false);
  const canShowLivePortMetrics = sensorsReady && !hasPortSensorFault;
  const loadBar = resolvePortLoadBarStatus(portAmps, draftLimitAmps);
  const barFillPct =
    canShowLivePortMetrics && portAmps > 0 ? loadBar.percentage : 0;

  // Independent semantic load colors (Emerald safe <70%, Amber warn 70-89%, Rose overload >=90%)
  const loadBarColor =
    loadBar.tone === 'red' || isTripped
      ? '#EF4444'
      : loadBar.tone === 'amber'
        ? '#F59E0B'
        : '#10B981';

  const isThermalActive =
    thermalCut ||
    thermalCooldownSec > 0 ||
    (temperatureC !== null && temperatureC > 65.0);

  const isPending = outlet.commandStatus === 'pending';
  const isError = outlet.commandStatus === 'error';
  const isOffline = connectivity === 'offline';
  const isEnergized = outlet.isOn && !isTripped;
  const displayName = getOutletDisplayName(outlet);
  const shortName = getOutletShortName(outlet);

  const handleActuate = () => {
    if (isTripped) {
      void haptics.triggerLightImpact();
      void unlockTrippedPort(portIndex);
      return;
    }
    if (
      outlet.isOn &&
      (confirmIndividualOff || outlet.settings.confirmBeforeOff)
    ) {
      setConfirmOffOpen(true);
      return;
    }
    void haptics.triggerLightImpact();
    void executeToggleOutlet(outlet.id);
  };

  const handleAdjustDraftLimit = (delta: number) => {
    void haptics.triggerSelection();
    setLimitSavedSuccess(false);
    setDraftLimitOverride((prev) =>
      clampPortLimitAmps((prev ?? portMaxAmps) + delta)
    );
  };

  const handleSelectPresetLimit = (preset: number) => {
    void haptics.triggerSelection();
    setLimitSavedSuccess(false);
    setDraftLimitOverride(clampPortLimitAmps(preset));
  };

  const handleSavePortLimit = () => {
    if (saveDebounceRef.current) {
      clearTimeout(saveDebounceRef.current);
    }
    const targetLimit = draftLimitAmps;
    void haptics.triggerSuccess();
    saveDebounceRef.current = setTimeout(() => {
      void setPortCurrentLimit(portIndex, targetLimit);
      setDraftLimitOverride(null);
      setLimitSavedSuccess(true);
    }, 140);
  };

  const hasUnsavedLimitChange = Math.abs(draftLimitAmps - portMaxAmps) >= 0.05;
  const heroBacklightId = `detail3dGlow_${outlet.channelNumber}_${theme.accentId}`;
  const activeHeroAccent = isTripped ? '#EF4444' : theme.accent;

  const arcRadius = 64;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcPct = canShowLivePortMetrics && portAmps > 0 ? loadBar.percentage : isEnergized ? 100 : 0;
  const arcOffset = arcCircumference - (arcCircumference * arcPct) / 100;

  const restoreOptions: {
    value: OutletSettings['powerRestoreBehavior'];
    label: string;
  }[] = [
    {
      value: 'last-state',
      label: t('dashboard:outletDetails.restoreLastState'),
    },
    {
      value: 'always-off',
      label: t('dashboard:outletDetails.restoreAlwaysOff'),
    },
    {
      value: 'always-on',
      label: t('dashboard:outletDetails.restoreAlwaysOn'),
    },
  ];

  const handleRefresh = () => {
    void haptics.triggerSelection();
    void syncDeviceAction();
  };

  return (
    <ScreenContainer refreshing={isSyncing} onRefresh={handleRefresh}>
      {/* Top Navigation Bar */}
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={() => safeTriggerAction('nav:back', () => safeGoBack(router), 400)}
          unstable_pressDelay={0}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.back')}
          style={[
            styles.navBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <BackArrowIcon
            size={18}
            color={theme.colors.textPrimary}
            strokeWidth={1.75}
          />
        </Pressable>

        <View style={styles.topCenter}>
          <Typography
            variant="mono"
            color={theme.accent}
            align="center"
          >
            {formatChannelCode(outlet.channelNumber)}
          </Typography>
          <Typography
            variant="caption"
            tone="tertiary"
            numberOfLines={1}
            align="center"
          >
            {localizeDefaultLabel(deviceName)}
          </Typography>
        </View>

        <Pressable
          onPress={() => safeTriggerAction('modal:outletEditor', () => setEditorOpen(true))}
          unstable_pressDelay={0}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.edit')}
          style={[
            styles.navBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <Edit3
            size={16}
            color={theme.colors.textPrimary}
            strokeWidth={1.75}
          />
        </Pressable>
      </View>

      {isOffline ? (
        <StatusBanner
          tone="offline"
          title={t('dashboard:outletDetails.offlineTitle')}
          message={t('dashboard:outletDetails.offlineMsg')}
          style={styles.banner}
        />
      ) : null}

      {isThermalActive ? (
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
          style={styles.banner}
        />
      ) : null}

      {/* Clear Trip-Recovery Card when Tripped */}
      {isTripped ? (
        <Surface
          variant="default"
          padding="md"
          radius="lg"
          style={[
            styles.tripRecoveryCard,
            {
              borderColor: 'rgba(239, 68, 68, 0.55)',
              backgroundColor: theme.colors.statusErrorMuted,
            },
          ]}
        >
          <View style={[styles.tripHeaderRow, { flexDirection: rowDirection }]}>
            <AlertTriangle
              size={18}
              color={theme.colors.statusError}
              strokeWidth={1.75}
            />
            <Typography
              variant="subheadline"
              color={theme.colors.statusError}
              style={styles.flex1}
            >
              {t('dashboard:outletDetails.overcurrentCutBannerTitle')}
            </Typography>
          </View>
          <Typography variant="caption" color={theme.colors.textPrimary}>
            {formatOvercurrentTripWarning(portMaxAmps, language)}
          </Typography>
          <Button
            label={t('dashboard:outletDetails.unlockAndReenableBtn')}
            variant="primary"
            size="sm"
            fullWidth
            icon={<LockOpen size={14} color={theme.onAccent} strokeWidth={1.75} />}
            onPress={() => {
              void haptics.triggerLightImpact();
              void unlockTrippedPort(portIndex);
            }}
          />
        </Surface>
      ) : null}

      {isError && outlet.lastError ? (
        <StatusBanner
          tone="error"
          title={t('dashboard:outletDetails.errorTitle')}
          message={outlet.lastError}
          actionLabel={t('common:actions.retry')}
          onAction={handleActuate}
          style={styles.banner}
        />
      ) : null}

      {/* Flagship Smart-Plug 3D Appliance Showcase & Power Toggle Hero (100% reactive theme.accent) */}
      <Surface
        variant="default"
        padding="lg"
        radius="xl"
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.isDark
              ? isEnergized
                ? '#151923'
                : '#121620'
              : theme.colors.surface,
            borderColor: isTripped
              ? 'rgba(239, 68, 68, 0.55)'
              : isEnergized
                ? theme.accentBorder
                : theme.colors.borderDefault,
            borderTopColor: isTripped
              ? 'rgba(239, 68, 68, 0.65)'
              : isEnergized
                ? theme.accentBorder
                : theme.isDark
                  ? 'rgba(255, 255, 255, 0.12)'
                  : theme.colors.borderDefault,
          },
        ]}
      >
        {/* Row 1: Status Badges */}
        <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
          <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
            <Badge
              label={
                isTripped
                  ? t('dashboard:outletDetails.trippedForProtection')
                  : isPending
                    ? t('common:status.awaitingAck')
                    : outlet.isOn
                      ? t('common:status.energized')
                      : t('common:status.standby')
              }
              tone={
                isTripped
                  ? 'error'
                  : isPending
                    ? 'warning'
                    : outlet.isOn
                      ? 'online'
                      : 'neutral'
              }
              showDot
            />
            {configured ? (
              <Badge
                label={t(`common:categories.${outlet.category}`)}
                tone="accent"
              />
            ) : (
              <Pressable
                unstable_pressDelay={0}
                onPress={() => safeTriggerAction('modal:outletEditor', () => setEditorOpen(true))}
              >
                <Badge
                  label={t('common:defaults.addDeviceHint')}
                  tone="accent"
                />
              </Pressable>
            )}
          </View>
        </View>

        {/* Row 2: Device Title & Last Transition */}
        <View style={[styles.heroTitleBlock, { alignItems: alignStart }]}>
          <Typography
            variant="sectionTitle"
            numberOfLines={1}
            align={isRTL ? 'right' : 'left'}
            style={styles.heroTitle}
          >
            {configured ? shortName : displayName}
          </Typography>
          <Typography variant="caption" tone="secondary">
            {t('dashboard:outletDetails.lastTransition', {
              relative: formatRelativeTime(outlet.lastChangedAt),
              timestamp: formatTimeStamp(outlet.lastChangedAt),
            })}
          </Typography>
        </View>

        {/* Centerpiece: 96px 3D Appliance Showcase with Reactive Radial Backlight + SVG Power Arc */}
        <View style={styles.showcaseStage}>
          <Pressable
            unstable_pressDelay={0}
            onPress={() => safeTriggerAction('modal:outletEditor', () => setEditorOpen(true))}
            style={styles.hero3DContainer}
          >
            {isEnergized || isTripped ? (
              <View style={styles.heroBacklight} pointerEvents="none">
                <Svg
                  width={164}
                  height={164}
                  viewBox="0 0 164 164"
                  pointerEvents="none"
                >
                  <Defs>
                    <RadialGradient
                      id={heroBacklightId}
                      cx="50%"
                      cy="50%"
                      r="50%"
                    >
                      <Stop
                        offset="0%"
                        stopColor={activeHeroAccent}
                        stopOpacity="0.44"
                      />
                      <Stop
                        offset="45%"
                        stopColor={activeHeroAccent}
                        stopOpacity="0.14"
                      />
                      <Stop
                        offset="76%"
                        stopColor={activeHeroAccent}
                        stopOpacity="0"
                      />
                      <Stop
                        offset="100%"
                        stopColor={activeHeroAccent}
                        stopOpacity="0"
                      />
                    </RadialGradient>
                  </Defs>
                  <Rect
                    x="0"
                    y="0"
                    width="164"
                    height="164"
                    fill={`url(#${heroBacklightId})`}
                  />
                </Svg>
              </View>
            ) : null}

            {/* Minimalist Reactive SVG Power Arc */}
            <View style={styles.svgArcOverlay} pointerEvents="none">
              <Svg
                width={140}
                height={140}
                viewBox="0 0 140 140"
                pointerEvents="none"
              >
                <Circle
                  cx={70}
                  cy={70}
                  r={arcRadius}
                  stroke={
                    theme.isDark
                      ? 'rgba(255, 255, 255, 0.05)'
                      : theme.colors.borderSubtle
                  }
                  strokeWidth={2}
                  fill="none"
                />
                {arcPct > 0 ? (
                  <Circle
                    cx={70}
                    cy={70}
                    r={arcRadius}
                    stroke={activeHeroAccent}
                    strokeOpacity={0.55}
                    strokeWidth={2.5}
                    strokeDasharray={`${arcCircumference} ${arcCircumference}`}
                    strokeDashoffset={arcOffset}
                    strokeLinecap="round"
                    fill="none"
                    rotation="-90"
                    origin="70, 70"
                  />
                ) : null}
              </Svg>
            </View>

            <View
              style={
                !isEnergized && !isTripped ? styles.dimmedHero3D : undefined
              }
            >
              <ApplianceIcon
                name={outlet.icon}
                size={96}
                isOn={isEnergized}
                accentColor={activeHeroAccent}
                instanceId={`detail3d_${outlet.channelNumber}_${theme.accentId}`}
              />
            </View>
          </Pressable>

          {/* Tactile Power Toggle Button driven by theme.accent */}
          <AnimatedPressable
            onPress={handleActuate}
            disabled={isPending || isThermalActive}
            unstable_pressDelay={0}
            accessibilityRole="switch"
            accessibilityLabel={displayName}
            accessibilityState={{
              checked: outlet.isOn,
              busy: isPending,
              disabled: isPending || isThermalActive,
            }}
            onPressIn={() => {
              if (!isPending && !reduceMotion) {
                // eslint-disable-next-line react-hooks/immutability
                dialScale.value = withSpring(
                  0.94,
                  theme.animations.springTactile
                );
              }
            }}
            onPressOut={() => {
              if (!reduceMotion) {
                // eslint-disable-next-line react-hooks/immutability
                dialScale.value = withSpring(
                  1,
                  theme.animations.springTactile
                );
              }
            }}
            style={[
              styles.heroPowerPill,
              {
                flexDirection: isRTL ? 'row-reverse' : 'row',
                backgroundColor: isPending
                  ? theme.colors.statusPendingMuted
                  : isTripped
                    ? theme.colors.statusErrorMuted
                    : isEnergized
                      ? theme.accent
                      : theme.colors.surfaceElevated,
                borderColor: isPending
                  ? theme.colors.statusPending
                  : isTripped
                    ? theme.colors.statusError
                    : isEnergized
                      ? theme.accentBorder
                      : theme.colors.borderDefault,
                opacity: isOffline && !isTripped ? 0.82 : 1,
              },
              dialAnimStyle,
            ]}
          >
            <View
              style={[
                styles.heroPowerPillContent,
                { flexDirection: isRTL ? 'row-reverse' : 'row' },
              ]}
            >
              {isPending ? (
                <ActivityIndicator
                  size="small"
                  color={theme.colors.statusPending}
                />
              ) : isTripped ? (
                <LockOpen
                  size={18}
                  color={theme.colors.statusError}
                  strokeWidth={2}
                />
              ) : (
                <Power
                  size={19}
                  color={isEnergized ? theme.onAccent : theme.colors.textPrimary}
                  strokeWidth={2.2}
                />
              )}
              <Typography
                variant="subheadline"
                color={
                  isPending
                    ? theme.colors.statusPending
                    : isTripped
                      ? theme.colors.statusError
                      : isEnergized
                        ? theme.onAccent
                        : theme.colors.textPrimary
                }
                align="center"
                numberOfLines={1}
                allowFontScaling={false}
                style={styles.heroPowerPillLabel}
              >
                {isPending
                  ? t('dashboard:outletDetails.waitAck')
                  : isTripped
                    ? t('common:actions.unlockPort')
                    : outlet.isOn
                      ? t('dashboard:outletDetails.turnOffSocket')
                      : t('dashboard:outletDetails.turnOnSocket')}
              </Typography>
            </View>
          </AnimatedPressable>
        </View>

        {/* 3-Column Live Metric Cards inside Hero (Current A, Power W, Daily Energy kWh) */}
        <View
          style={[
            styles.metricsTriadRow,
            { flexDirection: isRTL ? 'row-reverse' : 'row' },
          ]}
        >
          <View
            style={[
              styles.metricBox,
              {
                backgroundColor: theme.colors.surfaceRecessed,
                borderColor: theme.colors.borderSubtle,
                alignItems: alignStart,
              },
            ]}
          >
            <Typography variant="caption" tone="secondary" numberOfLines={1}>
              {t('dashboard:outletDetails.metricCurrentLabel')}
            </Typography>
            <Typography
              variant="monoLarge"
              color={
                canShowLivePortMetrics
                  ? loadBar.tone === 'red' || isTripped
                    ? theme.colors.statusError
                    : theme.colors.textPrimary
                  : theme.colors.textTertiary
              }
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              allowFontScaling={false}
              style={styles.ltrMetricValue}
            >
              {canShowLivePortMetrics
                ? `${portAmps.toFixed(2)}\u00A0A`
                : '--\u00A0A'}
            </Typography>
          </View>

          <View
            style={[
              styles.metricBox,
              {
                backgroundColor: theme.colors.surfaceRecessed,
                borderColor: theme.colors.borderSubtle,
                alignItems: alignStart,
              },
            ]}
          >
            <Typography variant="caption" tone="secondary" numberOfLines={1}>
              {t('dashboard:outletDetails.metricPowerLabel')}
            </Typography>
            <Typography
              variant="monoLarge"
              color={
                canShowLivePortMetrics
                  ? theme.colors.textPrimary
                  : theme.colors.textTertiary
              }
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              allowFontScaling={false}
              style={styles.ltrMetricValue}
            >
              {canShowLivePortMetrics
                ? `${portWatts}\u00A0W`
                : '--\u00A0W'}
            </Typography>
          </View>

          <View
            style={[
              styles.metricBox,
              {
                backgroundColor: theme.colors.surfaceRecessed,
                borderColor: theme.colors.borderSubtle,
                alignItems: alignStart,
              },
            ]}
          >
            <Typography variant="caption" tone="secondary" numberOfLines={1}>
              {t('dashboard:outletDetails.metricDailyEnergyLabel')}
            </Typography>
            <Typography
              variant="monoLarge"
              color={theme.accent}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              allowFontScaling={false}
              style={styles.ltrMetricValue}
            >
              {`${portKwh.toFixed(2)}\u00A0kWh`}
            </Typography>
          </View>
        </View>

        {/* 3px Dynamic Load Bar */}
        <View style={styles.loadBarBlock}>
          <View
            style={[
              styles.portLoadBarTrack,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255, 255, 255, 0.07)'
                  : theme.colors.borderSubtle,
              },
            ]}
          >
            {barFillPct > 0 ? (
              <View
                style={[
                  styles.portLoadBarFill,
                  {
                    width: `${barFillPct}%`,
                    backgroundColor: loadBarColor,
                  },
                ]}
              />
            ) : null}
          </View>
          <View
            style={[
              styles.loadBarCaptionRow,
              { flexDirection: rowDirection },
            ]}
          >
            <Typography variant="caption" tone="tertiary">
              {!sensorsReady
                ? t('dashboard:outletDetails.sensorsNotReady')
                : hasPortSensorFault
                  ? t('dashboard:outletDetails.currentSensorFault')
                  : t('dashboard:outletDetails.loadPercentLabel', {
                      pct: Math.round(loadBar.percentage),
                    })}
            </Typography>
            <Typography
              variant="mono"
              tone="secondary"
              numberOfLines={1}
              style={[
                styles.limitCaptionText,
                { writingDirection: isRTL ? 'rtl' : 'ltr' },
              ]}
            >
              {t('dashboard:outletDetails.limitShortLabel', {
                max: portMaxAmps.toFixed(1),
              }).replace(/(\d+(?:\.\d+)?)\s*A/, '\u2066$1A\u2069')}
            </Typography>
          </View>
        </View>
      </Surface>

      {/* Secondary below-the-fold controls deferred until navigation transition completes */}
      {secondarySectionsReady ? (
        <>
          {/* Interactive Per-Port Amp Limit Selector (0.5A – 9.0A) driven by theme.accent */}
          <SectionHeader
            title={t('dashboard:outletDetails.limitSectionTitle')}
            subtitle={t('dashboard:outletDetails.limitSectionSub')}
          />

          <Surface variant="default" padding="md" radius="lg" style={styles.card}>
            <View style={[styles.limitTopHeader, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.limitTitleWithIcon,
                  { flexDirection: rowDirection },
                ]}
              >
                <Zap
                  size={16}
                  color={theme.accent}
                  strokeWidth={1.75}
                />
                <Typography variant="subheadline">
                  {t('dashboard:outletDetails.allowedSocketLimitLabel')}
                </Typography>
              </View>
              <View
                style={[
                  styles.limitValuePill,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: hasUnsavedLimitChange
                      ? theme.accent
                      : theme.colors.borderDefault,
                  },
                ]}
              >
                <Typography
                  variant="monoLarge"
                  color={theme.accent}
                  style={styles.tabularLimitHero}
                >
                  {`\u2066${draftLimitAmps.toFixed(1)} A\u2069`}
                </Typography>
              </View>
            </View>

            {/* Stepper & Visual Slider Track */}
            <View style={[styles.stepperSliderRow, { flexDirection: rowDirection }]}>
              <Pressable
                onPress={() => handleAdjustDraftLimit(-0.5)}
                disabled={draftLimitAmps <= PORT_MIN_LIMIT_AMPS}
                unstable_pressDelay={0}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('dashboard:outletDetails.decreaseLimitA11y')}
                style={[
                  styles.stepperBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.borderDefault,
                    opacity: draftLimitAmps <= PORT_MIN_LIMIT_AMPS ? 0.35 : 1,
                  },
                ]}
              >
                <Minus
                  size={16}
                  color={theme.colors.textPrimary}
                  strokeWidth={1.75}
                />
              </Pressable>

              <View style={styles.sliderTrackCol}>
                <View
                  style={[
                    styles.sliderVisualTrack,
                    { backgroundColor: theme.colors.surfaceRecessed },
                  ]}
                >
                  <View
                    style={[
                      styles.sliderVisualFill,
                      {
                        width: `${Math.min(100, Math.max(5, (draftLimitAmps / PORT_MAX_LIMIT_AMPS) * 100))}%`,
                        backgroundColor: theme.accent,
                      },
                    ]}
                  />
                </View>
                <View
                  style={[
                    styles.sliderBoundsRow,
                    { flexDirection: rowDirection },
                  ]}
                >
                  <Typography
                    variant="caption"
                    tone="tertiary"
                    style={styles.tabularSmall}
                  >
                    {'\u20660.5 A\u2069'}
                  </Typography>
                  <Typography
                    variant="caption"
                    tone="tertiary"
                    style={styles.tabularSmall}
                  >
                    {'\u20669.0 A\u2069'}
                  </Typography>
                </View>
              </View>

              <Pressable
                onPress={() => handleAdjustDraftLimit(0.5)}
                disabled={draftLimitAmps >= PORT_MAX_LIMIT_AMPS}
                unstable_pressDelay={0}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('dashboard:outletDetails.increaseLimitA11y')}
                style={[
                  styles.stepperBtn,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.borderDefault,
                    opacity: draftLimitAmps >= PORT_MAX_LIMIT_AMPS ? 0.35 : 1,
                  },
                ]}
              >
                <Plus
                  size={16}
                  color={theme.colors.textPrimary}
                  strokeWidth={1.75}
                />
              </Pressable>
            </View>

            {/* Quick Preset Chips (2A, 3A, 5A, 7.5A, 9A) driven by theme.accent */}
            <View style={[styles.limitPresetRow, { flexDirection: rowDirection }]}>
              {[2.0, 3.0, 5.0, 7.5, 9.0].map((preset) => {
                const selected = Math.abs(draftLimitAmps - preset) < 0.05;
                const presetLabel = Number.isInteger(preset)
                  ? `${preset}A`
                  : `${preset.toFixed(1)}A`;
                return (
                  <Pressable
                    key={preset}
                    unstable_pressDelay={0}
                    onPress={() => handleSelectPresetLimit(preset)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: selected
                          ? theme.accent
                          : theme.colors.surfaceElevated,
                        borderColor: selected
                          ? theme.accent
                          : theme.colors.borderDefault,
                      },
                    ]}
                  >
                    <Typography
                      variant="mono"
                      color={selected ? theme.onAccent : theme.colors.textSecondary}
                      align="center"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      allowFontScaling={false}
                      style={styles.presetChipText}
                    >
                      {`\u2066${presetLabel}\u2069`}
                    </Typography>
                  </Pressable>
                );
              })}
            </View>

            {/* Single Debounced Save Limit Button driven by theme.accent */}
            <Button
              label={
                limitSavedSuccess && !hasUnsavedLimitChange
                  ? t('common:actions.savedLimitCheck')
                  : t('common:actions.saveLimit')
              }
              variant={hasUnsavedLimitChange ? 'primary' : 'secondary'}
              size="md"
              fullWidth
              icon={
                <Check
                  size={15}
                  color={
                    hasUnsavedLimitChange ? theme.onAccent : theme.colors.textPrimary
                  }
                  strokeWidth={2}
                />
              }
              onPress={handleSavePortLimit}
            />
          </Surface>

          {/* Channel Protection & Safety Policies */}
          <SectionHeader
            title={t('dashboard:outletDetails.safetySectionTitle')}
            subtitle={t('dashboard:outletDetails.safetySectionSub')}
          />

          <Surface variant="default" padding="md" radius="lg" style={styles.card}>
            <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
              <View style={styles.settingText}>
                <Typography variant="subheadline">
                  {t('dashboard:outletDetails.confirmBeforeOffTitle')}
                </Typography>
                <Typography variant="caption" tone="secondary">
                  {t('dashboard:outletDetails.confirmBeforeOffDesc')}
                </Typography>
              </View>
              <Switch
                value={outlet.settings.confirmBeforeOff}
                onValueChange={(val) =>
                  updateOutletSettings(outlet.id, { confirmBeforeOff: val })
                }
                accentColor={theme.accent}
                accessibilityLabel={t(
                  'dashboard:outletDetails.confirmBeforeOffTitle'
                )}
              />
            </View>

            <View
              style={[
                styles.divider,
                { backgroundColor: theme.colors.borderSubtle },
              ]}
            />

            <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
              <View style={styles.settingText}>
                <View
                  style={[styles.titleWithIcon, { flexDirection: rowDirection }]}
                >
                  <Shield
                    size={14}
                    color={theme.accent}
                    strokeWidth={1.75}
                  />
                  <Typography variant="subheadline">
                    {t('dashboard:outletDetails.protectMasterOffTitle')}
                  </Typography>
                </View>
                <Typography variant="caption" tone="secondary">
                  {t('dashboard:outletDetails.protectMasterOffDesc')}
                </Typography>
              </View>
              <Switch
                value={outlet.settings.protectedFromMasterOff}
                onValueChange={(val) =>
                  updateOutletSettings(outlet.id, { protectedFromMasterOff: val })
                }
                accentColor={theme.accent}
                accessibilityLabel={t(
                  'dashboard:outletDetails.protectMasterOffTitle'
                )}
              />
            </View>

            <View
              style={[
                styles.divider,
                { backgroundColor: theme.colors.borderSubtle },
              ]}
            />

            <View style={styles.restoreBlock}>
              <View style={[styles.restoreHeader, { flexDirection: rowDirection }]}>
                <RotateCcw
                  size={14}
                  color={theme.colors.textSecondary}
                  strokeWidth={1.75}
                />
                <Typography variant="subheadline">
                  {t('dashboard:outletDetails.restorePolicyTitle')}
                </Typography>
              </View>
              <Typography
                variant="caption"
                tone="secondary"
                style={styles.restoreDesc}
              >
                {t('dashboard:outletDetails.restorePolicyDesc')}
              </Typography>
              <SegmentedControl
                options={restoreOptions}
                value={outlet.settings.powerRestoreBehavior}
                onChange={(val) =>
                  updateOutletSettings(outlet.id, { powerRestoreBehavior: val })
                }
              />
            </View>
          </Surface>

          {/* Connection & Hardware Diagnostics (shown in Developer Mode) */}
          {developerMode ? (
            <>
              <SectionHeader
                title={t('dashboard:outletDetails.diagnosticsTitle')}
                subtitle={t('dashboard:outletDetails.diagnosticsSub')}
              />

              <Surface
                variant="recessed"
                padding="md"
                radius="lg"
                style={styles.card}
              >
                <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
                  <Typography variant="caption" tone="secondary">
                    {t('dashboard:outletDetails.hwChannelIndex')}
                  </Typography>
                  <Typography variant="mono">
                    {t('common:channel.relayIndex', {
                      number: outlet.channelNumber,
                    })}
                  </Typography>
                </View>
                <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
                  <Typography variant="caption" tone="secondary">
                    {t('dashboard:outletDetails.parentSerial')}
                  </Typography>
                  <Typography variant="mono">
                    {deviceSerialNumber}
                  </Typography>
                </View>
                <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
                  <Typography variant="caption" tone="secondary">
                    {t('dashboard:outletDetails.transportLink')}
                  </Typography>
                  <View style={[styles.inlineIcon, { flexDirection: rowDirection }]}>
                    <Wifi size={12} color={theme.accent} />
                    <Typography variant="mono" color={theme.accent}>
                      {deviceTransportMode}
                    </Typography>
                  </View>
                </View>
              </Surface>
            </>
          ) : null}
        </>
      ) : null}

      {confirmOffOpen ? (
        <ConfirmDialog
          visible
          title={t('dashboard:confirmDialogs.outletOffTitle', {
            name: displayName,
          })}
          message={t('dashboard:outletDetails.confirmOffSimple', {
            channel: formatChannelCode(outlet.channelNumber),
          })}
          confirmLabel={t('common:actions.turnOff')}
          destructive
          onCancel={() => setConfirmOffOpen(false)}
          onConfirm={() => {
            setConfirmOffOpen(false);
            void executeToggleOutlet(outlet.id, false);
          }}
        />
      ) : null}

      {editorOpen ? (
        <OutletEditorSheet
          outlet={outlet}
          visible
          onClose={() => setEditorOpen(false)}
        />
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  navBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  banner: {
    marginBottom: 14,
  },
  tripRecoveryCard: {
    borderWidth: 1,
    gap: 10,
    marginBottom: 16,
  },
  tripHeaderRow: {
    alignItems: 'center',
    gap: 8,
  },
  heroCard: {
    marginBottom: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  heroTopRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  badgeRow: {
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    flex: 1,
  },
  heroTitleBlock: {
    width: '100%',
    gap: 3,
    marginBottom: 6,
  },
  heroTitle: {
    width: '100%',
  },
  showcaseStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 16,
  },
  hero3DContainer: {
    width: 140,
    height: 140,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  svgArcOverlay: {
    position: 'absolute',
    width: 140,
    height: 140,
    top: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBacklight: {
    position: 'absolute',
    width: 164,
    height: 164,
    top: -12,
    left: -12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmedHero3D: {
    opacity: 0.45,
  },
  heroPowerPill: {
    minWidth: 176,
    minHeight: 48,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  heroPowerPillContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  heroPowerPillLabel: {
    textAlign: 'center',
    includeFontPadding: false,
  },
  metricsTriadRow: {
    width: '100%',
    alignItems: 'stretch',
    gap: 8,
    marginTop: 6,
  },
  metricBox: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 4,
  },
  ltrMetricValue: {
    width: '100%',
    fontSize: 14,
    lineHeight: 20,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  loadBarBlock: {
    width: '100%',
    marginTop: 12,
    gap: 6,
  },
  portLoadBarTrack: {
    width: '100%',
    height: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  portLoadBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  loadBarCaptionRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tabularSmall: {
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  limitCaptionText: {
    fontVariant: ['tabular-nums'],
  },
  card: {
    marginBottom: 20,
    gap: 14,
  },
  limitTopHeader: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  limitTitleWithIcon: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
  },
  limitValuePill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
  },
  tabularLimitHero: {
    fontSize: 15,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  stepperSliderRow: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  stepperBtn: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sliderTrackCol: {
    flex: 1,
    gap: 5,
  },
  sliderVisualTrack: {
    width: '100%',
    height: 6,
    borderRadius: 999,
    overflow: 'hidden',
  },
  sliderVisualFill: {
    height: '100%',
    borderRadius: 999,
  },
  sliderBoundsRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  limitPresetRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  presetChip: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: {
    width: '100%',
    fontSize: 12,
    textAlign: 'center',
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  settingRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  settingText: {
    flex: 1,
    gap: 3,
  },
  titleWithIcon: {
    alignItems: 'center',
    gap: 6,
  },
  divider: {
    height: 1,
    width: '100%',
  },
  restoreBlock: {
    gap: 8,
  },
  restoreHeader: {
    alignItems: 'center',
    gap: 8,
  },
  restoreDesc: {
    marginBottom: 2,
  },
  diagRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  inlineIcon: {
    alignItems: 'center',
    gap: 6,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
});
