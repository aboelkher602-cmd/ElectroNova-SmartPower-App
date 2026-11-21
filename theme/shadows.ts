import { Platform, type ViewStyle } from 'react-native';
import type { ResolvedThemeMode } from '../types';

export interface ShadowTokens {
  none: ViewStyle;
  subtle: ViewStyle;
  elevated: ViewStyle;
  sheet: ViewStyle;
}

export function buildShadows(mode: ResolvedThemeMode): ShadowTokens {
  const isDark = mode === 'dark';

  if (Platform.OS === 'web') {
    return {
      none: {},
      subtle: {
        boxShadow: isDark
          ? '0px 2px 10px rgba(0, 0, 0, 0.35)'
          : '0px 2px 10px rgba(15, 20, 27, 0.06)',
      } as ViewStyle,
      elevated: {
        boxShadow: isDark
          ? '0px 10px 28px rgba(0, 0, 0, 0.50)'
          : '0px 8px 24px rgba(15, 20, 27, 0.09)',
      } as ViewStyle,
      sheet: {
        boxShadow: isDark
          ? '0px -12px 40px rgba(0, 0, 0, 0.65)'
          : '0px -8px 32px rgba(15, 20, 27, 0.14)',
      } as ViewStyle,
    };
  }

  return {
    none: {},
    subtle: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: isDark ? 0.32 : 0.06,
      shadowRadius: 8,
      elevation: isDark ? 2 : 1,
    },
    elevated: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: isDark ? 0.44 : 0.09,
      shadowRadius: 18,
      elevation: isDark ? 6 : 4,
    },
    sheet: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: -8 },
      shadowOpacity: isDark ? 0.58 : 0.14,
      shadowRadius: 24,
      elevation: 14,
    },
  };
}
