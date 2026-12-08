import {
  Edit3,
  RefreshCw,
  Sliders,
  Sparkles,
} from 'lucide-react-native';
import React, { memo, useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { canExposePairingSimulation } from '../../constants/developerMode';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { ConnectivityState, DeviceInfo, Outlet } from '../../types';
import { localizeDefaultLabel } from '../../utils/format';
import { BreathingDot } from '../ui/BreathingDot';
import { ElectronovaLogo } from '../ui/ElectronovaLogo';
import { Typography } from '../ui/Typography';

export interface StripStatusHeaderProps {
  deviceInfo: DeviceInfo;
  outlets?: Outlet[];
  connectivity: ConnectivityState;
  lastSyncedAt?: string;
  isSyncing: boolean;
  temperatureC?: number | null;
  voltage?: number | null;
  sensorsReady?: boolean;
  isThermalLocked?: boolean;
  isHwUnconfigured?: boolean;
  onSync: () => void;
  onToggleOutlet?: (outlet: Outlet) => void;
  onOpenRename?: () => void;
  onOpenQuickScenes?: () => void;
  onOpenCustomize?: () => void;
  onOpenPairing?: () => void;
}

/**
 * Airy, De-Boxed Flagship Header with Distinct Mode / Connection Pill Badge:
 * - Clean Top Bar: ELECTRONOVA lockup on right; borderless lightweight icon actions on left.
 * - Strip Title Row: Crisp device name + subtle inline rename icon.
 * - Live Telemetry Metadata Line: Distinct tinted rounded pill badge for
 *   (Demo / Connected / Disconnected) + inline 42.1°C · 220V · room/sensor status.
 */
export const StripStatusHeader = memo(function StripStatusHeader({
  deviceInfo,
  connectivity,
  isSyncing,
  temperatureC = null,
  voltage = 220,
  sensorsReady = true,
  isThermalLocked = false,
  onSync,
  onOpenRename,
  onOpenQuickScenes,
  onOpenCustomize,
}: StripStatusHeaderProps) {
  const theme = useTheme();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);

  useEffect(() => {
    if (isSyncing && !reduceMotion) {
      spin.value = 0;
      spin.value = withRepeat(
        withTiming(360, { duration: 900, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      spin.value = 0;
    }
  }, [isSyncing, reduceMotion, spin]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const isDemoModeState = useDeviceStore((s) => s.isDemoMode);
  const connectionLifecycle = useDeviceStore((s) => s.connectionLifecycle);
  const mqttConnected = useDeviceStore((s) => s.mqttConnected);
  const espOnline = useDeviceStore((s) => s.espOnline);
  const isHardwareOnline = useDeviceStore((s) => s.isHardwareOnline);
  const hardwareOfflineReason = useDeviceStore((s) => s.hardwareOfflineReason);
  const hasLiveHardwareTruth = useDeviceStore((s) => s.hasLiveHardwareTruth);
  const telemetryUpdatedAt = useDeviceStore((s) => s.telemetry.updatedAt);
  const developerMode = usePreferencesStore((s) => s.developerMode);

  const isDemoMode = canExposePairingSimulation({
    developerMode,
    isDemoMode: isDemoModeState,
    transportEnvironment,
  });
  const isOnline = connectivity === 'online';
  const hasActiveLiveStream =
    !isDemoMode &&
    isHardwareOnline &&
    connectivity !== 'offline' &&
    mqttConnected &&
    hardwareOfflineReason === null &&
    (espOnline || hasLiveHardwareTruth || telemetryUpdatedAt !== null);
  const isHardwareConnected =
    !isDemoMode &&
    isHardwareOnline &&
    (hasActiveLiveStream ||
      (connectionLifecycle === 'connected' && isOnline));
  const isConnected = (isDemoMode && isOnline) || isHardwareConnected;
  const canShowLiveTemp = isConnected && sensorsReady && temperatureC !== null;
  const displayVoltage =
    typeof voltage === 'number' && Number.isFinite(voltage) && voltage > 0
      ? voltage
      : 220;
  const isConnecting =
    !isDemoMode &&
    !isHardwareConnected &&
    (connectionLifecycle === 'connecting' ||
      connectionLifecycle === 'reconnecting' ||
      (connectionLifecycle === 'connected' && connectivity === 'syncing'));

  // Strictly independent semantic status pill palette (Amber for Demo/Connecting, Emerald for Online, Rose for Offline)
  const statusPillStyle =
    isDemoMode && isOnline
      ? {
          bg: 'rgba(245, 158, 11, 0.15)',
          border: 'rgba(245, 158, 11, 0.38)',
          dot: '#F59E0B',
          text: theme.isDark ? '#FBBF24' : '#B46900',
          label: t('common:status.demo'),
        }
      : isHardwareConnected
        ? {
            bg: 'rgba(16, 185, 129, 0.15)',
            border: 'rgba(16, 185, 129, 0.38)',
            dot: '#10B981',
            text: theme.isDark ? '#34D399' : '#0B7A4B',
            label: t('dashboard:header.connectedShort'),
          }
        : isConnecting
          ? {
              bg: 'rgba(245, 158, 11, 0.15)',
              border: 'rgba(245, 158, 11, 0.38)',
              dot: '#F59E0B',
              text: theme.isDark ? '#FBBF24' : '#B46900',
              label: t('dashboard:header.connectingShort'),
            }
          : {
              bg: 'rgba(239, 68, 68, 0.15)',
              border: 'rgba(239, 68, 68, 0.38)',
              dot: '#EF4444',
              text: theme.isDark ? '#F87171' : '#C82834',
              label: t('dashboard:header.disconnectedShort'),
            };

  const roomLabel = localizeDefaultLabel(deviceInfo.room);
  const stripName = localizeDefaultLabel(deviceInfo.name);

  return (
    <View style={styles.headerWrapper}>
      {/* Row 1: Clean Top Bar — ELECTRONOVA Brand on Right, Borderless Lightweight Icon Actions on Left */}
      <View style={[styles.topActionRow, { flexDirection: rowDirection }]}>
        <ElectronovaLogo
          variant="badge"
          size="md"
          showTagline={false}
          style={[
            styles.brandLockup,
            { flexDirection: isRTL ? 'row-reverse' : 'row' },
          ]}
        />

        <View style={[styles.iconActionsGroup, { flexDirection: rowDirection }]}>
          {onOpenQuickScenes ? (
            <Pressable
              onPress={onOpenQuickScenes}
              unstable_pressDelay={0}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('dashboard:quickScenes.title')}
              style={({ pressed }) => [
                styles.borderlessActionBtn,
                {
                  flexDirection: rowDirection,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Sparkles
                size={15}
                color={theme.accent}
                strokeWidth={1.8}
              />
              <Typography
                variant="caption"
                color={theme.colors.textSecondary}
                allowFontScaling={false}
                style={styles.borderlessActionLabel}
              >
                {t('dashboard:quickScenes.headerBtn')}
              </Typography>
            </Pressable>
          ) : null}

          {onOpenCustomize ? (
            <Pressable
              onPress={onOpenCustomize}
              unstable_pressDelay={0}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={t('dashboard:channels.layoutBtn')}
              style={({ pressed }) => [
                styles.borderlessActionBtn,
                {
                  flexDirection: rowDirection,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Sliders
                size={15}
                color={theme.colors.textSecondary}
                strokeWidth={1.8}
              />
              <Typography
                variant="caption"
                tone="secondary"
                allowFontScaling={false}
                style={styles.borderlessActionLabel}
              >
                {t('dashboard:header.reorderBtn')}
              </Typography>
            </Pressable>
          ) : null}

          <Pressable
            onPress={onSync}
            disabled={isSyncing}
            unstable_pressDelay={0}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('common:actions.sync')}
            style={({ pressed }) => [
              styles.borderlessIconOnlyBtn,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Animated.View style={spinStyle}>
              <RefreshCw
                size={16}
                color={
                  isSyncing ? theme.accent : theme.colors.textSecondary
                }
                strokeWidth={1.8}
              />
            </Animated.View>
          </Pressable>
        </View>
      </View>

      {/* Row 2: Strip Title + Inline Rename Action */}
      <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
        <View style={[styles.titleCol, { alignItems: alignStart }]}>
          <View style={[styles.nameInlineRow, { flexDirection: rowDirection }]}>
            <Typography
              variant="sectionTitle"
              numberOfLines={1}
              align={isRTL ? 'right' : 'left'}
              style={styles.mainTitle}
            >
              {stripName}
            </Typography>
            {onOpenRename ? (
              <Pressable
                onPress={onOpenRename}
                unstable_pressDelay={0}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel={t('dashboard:header.renameStripHint')}
                style={styles.editNameBtn}
              >
                <Edit3
                  size={14}
                  color={theme.colors.textTertiary}
                  strokeWidth={1.75}
                />
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      {/* Row 3: Distinct Status Pill Badge + Live Telemetry Line */}
      <View style={[styles.telemetryInlineRow, { flexDirection: rowDirection }]}>
        <View
          style={[
            styles.statusPillBadge,
            {
              flexDirection: rowDirection,
              backgroundColor: statusPillStyle.bg,
              borderColor: statusPillStyle.border,
            },
          ]}
        >
          <BreathingDot
            color={statusPillStyle.dot}
            active={isOnline || isConnecting}
            fast={isConnecting}
            size={6.5}
          />
          <Typography
            variant="caption"
            color={statusPillStyle.text}
            allowFontScaling={false}
            style={styles.statusPillText}
          >
            {statusPillStyle.label}
          </Typography>
        </View>

        <Typography
          variant="mono"
          color={
            isThermalLocked
              ? theme.colors.statusError
              : theme.isDark
                ? '#CBD5E1'
                : theme.colors.textSecondary
          }
          allowFontScaling={false}
          style={styles.tabularMeta}
        >
          {canShowLiveTemp && temperatureC !== null
            ? `\u2066${temperatureC.toFixed(1)}°C\u2069`
            : '\u2066--°C\u2069'}
        </Typography>

        <Typography
          variant="caption"
          tone="tertiary"
          allowFontScaling={false}
          style={styles.metaTextSize}
        >
          ·
        </Typography>

        <Typography
          variant="mono"
          color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
          allowFontScaling={false}
          style={styles.tabularMeta}
        >
          {`\u2066${Math.round(displayVoltage)}V\u2069`}
        </Typography>

        <Typography
          variant="caption"
          tone="tertiary"
          allowFontScaling={false}
          style={styles.metaTextSize}
        >
          ·
        </Typography>

        <Typography
          variant="caption"
          color={theme.isDark ? '#94A3B8' : theme.colors.textTertiary}
          numberOfLines={1}
          style={styles.inlineRoomOrSensorText}
        >
          {isConnected && !sensorsReady
            ? t('dashboard:header.sensorsPending')
            : roomLabel}
        </Typography>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  headerWrapper: {
    marginBottom: 10,
    gap: 6,
  },
  topActionRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  brandLockup: {
    flexShrink: 0,
  },
  iconActionsGroup: {
    alignItems: 'center',
    gap: 14,
    flexShrink: 0,
  },
  borderlessActionBtn: {
    minHeight: 32,
    paddingVertical: 4,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  borderlessActionLabel: {
    fontSize: 12,
    lineHeight: 16,
    ...(Platform.OS === 'web'
      ? { fontWeight: '500' as const }
      : { fontFamily: 'IBMPlexSansArabic_500Medium' }),
  },
  borderlessIconOnlyBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
  },
  nameInlineRow: {
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  mainTitle: {
    flexShrink: 1,
  },
  editNameBtn: {
    padding: 4,
  },
  telemetryInlineRow: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  statusPillBadge: {
    flexShrink: 0,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  statusPillText: {
    fontSize: 11.5,
    lineHeight: 16,
    paddingHorizontal: 1,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  metaTextSize: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  tabularMeta: {
    fontSize: 12.5,
    lineHeight: 18,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  inlineRoomOrSensorText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    lineHeight: 17,
  },
});
