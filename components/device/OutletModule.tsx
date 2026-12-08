import {
  LockOpen,
  Plus,
  Power,
  Shield,
} from 'lucide-react-native';
import React, { memo, useEffect, useRef } from 'react';
import {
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
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useHaptics } from '../../hooks/useHaptics';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import {
  calculatePortPowerWatts,
  clampPortLimitAmps,
  DEFAULT_PORT_LIMIT_AMPS,
  resolvePortLoadBarStatus,
} from '../../services/dailyEnergyService';
import type { ConnectivityState, Outlet, PortTelemetry } from '../../types';
import {
  formatChannelCode,
  getOutletDisplayName,
  getOutletShortName,
  isOutletConfigured,
} from '../../utils/format';
import { Typography } from '../ui/Typography';
import { ApplianceIcon } from './ApplianceIcon';

export interface OutletModuleProps {
  outlet: Outlet;
  connectivity: ConnectivityState;
  locked?: boolean;
  isSlotUnbound?: boolean;
  portTelemetry?: PortTelemetry;
  sensorsReady?: boolean;
  sensorFault?: boolean;
  voltage?: number;
  onToggle: (outlet: Outlet) => void;
  onOpenDetails: (outlet: Outlet) => void;
  onConfigure?: (outlet: Outlet) => void;
  onBindSlot?: (outlet: Outlet) => void;
  onDismissError: (outletId: string) => void;
  onUnlockPort?: (portIndex: 0 | 1 | 2 | 3) => void;
  onOfflineTap?: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const OutletModule = memo(function OutletModule({
  outlet,
  connectivity,
  locked = false,
  isSlotUnbound = false,
  portTelemetry,
  sensorsReady = true,
  sensorFault = false,
  voltage = 220,
  onToggle,
  onOpenDetails,
  onBindSlot,
  onDismissError: _onDismissError,
  onUnlockPort,
  onOfflineTap,
}: OutletModuleProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const reduceMotion = useReducedMotion();
  const actuatorScale = useSharedValue(1);
  const lastOpenTapAtRef = useRef(0);

  // Strictly scope press/spring/tap-debounce state per `outlet.id` so sibling cards can never share transient state
  useEffect(() => {
    actuatorScale.value = 1;
    lastOpenTapAtRef.current = 0;
  }, [outlet.id, actuatorScale]);

  const handleOpenTile = () => {
    if (isOfflineConn && onOfflineTap) {
      onOfflineTap();
      return;
    }
    const now = Date.now();
    if (now - lastOpenTapAtRef.current < 550) return;
    lastOpenTapAtRef.current = now;
    void haptics.triggerSelection();
    onOpenDetails(outlet);
  };

  const isTripped = Boolean(portTelemetry?.tripped);
  const isOfflineConn = connectivity !== 'online';
  const isEnergized = outlet.isOn && !isTripped && !isSlotUnbound && !isOfflineConn;
  const actuatorDisabled = (locked || isTripped || isOfflineConn) && !isSlotUnbound;
  const configured = isOutletConfigured(outlet);

  const actuatorAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: actuatorScale.value }],
  }));

  const shortName = getOutletShortName(outlet);
  const fullDisplayName = getOutletDisplayName(outlet);
  const channelLabel = formatChannelCode(outlet.channelNumber);

  const hasPortSensorFault =
    sensorFault || (portTelemetry ? !portTelemetry.sensorOk : false);
  const canShowLivePortMetrics =
    connectivity === 'online' &&
    Boolean(portTelemetry) &&
    sensorsReady &&
    !hasPortSensorFault;
  const portAmps = portTelemetry?.a ?? 0;
  const portMaxAmps = clampPortLimitAmps(
    portTelemetry?.maxA ?? DEFAULT_PORT_LIMIT_AMPS
  );
  const portWatts = portTelemetry
    ? calculatePortPowerWatts(portAmps, voltage, portTelemetry.w)
    : 0;
  const portKwh = portTelemetry?.kwh ?? 0;
  const loadBar = resolvePortLoadBarStatus(portAmps, portMaxAmps);

  // Strictly 0% filled when sensorsReady === false or currentAmps <= 0
  const barFillPct =
    canShowLivePortMetrics && portAmps > 0 ? loadBar.percentage : 0;

  // Independent semantic load colors (Emerald safe <70%, Amber warn 70-89%, Rose overload >=90%)
  const loadBarColor =
    loadBar.tone === 'red' || isTripped
      ? '#EF4444'
      : loadBar.tone === 'amber'
        ? '#F59E0B'
        : '#10B981';

  const limitDisplay = Number.isInteger(portMaxAmps)
    ? `${portMaxAmps}A`
    : `${portMaxAmps.toFixed(1)}A`;
  const backlightGradId = `iconBacklight_${outlet.id}_${theme.accentId}`;

  // Empty Socket Tile (Ports 02–04 when unassigned):
  // Adapts cleanly across Dark (#11151E) and Light (#FFFFFF) presets with zero green/teal cast.
  if (!configured && !outlet.isOn && !isTripped) {
    return (
      <Pressable
        onPress={handleOpenTile}
        unstable_pressDelay={0}
        accessibilityRole="button"
        accessibilityLabel={fullDisplayName}
        style={({ pressed }) => [
          styles.tileShell,
          styles.emptyTileShell,
          {
            backgroundColor: theme.isDark ? '#11151E' : theme.colors.surface,
            borderRadius: theme.radii.lg,
            opacity: pressed ? 0.78 : 1,
          },
        ]}
      >
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" pointerEvents="none">
            <Rect
              x="0.75"
              y="0.75"
              width="99%"
              height="99%"
              rx={theme.radii.lg}
              ry={theme.radii.lg}
              fill="none"
              stroke={
                theme.isDark
                  ? 'rgba(255, 255, 255, 0.09)'
                  : theme.colors.borderDefault
              }
              strokeWidth="1.2"
              strokeDasharray="6 4"
            />
          </Svg>
        </View>

        <View
          style={[
            styles.emptyPlusCircle,
            {
              backgroundColor: theme.isDark
                ? '#181D2A'
                : theme.colors.surfaceRecessed,
              borderColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.09)'
                : theme.colors.borderDefault,
            },
          ]}
        >
          <Plus
            size={20}
            color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
            strokeWidth={1.85}
          />
        </View>

        <Typography
          variant="caption"
          color={theme.isDark ? '#94A3B8' : theme.colors.textTertiary}
          allowFontScaling={false}
          align="center"
          style={styles.emptyPortCode}
        >
          {channelLabel}
        </Typography>

        <Typography
          variant="bodyMedium"
          color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
          allowFontScaling={false}
          align="center"
          style={styles.emptyAddLabel}
        >
          {t('common:defaults.addDeviceHint')}
        </Typography>
      </Pressable>
    );
  }

  // Reactive theme.accentBorder / theme.accentGlow when ON; crisp muted surface when offline
  const borderColor = isTripped
    ? 'rgba(239, 68, 68, 0.55)'
    : isOfflineConn
      ? theme.isDark
        ? 'rgba(255, 255, 255, 0.06)'
        : theme.colors.borderDefault
      : isEnergized
        ? theme.accentBorder
        : theme.colors.borderDefault;

  const borderTopColor = isTripped
    ? 'rgba(239, 68, 68, 0.65)'
    : isOfflineConn
      ? theme.isDark
        ? 'rgba(255, 255, 255, 0.06)'
        : theme.colors.borderDefault
      : isEnergized
        ? theme.accentBorder
        : theme.isDark
          ? 'rgba(255, 255, 255, 0.12)'
          : theme.colors.borderDefault;

  const glowStopColor = isTripped ? '#EF4444' : theme.accent;

  return (
    <Pressable
      onPress={handleOpenTile}
      unstable_pressDelay={0}
      accessibilityRole="button"
      accessibilityLabel={fullDisplayName}
      style={({ pressed }) => [
        styles.tileShell,
        {
          backgroundColor: theme.isDark
            ? isOfflineConn
              ? '#11161F'
              : isEnergized
                ? '#151923'
                : '#121620'
            : theme.colors.surface,
          borderColor,
          borderWidth: 1,
          borderTopWidth: 1,
          borderTopColor,
          borderRadius: theme.radii.lg,
          opacity: pressed ? 0.92 : 1,
        },
      ]}
    >
      {/* Top Row: 62px 3D Appliance Showcase (with reactive localized radial backlight) + 44x44 Power Button */}
      <View style={[styles.topRow, { flexDirection: rowDirection }]}>
        <View style={styles.icon3DStage} pointerEvents="none">
          {isEnergized || isTripped ? (
            <View style={styles.localizedBacklight} pointerEvents="none">
              <Svg
                width={96}
                height={96}
                viewBox="0 0 96 96"
                pointerEvents="none"
              >
                <Defs>
                  <RadialGradient id={backlightGradId} cx="50%" cy="50%" r="50%">
                    <Stop
                      offset="0%"
                      stopColor={glowStopColor}
                      stopOpacity="0.44"
                    />
                    <Stop
                      offset="42%"
                      stopColor={glowStopColor}
                      stopOpacity="0.16"
                    />
                    <Stop
                      offset="74%"
                      stopColor={glowStopColor}
                      stopOpacity="0"
                    />
                    <Stop
                      offset="100%"
                      stopColor={glowStopColor}
                      stopOpacity="0"
                    />
                  </RadialGradient>
                </Defs>
                <Rect x="0" y="0" width="96" height="96" fill={`url(#${backlightGradId})`} />
              </Svg>
            </View>
          ) : null}

          <View
            style={
              isOfflineConn
                ? styles.offlineMutedControl
                : !isEnergized && !isTripped
                  ? styles.dimmed3DIcon
                  : undefined
            }
          >
            <ApplianceIcon
              name={outlet.icon}
              size={62}
              isOn={isEnergized}
              accentColor={glowStopColor}
              instanceId={`tile3d_${outlet.id}_${theme.accentId}`}
            />
          </View>
        </View>

        <AnimatedPressable
          onPress={(e) => {
            e.stopPropagation?.();
            if (isOfflineConn) {
              onOfflineTap?.();
              return;
            }
            if (isSlotUnbound) {
              void haptics.triggerSelection();
              if (onBindSlot) {
                onBindSlot(outlet);
              } else {
                onToggle(outlet);
              }
              return;
            }
            if (isTripped && onUnlockPort && portTelemetry) {
              void haptics.triggerLightImpact();
              onUnlockPort(portTelemetry.i);
              return;
            }
            if (!actuatorDisabled) {
              void haptics.triggerLightImpact();
              onToggle(outlet);
            }
          }}
          disabled={actuatorDisabled && !isTripped && !isOfflineConn}
          unstable_pressDelay={0}
          hitSlop={8}
          accessibilityRole="switch"
          accessibilityLabel={shortName}
          accessibilityState={{
            checked: isOfflineConn ? false : outlet.isOn,
            disabled: actuatorDisabled && !isTripped,
          }}
          onPressIn={() => {
            if ((!actuatorDisabled || isTripped) && !reduceMotion) {
              actuatorScale.value = withSpring(
                0.9,
                theme.animations.springTactile
              );
            }
          }}
          onPressOut={() => {
            if (!reduceMotion) {
              actuatorScale.value = withSpring(
                1,
                theme.animations.springTactile
              );
            }
          }}
          style={[
            styles.powerBtnCap,
            {
              backgroundColor: isTripped
                ? theme.colors.statusErrorMuted
                : isEnergized
                  ? theme.accent
                  : theme.isDark
                    ? '#1B202E'
                    : theme.colors.surfaceRecessed,
              borderColor: isTripped
                ? theme.colors.statusError
                : isEnergized
                  ? theme.accentBorder
                  : theme.isDark
                    ? 'rgba(255, 255, 255, 0.08)'
                    : theme.colors.borderDefault,
              opacity: isOfflineConn ? 0.55 : 1,
            },
            actuatorAnimStyle,
          ]}
        >
          {isTripped ? (
            <LockOpen
              size={17}
              color={theme.colors.statusError}
              strokeWidth={2}
            />
          ) : (
            <Power
              size={18}
              color={
                isEnergized
                  ? theme.onAccent
                  : isOfflineConn
                    ? theme.isDark
                      ? '#94A3B8'
                      : theme.colors.textTertiary
                    : theme.isDark
                      ? '#CBD5E1'
                      : theme.colors.textSecondary
              }
              strokeWidth={2.25}
            />
          )}
        </AnimatedPressable>
      </View>

      {/* Middle Block: 12.5px Status Row (driven by theme.accent when ON) + 16.5px Bold Device Name */}
      <View style={[styles.middleBlock, { alignItems: alignStart }]}>
        <View style={[styles.portCaptionRow, { flexDirection: rowDirection }]}>
          <Typography
            variant="caption"
            color={theme.isDark ? '#94A3B8' : theme.colors.textSecondary}
            allowFontScaling={false}
            style={styles.portCaptionText}
          >
            {channelLabel}
          </Typography>
          {outlet.settings.protectedFromMasterOff ? (
            <Shield
              size={12}
              color={isOfflineConn ? '#64748B' : theme.accent}
              strokeWidth={1.8}
            />
          ) : null}
          <View
            style={[
              styles.stateDot,
              {
                backgroundColor: isTripped
                  ? theme.colors.statusError
                  : isOfflineConn
                    ? '#64748B'
                    : isEnergized
                      ? theme.accent
                      : '#64748B',
              },
            ]}
          />
          <Typography
            variant="caption"
            color={
              isTripped
                ? theme.colors.statusError
                : isOfflineConn
                  ? theme.isDark
                    ? '#94A3B8'
                    : theme.colors.textTertiary
                  : isEnergized
                    ? theme.accent
                    : theme.isDark
                      ? '#94A3B8'
                      : theme.colors.textTertiary
            }
            allowFontScaling={false}
            style={styles.portStateText}
          >
            {isTripped
              ? t('dashboard:outletCard.trippedShort')
              : isOfflineConn
                ? t('dashboard:header.disconnectedShort')
                : isSlotUnbound
                  ? t('common:errors.smartnestSlotUnboundBadge')
                  : outlet.isOn
                    ? t('common:status.active')
                    : t('common:status.standby')}
          </Typography>
        </View>

        <Typography
          variant="headline"
          color={
            isOfflineConn
              ? theme.isDark
                ? '#94A3B8'
                : theme.colors.textSecondary
              : isEnergized
                ? theme.colors.textPrimary
                : theme.isDark
                  ? '#E2E8F0'
                  : theme.colors.textSecondary
          }
          numberOfLines={1}
          align={isRTL ? 'right' : 'left'}
          style={styles.deviceName}
        >
          {shortName}
        </Typography>
      </View>

      {/* Bottom Block: Tripped State OR 12.5px High-Contrast Metrics + 3px Load Bar */}
      {isTripped ? (
        <View style={styles.trippedFooter}>
          <View
            style={[
              styles.trippedBadge,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.colors.statusErrorMuted,
                borderColor: 'rgba(239, 68, 68, 0.35)',
              },
            ]}
          >
            <Typography
              variant="caption"
              color={theme.colors.statusError}
              allowFontScaling={false}
              numberOfLines={1}
              style={styles.trippedBadgeText}
            >
              {t('dashboard:outletCard.trippedOverLimit', {
                limit: `\u2066${limitDisplay}\u2069`,
              })}
            </Typography>
            {onUnlockPort && portTelemetry ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation?.();
                  void haptics.triggerLightImpact();
                  onUnlockPort(portTelemetry.i);
                }}
                unstable_pressDelay={0}
                hitSlop={6}
              >
                <Typography
                  variant="caption"
                  color={theme.colors.textPrimary}
                  allowFontScaling={false}
                  style={styles.unlockLinkText}
                >
                  {t('common:actions.unlockPort')}
                </Typography>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={styles.telemetryFooter}>
          <View style={[styles.metricsRow, { flexDirection: rowDirection }]}>
            <Typography
              variant="mono"
              color={
                canShowLivePortMetrics
                  ? loadBar.tone === 'red'
                    ? theme.colors.statusError
                    : theme.colors.textPrimary
                  : theme.isDark
                    ? '#CBD5E1'
                    : theme.colors.textSecondary
              }
              allowFontScaling={false}
              numberOfLines={1}
              style={styles.tabularMetric}
            >
              {canShowLivePortMetrics
                ? `\u2066${portAmps.toFixed(1)}A · ${portWatts}W\u2069`
                : hasPortSensorFault
                  ? t('dashboard:outletCard.sensorFaultShort')
                  : '\u2066-- A · -- W\u2069'}
            </Typography>

            <Typography
              variant="mono"
              color={theme.isDark ? '#CBD5E1' : theme.colors.textSecondary}
              allowFontScaling={false}
              numberOfLines={1}
              style={styles.tabularSubMetric}
            >
              {canShowLivePortMetrics
                ? `\u2066${portKwh.toFixed(2)} kWh\u2069`
                : t('dashboard:outletCard.portLimitShort', {
                    limit: `\u2066${limitDisplay}\u2069`,
                  })}
            </Typography>
          </View>

          {/* 3px Dynamic Load Bar — Strictly 0% filled when sensorsReady === false or currentAmps <= 0 */}
          <View style={[styles.loadBarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.loadBarTrack,
                {
                  backgroundColor: theme.isDark
                    ? 'rgba(255, 255, 255, 0.08)'
                    : theme.colors.borderSubtle,
                },
              ]}
            >
              {barFillPct > 0 ? (
                <View
                  style={[
                    styles.loadBarFill,
                    {
                      width: `${barFillPct}%`,
                      backgroundColor: loadBarColor,
                    },
                  ]}
                />
              ) : null}
            </View>
            {canShowLivePortMetrics ? (
              <Typography
                variant="caption"
                color={theme.isDark ? '#94A3B8' : theme.colors.textTertiary}
                allowFontScaling={false}
                style={styles.limitMicroLabel}
              >
                {t('dashboard:outletCard.portLimitShort', {
                  limit: `\u2066${limitDisplay}\u2069`,
                })}
              </Typography>
            ) : null}
          </View>
        </View>
      )}
    </Pressable>
  );
}, function areOutletModulePropsEqual(prev, next) {
  return (
    prev.outlet === next.outlet &&
    prev.connectivity === next.connectivity &&
    prev.locked === next.locked &&
    prev.isSlotUnbound === next.isSlotUnbound &&
    prev.portTelemetry === next.portTelemetry &&
    prev.sensorsReady === next.sensorsReady &&
    prev.sensorFault === next.sensorFault &&
    prev.voltage === next.voltage &&
    prev.onToggle === next.onToggle &&
    prev.onOpenDetails === next.onOpenDetails &&
    prev.onConfigure === next.onConfigure &&
    prev.onBindSlot === next.onBindSlot &&
    prev.onDismissError === next.onDismissError &&
    prev.onUnlockPort === next.onUnlockPort &&
    prev.onOfflineTap === next.onOfflineTap
  );
});

