import type { AccentColorId, ResolvedThemeMode } from '../types';

export interface AccentToken {
  id: AccentColorId;
  label: string;
  dark: string;
  darkMuted: string;
  darkGlow: string;
  darkBorder: string;
  light: string;
  lightMuted: string;
  lightGlow: string;
  lightBorder: string;
  onAccent: string;
}

/**
 * Electronova Brand & Reactive Accent System
 * Supports live user selection across all 6 LED accents in Dark & Light modes.
 * Default preset: Refined Warm Amber/Gold (#F59E0B).
 */
export const ACCENT_PRESETS: Record<AccentColorId, AccentToken> = {
  cobalt: {
    id: 'cobalt',
    label: 'Electric Blue',
    dark: '#2997FF',
    darkMuted: 'rgba(41, 151, 255, 0.16)',
    darkGlow: 'rgba(41, 151, 255, 0.36)',
    darkBorder: 'rgba(41, 151, 255, 0.46)',
    light: '#0066CC',
    lightMuted: 'rgba(0, 102, 204, 0.12)',
    lightGlow: 'rgba(0, 102, 204, 0.24)',
    lightBorder: 'rgba(0, 102, 204, 0.34)',
    onAccent: '#FFFFFF',
  },
  cyan: {
    id: 'cyan',
    label: 'Nova Cyan',
    dark: '#00C6FF',
    darkMuted: 'rgba(0, 198, 255, 0.16)',
    darkGlow: 'rgba(0, 198, 255, 0.34)',
    darkBorder: 'rgba(0, 198, 255, 0.44)',
    light: '#007B9E',
    lightMuted: 'rgba(0, 123, 158, 0.12)',
    lightGlow: 'rgba(0, 123, 158, 0.24)',
    lightBorder: 'rgba(0, 123, 158, 0.34)',
    onAccent: '#03141C',
  },
  amber: {
    id: 'amber',
    label: 'Energy Gold',
    dark: '#F59E0B',
    darkMuted: 'rgba(245, 158, 11, 0.16)',
    darkGlow: 'rgba(245, 158, 11, 0.34)',
    darkBorder: 'rgba(245, 158, 11, 0.44)',
    light: '#B46900',
    lightMuted: 'rgba(180, 105, 0, 0.12)',
    lightGlow: 'rgba(180, 105, 0, 0.22)',
    lightBorder: 'rgba(180, 105, 0, 0.34)',
    onAccent: '#140B00',
  },
  emerald: {
    id: 'emerald',
    label: 'Signal Emerald',
    dark: '#10B981',
    darkMuted: 'rgba(16, 185, 129, 0.16)',
    darkGlow: 'rgba(16, 185, 129, 0.34)',
    darkBorder: 'rgba(16, 185, 129, 0.44)',
    light: '#0B7A4B',
    lightMuted: 'rgba(11, 122, 75, 0.12)',
    lightGlow: 'rgba(11, 122, 75, 0.24)',
    lightBorder: 'rgba(11, 122, 75, 0.34)',
    onAccent: '#02150D',
  },
  coral: {
    id: 'coral',
    label: 'Energy Orange',
    dark: '#FB923C',
    darkMuted: 'rgba(251, 146, 60, 0.16)',
    darkGlow: 'rgba(251, 146, 60, 0.34)',
    darkBorder: 'rgba(251, 146, 60, 0.44)',
    light: '#C25E00',
    lightMuted: 'rgba(194, 94, 0, 0.12)',
    lightGlow: 'rgba(194, 94, 0, 0.22)',
    lightBorder: 'rgba(194, 94, 0, 0.34)',
    onAccent: '#1A0B02',
  },
  violet: {
    id: 'violet',
    label: 'Ion Violet',
    dark: '#8B5CF6',
    darkMuted: 'rgba(139, 92, 246, 0.16)',
    darkGlow: 'rgba(139, 92, 246, 0.34)',
    darkBorder: 'rgba(139, 92, 246, 0.46)',
    light: '#613DC4',
    lightMuted: 'rgba(97, 61, 196, 0.12)',
    lightGlow: 'rgba(97, 61, 196, 0.22)',
    lightBorder: 'rgba(97, 61, 196, 0.34)',
    onAccent: '#FFFFFF',
  },
};

export const ACCENT_LIST: AccentToken[] = Object.values(ACCENT_PRESETS);

export interface ColorPalette {
  /** Base screen background (#080A0F Pure Deep Obsidian in Dark Mode) */
  canvas: string;
  /** Recessed surface (#0E121B pure neutral obsidian glass) */
  surfaceRecessed: string;
  /** Primary engineered hardware card surface (#121620) */
  surface: string;
  /** Higher elevation interactive surface / pill (#1A1F2E) */
  surfaceElevated: string;
  /** Subtle pressed state overlay */
  surfacePressed: string;

  /** Structural hairline borders & reactive active edge border */
  borderSubtle: string;
  borderDefault: string;
  borderStrong: string;

  /** Typography inks (WCAG AA compliant) */
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;

  /** Reactive user-selected accent tokens */
  accent: string;
  accentMuted: string;
  accentGlow: string;
  accentBorder: string;
  onAccent: string;

