import type { AccentColorId, ResolvedThemeMode } from '../types';
import { animations } from './animations';
import {
  ACCENT_LIST,
  ACCENT_PRESETS,
  buildColorPalette,
  resolveAccentColor,
  type ColorPalette,
} from './colors';
import { radii } from './radii';
import { buildShadows, type ShadowTokens } from './shadows';
import { layout, spacing } from './spacing';
import { typography } from './typography';

export interface AppTheme {
  mode: ResolvedThemeMode;
  isDark: boolean;
  accentId: AccentColorId;
  accent: string;
  accentMuted: string;
  accentGlow: string;
  accentBorder: string;
  onAccent: string;
  colors: ColorPalette;
  typography: typeof typography;
  spacing: typeof spacing;
  layout: typeof layout;
  radii: typeof radii;
  shadows: ShadowTokens;
  animations: typeof animations;
}

export function createTheme(
  mode: ResolvedThemeMode,
  accentId: AccentColorId = 'amber'
): AppTheme {
  const colors = buildColorPalette(mode, accentId);
  return {
    mode,
    isDark: mode === 'dark',
    accentId,
    accent: colors.accent,
    accentMuted: colors.accentMuted,
    accentGlow: colors.accentGlow,
    accentBorder: colors.accentBorder,
    onAccent: colors.onAccent,
    colors,
    typography,
    spacing,
    layout,
    radii,
    shadows: buildShadows(mode),
    animations,
  };
}

export {
  ACCENT_LIST,
  ACCENT_PRESETS,
  animations,
  layout,
  radii,
  resolveAccentColor,
  spacing,
  typography,
};
