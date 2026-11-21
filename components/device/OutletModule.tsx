import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Power,
  RotateCcw,
  Shield,
} from 'lucide-react-native';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { resolveAccentColor } from '../../theme';
import type { ConnectivityState, Outlet } from '../../types';
import {
  formatChannelCode,
  formatRelativeTime,
  localizeDefaultLabel,
} from '../../utils/format';
import { Typography } from '../ui/Typography';
import { DeviceIcon3D } from '../illustrations/DeviceIcon3D';

export interface OutletModuleProps {
  outlet: Outlet;
  connectivity: ConnectivityState;
  locked?: boolean;
  onToggle: (outlet: Outlet) => void;
  onOpenDetails: (outlet: Outlet) => void;
  onDismissError: (outletId: string) => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const OutletModule = memo(function OutletModule({
  outlet,
  connectivity,
  locked = false,
  onToggle,
  onOpenDetails,
  onDismissError,
}: OutletModuleProps) {
  const theme = useTheme();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const reduceMotion = useReducedMotion();
  const accent = resolveAccentColor(outlet.accentColor, theme.mode);
  const actuatorScale = useSharedValue(1);

  const isError = outlet.commandStatus === 'error';
  const isOffline = connectivity === 'offline';
  const isEnergized = outlet.isOn && !isOffline;
  const actuatorDisabled = locked;

  const actuatorAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: actuatorScale.value }],
  }));

  const filamentColor = isError
    ? theme.colors.statusError
    : isEnergized
      ? accent.color
      : theme.colors.ledOff;

  const stateLabel = isError
    ? t('common:status.failed')
    : isOffline
      ? t('common:status.disconnected')
      : outlet.isOn
        ? t('common:status.active')
        : t('common:status.standby');

  const stateColor = isError
    ? theme.colors.statusError
    : isOffline
      ? theme.colors.statusOffline
      : outlet.isOn
        ? accent.color
        : theme.colors.textTertiary;

  const displayName = localizeDefaultLabel(outlet.name);
  const categoryLabel = t(`common:categories.${outlet.category}`);
  const DirectionalChevron = isRTL ? ChevronLeft : ChevronRight;
  const gradId = `outletWash_${outlet.channelNumber}`;

  return (
    <View
      style={[
        styles.shell,
        {
          backgroundColor: theme.colors.surface,
          borderColor: isError
            ? theme.colors.statusError
            : isEnergized
              ? theme.colors.borderStrong
              : theme.colors.borderDefault,
          borderRadius: theme.radii.lg,
        },
        theme.shadows.subtle,
      ]}
    >
      {/* Subtle Ambient Accent Gradient Wash on Active Socket Cards */}
      {isEnergized ? (
        <View style={styles.ambientCardGlow} pointerEvents="none">
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 360 90"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient
                id={gradId}
                x1={isRTL ? '1' : '0'}
                y1="0"
                x2={isRTL ? '0' : '1'}
                y2="1"
              >
                <Stop
                  offset="0%"
                  stopColor={accent.color}
                  stopOpacity={theme.isDark ? '0.16' : '0.08'}
                />
                <Stop
                  offset="55%"
                  stopColor={accent.color}
                  stopOpacity={theme.isDark ? '0.04' : '0.02'}
                />
                <Stop offset="100%" stopColor={accent.color} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="360" height="90" fill={`url(#${gradId})`} />
          </Svg>
        </View>
      ) : null}

      <View style={[styles.mainRow, { flexDirection: rowDirection }]}>
        {/* Illuminated vertical hardware LED filament */}
        <View style={styles.filamentTrack}>
          <View
            style={[
              styles.filamentBar,
              {
                backgroundColor: filamentColor,
              },
            ]}
          />
        </View>

        {/* Tappable body -> Outlet Details */}
        <Pressable
          onPress={() => onOpenDetails(outlet)}
          accessibilityRole="button"
          accessibilityLabel={displayName}
          style={({ pressed }) => [
            styles.infoArea,
            { flexDirection: rowDirection },
            pressed ? { opacity: 0.78 } : undefined,
          ]}
        >
          {/* Socket-well icon bezel */}
          <View
            style={[
              styles.iconWell,
              {
                backgroundColor: isEnergized
                  ? accent.muted
                  : theme.colors.socketWell,
                borderColor: isEnergized
                  ? accent.color
                  : theme.colors.borderSubtle,
                borderRadius: theme.radii.md,
              },
            ]}
          >
            <DeviceIcon3D
              name={outlet.icon}
              size={30}
              isOn={isEnergized}
              accentColor={accent.color}
              instanceId={`outlet_${outlet.channelNumber}`}
            />
          </View>

          {/* Identity & State */}
          <View style={[styles.metaCol, { alignItems: alignStart }]}>
            <View style={[styles.channelRow, { flexDirection: rowDirection }]}>
              <Typography variant="mono" tone="tertiary" style={styles.chCode}>
                {formatChannelCode(outlet.channelNumber)}
              </Typography>
              <View
                style={[
                  styles.sepDot,
                  { backgroundColor: theme.colors.borderStrong },
                ]}
              />
              <Typography
                variant="mono"
                color={stateColor}
                numberOfLines={1}
                style={styles.stateText}
              >
                {stateLabel}
              </Typography>
              {outlet.settings.protectedFromMasterOff ? (
                <Shield
                  size={11}
                  color={theme.colors.textTertiary}
                  style={styles.shieldIcon}
                />
              ) : null}
            </View>

            <Typography
              variant="headline"
              numberOfLines={2}
              align={isRTL ? 'right' : 'left'}
              style={styles.outletName}
            >
              {displayName}
            </Typography>

            <View style={[styles.subRow, { flexDirection: rowDirection }]}>
              <Typography
                variant="small"
                tone="secondary"
                numberOfLines={2}
                style={styles.subText}
              >
                {categoryLabel} · {formatRelativeTime(outlet.lastChangedAt)}
              </Typography>
              <DirectionalChevron
                size={14}
                color={theme.colors.textTertiary}
                style={styles.chevron}
              />
            </View>
          </View>
        </Pressable>

        {/* Tactile hardware power actuator (Instant Optimistic Response) */}
        <View style={styles.actuatorCol}>
          <AnimatedPressable
            onPress={() => onToggle(outlet)}
            disabled={actuatorDisabled}
            accessibilityRole="switch"
            accessibilityLabel={displayName}
            accessibilityState={{
              checked: outlet.isOn,
              disabled: actuatorDisabled,
            }}
            onPressIn={() => {
              if (!actuatorDisabled && !reduceMotion) {
                actuatorScale.value = withTiming(0.92, { duration: 75 });
              }
            }}
            onPressOut={() => {
              if (!reduceMotion) {
                actuatorScale.value = withTiming(1, { duration: 95 });
              }
            }}
            style={[
              styles.actuatorBezel,
              {
                backgroundColor: theme.colors.socketWell,
                borderColor: isEnergized
                  ? accent.color
                  : theme.colors.borderDefault,
                opacity: isOffline ? 0.55 : 1,
              },
              actuatorAnimStyle,
            ]}
          >
            <View
              style={[
                styles.actuatorCap,
                {
                  backgroundColor: isEnergized
                    ? accent.color
                    : theme.colors.surfaceElevated,
                },
              ]}
            >
              <Power
                size={19}
                color={
                  isEnergized ? accent.onAccent : theme.colors.textSecondary
                }
                strokeWidth={2.4}
              />
            </View>
          </AnimatedPressable>
        </View>
      </View>

      {/* Inline command failure recovery rail */}
      {isError && outlet.lastError ? (
        <View
          style={[
            styles.errorRail,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.statusErrorMuted,
              borderTopColor: theme.colors.statusError,
            },
          ]}
        >
          <AlertCircle size={14} color={theme.colors.statusError} />
          <Typography
            variant="caption"
            color={theme.colors.statusError}
            numberOfLines={2}
            style={styles.errorText}
          >
            {outlet.lastError}
          </Typography>
          <Pressable
            onPress={() => onToggle(outlet)}
            hitSlop={6}
            style={[styles.retryAction, { flexDirection: rowDirection }]}
          >
            <RotateCcw size={12} color={theme.colors.statusError} />
            <Typography variant="mono" color={theme.colors.statusError}>
              {t('common:actions.retry')}
            </Typography>
          </Pressable>
          <Pressable onPress={() => onDismissError(outlet.id)} hitSlop={6}>
            <Typography variant="mono" tone="secondary">
              {t('common:actions.ok')}
            </Typography>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  shell: {
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 12,
    position: 'relative',
  },
  ambientCardGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  mainRow: {
    alignItems: 'center',
    minHeight: 84,
  },
  filamentTrack: {
    width: 12,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  filamentBar: {
    width: 3.5,
    flex: 1,
    borderRadius: 2,
  },
  infoArea: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    gap: 12,
  },
  iconWell: {
    width: 46,
    height: 46,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaCol: {
    flex: 1,
  },
  channelRow: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  chCode: {
    fontSize: 10,
  },
  sepDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  stateText: {
    fontSize: 10,
    flexShrink: 1,
  },
  shieldIcon: {
    marginHorizontal: 2,
  },
  outletName: {
    marginBottom: 4,
    width: '100%',
  },
  subRow: {
    alignItems: 'center',
    gap: 4,
  },
  subText: {
    flexShrink: 1,
  },
  chevron: {
    marginHorizontal: 2,
  },
  actuatorCol: {
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  actuatorBezel: {
    width: 52,
    height: 52,
    borderRadius: 15,
    borderWidth: 1,
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actuatorCap: {
    width: '100%',
    height: '100%',
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorRail: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderTopWidth: 1,
    gap: 8,
  },
  errorText: {
    flex: 1,
  },
  retryAction: {
    alignItems: 'center',
    gap: 4,
  },
});
