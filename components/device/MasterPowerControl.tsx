import { Power, RotateCcw, Shield } from 'lucide-react-native';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import type { DashboardSummary } from '../../features/dashboard/selectors';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import type { CommandStatus, ConnectivityState } from '../../types';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

export interface MasterPowerControlProps {
  summary: DashboardSummary;
  connectivity: ConnectivityState;
  status: CommandStatus;
  error: string | null;
  disabled?: boolean;
  onPressToggle: (targetState: boolean) => void;
  onDismissError: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const MasterPowerControl = memo(function MasterPowerControl({
  summary,
  connectivity,
  status,
  error,
  disabled = false,
  onPressToggle,
  onDismissError,
}: MasterPowerControlProps) {
  const theme = useTheme();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const isOffline = connectivity === 'offline';
  const anyActive = summary.activeCount > 0;
  const isLiveActive = anyActive && !isOffline;
  const targetState = !anyActive;
  const isLocked = disabled;

  const animatedBtn = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const stateTitle = isOffline
    ? t('dashboard:master.offlineTitle')
    : summary.allOn
      ? t('dashboard:master.allEnergized')
      : anyActive
        ? t('dashboard:master.partialActive', {
            active: summary.activeCount,
            total: summary.totalCount,
          })
        : t('dashboard:master.standby');

  const subtitle = isOffline
    ? t('dashboard:master.offlineSub')
    : summary.protectedActiveCount > 0 && anyActive
      ? t('dashboard:master.protectedSub', {
          count: summary.protectedActiveCount,
        })
      : anyActive
        ? t('dashboard:master.tapToOffSub')
        : t('dashboard:master.tapToOnSub');

  const accentBg = isLiveActive
    ? theme.colors.accent
    : theme.colors.surfaceElevated;
  const accentBorder = isLiveActive
    ? theme.colors.accent
    : theme.colors.borderStrong;
  const iconColor = isLiveActive
    ? theme.colors.onAccent
    : theme.colors.textPrimary;

  return (
    <Surface
      variant="default"
      padding="md"
      radius="lg"
      shadow
      style={[
        styles.card,
        {
          borderColor: error
            ? theme.colors.statusError
            : anyActive && !isOffline
              ? theme.colors.borderStrong
              : theme.colors.borderDefault,
        },
      ]}
    >
      {/* Ambient Energy Gradient Wash on Active Master Bus */}
      {anyActive && !isOffline ? (
        <View style={styles.ambientGlow} pointerEvents="none">
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 360 100"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient
                id="masterBusWash"
                x1={isRTL ? '0' : '1'}
                y1="0"
                x2={isRTL ? '1' : '0'}
                y2="1"
              >
                <Stop
                  offset="0%"
                  stopColor={theme.colors.accent}
                  stopOpacity={theme.isDark ? '0.20' : '0.09'}
                />
                <Stop
                  offset="60%"
                  stopColor={theme.colors.accent}
                  stopOpacity={theme.isDark ? '0.05' : '0.02'}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.colors.accent}
                  stopOpacity="0"
                />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="360" height="100" fill="url(#masterBusWash)" />
          </Svg>
        </View>
      ) : null}

      <View style={[styles.mainRow, { flexDirection: rowDirection }]}>
        <View style={[styles.left, { alignItems: alignStart }]}>
          <View style={[styles.labelRow, { flexDirection: rowDirection }]}>
            <Typography
              variant="overline"
              tone="secondary"
              align={isRTL ? 'right' : 'left'}
            >
              {t('dashboard:master.overline')}
            </Typography>
            {!isOffline && summary.protectedActiveCount > 0 ? (
              <View
                style={[
                  styles.protectedChip,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: theme.colors.surfaceRecessed,
                    borderColor: theme.colors.borderSubtle,
                  },
                ]}
              >
                <Shield size={10} color={theme.colors.accent} />
                <Typography
                  variant="mono"
                  tone="secondary"
                  style={styles.chipText}
                >
                  {t('dashboard:master.protectedCount', {
                    count: summary.protectedActiveCount,
                  })}
                </Typography>
              </View>
            ) : null}
          </View>

          <Typography
            variant="headline"
            align={isRTL ? 'right' : 'left'}
            style={styles.stateTitle}
          >
            {stateTitle}
          </Typography>
          <Typography
            variant="caption"
            tone="secondary"
            align={isRTL ? 'right' : 'left'}
            style={styles.subtitle}
          >
            {subtitle}
          </Typography>
        </View>

        <AnimatedPressable
          onPress={() => onPressToggle(targetState)}
          disabled={isLocked}
          accessibilityRole="button"
          accessibilityLabel={stateTitle}
          accessibilityState={{ disabled: isLocked }}
          onPressIn={() => {
            if (!isLocked && !reduceMotion) {
              scale.value = withTiming(0.92, { duration: 75 });
            }
          }}
          onPressOut={() => {
            if (!reduceMotion) {
              scale.value = withTiming(1, { duration: 95 });
            }
          }}
          style={[
            styles.actuatorOuter,
            {
              backgroundColor: theme.colors.socketWell,
              borderColor: isLiveActive
                ? theme.colors.accent
                : theme.colors.borderSubtle,
              opacity: isOffline ? 0.55 : 1,
            },
            animatedBtn,
          ]}
        >
          <View
            style={[
              styles.actuatorInner,
              {
                backgroundColor: accentBg,
                borderColor: accentBorder,
              },
            ]}
          >
            <Power size={22} color={iconColor} strokeWidth={2.4} />
          </View>
        </AnimatedPressable>
      </View>

      {error ? (
        <View
          style={[
            styles.errorBar,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.statusErrorMuted,
              borderColor: theme.colors.statusError,
              borderRadius: theme.radii.sm,
            },
          ]}
        >
          <Typography
            variant="caption"
            color={theme.colors.statusError}
            style={styles.errorText}
          >
            {error}
          </Typography>
          <Pressable
            onPress={() => onPressToggle(targetState)}
            hitSlop={6}
            style={[styles.retryBtn, { flexDirection: rowDirection }]}
          >
            <RotateCcw size={12} color={theme.colors.statusError} />
            <Typography variant="mono" color={theme.colors.statusError}>
              {t('common:actions.retry')}
            </Typography>
          </Pressable>
          <Pressable onPress={onDismissError} hitSlop={6}>
            <Typography variant="mono" tone="secondary">
              {t('common:actions.dismiss')}
            </Typography>
          </Pressable>
        </View>
      ) : null}
    </Surface>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: 22,
    overflow: 'hidden',
    position: 'relative',
  },
  ambientGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  mainRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  left: {
    flex: 1,
  },
  labelRow: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  protectedChip: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 9.5,
  },
  stateTitle: {
    width: '100%',
    marginBottom: 3,
  },
  subtitle: {
    width: '100%',
    lineHeight: 17,
  },
  actuatorOuter: {
    width: 62,
    height: 62,
    borderRadius: 18,
    borderWidth: 1,
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actuatorInner: {
    width: '100%',
    height: '100%',
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBar: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    flex: 1,
  },
  retryBtn: {
    alignItems: 'center',
    gap: 4,
  },
});
