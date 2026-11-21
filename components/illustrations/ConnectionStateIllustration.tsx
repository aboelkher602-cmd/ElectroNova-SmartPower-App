import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Rect } from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import type {
  ConnectionLifecycleState,
  TransportEnvironment,
} from '../../types';
import { Typography } from '../ui/Typography';

export interface ConnectionStateIllustrationProps {
  transportEnvironment: TransportEnvironment;
  lifecycle: ConnectionLifecycleState;
}

/**
 * Action-based connection topology schematic illustrating the live link between
 * the Mobile Controller, Broker/Sim Layer, and SmartPower S4 Strip.
 */
export function ConnectionStateIllustration({
  transportEnvironment,
  lifecycle,
}: ConnectionStateIllustrationProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(1);

  const isDemo = transportEnvironment === 'mock';
  const isConnected = isDemo || lifecycle === 'connected';
  const isTransient =
    !isDemo && (lifecycle === 'connecting' || lifecycle === 'reconnecting');

  useEffect(() => {
    if ((isConnected || isTransient) && !reduceMotion) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(0.45, { duration: isTransient ? 380 : 900 }),
          withTiming(1, { duration: isTransient ? 380 : 900 })
        ),
        -1,
        false
      );
    } else {
      pulse.value = withTiming(1, { duration: 150 });
    }
  }, [isConnected, isTransient, reduceMotion, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  const linkColor = isConnected
    ? theme.colors.statusOnline
    : isTransient
      ? theme.colors.statusWarning
      : theme.colors.statusOffline;

  return (
    <View
      style={[
        styles.box,
        {
          backgroundColor: theme.colors.surfaceRecessed,
          borderColor: theme.colors.borderSubtle,
          borderRadius: theme.radii.md,
        },
      ]}
    >
      <Animated.View style={[styles.svgWrap, pulseStyle]}>
        <Svg width="260" height="46" viewBox="0 0 260 46">
          {/* Left Node: Mobile App */}
          <Rect
            x="14"
            y="9"
            width="24"
            height="28"
            rx="5"
            fill={theme.colors.surface}
            stroke={theme.colors.accent}
            strokeWidth="1.8"
          />
          <Circle cx="26" cy="32" r="1.5" fill={theme.colors.accent} />

          {/* Link 1 */}
          <Line
            x1="40"
            y1="23"
            x2="108"
            y2="23"
            stroke={linkColor}
            strokeWidth="2"
            strokeDasharray={isConnected ? undefined : '4,4'}
          />

          {/* Center Node: WSS Broker / Demo Engine */}
          <Circle
            cx="130"
            cy="23"
            r="16"
            fill={theme.colors.surface}
            stroke={linkColor}
            strokeWidth="1.8"
          />
          <Circle cx="130" cy="23" r="5" fill={linkColor} />

          {/* Link 2 */}
          <Line
            x1="152"
            y1="23"
            x2="212"
            y2="23"
            stroke={linkColor}
            strokeWidth="2"
            strokeDasharray={isConnected ? undefined : '4,4'}
          />

          {/* Right Node: 4-Channel Power Strip */}
          <Rect
            x="214"
            y="13"
            width="34"
            height="20"
            rx="4"
            fill={theme.colors.surface}
            stroke={linkColor}
            strokeWidth="1.8"
          />
          {[221, 228, 235, 242].map((cx) => (
            <Circle key={cx} cx={cx} cy="23" r="2" fill={linkColor} />
          ))}
        </Svg>
      </Animated.View>

      <Typography variant="mono" tone="secondary" align="center" style={{ fontSize: 10 }}>
        {isDemo
          ? t('dashboard:header.demoMode')
          : `${t('common:status.' + lifecycle)} · WSS TLS`}
      </Typography>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 4,
  },
  svgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
