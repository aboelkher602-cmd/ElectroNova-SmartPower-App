import React from 'react';
import { Text, type TextProps, type TextStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import type { TypographyVariant } from '../../theme/typography';

export type TextTone =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'accent'
  | 'inverse'
  | 'error'
  | 'warning'
  | 'online';

export interface TypographyProps extends TextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
  color?: string;
  align?: TextStyle['textAlign'];
}

export function Typography({
  variant = 'body',
  tone = 'primary',
  color,
  align,
  style,
  children,
  ...rest
}: TypographyProps) {
  const theme = useTheme();
  const { isRTL, textAlign, writingDirection } = useTranslation();

  const resolvedColor =
    color ??
    ({
      primary: theme.colors.textPrimary,
      secondary: theme.colors.textSecondary,
      tertiary: theme.colors.textTertiary,
      accent: theme.colors.accent,
      inverse: theme.colors.textInverse,
      error: theme.colors.statusError,
      warning: theme.colors.statusWarning,
      online: theme.colors.statusOnline,
    }[tone]);

  const baseVariantStyle = theme.typography[variant];
  const resolvedTextAlign: TextStyle['textAlign'] =
    align ?? (isRTL ? 'right' : textAlign);

  return (
    <Text
      style={[
        baseVariantStyle,
        // Prevent non-zero letterSpacing from breaking Arabic connected glyphs on Android
        isRTL ? { letterSpacing: 0 } : null,
        {
          color: resolvedColor,
          textAlign: resolvedTextAlign,
          writingDirection,
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
