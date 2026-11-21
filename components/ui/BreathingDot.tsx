import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../../hooks/useReducedMotion';

export interface BreathingDotProps {
  color: string;
  active?: boolean;
  fast?: boolean;
  size?: number;
}

/**
 * Living status indicator dot with a soft breathing halo when active.
 */
export function BreathingDot({
  color,
  active = true,
  fast = false,
  size = 7,
}: BreathingDotProps) {
  const reduceMotion = useReducedMotion();
  const haloScale = useSharedValue(1);
  const haloOpacity = useSharedValue(0.45);

  useEffect(() => {
    if (active && !reduceMotion) {
      const duration = fast ? 520 : 1400;
      haloScale.value = withRepeat(
        withSequence(
          withTiming(1.9, { duration }),
          withTiming(1, { duration })
        ),
        -1,
        false
      );
      haloOpacity.value = withRepeat(
        withSequence(
          withTiming(0.1, { duration }),
          withTiming(0.5, { duration })
        ),
        -1,
        false
      );
    } else {
      haloScale.value = withTiming(1, { duration: 180 });
      haloOpacity.value = withTiming(0, { duration: 180 });
    }
  }, [active, fast, reduceMotion, haloScale, haloOpacity]);

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: haloScale.value }],
    opacity: haloOpacity.value,
  }));

  return (
    <View
      style={[
        styles.wrap,
        {
          width: size * 2,
          height: size * 2,
        },
      ]}
    >
      {active ? (
        <Animated.View
          style={[
            styles.halo,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: color,
            },
            haloStyle,
          ]}
        />
      ) : null}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  halo: {
    position: 'absolute',
  },
});
