import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Flame,
  Gauge,
  Link2,
  Sliders,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { DeviceRenameSheet } from '../../components/device/DeviceRenameSheet';
import { Esp32PairingModal } from '../../components/device/Esp32PairingModal';
import { MasterPowerControl } from '../../components/device/MasterPowerControl';
import { OutletEditorSheet } from '../../components/device/OutletEditorSheet';
import { OutletModule } from '../../components/device/OutletModule';
import { SimulationSheet } from '../../components/device/SimulationSheet';
import { StripStatusHeader } from '../../components/device/StripStatusHeader';
import { QuickScenesModal } from '../../components/QuickScenesModal';
import { Badge } from '../../components/ui/Badge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Typography } from '../../components/ui/Typography';
import { canExposePairingSimulation } from '../../constants/developerMode';
import { resolveDashboardTelemetryDisplay } from '../../features/dashboard/selectors';
import { useDeviceController } from '../../hooks/useDeviceController';
import { useHaptics } from '../../hooks/useHaptics';
import { useLiveTelemetryRefresh } from '../../hooks/useLiveTelemetryRefresh';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import {
  computeStripTotals,
  MAX_TOTAL_STRIP_AMPS,
  resolveTotalStripLoadStatus,
} from '../../services/dailyEnergyService';
import {
  formatOvercurrentTripWarning,
  formatTotalOverloadWarning,
  getThermalCutoutWarning,
  useDeviceStore,
} from '../../store/useDeviceStore';
import type { Outlet } from '../../types';
import {
  formatChannelCode,
  getOutletDisplayName,
  getOutletShortName,
} from '../../utils/format';
import { safeNavigate, safeTriggerAction } from '../../utils/safeNavigate';

