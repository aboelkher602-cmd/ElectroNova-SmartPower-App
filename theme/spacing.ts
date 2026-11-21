/**
 * Standardized 8pt Spatial System
 */
export const spacing = {
  xxs: 4, // 0.5x
  xs: 8, // 1x
  sm: 12, // 1.5x
  md: 16, // 2x
  lg: 24, // 3x
  xl: 32, // 4x
  xxl: 40, // 5x
  xxxl: 48, // 6x
} as const;

export const layout = {
  screenPaddingHorizontal: 16,
  sectionGap: 24,
  itemGap: 16,
  maxContentWidth: 640,
  tabBarHeight: 64,
  minTouchTarget: 48,
} as const;
