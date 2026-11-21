import type { AccentColorId, ResolvedThemeMode } from '../types';

export interface AccentToken {
  id: AccentColorId;
  label: string;
  dark: string;
  darkMuted: string;
  darkGlow: string;
  light: string;
  lightMuted: string;
  lightGlow: string;
  onAccent: string;
}

/**
 * Electronova Brand Color System
 * Extracted directly from the Electronova visual identity:
 * - Primary: Electric Blue Glow (#2997FF / #00C6FF)
 * - Secondary: Metallic Silver (#C8D4E6)
 * - Accent: Energy Gold (#F5B041)
 * - Dark Surface: Deep Space Navy (#060A14 / #10192D / #17233D)
 */
export const ACCENT_PRESETS: Record<AccentColorId, AccentToken> = {
  cobalt: {
    id: 'cobalt',
    label: 'Electric Blue',
    dark: '#2997FF',
    darkMuted: 'rgba(41, 151, 255, 0.16)',
    darkGlow: 'rgba(41, 151, 255, 0.36)',
    light: '#0066CC',
    lightMuted: 'rgba(0, 102, 204, 0.12)',
    lightGlow: 'rgba(0, 102, 204, 0.24)',
    onAccent: '#FFFFFF',
  },
  cyan: {
    id: 'cyan',
    label: 'Nova Cyan',
    dark: '#00C6FF',
    darkMuted: 'rgba(0, 198, 255, 0.16)',
    darkGlow: 'rgba(0, 198, 255, 0.34)',
    light: '#007B9E',
    lightMuted: 'rgba(0, 123, 158, 0.12)',
    lightGlow: 'rgba(0, 123, 158, 0.24)',
    onAccent: '#03141C',
  },
  amber: {
    id: 'amber',
    label: 'Energy Gold',
    dark: '#F59E0B',
    darkMuted: 'rgba(245, 158, 11, 0.16)',
    darkGlow: 'rgba(245, 158, 11, 0.34)',
    light: '#B46900',
    lightMuted: 'rgba(180, 105, 0, 0.12)',
    lightGlow: 'rgba(180, 105, 0, 0.22)',
    onAccent: '#140B00',
  },
  emerald: {
    id: 'emerald',
    label: 'Signal Emerald',
    dark: '#10B981',
    darkMuted: 'rgba(16, 185, 129, 0.16)',
    darkGlow: 'rgba(16, 185, 129, 0.34)',
    light: '#0B7A4B',
    lightMuted: 'rgba(11, 122, 75, 0.12)',
    lightGlow: 'rgba(11, 122, 75, 0.24)',
    onAccent: '#02150D',
  },
  coral: {
    id: 'coral',
    label: 'Energy Orange',
    dark: '#FB923C',
    darkMuted: 'rgba(251, 146, 60, 0.16)',
    darkGlow: 'rgba(251, 146, 60, 0.34)',
    light: '#C25E00',
    lightMuted: 'rgba(194, 94, 0, 0.12)',
    lightGlow: 'rgba(194, 94, 0, 0.22)',
    onAccent: '#1A0B02',
  },
  violet: {
    id: 'violet',
    label: 'Ion Violet',
    dark: '#8B5CF6',
    darkMuted: 'rgba(139, 92, 246, 0.16)',
    darkGlow: 'rgba(139, 92, 246, 0.34)',
    light: '#613DC4',
    lightMuted: 'rgba(97, 61, 196, 0.12)',
    lightGlow: 'rgba(97, 61, 196, 0.22)',
    onAccent: '#FFFFFF',
  },
};

export const ACCENT_LIST: AccentToken[] = Object.values(ACCENT_PRESETS);

export interface ColorPalette {
  /** Base screen background (Deep Space Navy in Dark Mode) */
  canvas: string;
  /** Recessed surface (orbital socket wells, tab bar, segmented track) */
  surfaceRecessed: string;
  /** Primary engineered hardware module surface */
  surface: string;
  /** Higher elevation / metallic-rimmed interactive surface */
  surfaceElevated: string;
  /** Subtle pressed state overlay */
  surfacePressed: string;

  /** Metallic Silver & Electric Blue structural borders */
  borderSubtle: string;
  borderDefault: string;
  borderStrong: string;

  /** Typography inks (Metallic Silver & Pure White — WCAG AA compliant) */
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;

