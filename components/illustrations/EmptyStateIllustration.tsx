import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';

/**
 * Subtle animated telemetry waveform / radar ring rendered inside EmptyState
 * so empty activity or schedule views communicate live standby monitoring.
 */
export function EmptyStateIllustration({
  children,
}: {
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const ringPulse = useSharedValue(1);

  useEffect(() => {
    if (!reduceMotion) {
      ringPulse.value = withRepeat(
        withSequence(
          withTiming(0.45, { duration: 1100 }),
          withTiming(1, { duration: 1100 })
        ),
        -1,
        false
      );
    }
  }, [reduceMotion, ringPulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: ringPulse.value,
  }));

  return (
    <View style={styles.wrap}>
      <Animated.View style={[styles.svgLayer, animStyle]} pointerEvents="none">
        <Svg width="96" height="96" viewBox="0 0 96 96">
          <Circle
            cx="48"
            cy="48"
            r="44"
            fill="none"
            stroke={theme.colors.borderDefault}
            strokeWidth="1"
            strokeDasharray="3,4"
          />
          <Circle
            cx="48"
            cy="48"
            r="34"
            fill={theme.colors.accentMuted}
            stroke={theme.colors.accent}
            strokeWidth="1.2"
          />
          <Path
            d="M 14 48 L 28 48 L 33 38 L 40 58 L 46 44 L 52 52 L 58 48 L 82 48"
            fill="none"
            stroke={theme.colors.borderStrong}
            strokeWidth="1.2"
          />
        </Svg>
      </Animated.View>
      <View
        style={[
          styles.iconBox,
          {
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderDefault,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    position: 'relative',
  },
  svgLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 50,
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