const styles = StyleSheet.create({
  tileShell: {
    width: '48.4%',
    maxWidth: '48.6%',
    flexBasis: '48.4%',
    flexGrow: 1,
    minHeight: 164,
    padding: 13,
    justifyContent: 'space-between',
    overflow: 'hidden',
    position: 'relative',
  },
  emptyTileShell: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 16,
    gap: 6,
  },
  emptyPlusCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyPortCode: {
    width: '100%',
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
  },
  emptyAddLabel: {
    width: '100%',
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: 'center',
  },
  topRow: {
    width: '100%',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  icon3DStage: {
    width: 62,
    height: 62,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  localizedBacklight: {
    position: 'absolute',
    width: 96,
    height: 96,
    top: -17,
    left: -17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dimmed3DIcon: {
    opacity: 0.45,
  },
  offlineMutedControl: {
    opacity: 0.55,
  },
  powerBtnCap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  middleBlock: {
    width: '100%',
    gap: 3,
    marginBottom: 8,
  },
  portCaptionRow: {
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  portCaptionText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  stateDot: {
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
  },
  portStateText: {
    fontSize: 12.5,
    lineHeight: 18,
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  deviceName: {
    width: '100%',
    fontSize: 16.5,
    lineHeight: 22,
    ...(Platform.OS === 'web'
      ? { fontWeight: '700' as const }
      : { fontFamily: 'IBMPlexSansArabic_700Bold' }),
  },
  telemetryFooter: {
    width: '100%',
    gap: 6,
  },
  metricsRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  tabularMetric: {
    fontSize: 12.5,
    lineHeight: 17,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  tabularSubMetric: {
    fontSize: 12.5,
    lineHeight: 17,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  loadBarRow: {
    width: '100%',
    alignItems: 'center',
    gap: 6,
  },
  loadBarTrack: {
    flex: 1,
    height: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  loadBarFill: {
    height: '100%',
    borderRadius: 999,
  },
  limitMicroLabel: {
    fontSize: 11,
    lineHeight: 15,
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
  trippedFooter: {
    width: '100%',
  },
  trippedBadge: {
    width: '100%',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  trippedBadgeText: {
    fontSize: 11.5,
    lineHeight: 16,
    flex: 1,
    minWidth: 0,
    fontVariant: ['tabular-nums'],
  },
  unlockLinkText: {
    fontSize: 11.5,
    lineHeight: 16,
    textDecorationLine: 'underline',
    ...(Platform.OS === 'web'
      ? { fontWeight: '600' as const }
      : { fontFamily: 'IBMPlexSansArabic_600SemiBold' }),
  },
  inlineErrorRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  retryInlineBtn: {
    alignItems: 'center',
    gap: 4,
  },
});