  /** Active Electronova brand accent (Electric Blue Glow by default) */
  accent: string;
  accentMuted: string;
  accentGlow: string;
  onAccent: string;

  /** Electronova Secondary & Energy Gold brand tokens */
  electricBlue: string;
  electricBlueGlow: string;
  metallicSilver: string;
  energyGold: string;
  energyGoldMuted: string;

  /** Semantic hardware states */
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

  /** Hardware chassis / LED slit details */
  ledOff: string;
  socketWell: string;
  overlayBackdrop: string;
}

export function buildColorPalette(
  mode: ResolvedThemeMode,
  accentId: AccentColorId = 'cobalt'
): ColorPalette {
  const accent = ACCENT_PRESETS[accentId] ?? ACCENT_PRESETS.cobalt;

  if (mode === 'dark') {
    return {
      // High-Contrast Obsidian & Carbon Surface Hierarchy
      canvas: '#06070A',
      surfaceRecessed: '#0C0E14',
      surface: '#111318',
      surfaceElevated: '#181B22',
      surfacePressed: '#20242E',

      // Crisp hairline borders separating obsidian layers
      borderSubtle: 'rgba(255, 255, 255, 0.08)',
      borderDefault: 'rgba(255, 255, 255, 0.12)',
      borderStrong: 'rgba(255, 255, 255, 0.22)',

      // Pure Crisp White & Cool Silver Typography
      textPrimary: '#FFFFFF',
      textSecondary: '#A1A8B8',
      textTertiary: '#7E8698',
      textInverse: '#06070A',

      accent: accent.dark,
      accentMuted: accent.darkMuted,
      accentGlow: accent.darkGlow,
      onAccent: accent.onAccent,

      electricBlue: '#2997FF',
      electricBlueGlow: 'rgba(41, 151, 255, 0.36)',
      metallicSilver: '#C8D4E6',
      energyGold: '#F59E0B',
      energyGoldMuted: 'rgba(245, 158, 11, 0.16)',

      statusOnline: '#10B981',
      statusOnlineMuted: 'rgba(16, 185, 129, 0.16)',
      statusOffline: '#A1A8B8',
      statusOfflineMuted: 'rgba(161, 168, 184, 0.14)',
      statusPending: '#F59E0B',
      statusPendingMuted: 'rgba(245, 158, 11, 0.16)',
      statusError: '#F43F5E',
      statusErrorMuted: 'rgba(244, 63, 94, 0.16)',
      statusWarning: '#F59E0B',
      statusWarningMuted: 'rgba(245, 158, 11, 0.16)',

      ledOff: '#262B36',
      socketWell: '#090B10',
      overlayBackdrop: 'rgba(0, 0, 0, 0.82)',
    };
  }

  return {
    canvas: '#F2F5FA',
    surfaceRecessed: '#E6ECF5',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    surfacePressed: '#DCE5F2',

    borderSubtle: '#DCE4F0',
    borderDefault: '#C5D2E6',
    borderStrong: '#8FA6C9',

    textPrimary: '#0A1224',
    textSecondary: '#3E4E68',
    textTertiary: '#5E718D',
    textInverse: '#FFFFFF',

    accent: accent.light,
    accentMuted: accent.lightMuted,
    accentGlow: accent.lightGlow,
    onAccent: '#FFFFFF',

    electricBlue: '#0066CC',
    electricBlueGlow: 'rgba(0, 102, 204, 0.24)',
    metallicSilver: '#64748B',
    energyGold: '#B46900',
    energyGoldMuted: 'rgba(180, 105, 0, 0.12)',

    statusOnline: '#0B7A4B',
    statusOnlineMuted: 'rgba(11, 122, 75, 0.12)',
    statusOffline: '#5E718D',
    statusOfflineMuted: 'rgba(94, 113, 141, 0.13)',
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
): { color: string; muted: string; glow: string; onAccent: string } {
  const token = ACCENT_PRESETS[accentId] ?? ACCENT_PRESETS.cobalt;
  if (mode === 'dark') {
    return {
      color: token.dark,
      muted: token.darkMuted,
      glow: token.darkGlow,
      onAccent: token.onAccent,
    };
  }
  return {
    color: token.light,
    muted: token.lightMuted,
    glow: token.lightGlow,
    onAccent: '#FFFFFF',
  };
}
