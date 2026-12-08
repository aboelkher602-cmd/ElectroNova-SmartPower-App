import React, { memo } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type StyleProp,
  StyleSheet,
  type TextProps,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { Typography } from './Typography';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  spinnerColor?: string;
  fullWidth?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  adjustsFontSizeToFit?: boolean;
  ellipsizeMode?: TextProps['ellipsizeMode'];
  accessibilityLabel?: string;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const Button = memo(function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  spinnerColor,
  fullWidth = false,
  icon,
  style,
  labelStyle,
  adjustsFontSizeToFit,
  ellipsizeMode,
  accessibilityLabel,
}: ButtonProps) {
  const theme = useTheme();
  const { isRTL } = useTranslation();
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const isDisabled = disabled || loading;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  // Minimum 44-56dp height with hitSlop ensuring >= 48dp accessible touch target
  const height = { sm: 44, md: 48, lg: 56 }[size];
  const paddingHorizontal = { sm: 16, md: 18, lg: 20 }[size];

  const palette = {
    primary: {
      bg: theme.colors.accent,
      border: theme.colors.accent,
      text: theme.colors.onAccent,
    },
    secondary: {
      bg: theme.colors.surfaceElevated,
      border: theme.colors.borderDefault,
      text: theme.colors.textPrimary,
    },
    ghost: {
      bg: 'transparent',
      border: 'transparent',
      text: theme.colors.textSecondary,
    },
    danger: {
      bg: theme.colors.statusErrorMuted,
      border: theme.colors.statusError,
      text: theme.colors.statusError,
    },
  }[variant];

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={isDisabled}
      unstable_pressDelay={0}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPressIn={() => {
        if (!isDisabled && !reduceMotion) {
          scale.value = withSpring(
            theme.animations.pressScale.button,
            theme.animations.springTactile
          );
        }
      }}
      onPressOut={() => {
        if (!reduceMotion) {
          scale.value = withSpring(1, theme.animations.springTactile);
        }
      }}
      style={[
        styles.base,
        {
          minHeight: height,
          paddingHorizontal,
          borderRadius: theme.radii.md,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          borderWidth: variant === 'ghost' ? 0 : 1,
          opacity: disabled && !loading ? 0.5 : 1,
          alignSelf: fullWidth ? 'stretch' : 'auto',
        },
        animatedStyle,
        style,
      ]}
    >
      <View
        style={[
          styles.content,
          { flexDirection: isRTL ? 'row-reverse' : 'row' },
        ]}
      >
        {loading ? (
          <View style={styles.spinnerSlot}>
            <ActivityIndicator
              size="small"
              color={spinnerColor ?? palette.text}
              style={styles.spinner}
            />
          </View>
        ) : icon ? (
          <View style={styles.iconSlot}>{icon}</View>
        ) : null}
        <Typography
          variant={size === 'sm' ? 'small' : 'subheadline'}
          color={loading && spinnerColor ? spinnerColor : palette.text}
          align="center"
          numberOfLines={1}
          adjustsFontSizeToFit={adjustsFontSizeToFit}
          ellipsizeMode={ellipsizeMode}
          allowFontScaling={false}
          style={[styles.label, labelStyle]}
        >
          {label}
        </Typography>
      </View>
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    flexShrink: 1,
  },
  iconSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  spinnerSlot: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  spinner: {
    width: 20,
    height: 20,
  },
  label: {
    fontWeight: '600',
    flexShrink: 1,
  },
});
