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
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';

/**
 * Subtle animated skeleton card displayed during device synchronization.
 */
export function SkeletonCard({ lines = 2 }: { lines?: number }) {
  const theme = useTheme();
  const { rowDirection } = useTranslation();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(0.6);

  useEffect(() => {
    if (!reduceMotion) {
      opacity.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 750 }),
          withTiming(0.45, { duration: 750 })
        ),
        -1,
        false
      );
    }
  }, [reduceMotion, opacity]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        styles.card,
        {
          flexDirection: rowDirection,
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.borderSubtle,
          borderRadius: theme.radii.lg,
        },
        pulseStyle,
      ]}
    >
      <View
        style={[
          styles.avatar,
          { backgroundColor: theme.colors.surfaceElevated },
        ]}
      />
      <View style={styles.linesCol}>
        <View
          style={[
            styles.barPrimary,
            { backgroundColor: theme.colors.surfaceElevated },
          ]}
        />
        {lines > 1 ? (
          <View
            style={[
              styles.barSecondary,
              { backgroundColor: theme.colors.surfaceRecessed },
            ]}
          />
        ) : null}
      </View>
      <View
        style={[
          styles.pill,
          { backgroundColor: theme.colors.surfaceElevated },
        ]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    padding: 16,
    borderWidth: 1,
    gap: 12,
    marginBottom: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
  },
  linesCol: {
    flex: 1,
    gap: 8,
  },
  barPrimary: {
    width: '62%',
    height: 14,
    borderRadius: 6,
  },
  barSecondary: {
    width: '40%',
    height: 11,
    borderRadius: 5,
  },
  pill: {
    width: 48,
    height: 48,
    borderRadius: 14,
  },
});