  /** Electronova brand & fixed semantic accents */
  electricBlue: string;
  electricBlueGlow: string;
  metallicSilver: string;
  energyGold: string;
  energyGoldMuted: string;

  /** Independent semantic hardware states (never overridden by theme accent) */
  statusOnline: string;
  statusOnlineMuted: string;
  statusOffline: string;
  statusOfflineMuted: string;
  statusPending: string;
  statusPendingMuted: string;
  statusError: string;
  statusErrorMuted: string;
  statusWarning: string;
  statusWarningMuted: string;

  /** Hardware chassis / LED details */
  ledOff: string;
  socketWell: string;
  overlayBackdrop: string;
}

export function buildColorPalette(
  mode: ResolvedThemeMode,
  accentId: AccentColorId = 'amber'
): ColorPalette {
  const accent = ACCENT_PRESETS[accentId] ?? ACCENT_PRESETS.amber;

  if (mode === 'dark') {
    return {
      // Pure Neutral Deep Obsidian & Smoked-Glass Palette (Zero green/teal cast)
      canvas: '#080A0F',
      surfaceRecessed: '#0E121B',
      surface: '#121620',
      surfaceElevated: '#1A1F2E',
      surfacePressed: '#23293B',

      // Crisp hairline borders separating obsidian layers
      borderSubtle: 'rgba(255, 255, 255, 0.07)',
      borderDefault: 'rgba(255, 255, 255, 0.08)',
      borderStrong: accent.darkBorder,

      // Pure Crisp White & Cool Silver Typography
      textPrimary: '#F8FAFC',
      textSecondary: '#94A3B8',
      textTertiary: '#64748B',
      textInverse: '#080A0F',

      accent: accent.dark,
      accentMuted: accent.darkMuted,
      accentGlow: accent.darkGlow,
      accentBorder: accent.darkBorder,
      onAccent: accent.onAccent,

      electricBlue: '#2997FF',
      electricBlueGlow: 'rgba(41, 151, 255, 0.36)',
      metallicSilver: '#C8D4E6',
      energyGold: '#F59E0B',
      energyGoldMuted: 'rgba(245, 158, 11, 0.16)',

      statusOnline: '#10B981',
      statusOnlineMuted: 'rgba(16, 185, 129, 0.15)',
      statusOffline: '#EF4444',
      statusOfflineMuted: 'rgba(239, 68, 68, 0.15)',
      statusPending: '#F59E0B',
      statusPendingMuted: 'rgba(245, 158, 11, 0.16)',
      statusError: '#EF4444',
      statusErrorMuted: 'rgba(239, 68, 68, 0.15)',
      statusWarning: '#F59E0B',
      statusWarningMuted: 'rgba(245, 158, 11, 0.15)',

      ledOff: '#252B3B',
      socketWell: '#0E121B',
      overlayBackdrop: 'rgba(6, 8, 13, 0.86)',
    };
  }

  return {
    canvas: '#F2F5FA',
    surfaceRecessed: '#E6ECF5',
    surface: '#FFFFFF',
    surfaceElevated: '#F8FAFC',
    surfacePressed: '#DCE5F2',

    borderSubtle: '#DCE4F0',
    borderDefault: '#C5D2E6',
    borderStrong: accent.lightBorder,

    textPrimary: '#0A1224',
    textSecondary: '#3E4E68',
    textTertiary: '#5E718D',
    textInverse: '#FFFFFF',

    accent: accent.light,
    accentMuted: accent.lightMuted,
    accentGlow: accent.lightGlow,
    accentBorder: accent.lightBorder,
    onAccent: '#FFFFFF',

    electricBlue: '#0066CC',
    electricBlueGlow: 'rgba(0, 102, 204, 0.24)',
    metallicSilver: '#64748B',
    energyGold: '#B46900',
    energyGoldMuted: 'rgba(180, 105, 0, 0.12)',

    statusOnline: '#0B7A4B',
    statusOnlineMuted: 'rgba(11, 122, 75, 0.12)',
    statusOffline: '#C82834',
    statusOfflineMuted: 'rgba(200, 40, 52, 0.12)',
    statusPending: '#B46900',
    statusPendingMuted: 'rgba(180, 105, 0, 0.12)',
    statusError: '#C82834',
    statusErrorMuted: 'rgba(200, 40, 52, 0.12)',
    statusWarning: '#B46900',
    statusWarningMuted: 'rgba(180, 105, 0, 0.12)',

    ledOff: '#C5D2E6',
    socketWell: '#EBF0F7',
    overlayBackdrop: 'rgba(10, 18, 36, 0.54)',
  };
}

export function resolveAccentColor(
  accentId: AccentColorId,
  mode: ResolvedThemeMode
): {
  color: string;
  muted: string;
  glow: string;
  border: string;
  onAccent: string;
} {
  const token = ACCENT_PRESETS[accentId] ?? ACCENT_PRESETS.amber;
  if (mode === 'dark') {
    return {
      color: token.dark,
      muted: token.darkMuted,
      glow: token.darkGlow,
      border: token.darkBorder,
      onAccent: token.onAccent,
    };
  }
  return {
    color: token.light,
    muted: token.lightMuted,
    glow: token.lightGlow,
    border: token.lightBorder,
    onAccent: '#FFFFFF',
  };
}
