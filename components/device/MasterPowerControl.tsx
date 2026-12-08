import { Power, RotateCcw, Shield } from 'lucide-react-native';
import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import type { DashboardSummary } from '../../features/dashboard/selectors';
import { useHaptics } from '../../hooks/useHaptics';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import type { CommandStatus, ConnectivityState } from '../../types';
import { BreathingDot } from '../ui/BreathingDot';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

export interface MasterPowerControlProps {
  summary: DashboardSummary;
  connectivity: ConnectivityState;
  status: CommandStatus;
  error: string | null;
  disabled?: boolean;
  onPressToggle: (targetState: boolean) => void;
  onOfflineTap?: () => void;
  onDismissError: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const MasterPowerControl = memo(function MasterPowerControl({
  summary,
  connectivity,
  error,
  disabled = false,
  onPressToggle,
  onOfflineTap,
  onDismissError,
}: MasterPowerControlProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection } = useTranslation();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const isOffline = connectivity === 'offline';
  const anyActive = summary.activeCount > 0 && !isOffline;
  const targetState = !anyActive;
  const isLocked = disabled || isOffline;

  const animatedBtn = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const stateTitle = isOffline
    ? t('dashboard:master.pausedOffline')
    : summary.allOn
      ? t('dashboard:master.allEnergized')
      : anyActive
        ? t('dashboard:master.partialActive', {
            active: summary.activeCount,
            total: summary.totalCount,
          })
        : t('dashboard:master.standby');

  const actionLabel = anyActive
    ? t('dashboard:master.turnAllOffBtn')
    : t('dashboard:master.turnAllOnBtn');

  const actionContentColor =
    isLocked || isOffline
      ? theme.isDark
        ? '#94A3B8'
        : theme.colors.textTertiary
      : anyActive
        ? theme.onAccent
        : theme.colors.textPrimary;

  return (
    <Surface
      variant="default"
      padding="none"
      radius="lg"
      style={[
        styles.card,
        {
          backgroundColor:
            isOffline && theme.isDark ? '#11161F' : theme.colors.surface,
          borderColor: error
            ? theme.colors.statusError
            : isOffline
              ? theme.isDark
                ? 'rgba(255, 255, 255, 0.06)'
                : theme.colors.borderDefault
              : anyActive
                ? theme.accentBorder
                : theme.colors.borderDefault,
          borderTopColor: error
            ? theme.colors.statusError
            : isOffline
              ? theme.isDark
                ? 'rgba(255, 255, 255, 0.06)'
                : theme.colors.borderDefault
              : anyActive
                ? theme.accentBorder
                : theme.isDark
                  ? 'rgba(255, 255, 255, 0.12)'
                  : theme.colors.borderDefault,
        },
      ]}
    >
      <View style={[styles.mainRow, { flexDirection: rowDirection }]}>
        {/* Start Side (Right in RTL): Reactive Accent Glowing Dot + Single-Line Status Text */}
        <View style={[styles.titleGroup, { flexDirection: rowDirection }]}>
          <BreathingDot
            color={anyActive ? theme.accent : '#64748B'}
            active={anyActive && !isOffline}
            size={8}
          />

          <Typography
            variant="subheadline"
            color={
              isOffline
                ? theme.isDark
                  ? '#94A3B8'
                  : theme.colors.textSecondary
                : theme.colors.textPrimary
            }
            align={isRTL ? 'right' : 'left'}
            numberOfLines={1}
            style={styles.stateTitle}
          >
            {stateTitle}
          </Typography>

          {!isOffline && summary.protectedActiveCount > 0 ? (
            <View
              style={[
                styles.protectedChip,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: theme.colors.borderSubtle,
                },
              ]}
            >
              <Shield
                size={10}
                color={theme.accent}
                strokeWidth={1.75}
              />
              <Typography
                variant="caption"
                tone="secondary"
                allowFontScaling={false}
                style={styles.chipText}
              >
                {t('dashboard:master.protectedCount', {
                  count: summary.protectedActiveCount,
                })}
              </Typography>
            </View>
          ) : null}
        </View>

        {/* End Side (Left in RTL): Tactile Pill Power Button with Icon + Explicit Action Label */}
        <AnimatedPressable
          onPress={() => {
            if (isOffline) {
              onOfflineTap?.();
              return;
            }
            if (isLocked) return;
            void haptics.triggerLightImpact();
            onPressToggle(targetState);
          }}
          disabled={isLocked && !isOffline}
          unstable_pressDelay={0}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={`${actionLabel} — ${stateTitle}`}
          accessibilityState={{ disabled: isLocked }}
          onPressIn={() => {
            if (!isLocked && !reduceMotion) {
              scale.value = withSpring(0.94, theme.animations.springTactile);
            }
          }}
          onPressOut={() => {
            if (!reduceMotion) {
              scale.value = withSpring(1, theme.animations.springTactile);
            }
          }}
          style={[
            styles.actuatorBtn,
            {
              flexDirection: isRTL ? 'row-reverse' : 'row',
              backgroundColor:
                isLocked || isOffline
                  ? theme.isDark
                    ? '#1B202E'
                    : theme.colors.surfaceElevated
                  : anyActive
                    ? theme.accent
                    : theme.colors.surfaceElevated,
              borderColor:
                isLocked || isOffline
                  ? theme.isDark
                    ? 'rgba(255, 255, 255, 0.08)'
                    : theme.colors.borderDefault
                  : anyActive
                    ? theme.accentBorder
                    : theme.colors.borderDefault,
              opacity: isLocked || isOffline ? 0.55 : 1,
            },
            animatedBtn,
          ]}
        >
          <Power
            size={15}
            color={actionContentColor}
            strokeWidth={2.3}
          />
          <Typography
            variant="small"
            color={actionContentColor}
            align="center"
            numberOfLines={1}
            adjustsFontSizeToFit={false}
            allowFontScaling={false}
            style={styles.actuatorLabel}
          >
            {actionLabel}
          </Typography>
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
            unstable_pressDelay={0}
            hitSlop={6}
            style={[styles.retryBtn, { flexDirection: rowDirection }]}
          >
            <RotateCcw size={12} color={theme.colors.statusError} />
            <Typography variant="mono" color={theme.colors.statusError}>
              {t('common:actions.retry')}
            </Typography>
          </Pressable>
          <Pressable
            onPress={onDismissError}
            unstable_pressDelay={0}
            hitSlop={6}
          >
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
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 54,
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  mainRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titleGroup: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 9,
  },
  stateTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 14.5,
    lineHeight: 20,
  },
  protectedChip: {
    flexShrink: 0,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 10,
    lineHeight: 14,
  },
  actuatorBtn: {
    minHeight: 38,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexShrink: 0,
  },
  actuatorLabel: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    flexShrink: 0,
    paddingHorizontal: 2,
  },
  errorBar: {
    marginTop: 8,
    paddingVertical: 6,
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
