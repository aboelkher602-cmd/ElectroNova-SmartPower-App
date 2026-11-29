import React from 'react';
import { View, type ViewProps, type ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';

export type SurfaceVariant = 'default' | 'recessed' | 'elevated' | 'transparent';

export interface SurfaceProps extends ViewProps {
  variant?: SurfaceVariant;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'sm' | 'md' | 'lg' | 'xl';
  bordered?: boolean;
  shadow?: boolean;
}

export function Surface({
  variant = 'default',
  padding = 'md',
  radius = 'lg',
  bordered = true,
  shadow = false,
  style,
  children,
  ...rest
}: SurfaceProps) {
  const theme = useTheme();

  const backgroundColor = {
    default: theme.colors.surface,
    recessed: theme.colors.surfaceRecessed,
    elevated: theme.colors.surfaceElevated,
    transparent: 'transparent',
  }[variant];

  const paddingValue = {
    none: 0,
    sm: theme.spacing.sm,
    md: theme.spacing.md,
    lg: theme.spacing.lg,
  }[padding];

  const surfaceStyle: ViewStyle = {
    backgroundColor,
    padding: paddingValue,
    borderRadius: theme.radii[radius],
    borderWidth: bordered ? 1 : 0,
    borderColor:
      variant === 'recessed'
        ? theme.colors.borderSubtle
        : theme.colors.borderDefault,
    ...(bordered && theme.isDark && variant !== 'recessed'
      ? {
          borderTopWidth: 1,
          borderTopColor: 'rgba(255, 255, 255, 0.12)',
        }
      : null),
  };

  return (
    <View
      style={[surfaceStyle, shadow ? theme.shadows.subtle : undefined, style]}
      {...rest}
    >
      {children}
    </View>
  );
}
