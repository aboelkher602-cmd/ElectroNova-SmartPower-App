export const animations = {
  /** Crisp physical switch detent spring */
  springTactile: {
    damping: 18,
    stiffness: 340,
    mass: 0.75,
  },
  /** Smooth structural transition (sheets, state shifts) */
  springSmooth: {
    damping: 24,
    stiffness: 220,
    mass: 0.9,
  },
  /** Standard timing durations in milliseconds */
  duration: {
    instant: 90,
    fast: 160,
    normal: 240,
    slow: 380,
    pulse: 1200,
  },
  /** Tactile scale factors */
  pressScale: {
    subtle: 0.985,
    button: 0.96,
    actuator: 0.93,
  },
} as const;
