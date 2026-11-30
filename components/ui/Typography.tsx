import React from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import type { TypographyVariant } from '../../theme/typography';
import {
  containsArabicText,
  localizeDisplayText,
} from '../../utils/localizeDisplayText';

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

const ANDROID_WEIGHT_FONT_MAP: Record<string, string> = {
  '400': 'IBMPlexSansArabic_400Regular',
  normal: 'IBMPlexSansArabic_400Regular',
  '500': 'IBMPlexSansArabic_500Medium',
  '600': 'IBMPlexSansArabic_600SemiBold',
  '700': 'IBMPlexSansArabic_700Bold',
  '800': 'IBMPlexSansArabic_700Bold',
  '900': 'IBMPlexSansArabic_700Bold',
  bold: 'IBMPlexSansArabic_700Bold',
};

function sanitizeEnglishChildren(node: React.ReactNode): React.ReactNode {
  if (typeof node === 'string') {
    return containsArabicText(node)
      ? localizeDisplayText(node, { lang: 'en' })
      : node;
  }
  if (Array.isArray(node)) {
    return node.map((item) => sanitizeEnglishChildren(item));
  }
  return node;
}

export function Typography({
  variant = 'body',
  tone = 'primary',
  color,
  align,
  style,
  allowFontScaling,
  textBreakStrategy,
  android_hyphenationFrequency,
  adjustsFontSizeToFit,
  minimumFontScale,
  numberOfLines,
  children,
  ...rest
}: TypographyProps) {
  const theme = useTheme();
  const { isRTL, textAlign, writingDirection } = useTranslation();
  const safeChildren = isRTL ? children : sanitizeEnglishChildren(children);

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

  const isAndroid = Platform.OS === 'android';
  let androidFontOverride: TextStyle | null = null;

  if (isAndroid) {
    const flattened = style ? StyleSheet.flatten(style) : undefined;
    const explicitWeight = flattened?.fontWeight
      ? String(flattened.fontWeight)
      : undefined;
    const mappedFontFamily =
      !flattened?.fontFamily && explicitWeight
        ? ANDROID_WEIGHT_FONT_MAP[explicitWeight]
        : undefined;

    const preserveTabularNums =
      variant === 'mono' ||
      variant === 'monoLarge' ||
      (Array.isArray(flattened?.fontVariant) &&
        flattened.fontVariant.includes('tabular-nums'));

    androidFontOverride = {
      ...(mappedFontFamily ? { fontFamily: mappedFontFamily } : null),
      fontWeight: undefined,
      fontVariant: preserveTabularNums ? ['tabular-nums'] : undefined,
      letterSpacing: 0,
      includeFontPadding: false,
    };
  }

  // On Android, when numberOfLines={1} is passed, enable adjustsFontSizeToFit so a 1-2px
  // custom-font glyph overhang scales imperceptibly instead of truncating with "..."
  const resolvedAdjustsFit =
    adjustsFontSizeToFit ?? (isAndroid && numberOfLines === 1 ? true : undefined);
  const resolvedMinScale =
    minimumFontScale ?? (isAndroid && resolvedAdjustsFit ? 0.85 : undefined);

  return (
    <Text
      allowFontScaling={allowFontScaling ?? (isAndroid ? false : undefined)}
      textBreakStrategy={
        textBreakStrategy ?? (isAndroid ? 'simple' : undefined)
      }
      android_hyphenationFrequency={
        android_hyphenationFrequency ?? (isAndroid ? 'none' : undefined)
      }
      numberOfLines={numberOfLines}
      adjustsFontSizeToFit={resolvedAdjustsFit}
      minimumFontScale={resolvedMinScale}
      style={[
        baseVariantStyle,
        // Prevent non-zero letterSpacing from breaking Arabic connected glyphs
        isRTL ? { letterSpacing: 0 } : null,
        {
          color: resolvedColor,
          textAlign: resolvedTextAlign,
          writingDirection,
        },
        style,
        androidFontOverride,
      ]}
      {...rest}
    >
      {safeChildren}
    </Text>
  );
}
