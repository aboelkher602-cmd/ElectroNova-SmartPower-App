import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useHaptics } from '../../hooks/useHaptics';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { getNativeDirectionStyle, getWebDirProp } from '../../utils/direction';

export interface SwitchProps {
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  accentColor?: string;
  accessibilityLabel?: string;
}

const TRACK_WIDTH = 50;
const TRACK_HEIGHT = 30;
const THUMB_SIZE = 24;
const THUMB_TRAVEL = TRACK_WIDTH - THUMB_SIZE - 6;

export function Switch({
  value,
  onValueChange,
  disabled = false,
  accentColor,
  accessibilityLabel,
}: SwitchProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(value ? 1 : 0);
  const scale = useSharedValue(1);

  const activeColor = accentColor ?? theme.colors.accent;
  const inactiveTrack = theme.colors.surfaceRecessed;
  const inactiveBorder = theme.colors.borderDefault;

  useEffect(() => {
    progress.value = withSpring(
      value ? 1 : 0,
      theme.animations.springTactile
    );
  }, [value, progress, theme.animations.springTactile]);

  const trackStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [inactiveTrack, activeColor]
    ),
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      [inactiveBorder, activeColor]
    ),
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * THUMB_TRAVEL }],
  }));

  return (
    <Pressable
      onPress={() => {
        if (disabled) return;
        haptics.triggerSelection();
        onValueChange(!value);
      }}
      onPressIn={() => {
        if (!disabled && !reduceMotion) {
          scale.value = withSpring(0.94, theme.animations.springTactile);
        }
      }}
      onPressOut={() => {
        if (!reduceMotion) {
          scale.value = withSpring(1, theme.animations.springTactile);
        }
      }}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value, disabled }}
      hitSlop={8}
      style={[
        styles.touchTarget,
        { opacity: disabled ? 0.45 : 1 },
      ]}
    >
      <Animated.View
        {...getWebDirProp('ltr')}
        style={[styles.track, getNativeDirectionStyle('ltr'), trackStyle]}
      >
        <Animated.View
          style={[
            styles.thumb,
            {
              backgroundColor: value
                ? '#FFFFFF'
                : theme.colors.textSecondary,
            },
            thumbStyle,
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  touchTarget: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: 2,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
  },
});