export default function ControlDashboardScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const router = useRouter();
  const { t, language, isRTL, rowDirection, alignStart } = useTranslation();
  const controller = useDeviceController();
  const setOfflineMode = useDeviceStore((s) => s.setOfflineMode);
  const hasHydrated = useDeviceStore((s) => s.hasHydrated);

  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [simulationOpen, setSimulationOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [quickScenesOpen, setQuickScenesOpen] = useState(false);
  const [pairingModalOpen, setPairingModalOpen] = useState(false);
  const [quickLimitsOpen, setQuickLimitsOpen] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);
  const [pendingConfirmOutlet, setPendingConfirmOutlet] =
    useState<Outlet | null>(null);
  const [masterOffConfirmOpen, setMasterOffConfirmOpen] = useState(false);

  useLiveTelemetryRefresh();

  const {
    deviceInfo,
    outlets,
    visibleSocketCount,
    summary,
    connectivity,
    isHardwareOnline,
    masterCommandStatus,
    masterError,
    isSyncing,
    simulation,
    transportEnvironment,
    autoFallbackActive,
    isProbingHardware,
    connectionLifecycle,
    pairedDeviceId,
    connectionMode,
    telemetry,
    temperatureC,
    voltage,
    totalCurrentAmps,
    totalAmps,
    totalWatts,
    totalKwh,
    maxTotalAmps,
    totalOverload,
    ports,
    sensorsReady,
    sensorFault,
    thermalCut,
    thermalCooldownSec,
    safetyAlert,
    developerMode,
    needsOutletOffConfirmation,
    executeToggleOutlet,
    needsMasterOffConfirmation,
    executeMasterPower,
    executeSync,
    executeSetPortLimit,
    executeUnlockPort,
    executeUnlockAll,
    showNotice,
    clearMasterError,
    clearOutletError,
  } = controller;

  const isDemoMode = canExposePairingSimulation({
    developerMode,
    isDemoMode: controller.isDemoMode,
    transportEnvironment,
  });
  const isAlreadyPaired =
    connectionMode === 'electronova_cloud' ||
    Boolean(pairedDeviceId && pairedDeviceId.trim().length > 0);
  const isHwUnconfigured =
    !isDemoMode &&
    !isAlreadyPaired &&
    connectionLifecycle === 'unconfigured';

  const handleToggleOutletRequest = useCallback(
    (outlet: Outlet) => {
      if (needsOutletOffConfirmation(outlet)) {
        setPendingConfirmOutlet(outlet);
        return;
      }
      void executeToggleOutlet(outlet.id);
    },
    [needsOutletOffConfirmation, executeToggleOutlet]
  );

  const handleMasterToggleRequest = useCallback(
    (targetState: boolean) => {
      if (!targetState && needsMasterOffConfirmation()) {
        setMasterOffConfirmOpen(true);
        return;
      }
      void executeMasterPower(targetState, false);
    },
    [needsMasterOffConfirmation, executeMasterPower]
  );

  const handleSync = useCallback(() => {
    void executeSync();
  }, [executeSync]);

  const handlePullRefresh = useCallback(() => {
    setIsPullRefreshing(true);
    void executeSync().finally(() => {
      setIsPullRefreshing(false);
    });
  }, [executeSync]);

  const handleOfflineControlTap = useCallback(() => {
    void haptics.triggerError();
    showNotice(
      'warning',
      t('dashboard:header.offlineStripStopped'),
      t('dashboard:banners.disconnectedMsg')
    );
    void executeSync();
  }, [executeSync, haptics, showNotice, t]);

  const handleOpenRename = useCallback(() => {
    safeTriggerAction('modal:rename', () => setRenameOpen(true));
  }, []);

  const handleOpenQuickScenes = useCallback(() => {
    safeTriggerAction('modal:quickScenes', () => setQuickScenesOpen(true));
  }, []);

  const handleOpenCustomize = useCallback(() => {
    safeNavigate(router, '/(tabs)/customize');
  }, [router]);

  const handleOpenActivity = useCallback(() => {
    safeNavigate(router, '/(tabs)/activity');
  }, [router]);

  const handleOpenTotalCurrent = useCallback(() => {
    void haptics.triggerSelection();
    safeNavigate(router, '/total-current');
  }, [haptics, router]);

  const handleOpenPairing = useCallback(() => {
    safeTriggerAction('modal:pairing', () => {
      void haptics.triggerSelection();
      setPairingModalOpen(true);
    });
  }, [haptics]);

  const handleOpenQuickLimits = useCallback(() => {
    safeTriggerAction('modal:quickLimits', () => {
      void haptics.triggerSelection();
      setQuickLimitsOpen(true);
    });
  }, [haptics]);

  const handleOpenOutletDetails = useCallback(
    (item: Outlet) => {
      safeNavigate(router, `/outlet/${item.id}`);
    },
    [router]
  );

  const handleConfigureOutlet = useCallback((item: Outlet) => {
    setEditingOutlet(item);
  }, []);

  const handleUnlockPort = useCallback(
    (idx: 0 | 1 | 2 | 3) => {
      void executeUnlockPort(idx);
    },
    [executeUnlockPort]
  );

  const protectedActiveCount = summary.protectedActiveCount;
  const activeNonProtectedCount = summary.activeCount - protectedActiveCount;
  const onlyProtectedActive =
    activeNonProtectedCount === 0 && protectedActiveCount > 0;
  const ChevronIcon = isRTL ? ChevronLeft : ChevronRight;

  const isOnline = connectivity === 'online';
  const isConnected = isDemoMode ? isOnline : isOnline && isHardwareOnline;
  const isHardwareOfflineLocked = !isDemoMode && !isConnected;
  const rawTempC =
    temperatureC ?? telemetry.tempExt ?? telemetry.temp ?? telemetry.tempEsp;
  const displayVoltage = voltage ?? telemetry.voltage ?? 220;

  const trippedPorts = ports.filter((p) => p.tripped);
  const stripTotals = computeStripTotals(ports, {
    reportedTotalA:
      isConnected && sensorsReady && totalAmps > 0
        ? totalAmps
        : isConnected && sensorsReady && telemetry.totalA > 0
          ? telemetry.totalA
          : undefined,
    reportedTotalW:
      isConnected && sensorsReady && totalWatts > 0
        ? totalWatts
        : isConnected && sensorsReady && telemetry.totalW > 0
          ? telemetry.totalW
          : undefined,
    reportedTotalKwh:
      totalKwh > 0
        ? totalKwh
        : telemetry.totalKwh > 0
          ? telemetry.totalKwh
          : undefined,
    reportedMaxTotalA: maxTotalAmps || MAX_TOTAL_STRIP_AMPS,
    reportedTotalOverload: totalOverload || telemetry.totalOverload,
    lastTrip: telemetry.lastTrip,
    voltage: displayVoltage,
  });

  const telemetryDisplay = resolveDashboardTelemetryDisplay({
    isConnected,
    sensorsReady,
    temperatureC: rawTempC,
    totalCurrentAmps,
    totalAmps: stripTotals.totalA,
    maxTotalAmps: stripTotals.maxTotalA,
    voltage: displayVoltage,
    isDemoMode,
    activeOutletCount: summary.activeCount,
  });
  const displayTempC = telemetryDisplay.displayTempC;

  const isTotalOverloadLocked = totalOverload || stripTotals.totalOverload;
  const totalLoadStatus = resolveTotalStripLoadStatus(
    telemetryDisplay.displayTotalAmps,
    stripTotals.maxTotalA,
    isTotalOverloadLocked
  );
  const totalLoadBg =
    totalLoadStatus.tone === 'red'
      ? 'rgba(239, 68, 68, 0.16)'
      : totalLoadStatus.tone === 'amber'
        ? 'rgba(245, 158, 11, 0.16)'
        : 'rgba(16, 185, 129, 0.16)';

  const isThermalLocked =
    thermalCut ||
    thermalCooldownSec > 0 ||
    (!isDemoMode &&
      isConnected &&
      ((rawTempC !== null && rawTempC > 65.0) ||
        (safetyAlert === 'OVERHEAT' && (rawTempC === null || rawTempC > 65.0))));
  const isOutletToggleLocked =
    masterCommandStatus === 'pending' ||
    isThermalLocked ||
    isTotalOverloadLocked ||
    isHardwareOfflineLocked;

  const isTempCutout =
    isThermalLocked || (displayTempC !== null && displayTempC > 65.0);
  const isTempWarn =
    !isTempCutout && displayTempC !== null && displayTempC >= 58.0;
  const tempBadgeLabel = isTempCutout
    ? t('dashboard:liveTelemetry.tempCutoutBadge')
    : isTempWarn
      ? t('dashboard:liveTelemetry.tempWarnBadge')
      : t('dashboard:liveTelemetry.tempSafeBadge');
  const tempStatusColor = isTempCutout
    ? '#EF4444'
    : isTempWarn
      ? '#F59E0B'
      : '#10B981';
  const tempStatusBg = isTempCutout
    ? 'rgba(239, 68, 68, 0.16)'
    : isTempWarn
      ? 'rgba(245, 158, 11, 0.16)'
      : 'rgba(16, 185, 129, 0.16)';
  const tempProgressPct =
    displayTempC !== null
      ? Math.min(100, Math.max(0, (displayTempC / 65.0) * 100))
      : 0;

  const rawSsid = deviceInfo.networkName?.trim();
  const connectionSummaryText = isOnline
    ? rawSsid
      ? rawSsid
      : isDemoMode
        ? 'Studio-2.4G'
        : t('dashboard:trustCard.wifiCloudConnected')
    : t('dashboard:header.awaitingConnection');

  const protectionSummaryText = t('dashboard:header.protectedSocketsCount', {
    count: visibleSocketCount,
  });
  const visiblePorts = isDemoMode
    ? ports
    : ports.filter((port) =>
        outlets.some((o) => o.channelNumber === port.i + 1)
      );

  const showPairHardwareStrip =
    isDemoMode ||
    (!isOnline &&
      (isHwUnconfigured || (!isAlreadyPaired && isProbingHardware)));

  const showColdBootSkeleton = !hasHydrated && outlets.length === 0;

  return (
    <ScreenContainer
      refreshing={isPullRefreshing}
      onRefresh={handlePullRefresh}
    >
      {/* 1. De-Boxed Flagship Header & Distinct Status Pill Badge */}
      <StripStatusHeader
        deviceInfo={deviceInfo}
        connectivity={connectivity}
        isSyncing={isSyncing}
        temperatureC={displayTempC}
        voltage={displayVoltage}
        sensorsReady={sensorsReady}
        isThermalLocked={isThermalLocked}
        isHwUnconfigured={isHwUnconfigured}
        onSync={handleSync}
        onOpenRename={handleOpenRename}
        onOpenQuickScenes={handleOpenQuickScenes}
        onOpenCustomize={handleOpenCustomize}
      />

      {/* Theme-Reactive Obsidian Glass Pairing Banner + Solid CTA Pill */}
      {showPairHardwareStrip ? (
        <View
          style={[
            styles.pairHardwareBanner,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.accentMuted,
              borderColor: theme.accentBorder,
            },
          ]}
        >
          <View
            style={[
              styles.pairBannerAccentBar,
              { backgroundColor: theme.accent },
            ]}
          />

          <View style={[styles.pairBannerTextRow, { flexDirection: rowDirection }]}>
            <Cpu size={15} color={theme.accent} strokeWidth={1.9} />
            <Typography
              variant="caption"
              color={theme.colors.textPrimary}
              numberOfLines={1}
              style={styles.pairBannerLabel}
            >
              {isProbingHardware
                ? t('dashboard:transportStrip.probingHardware')
                : isHwUnconfigured
                  ? t('dashboard:banners.hwUnconfiguredTitle')
                  : autoFallbackActive
                    ? t('dashboard:transportStrip.autoDemoMode')
                    : t('dashboard:transportStrip.demoMode')}
            </Typography>
          </View>

          <Pressable
            onPress={handleOpenPairing}
            unstable_pressDelay={0}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard:transportStrip.iotSetup')}
            style={({ pressed }) => [
              styles.pairSolidCtaPill,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.accent,
                opacity: pressed ? 0.84 : 1,
              },
            ]}
          >
            <Link2 size={13} color={theme.onAccent} strokeWidth={2.2} />
            <Typography
              variant="caption"
              color={theme.onAccent}
              allowFontScaling={false}
              style={styles.pairSolidCtaText}
            >
              {t('dashboard:transportStrip.iotSetup')}
            </Typography>
          </Pressable>
        </View>
      ) : null}

      {/* Critical Protection / Error Status Banners */}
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
          style={styles.banner}
        />
      ) : isTotalOverloadLocked ? (
        <StatusBanner
          tone="error"
          title={t('dashboard:totalCurrent.overloadBannerTitle', {
            maxAmps: stripTotals.maxTotalA.toFixed(0),
          })}
          message={formatTotalOverloadWarning(stripTotals.maxTotalA, language)}
          actionLabel={t('dashboard:totalCurrent.unlockAllBtn')}
          onAction={() => {
            void executeUnlockAll();
          }}
          style={styles.banner}
        />
      ) : trippedPorts.length > 0 ? (
        <StatusBanner
          tone="error"
          title={t('dashboard:liveTelemetry.portTripBannerTitle', {
            number: trippedPorts[0].i + 1,
          })}
          message={formatOvercurrentTripWarning(trippedPorts[0].maxA, language)}
          actionLabel={t('common:actions.unlockPort')}
          onAction={() => {
            void executeUnlockPort(trippedPorts[0].i);
          }}
          style={styles.banner}
        />
      ) : null}

      {!isDemoMode &&
      !isHwUnconfigured &&
      (!isOnline || !isHardwareOnline) &&
      (connectionLifecycle === 'error' ||
        connectionLifecycle === 'disconnected' ||
        connectionLifecycle === 'reconnecting' ||
        !isHardwareOnline) ? (
        <View
          style={[
            styles.compactOfflineBar,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.isDark
                ? 'rgba(239, 68, 68, 0.11)'
                : 'rgba(239, 68, 68, 0.08)',
              borderColor: 'rgba(239, 68, 68, 0.28)',
            },
          ]}
        >
          <View
            style={[
              styles.compactOfflineLabelRow,
              { flexDirection: rowDirection },
            ]}
          >
            <WifiOff size={15} color="#EF4444" strokeWidth={2} />
            <Typography
              variant="caption"
              color={theme.isDark ? '#FCA5A5' : '#B91C1C'}
              numberOfLines={1}
              style={styles.compactOfflineText}
            >
              {connectionLifecycle === 'reconnecting'
                ? t('dashboard:banners.reconnectingTitle')
                : t('dashboard:banners.disconnectedTitle')}
            </Typography>
          </View>

          <Pressable
            onPress={() => {
              void controller.executeSync();
            }}
            unstable_pressDelay={0}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard:banners.retryConnection')}
            style={({ pressed }) => [
              styles.compactOfflineRetryBtn,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(239, 68, 68, 0.22)'
                  : 'rgba(239, 68, 68, 0.14)',
                borderColor: 'rgba(239, 68, 68, 0.36)',
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Typography
              variant="caption"
              color={theme.isDark ? '#FECACA' : '#B91C1C'}
              allowFontScaling={false}
              style={styles.compactOfflineRetryText}
            >
              {t('dashboard:banners.retryShort')}
            </Typography>
          </Pressable>
        </View>
      ) : null}

      {isDemoMode && connectivity === 'offline' ? (
        <StatusBanner
          tone="offline"
          title={t('dashboard:banners.simOfflineTitle')}
          message={t('dashboard:banners.simOfflineMsg')}
          actionLabel={t('common:actions.goOnline')}
          onAction={() => setOfflineMode(false)}
          style={styles.banner}
        />
      ) : null}

      {isDemoMode &&
      connectivity !== 'offline' &&
      (simulation.failNextCommand || simulation.alwaysFailCommands) ? (
        <StatusBanner
          tone="warning"
          title={t('dashboard:banners.simFailureArmedTitle')}
          message={
            simulation.alwaysFailCommands
              ? t('dashboard:banners.simFailureAlwaysMsg')
              : t('dashboard:banners.simFailureNextMsg')
          }
          actionLabel={t('dashboard:banners.simOptions')}
          onAction={() => setSimulationOpen(true)}
          style={styles.banner}
        />
      ) : null}

      {/* Compact Live Total Strip Current Entry Card -> /total-current */}
      <Pressable
        onPress={handleOpenTotalCurrent}
        unstable_pressDelay={0}
        accessibilityRole="button"
        accessibilityLabel={t('dashboard:totalCurrent.homeCardTitle')}
        style={({ pressed }) => [
          styles.totalCurrentEntryWrap,
          { opacity: pressed ? 0.84 : 1 },
        ]}
      >
        <Surface
          variant="default"
          padding="sm"
          radius="lg"
          style={[
            styles.totalCurrentCard,
            {
              backgroundColor: theme.colors.surface,
              borderColor: isTotalOverloadLocked
                ? 'rgba(239, 68, 68, 0.5)'
                : theme.colors.borderDefault,
            },
          ]}
        >
          <View style={[styles.totalCurrentTopRow, { flexDirection: rowDirection }]}>
            <View style={[styles.totalCurrentTitleGroup, { flexDirection: rowDirection }]}>
              <View style={[styles.thermalIconCircle, { backgroundColor: totalLoadBg }]}>
                <Gauge size={15} color={totalLoadStatus.color} strokeWidth={1.85} />
              </View>
              <View style={[styles.thermalTitleCol, { alignItems: alignStart }]}>
                <Typography variant="subheadline" numberOfLines={1} style={styles.fullWidth}>
                  {t('dashboard:totalCurrent.homeCardTitle')}
                </Typography>
                <Typography
                  variant="caption"
                  color={isTotalOverloadLocked ? '#EF4444' : theme.colors.textSecondary}
                  numberOfLines={1}
                >
                  {isTotalOverloadLocked
                    ? t('dashboard:totalCurrent.homeCardTrippedSub')
                    : t('dashboard:totalCurrent.homeCardSub')}
                </Typography>
              </View>
            </View>

            <View style={[styles.thermalReadoutGroup, { flexDirection: rowDirection }]}>
              <Typography
                variant="mono"
                color={
                  isTotalOverloadLocked
                    ? theme.colors.statusError
                    : theme.colors.textPrimary
                }
                allowFontScaling={false}
                style={styles.tabularTempText}
              >
                {telemetryDisplay.totalCurrentBidiText}
              </Typography>
              <ChevronIcon size={16} color={theme.colors.textTertiary} />
            </View>
          </View>

          <View
            style={[
              styles.thermalProgressTrack,
              {
                backgroundColor: theme.isDark
                  ? 'rgba(255, 255, 255, 0.07)'
                  : theme.colors.surfaceRecessed,
              },
            ]}
          >
            {telemetryDisplay.canShowLiveTelemetry &&
            totalLoadStatus.percentage > 0 ? (
              <View
                style={[
                  styles.thermalProgressFill,
                  {
                    width: `${totalLoadStatus.percentage}%`,
                    backgroundColor: totalLoadStatus.color,
                  },
                ]}
              />
            ) : null}
          </View>
        </Surface>
      </Pressable>

      {/* 2. Realistic 2x2 Tactile Socket Grid with 3D Appliance Showcases */}
      {showColdBootSkeleton ? (
        <View style={styles.skeletonWrap}>
          <SkeletonCard />
        </View>
      ) : null}

      <View
        style={[
          styles.socketGrid2x2,
          { flexDirection: isRTL ? 'row-reverse' : 'row' },
        ]}
      >
        {outlets.map((outlet) => {
          const portIdx = ((outlet.channelNumber - 1) & 3) as 0 | 1 | 2 | 3;
          return (
            <OutletModule
              key={outlet.id}
              outlet={outlet}
              connectivity={isConnected ? connectivity : 'offline'}
              locked={isOutletToggleLocked}
              portTelemetry={ports[portIdx]}
              sensorsReady={sensorsReady}
              sensorFault={sensorFault}
              voltage={displayVoltage}
              onToggle={handleToggleOutletRequest}
              onOpenDetails={handleOpenOutletDetails}
              onConfigure={handleConfigureOutlet}
              onDismissError={clearOutletError}
              onUnlockPort={handleUnlockPort}
              onOfflineTap={handleOfflineControlTap}
            />
          );
        })}
      </View>

      {/* Master Power Control Bar positioned directly below the 2x2 outlet grid and above Thermal Safety */}
      <MasterPowerControl
        summary={summary}
        connectivity={isConnected ? connectivity : 'offline'}
        status={masterCommandStatus}
        error={masterError}
        disabled={
          isThermalLocked || isTotalOverloadLocked || isHardwareOfflineLocked
        }
        onPressToggle={handleMasterToggleRequest}
        onOfflineTap={handleOfflineControlTap}
        onDismissError={clearMasterError}
      />

      {/* 3. ONE Refined Thermal & Safety Card + Two-Row Balanced Footer */}
      <Surface
        variant="default"
        padding="md"
        radius="lg"
        style={[
          styles.thermalSafetyCard,
          {
            backgroundColor: theme.colors.surface,
            borderColor: isTempCutout
              ? 'rgba(239, 68, 68, 0.45)'
              : theme.colors.borderDefault,
          },
        ]}
      >
        <View
          style={[
            styles.thermalTopRow,
            { flexDirection: isRTL ? 'row-reverse' : 'row' },
          ]}
        >
          <View
            style={[
              styles.thermalTitleGroup,
              { flexDirection: isRTL ? 'row-reverse' : 'row' },
            ]}
          >
            <View
              style={[
                styles.thermalIconCircle,
                { backgroundColor: tempStatusBg },
              ]}
            >
              <Flame size={14} color={tempStatusColor} strokeWidth={1.75} />
            </View>
            <View style={[styles.thermalTitleCol, { alignItems: alignStart }]}>
              <Typography variant="subheadline" style={styles.fullWidth}>
                {t('dashboard:liveTelemetry.tempTitle')}
              </Typography>
              <Typography variant="caption" tone="secondary">
                {t('dashboard:liveTelemetry.thermalCardAutoCutSub')}
              </Typography>
            </View>
          </View>

          <View
            style={[
              styles.thermalReadoutGroup,
              { flexDirection: isRTL ? 'row-reverse' : 'row' },
            ]}
          >
            <Typography
              variant="monoLarge"
              color={
                isTempCutout
                  ? theme.colors.statusError
                  : theme.colors.textPrimary
              }
              style={styles.tabularTempText}
            >
              {telemetryDisplay.temperatureBidiText}
            </Typography>
            <View
              style={[
                styles.tempSafeBadge,
                {
                  backgroundColor: tempStatusBg,
                  borderColor: isTempCutout
                    ? 'rgba(239, 68, 68, 0.35)'
                    : isTempWarn
                      ? 'rgba(245, 158, 11, 0.35)'
                      : 'rgba(16, 185, 129, 0.35)',
                },
              ]}
            >
              <Typography
                variant="caption"
                color={tempStatusColor}
                allowFontScaling={false}
                align="center"
                style={styles.tempSafeBadgeText}
              >
                {thermalCooldownSec > 0
                  ? t('dashboard:liveTelemetry.thermalCooldownShort', {
                      sec: thermalCooldownSec,
                    })
                  : tempBadgeLabel}
              </Typography>
            </View>
          </View>
        </View>

        {/* Horizontal Progress Bar toward 65°C */}
        <View
          style={[
            styles.thermalProgressTrack,
            {
              backgroundColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.07)'
                : theme.colors.surfaceRecessed,
            },
          ]}
        >
          {tempProgressPct > 0 ? (
            <View
              style={[
                styles.thermalProgressFill,
                {
                  width: `${tempProgressPct}%`,
                  backgroundColor: tempStatusColor,
                },
              ]}
            />
          ) : null}
        </View>

        {/* Two-Row Balanced Thermal Card Footer */}
        <View
          style={[
            styles.thermalFooterStack,
            { borderTopColor: theme.colors.borderSubtle },
          ]}
        >
          <View
            style={[
              styles.utilityMetaGroup,
              { flexDirection: isRTL ? 'row-reverse' : 'row' },
            ]}
          >
            {isOnline ? (
              <Wifi
                size={14}
                color={theme.colors.statusOnline}
                strokeWidth={1.8}
              />
            ) : (
              <WifiOff
                size={14}
                color={theme.colors.statusError}
                strokeWidth={1.8}
              />
            )}
            <Typography
              variant="caption"
              color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
              numberOfLines={1}
              style={styles.utilityMetaText}
            >
              {`${connectionSummaryText} · ${protectionSummaryText}`}
            </Typography>
          </View>

          <View
            style={[
              styles.utilityBtnsRow,
              { flexDirection: isRTL ? 'row-reverse' : 'row' },
            ]}
          >
            <Pressable
              onPress={handleOpenQuickLimits}
              unstable_pressDelay={0}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('dashboard:header.ampLimitsA11y')}
              style={({ pressed }) => [
                styles.utilityEqualBtn,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.borderDefault,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Sliders
                size={14}
                color={theme.accent}
                strokeWidth={1.85}
              />
              <Typography
                variant="small"
                color={theme.colors.textPrimary}
                allowFontScaling={false}
                style={styles.utilityEqualBtnLabel}
              >
                {t('dashboard:header.ampLimitsBtn')}
              </Typography>
            </Pressable>

            <Pressable
              onPress={handleOpenActivity}
              unstable_pressDelay={0}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={t('dashboard:trustCard.viewAllActivity')}
              style={({ pressed }) => [
                styles.utilityEqualBtn,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.borderDefault,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <Activity
                size={14}
                color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
                strokeWidth={1.85}
              />
              <Typography
                variant="small"
                color={theme.isDark ? '#E2E8F0' : theme.colors.textPrimary}
                allowFontScaling={false}
                style={styles.utilityEqualBtnLabel}
              >
                {t('dashboard:header.logBtn')}
              </Typography>
              <ChevronIcon size={14} color={theme.colors.textTertiary} />
            </Pressable>
          </View>
        </View>
      </Surface>

      {/* Quick Per-Port Limit Tuning Bottom Sheet (lazily mounted) */}
      {quickLimitsOpen ? (
        <BottomSheet
          visible={quickLimitsOpen}
          onClose={() => setQuickLimitsOpen(false)}
          title={t('dashboard:liveTelemetry.quickLimitsSheetTitle', {
            count: visibleSocketCount,
          })}
          subtitle={t('dashboard:liveTelemetry.quickLimitsSheetSub')}
        >
          <View style={styles.quickLimitsStack}>
            {visiblePorts.map((port) => {
              const matchingOutlet = outlets.find(
                (o) => o.channelNumber === port.i + 1
              );
              const shortLabel = matchingOutlet
                ? getOutletShortName(matchingOutlet)
                : formatChannelCode(port.i + 1);
              return (
                <Surface
                  key={port.i}
                  variant="recessed"
                  padding="sm"
                  radius="md"
                  style={styles.quickLimitCard}
                >
                  <View
                    style={[
                      styles.quickLimitHeader,
                      { flexDirection: rowDirection },
                    ]}
                  >
                    <View
                      style={[
                        styles.quickLimitNameRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Typography variant="mono" color={theme.accent}>
                        {formatChannelCode(port.i + 1)}
                      </Typography>
                      <Typography
                        variant="subheadline"
                        numberOfLines={1}
                        style={styles.flex1}
                      >
                        {shortLabel}
                      </Typography>
                    </View>
                    <Badge
                      label={`\u2066${port.maxA.toFixed(1)} A\u2069`}
                      tone="accent"
                    />
                  </View>

                  <View
                    style={[
                      styles.quickPresetsRow,
                      { flexDirection: rowDirection },
                    ]}
                  >
                    {[2.0, 3.0, 5.0, 7.5, 9.0].map((preset) => {
                      const isSelected = Math.abs(port.maxA - preset) < 0.08;
                      return (
                        <Pressable
                          key={preset}
                          unstable_pressDelay={0}
                          onPress={() => {
                            void haptics.triggerSelection();
                            void executeSetPortLimit(port.i, preset);
                          }}
                          style={[
                            styles.quickPresetChip,
                            {
                              backgroundColor: isSelected
                                ? theme.accent
                                : theme.colors.surfaceElevated,
                              borderColor: isSelected
                                ? theme.accent
                                : theme.colors.borderDefault,
                            },
                          ]}
                        >
                          <Typography
                            variant="mono"
                            color={
                              isSelected
                                ? theme.onAccent
                                : theme.colors.textSecondary
                            }
                            allowFontScaling={false}
                            style={styles.tabularChipText}
                          >
                            {`\u2066${preset}A\u2069`}
                          </Typography>
                        </Pressable>
                      );
                    })}
                  </View>
                </Surface>
              );
            })}
          </View>
        </BottomSheet>
      ) : null}

      {/* Individual Outlet OFF Confirmation Dialog */}
      {pendingConfirmOutlet !== null ? (
        <ConfirmDialog
          visible
          title={t('dashboard:confirmDialogs.outletOffTitle', {
            name: getOutletDisplayName(pendingConfirmOutlet),
          })}
          message={t('dashboard:confirmDialogs.outletOffMessage', {
            channel: formatChannelCode(pendingConfirmOutlet.channelNumber),
            protectedClause: pendingConfirmOutlet.settings
              .protectedFromMasterOff
              ? t('dashboard:confirmDialogs.protectedClause')
              : '',
          })}
          confirmLabel={t('common:actions.cutPower')}
          destructive
          onCancel={() => setPendingConfirmOutlet(null)}
          onConfirm={() => {
            const target = pendingConfirmOutlet;
            setPendingConfirmOutlet(null);
            if (target) {
              void executeToggleOutlet(target.id, false);
            }
          }}
        />
      ) : null}

      {/* Master OFF Confirmation Dialog */}
      {masterOffConfirmOpen ? (
        <ConfirmDialog
          visible
          title={
            onlyProtectedActive
              ? t('dashboard:confirmDialogs.masterOnlyProtectedTitle')
              : t('dashboard:confirmDialogs.masterOffTitle')
          }
          message={
            onlyProtectedActive
              ? t('dashboard:confirmDialogs.masterOnlyProtectedMsg')
              : protectedActiveCount > 0
                ? t('dashboard:confirmDialogs.masterOffWithProtected', {
                    unprotectedCount: activeNonProtectedCount,
                    protectedCount: protectedActiveCount,
                  })
                : t('dashboard:confirmDialogs.masterOffAll', {
                    activeCount: summary.activeCount,
                  })
          }
          confirmLabel={
            onlyProtectedActive
              ? t('dashboard:confirmDialogs.turnOnUnprotected')
              : protectedActiveCount > 0
                ? t('dashboard:confirmDialogs.turnOffUnprotected')
                : t('dashboard:confirmDialogs.powerDownAll')
          }
          secondaryActionLabel={
            protectedActiveCount > 0
              ? t('dashboard:confirmDialogs.forceAllOff')
              : undefined
          }
          onSecondaryAction={
            protectedActiveCount > 0
              ? () => {
                  setMasterOffConfirmOpen(false);
                  void executeMasterPower(false, true);
                }
              : undefined
          }
          destructive={!onlyProtectedActive}
          onCancel={() => setMasterOffConfirmOpen(false)}
          onConfirm={() => {
            setMasterOffConfirmOpen(false);
            void executeMasterPower(onlyProtectedActive, false);
          }}
        />
      ) : null}

      {editingOutlet !== null ? (
        <OutletEditorSheet
          outlet={editingOutlet}
          visible
          onClose={() => setEditingOutlet(null)}
        />
      ) : null}

      {renameOpen ? (
        <DeviceRenameSheet
          visible
          onClose={() => setRenameOpen(false)}
        />
      ) : null}

      {developerMode && simulationOpen ? (
        <SimulationSheet
          visible
          onClose={() => setSimulationOpen(false)}
        />
      ) : null}

      {quickScenesOpen ? (
        <QuickScenesModal
          visible
          onClose={() => setQuickScenesOpen(false)}
        />
      ) : null}

      {pairingModalOpen ? (
        <Esp32PairingModal
          visible
          onClose={() => setPairingModalOpen(false)}
        />
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  compactOfflineBar: {
    width: '100%',
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  compactOfflineLabelRow: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
  },
  compactOfflineText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12.5,
    lineHeight: 18,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  compactOfflineRetryBtn: {
    flexShrink: 0,
    minHeight: 28,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactOfflineRetryText: {
    fontSize: 12,
    lineHeight: 16,
    ...(Platform.OS === 'web'
      ? { fontWeight: '700' as const }
      : { fontFamily: 'IBMPlexSansArabic_700Bold' }),
  },
  pairHardwareBanner: {
    width: '100%',
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 11,
    overflow: 'hidden',
  },
  pairBannerAccentBar: {
    width: 3.5,
    height: 24,
    borderRadius: 2,
    flexShrink: 0,
  },
  pairBannerTextRow: {
    alignItems: 'center',
    gap: 7,
    flex: 1,
    minWidth: 0,
  },
  pairBannerLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 12.5,
    lineHeight: 18,
    ...(Platform.OS === 'web'
      ? { fontWeight: '500' as const }
      : { fontFamily: 'IBMPlexSansArabic_500Medium' }),
  },
  pairSolidCtaPill: {
    flexShrink: 0,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  pairSolidCtaText: {
    fontSize: 12,
    lineHeight: 16,
    ...(Platform.OS === 'web'
      ? { fontWeight: '700' as const }
      : { fontFamily: 'IBMPlexSansArabic_700Bold' }),
  },
  banner: {
    marginBottom: 10,
  },
  skeletonWrap: {
    marginBottom: 10,
  },
  socketGrid2x2: {
    width: '100%',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  totalCurrentEntryWrap: {
    width: '100%',
    marginBottom: 12,
  },
  totalCurrentCard: {
    borderWidth: 1,
    gap: 8,
  },
  totalCurrentTopRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  totalCurrentTitleGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 10,
  },
  thermalSafetyCard: {
    borderWidth: 1,
    gap: 10,
    marginBottom: 8,
  },
  thermalTopRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  thermalTitleGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 10,
  },
  thermalIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  thermalTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  thermalReadoutGroup: {
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  tabularTempText: {
    fontSize: 15.5,
    lineHeight: 21,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  tempSafeBadge: {
    flexShrink: 0,
    minWidth: 58,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempSafeBadgeText: {
    flexShrink: 0,
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 2,
    includeFontPadding: false,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  thermalProgressTrack: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
  },
  thermalProgressFill: {
    height: '100%',
    borderRadius: 999,
  },
  thermalFooterStack: {
    width: '100%',
    paddingTop: 11,
    borderTopWidth: 1,
    gap: 10,
  },
  utilityMetaGroup: {
    width: '100%',
    alignItems: 'center',
    gap: 7,
  },
  utilityMetaText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12.5,
    lineHeight: 18,
  },
  utilityBtnsRow: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
  },
  utilityEqualBtn: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  utilityEqualBtnLabel: {
    fontSize: 13,
    lineHeight: 18,
    ...(Platform.OS === 'web'
      ? { fontWeight: '700' as const }
      : { fontFamily: 'IBMPlexSansArabic_700Bold' }),
  },
  quickLimitsStack: {
    gap: 10,
    paddingBottom: 12,
  },
  quickLimitCard: {
    gap: 10,
  },
  quickLimitHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quickLimitNameRow: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
  },
  quickPresetsRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  quickPresetChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabularChipText: {
    fontSize: 11.5,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fullWidth: {
    width: '100%',
  },
});
