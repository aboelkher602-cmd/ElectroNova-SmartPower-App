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
  onDismissError: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const MasterPowerControl = memo(function MasterPowerControl({
  summary,
  connectivity,
  error,
  disabled = false,
  onPressToggle,
  onDismissError,
}: MasterPowerControlProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection } = useTranslation();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);

  const isOffline = connectivity === 'offline';
  const anyActive = summary.activeCount > 0;
  const targetState = !anyActive;
  const isLocked = disabled;

  const animatedBtn = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const stateTitle = summary.allOn
    ? t('dashboard:master.allEnergized')
    : anyActive
      ? t('dashboard:master.partialActive', {
          active: summary.activeCount,
          total: summary.totalCount,
        })
      : t('dashboard:master.standby');

  return (
    <Surface
      variant="default"
      padding="none"
      radius="lg"
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: error
            ? theme.colors.statusError
            : anyActive
              ? theme.accentBorder
              : theme.colors.borderDefault,
          borderTopColor: error
            ? theme.colors.statusError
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
            color={anyActive ? theme.accent : '#475569'}
            active={anyActive && !isOffline}
            size={8}
          />

          <Typography
            variant="subheadline"
            align={isRTL ? 'right' : 'left'}
            numberOfLines={1}
            style={styles.stateTitle}
          >
            {stateTitle}
          </Typography>

          {summary.protectedActiveCount > 0 ? (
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

        {/* End Side (Left in RTL): Single Tactile Power Toggle Button driven by theme.accent */}
        <AnimatedPressable
          onPress={() => {
            void haptics.triggerLightImpact();
            onPressToggle(targetState);
          }}
          disabled={isLocked}
          unstable_pressDelay={0}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={stateTitle}
          accessibilityState={{ disabled: isLocked }}
          onPressIn={() => {
            if (!isLocked && !reduceMotion) {
              scale.value = withSpring(0.91, theme.animations.springTactile);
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
              backgroundColor: anyActive
                ? theme.accent
                : theme.colors.surfaceElevated,
              borderColor: anyActive
                ? theme.accentBorder
                : theme.colors.borderDefault,
              opacity: isOffline ? 0.78 : 1,
            },
            animatedBtn,
          ]}
        >
          <Power
            size={17}
            color={anyActive ? theme.onAccent : theme.colors.textSecondary}
            strokeWidth={2.2}
          />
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
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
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
