import { Platform, type TextStyle } from 'react-native';

const fontRegular = Platform.select({
  web: '"IBM Plex Sans Arabic", "Cairo", "Tajawal", system-ui, -apple-system, sans-serif',
  default: 'IBMPlexSansArabic_400Regular',
});

const fontMedium = Platform.select({
  web: '"IBM Plex Sans Arabic", "Cairo", "Tajawal", system-ui, -apple-system, sans-serif',
  default: 'IBMPlexSansArabic_500Medium',
});

const fontSemiBold = Platform.select({
  web: '"IBM Plex Sans Arabic", "Cairo", "Tajawal", system-ui, -apple-system, sans-serif',
  default: 'IBMPlexSansArabic_600SemiBold',
});

const fontBold = Platform.select({
  web: '"IBM Plex Sans Arabic", "Cairo", "Tajawal", system-ui, -apple-system, sans-serif',
  default: 'IBMPlexSansArabic_700Bold',
});

export const ARABIC_FONT_STACK = [
  'IBM Plex Sans Arabic',
  'IBMPlexSansArabic_400Regular',
  'IBMPlexSansArabic_500Medium',
  'IBMPlexSansArabic_600SemiBold',
  'IBMPlexSansArabic_700Bold',
  'Cairo',
  'Tajawal',
] as const;

/**
 * Production Typography System — Powered by IBM Plex Sans Arabic
 * Hierarchy:
 * - Display: 32 / Bold
 * - Page Titles (title): 28 / Bold
 * - Section Titles (sectionTitle): 22 / SemiBold
 * - Card Titles (headline): 18 / SemiBold
 * - Subheadline: 16 / SemiBold
 * - Body: 15 / Normal
 * - Small Description (small): 13 / Regular
 * - Captions (caption): 12 / Medium
 */
export const typography = {
  display: {
    fontFamily: fontBold,
    fontSize: 32,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  title: {
    fontFamily: fontBold,
    fontSize: 28,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.3,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  sectionTitle: {
    fontFamily: fontSemiBold,
    fontSize: 22,
    lineHeight: 30,
    fontWeight: '600',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  headline: {
    fontFamily: fontSemiBold,
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '600',
    letterSpacing: -0.1,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  subheadline: {
    fontFamily: fontSemiBold,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  body: {
    fontFamily: fontRegular,
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '400',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  bodyMedium: {
    fontFamily: fontMedium,
    fontSize: 15,
    lineHeight: 23,
    fontWeight: '500',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  small: {
    fontFamily: fontRegular,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
    letterSpacing: 0,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  caption: {
    fontFamily: fontMedium,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    letterSpacing: 0.1,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  overline: {
    fontFamily: fontSemiBold,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  mono: {
    fontFamily: fontSemiBold,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
    letterSpacing: 0.4,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,

  monoLarge: {
    fontFamily: fontBold,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: 0.3,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,
} as const;

export type TypographyVariant = keyof typeof typography;
