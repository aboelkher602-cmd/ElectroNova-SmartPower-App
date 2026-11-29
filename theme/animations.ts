export const animations = {
  /** Crisp physical switch detent spring (snappy instant response) */
  springTactile: {
    damping: 18,
    stiffness: 260,
    mass: 0.6,
  },
  /** Smooth structural transition (sheets, state shifts) */
  springSmooth: {
    damping: 22,
    stiffness: 240,
    mass: 0.75,
  },
  /** Standard timing durations in milliseconds */
  duration: {
    instant: 80,
    fast: 140,
    normal: 220,
    slow: 340,
    pulse: 1200,
  },
  /** Tactile scale factors */
  pressScale: {
    subtle: 0.985,
    button: 0.96,
    actuator: 0.93,
  },
} as const;
