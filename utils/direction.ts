import { Platform, type ViewStyle } from 'react-native';

/**
 * Returns HTML `dir` attribute on web without triggering React Native Web's
 * `Invalid style property of "direction"` validation error.
 */
export function getWebDirProp(dir: 'ltr' | 'rtl'): Record<string, string> {
  return Platform.OS === 'web' ? { dir } : {};
}

/**
 * Returns Yoga's `direction` style property on native platforms only.
 * Returns `null` on web so React Native Web never validates `direction` as a style.
 */
export function getNativeDirectionStyle(
  dir: 'ltr' | 'rtl'
): ViewStyle | null {
  return Platform.OS !== 'web' ? { direction: dir } : null;
}
