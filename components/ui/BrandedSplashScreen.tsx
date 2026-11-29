import React, { memo, useEffect, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Image,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, {
  Easing as ReanimatedEasing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getNativeDirectionStyle, getWebDirProp } from '../../utils/direction';
import { ElectronovaLogo } from './ElectronovaLogo';
import { Typography } from './Typography';

const SPLASH_BG_IMAGE = require('../../assets/electronova-bg.png');

export interface BrandedSplashScreenProps {
  /** Whether app state and fonts have finished loading */
  isReady: boolean;
  /** Minimum splash display time in ms (default: 1450ms) */
  minDurationMs?: number;
  /** Called once the 300ms fade-out transition completes */
  onFinish: () => void;
}

const CHANNEL_ACCENTS = ['#00C6FF', '#F59E0B', '#10B981', '#2997FF'] as const;

interface FloatingParticleSpec {
  leftPct: `${number}%`;
  topPct: `${number}%`;
  size: number;
  color: string;
  driftY: number;
  driftX: number;
  durationMs: number;
  delayMs: number;
}

const FLOATING_PARTICLES: readonly FloatingParticleSpec[] = [
  {
    leftPct: '14%',
    topPct: '24%',
    size: 3.5,
    color: '#00C6FF',
    driftY: -20,
    driftX: 7,
    durationMs: 4400,
    delayMs: 0,
  },
  {
    leftPct: '84%',
    topPct: '28%',
    size: 3,
    color: '#2997FF',
    driftY: -24,
    driftX: -8,
    durationMs: 5000,
    delayMs: 400,
  },
  {
    leftPct: '20%',
    topPct: '68%',
    size: 3,
    color: '#38BDF8',
    driftY: -18,
    driftX: 6,
    durationMs: 4600,
    delayMs: 250,
  },
] as const;

const SPLASH_CSS_ID = 'electronova-splash-css';

const WEB_SPLASH_CSS = `
@keyframes enOrbitCw {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
@keyframes enOrbitCcw {
  from { transform: rotate(0deg); }
  to { transform: rotate(-360deg); }
}
@keyframes enEnergyPulse {
  from { opacity: 0.58; }
  to { opacity: 0.95; }
}
@keyframes enScanBeam {
  0% { transform: translateY(-90px); }
  100% { transform: translateY(calc(100vh + 90px)); }
}
@keyframes enParticle0 {
  0%, 100% { opacity: 0.16; transform: translate(0px, 0px); }
  50% { opacity: 0.65; transform: translate(7px, -20px); }
}
@keyframes enParticle1 {
  0%, 100% { opacity: 0.14; transform: translate(0px, 0px); }
  50% { opacity: 0.62; transform: translate(-8px, -24px); }
}
@keyframes enParticle2 {
  0%, 100% { opacity: 0.15; transform: translate(0px, 0px); }
  50% { opacity: 0.60; transform: translate(6px, -18px); }
}
@keyframes enHeroIn {
  0% { opacity: 0; transform: scale(0.92); }
  75% { opacity: 1; transform: scale(1.015); }
  100% { opacity: 1; transform: scale(1); }
}
@keyframes enStripIn {
  0% { opacity: 0; transform: translateY(18px) scale(0.985); }
  68% { opacity: 1; transform: translateY(-2.5px) scale(1); }
  100% { opacity: 1; transform: translateY(0px) scale(1); }
}
@keyframes enStatusIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0px); }
}
@keyframes enSplashExit {
  from { opacity: 1; transform: scale(1); }
  to { opacity: 0; transform: scale(1.04); }
}
@keyframes enSplashExitReduced {
  from { opacity: 1; }
  to { opacity: 0; }
}

#en-orbit-outer {
  animation: enOrbitCw 26s linear infinite;
}
#en-orbit-inner {
  animation: enOrbitCcw 34s linear infinite;
}
#en-energy-pulse {
  animation: enEnergyPulse 2.8s ease-in-out infinite alternate;
}
#en-scan-beam {
  animation: enScanBeam 4.2s cubic-bezier(0.45, 0, 0.55, 1) infinite;
}
#en-particle-0 {
  animation: enParticle0 4.4s ease-in-out infinite;
}
#en-particle-1 {
  animation: enParticle1 5.0s ease-in-out 0.4s infinite;
}
#en-particle-2 {
  animation: enParticle2 4.6s ease-in-out 0.25s infinite;
}
#en-splash-hero {
  animation: enHeroIn 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
}
#en-splash-strip {
  animation: enStripIn 460ms cubic-bezier(0.22, 1, 0.36, 1) 140ms both;
}
#en-splash-status {
  animation: enStatusIn 360ms ease-out 280ms both;
}
#en-splash-exiting {
  animation: enSplashExit 650ms ease-in-out forwards;
}

[data-testid="en-splash-paused"] #en-orbit-outer,
[data-testid="en-splash-paused"] #en-orbit-inner,
[data-testid="en-splash-paused"] #en-energy-pulse,
[data-testid="en-splash-paused"] #en-scan-beam,
[data-testid="en-splash-paused"] #en-particle-0,
[data-testid="en-splash-paused"] #en-particle-1,
[data-testid="en-splash-paused"] #en-particle-2 {
  animation-play-state: paused !important;
}

[data-testid="en-splash-reduced"] #en-orbit-outer,
[data-testid="en-splash-reduced"] #en-orbit-inner,
[data-testid="en-splash-reduced"] #en-energy-pulse,
[data-testid="en-splash-reduced"] #en-scan-beam,
[data-testid="en-splash-reduced"] #en-particle-0,
[data-testid="en-splash-reduced"] #en-particle-1,
[data-testid="en-splash-reduced"] #en-particle-2 {
  animation: none !important;
}
[data-testid="en-splash-reduced"] #en-energy-pulse {
  opacity: 0.6;
}
[data-testid="en-splash-reduced"] #en-particle-0,
[data-testid="en-splash-reduced"] #en-particle-1,
[data-testid="en-splash-reduced"] #en-particle-2 {
  opacity: 0.28;
}

@media (prefers-reduced-motion: reduce) {
  #en-orbit-outer,
  #en-orbit-inner,
  #en-energy-pulse,
  #en-scan-beam,
  #en-particle-0,
  #en-particle-1,
  #en-particle-2,
  #en-splash-hero,
  #en-splash-strip,
  #en-splash-status {
    animation: none !important;
  }
  #en-energy-pulse {
    opacity: 0.6 !important;
  }
  #en-particle-0,
  #en-particle-1,
  #en-particle-2 {
    opacity: 0.28 !important;
  }
  #en-scan-beam {
    display: none !important;
  }
  #en-splash-exiting {
    animation: enSplashExitReduced 220ms ease forwards !important;
  }
}
`;

function injectWebSplashStyles(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  const existing = document.getElementById(SPLASH_CSS_ID);
  if (existing) {
    if (existing.textContent !== WEB_SPLASH_CSS) {
      existing.textContent = WEB_SPLASH_CSS;
    }
    return;
  }
  const styleEl = document.createElement('style');
  styleEl.id = SPLASH_CSS_ID;
  styleEl.textContent = WEB_SPLASH_CSS;
  document.head.appendChild(styleEl);
}

// Inject before first render on web so keyframe animations are active on frame 0
injectWebSplashStyles();

const EnergyPulseSvg = memo(function EnergyPulseSvg() {
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      viewBox="0 0 400 800"
      preserveAspectRatio="xMidYMid slice"
    >
      <Defs>
        <RadialGradient id="energyPulseOrb" cx="50%" cy="38%" r="54%">
          <Stop offset="0%" stopColor="#3B82F6" stopOpacity="0.22" />
          <Stop offset="32%" stopColor="#8B5CF6" stopOpacity="0.14" />
          <Stop offset="62%" stopColor="#2997FF" stopOpacity="0.06" />
          <Stop offset="88%" stopColor="#07101F" stopOpacity="0.01" />
          <Stop offset="100%" stopColor="#07101F" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect
        x="0"
        y="0"
        width="400"
        height="800"
        fill="url(#energyPulseOrb)"
      />
    </Svg>
  );
});

const LogoRadialAuraSvg = memo(function LogoRadialAuraSvg() {
  return (
    <Svg width="256" height="256" viewBox="0 0 256 256">
      <Defs>
        <RadialGradient id="logoElectricAura" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor="#3B82F6" stopOpacity="0.38" />
          <Stop offset="48%" stopColor="#8B5CF6" stopOpacity="0.20" />
          <Stop offset="100%" stopColor="#07101F" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx="128" cy="128" r="124" fill="url(#logoElectricAura)" />
    </Svg>
  );
});

const OuterOrbitSvg = memo(function OuterOrbitSvg() {
  return (
    <Svg width="340" height="340" viewBox="0 0 340 340">
      <Circle
        cx="170"
        cy="170"
        r="158"
        stroke="#00C6FF"
        strokeOpacity="0.16"
        strokeWidth="1"
        strokeDasharray="6,10"
        fill="none"
      />
      <Path
        d="M 170 12 A 158 158 0 0 1 284 60"
        stroke="#38BDF8"
        strokeOpacity="0.52"
        strokeWidth="1.6"
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx="284" cy="60" r="2.6" fill="#00C6FF" fillOpacity="0.85" />
    </Svg>
  );
});

const InnerOrbitSvg = memo(function InnerOrbitSvg() {
  return (
    <Svg width="268" height="268" viewBox="0 0 268 268">
      <Circle
        cx="134"
        cy="134"
        r="122"
        stroke="#2997FF"
        strokeOpacity="0.14"
        strokeWidth="1"
        fill="none"
      />
      <Path
        d="M 134 256 A 122 122 0 0 1 38 208"
        stroke="#2997FF"
        strokeOpacity="0.48"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
      <Circle cx="38" cy="208" r="2.2" fill="#2997FF" fillOpacity="0.8" />
    </Svg>
  );
});

const ScanBeamSvg = memo(function ScanBeamSvg() {
  return (
    <Svg width="100%" height="72" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="scanBeamGrad" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor="#00C6FF" stopOpacity="0" />
          <Stop offset="65%" stopColor="#00C6FF" stopOpacity="0.06" />
          <Stop offset="96%" stopColor="#38BDF8" stopOpacity="0.22" />
          <Stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Rect
        x="0"
        y="0"
        width="100%"
        height="72"
        fill="url(#scanBeamGrad)"
      />
      <Line
        x1="0"
        y1="69"
        x2="100%"
        y2="69"
        stroke="#38BDF8"
        strokeOpacity="0.24"
        strokeWidth="1"
      />
    </Svg>
  );
});

const FloatingParticle = memo(function FloatingParticle({
  index,
  spec,
  paused,
  reduceMotion,
}: {
  index: number;
  spec: FloatingParticleSpec;
  paused: boolean;
  reduceMotion: boolean;
}) {
  const [translateY] = useState(() => new Animated.Value(0));
  const [translateX] = useState(() => new Animated.Value(0));
  const [opacity] = useState(
    () => new Animated.Value(reduceMotion ? 0.28 : 0.15)
  );

  useEffect(() => {
    if (Platform.OS === 'web') return;

    if (reduceMotion || paused) {
      translateY.stopAnimation();
      translateX.stopAnimation();
      opacity.stopAnimation();
      if (reduceMotion) {
        translateY.setValue(0);
        translateX.setValue(0);
        opacity.setValue(0.28);
      }
      return;
    }

    const half = spec.durationMs * 0.5;
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.delay(spec.delayMs),
          Animated.timing(translateY, {
            toValue: spec.driftY,
            duration: spec.durationMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(translateY, {
            toValue: 0,
            duration: spec.durationMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(spec.delayMs),
          Animated.timing(translateX, {
            toValue: spec.driftX,
            duration: spec.durationMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(translateX, {
            toValue: 0,
            duration: spec.durationMs,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
        Animated.sequence([
          Animated.delay(spec.delayMs),
          Animated.timing(opacity, {
            toValue: 0.65,
            duration: half,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
          Animated.timing(opacity, {
            toValue: 0.14,
            duration: half,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: true,
          }),
        ]),
      ])
    );

    loop.start();
    return () => {
      loop.stop();
    };
  }, [opacity, paused, reduceMotion, spec, translateX, translateY]);

  const baseStyle = {
    left: spec.leftPct,
    top: spec.topPct,
    width: spec.size,
    height: spec.size,
    borderRadius: spec.size / 2,
    backgroundColor: spec.color,
  };

  if (Platform.OS === 'web') {
    return (
      <View
        id={`en-particle-${index}`}
        style={[styles.particleDot, baseStyle]}
      />
    );
  }

  return (
    <Animated.View
      style={[
        styles.particleDot,
        baseStyle,
        {
          opacity,
          transform: [{ translateY }, { translateX }],
        },
      ]}
    />
  );
});

function PlatformAnimContainer({
  id,
  testID,
  accessibilityLabel,
  pointerEvents,
  style,
  nativeAnimStyle,
  children,
}: {
  id?: string;
  testID?: string;
  accessibilityLabel?: string;
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto';
  style?: StyleProp<ViewStyle>;
  nativeAnimStyle?: React.ComponentProps<typeof Animated.View>['style'];
  children: React.ReactNode;
}) {
  if (Platform.OS === 'web') {
    return (
      <View
        id={id}
        testID={testID}
        accessibilityLabel={accessibilityLabel}
        pointerEvents={pointerEvents}
        style={style}
      >
        {children}
      </View>
    );
  }
  return (
    <Animated.View
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      pointerEvents={pointerEvents}
      style={[style, nativeAnimStyle]}
    >
      {children}
    </Animated.View>
  );
}

function NativeReanimatedEntrance({
  variant,
  reduceMotion,
  style,
  children,
}: {
  variant: 'hero' | 'strip' | 'status';
  reduceMotion: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const initialOpacity = reduceMotion ? 1 : 0;
  const initialTranslateY = reduceMotion
    ? 0
    : variant === 'strip'
      ? 18
      : variant === 'status'
        ? 6
        : 0;
  const initialScale = reduceMotion
    ? 1
    : variant === 'hero'
      ? 0.92
      : variant === 'strip'
        ? 0.985
        : 1;

  const opacity = useSharedValue(initialOpacity);
  const translateY = useSharedValue(initialTranslateY);
  const scale = useSharedValue(initialScale);

  useEffect(() => {
    if (reduceMotion) {
      opacity.value = 1;
      translateY.value = 0;
      scale.value = 1;
      return;
    }

    const easeOut = ReanimatedEasing.out(ReanimatedEasing.cubic);
    const easeSettle = ReanimatedEasing.inOut(ReanimatedEasing.quad);

    if (variant === 'hero') {
      opacity.value = withTiming(1, { duration: 380, easing: easeOut });
      scale.value = withTiming(1, { duration: 440, easing: easeOut });
      return;
    }

    if (variant === 'strip') {
      opacity.value = withDelay(
        140,
        withTiming(1, { duration: 300, easing: easeOut })
      );
      scale.value = withDelay(
        140,
        withTiming(1, { duration: 300, easing: easeOut })
      );
      translateY.value = withDelay(
        140,
        withSequence(
          withTiming(-2.5, { duration: 300, easing: easeOut }),
          withTiming(0, { duration: 150, easing: easeSettle })
        )
      );
      return;
    }

    opacity.value = withDelay(
      280,
      withTiming(1, { duration: 360, easing: easeOut })
    );
    translateY.value = withDelay(
      280,
      withTiming(0, { duration: 360, easing: easeOut })
    );
  }, [opacity, reduceMotion, scale, translateY, variant]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  return (
    <Reanimated.View collapsable={false} style={[style, animatedStyle]}>
      {children}
    </Reanimated.View>
  );
}

function EntranceAnimContainer({
  id,
  variant,
  reduceMotion,
  style,
  children,
}: {
  id: string;
  variant: 'hero' | 'strip' | 'status';
  reduceMotion: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  if (Platform.OS === 'web') {
    return (
      <View id={id} style={style}>
        {children}
      </View>
    );
  }
  return (
    <NativeReanimatedEntrance
      variant={variant}
      reduceMotion={reduceMotion}
      style={style}
    >
      {children}
    </NativeReanimatedEntrance>
  );
}

export function BrandedSplashScreen({
  isReady,
  minDurationMs = 1450,
  onFinish,
}: BrandedSplashScreenProps) {
  const { height: viewportHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();

  const [minTimeElapsed, setMinTimeElapsed] = useState(false);
  const [activeSockets, setActiveSockets] = useState<number>(0);
  const isExiting = isReady && minTimeElapsed;
  const [isHidden, setIsHidden] = useState(() =>
    Platform.OS === 'web' && typeof document !== 'undefined'
      ? document.visibilityState === 'hidden'
      : AppState.currentState !== 'active'
  );

  // Native-driver Animated values (never driven by JS loops on web)
  const [containerOpacity] = useState(() => new Animated.Value(1));
  const [containerScale] = useState(() => new Animated.Value(1));
  const [orbitOuterAnim] = useState(() => new Animated.Value(0));
  const [orbitInnerAnim] = useState(() => new Animated.Value(0));
  const [energyPulseOpacity] = useState(() => new Animated.Value(0.65));
  const [scanTranslateY] = useState(() => new Animated.Value(-90));

  // Track document visibility on web and AppState on native
  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document === 'undefined') return;
      const onVisibilityChange = () => {
        setIsHidden(document.visibilityState === 'hidden');
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      return () => {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      };
    }

    const sub = AppState.addEventListener('change', (nextState) => {
      setIsHidden(nextState !== 'active');
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Ensure web CSS is injected if mounted in dynamic environment
  useEffect(() => {
    injectWebSplashStyles();
  }, []);

  // Functional initialization sequence (1 -> 2 -> 3 -> 4 channels) + minimum duration
  useEffect(() => {
    const t1 = setTimeout(() => setActiveSockets(1), 240);
    const t2 = setTimeout(() => setActiveSockets(2), 500);
    const t3 = setTimeout(() => setActiveSockets(3), 760);
    const t4 = setTimeout(() => setActiveSockets(4), 1020);
    const tMin = setTimeout(() => setMinTimeElapsed(true), minDurationMs);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
      clearTimeout(tMin);
    };
  }, [minDurationMs]);

  // Native decorative animations (all useNativeDriver: true, paused when hidden or reduced motion)
  useEffect(() => {
    if (Platform.OS === 'web') return;

    if (reduceMotion || isHidden) {
      orbitOuterAnim.stopAnimation();
      orbitInnerAnim.stopAnimation();
      energyPulseOpacity.stopAnimation();
      scanTranslateY.stopAnimation();
      if (reduceMotion) {
        orbitOuterAnim.setValue(0);
        orbitInnerAnim.setValue(0);
        energyPulseOpacity.setValue(0.6);
        scanTranslateY.setValue(-120);
      }
      return;
    }

    const outerLoop = Animated.loop(
      Animated.timing(orbitOuterAnim, {
        toValue: 1,
        duration: 26000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    const innerLoop = Animated.loop(
      Animated.timing(orbitInnerAnim, {
        toValue: 1,
        duration: 34000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(energyPulseOpacity, {
          toValue: 0.95,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(energyPulseOpacity, {
          toValue: 0.58,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    scanTranslateY.setValue(-90);
    const scanLoop = Animated.loop(
      Animated.timing(scanTranslateY, {
        toValue: viewportHeight + 90,
        duration: 4200,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      })
    );

    outerLoop.start();
    innerLoop.start();
    pulseLoop.start();
    scanLoop.start();

    return () => {
      outerLoop.stop();
      innerLoop.stop();
      pulseLoop.stop();
      scanLoop.stop();
    };
  }, [
    energyPulseOpacity,
    isHidden,
    orbitInnerAnim,
    orbitOuterAnim,
    reduceMotion,
    scanTranslateY,
    viewportHeight,
  ]);

  // Smooth 650ms exit crossfade once app is ready & minDurationMs elapsed
  useEffect(() => {
    if (!isReady || !minTimeElapsed) return;

    const exitDurationMs = 650;
    if (Platform.OS !== 'web') {
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: exitDurationMs,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(containerScale, {
          toValue: reduceMotion ? 1 : 1.04,
          duration: exitDurationMs,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    }

    const doneTimer = setTimeout(() => {
      onFinish();
    }, exitDurationMs + 15);

    return () => clearTimeout(doneTimer);
  }, [
    isReady,
    minTimeElapsed,
    containerOpacity,
    containerScale,
    reduceMotion,
    onFinish,
  ]);

  const containerPadding = {
    paddingTop: Math.max(56, insets.top + 28),
    paddingBottom: Math.max(36, insets.bottom + 18),
  };

  const webRootStateTestId = reduceMotion
    ? 'en-splash-reduced'
    : isHidden
      ? 'en-splash-paused'
      : 'en-splash-active';

  const orbitOuterRotate = orbitOuterAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });
  const orbitInnerRotate = orbitInnerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-360deg'],
  });

  return (
    <PlatformAnimContainer
      id={isExiting ? 'en-splash-exiting' : 'en-splash-root'}
      testID={Platform.OS === 'web' ? webRootStateTestId : undefined}
      style={[styles.overlay, containerPadding]}
      nativeAnimStyle={{
        opacity: containerOpacity,
        transform: [{ scale: containerScale }],
      }}
      accessibilityLabel="Electronova SmartPower Splash Screen"
    >
      {/* LAYER 1: Static Full-Screen Futuristic Background Image */}
      <View style={styles.layerBackground} pointerEvents="none">
        <Image
          source={SPLASH_BG_IMAGE}
          resizeMode="cover"
          fadeDuration={0}
          style={styles.bgImage}
        />
        {/* Subtle contrast veil keeping hero & status text legible on all screens */}
        <View style={styles.contrastOverlay} />
      </View>

      {/* LAYER 2: CSS/Native-Driver Energy Pulse, Orbital Rings, Particles & Scanner */}
      <View style={styles.layerEffects} pointerEvents="none">
        {/* Energy Pulse Glow (Opacity-only animation, no blur/shadow) */}
        {Platform.OS === 'web' ? (
          <View id="en-energy-pulse" style={StyleSheet.absoluteFill}>
            <EnergyPulseSvg />
          </View>
        ) : (
          <Animated.View
            style={[StyleSheet.absoluteFill, { opacity: energyPulseOpacity }]}
          >
            <EnergyPulseSvg />
          </Animated.View>
        )}

        {/* Counter-Rotating SVG Orbital Rings */}
        <View style={styles.orbitStage}>
          {Platform.OS === 'web' ? (
            <>
              <View id="en-orbit-outer" style={styles.orbitBox}>
                <OuterOrbitSvg />
              </View>
              <View id="en-orbit-inner" style={styles.orbitBox}>
                <InnerOrbitSvg />
              </View>
            </>
          ) : (
            <>
              <Animated.View
                style={[
                  styles.orbitBox,
                  { transform: [{ rotate: orbitOuterRotate }] },
                ]}
              >
                <OuterOrbitSvg />
              </Animated.View>
              <Animated.View
                style={[
                  styles.orbitBox,
                  { transform: [{ rotate: orbitInnerRotate }] },
                ]}
              >
                <InnerOrbitSvg />
              </Animated.View>
            </>
          )}
        </View>

        {/* Floating Subtle Luminous Particles (3 lightweight particles) */}
        {FLOATING_PARTICLES.map((particle, idx) => (
          <FloatingParticle
            key={idx}
            index={idx}
            spec={particle}
            paused={isHidden}
            reduceMotion={reduceMotion}
          />
        ))}

        {/* Vertical Scanning Light Beam (Transform-only animation) */}
        {!reduceMotion ? (
          Platform.OS === 'web' ? (
            <View id="en-scan-beam" style={styles.scanBeamWrap}>
              <ScanBeamSvg />
            </View>
          ) : (
            <Animated.View
              style={[
                styles.scanBeamWrap,
                { transform: [{ translateY: scanTranslateY }] },
              ]}
            >
              <ScanBeamSvg />
            </Animated.View>
          )
        ) : null}
      </View>

      {/* LAYER 3: Large Centered 168x168 ElectroNova Brand Lockup, Aura & 4-Channel Strip */}
      <View style={styles.centerContent}>
        <EntranceAnimContainer
          id="en-splash-hero"
          variant="hero"
          reduceMotion={reduceMotion}
          style={styles.logoBlock}
        >
          <View style={styles.logoAuraStage}>
            <View style={styles.logoRadialAuraWrap} pointerEvents="none">
              <LogoRadialAuraSvg />
            </View>
            <ElectronovaLogo
              variant="hero"
              size="xl"
              showTagline
              frameBorderColor="rgba(96, 165, 250, 0.35)"
            />
          </View>
        </EntranceAnimContainer>

        <EntranceAnimContainer
          id="en-splash-strip"
          variant="strip"
          reduceMotion={reduceMotion}
          style={styles.stripBlock}
        >
          <SplashPowerStripGraphic activeCount={activeSockets} />
        </EntranceAnimContainer>
      </View>

      {/* LAYER 4: Initialization Status Pill & Bottom Tagline */}
      <View style={styles.footer}>
        <EntranceAnimContainer
          id="en-splash-status"
          variant="status"
          reduceMotion={reduceMotion}
        >
          <View
            {...getWebDirProp('ltr')}
            style={[styles.statusPill, getNativeDirectionStyle('ltr')]}
          >
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor:
                    activeSockets >= 4 ? '#10B981' : '#2997FF',
                },
              ]}
            />
            <Typography
              variant="mono"
              color="#FFFFFF"
              align="center"
              style={styles.statusPillText}
            >
              {activeSockets >= 4
                ? 'SMARTPOWER S4 · 4 CHANNELS READY'
                : `INITIALIZING CHANNELS · 0${activeSockets}/04`}
            </Typography>
          </View>
        </EntranceAnimContainer>

        <View style={styles.dividerLine} />

        <Typography
          variant="mono"
          color="#A1A8B8"
          align="center"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.taglineText}
        >
          ENGINEERING THE NEXT GENERATION
        </Typography>
      </View>
    </PlatformAnimContainer>
  );
}

const SOCKET_CENTERS = [78, 134, 190, 246] as const;

/**
 * Sleek 4-Channel Smart Power Strip Vector Silhouette with Sequential 1 -> 2 -> 3 -> 4 LED Ignition
 */
const SplashPowerStripGraphic = memo(function SplashPowerStripGraphic({
  activeCount,
}: {
  activeCount: number;
}) {
  return (
    <View style={styles.graphicWrap}>
      <Svg width="300" height="106" viewBox="0 0 300 106">
        <Defs>
          <LinearGradient id="chassisGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#181B24" />
            <Stop offset="100%" stopColor="#0D0F15" />
          </LinearGradient>
          <LinearGradient id="chassisRim" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0%" stopColor="#2997FF" stopOpacity="0.65" />
            <Stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.22" />
            <Stop offset="100%" stopColor="#F59E0B" stopOpacity="0.55" />
          </LinearGradient>
        </Defs>

        {/* Braided AC Power Entry Cable on Left */}
        <Path
          d="M 4 56 L 22 56"
          stroke="#2997FF"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <Rect
          x="17"
          y="48"
          width="8"
          height="16"
          rx="3"
          fill="#181B22"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />

        {/* Outer Smart Power Strip Chassis Silhouette */}
        <Rect
          x="24"
          y="16"
          width="256"
          height="78"
          rx="18"
          fill="url(#chassisGrad)"
          stroke="url(#chassisRim)"
          strokeWidth="1.5"
        />

        {/* Top Illuminated Bus Bar Line */}
        <Line
          x1="46"
          y1="27"
          x2="262"
          y2="27"
          stroke={activeCount > 0 ? '#2997FF' : '#262B36'}
          strokeOpacity={activeCount > 0 ? '0.55' : '0.35'}
          strokeWidth="1.5"
        />

        {/* Master Breaker Button on Chassis Left */}
        <Circle
          cx="45"
          cy="56"
          r="10"
          fill="#090B10"
          stroke={activeCount > 0 ? '#2997FF' : '#262B36'}
          strokeWidth="1.5"
        />
        <Circle
          cx="45"
          cy="56"
          r="4"
          fill={activeCount >= 4 ? '#10B981' : '#2997FF'}
        />

        {/* 4 Sequential Smart Outlets (1 -> 2 -> 3 -> 4) */}
        {SOCKET_CENTERS.map((cx, index) => {
          const isLit = activeCount >= index + 1;
          const color = CHANNEL_ACCENTS[index];
          return (
            <React.Fragment key={cx}>
              {/* Top Sequential Power-On LED Indicator Bar */}
              <Rect
                x={cx - 11}
                y="24"
                width="22"
                height="4"
                rx="2"
                fill={isLit ? color : '#262B36'}
              />

              {/* Socket Well Outer Ring */}
              <Circle
                cx={cx}
                cy="58"
                r="21"
                fill="#090B10"
                stroke={isLit ? color : 'rgba(255,255,255,0.14)'}
                strokeWidth={isLit ? '1.8' : '1.1'}
              />

              {/* Subtle Inner Energized Fill */}
              {isLit ? (
                <Circle
                  cx={cx}
                  cy="58"
                  r="17"
                  fill={color}
                  fillOpacity="0.14"
                />
              ) : null}

              {/* Left Neutral Slot */}
              <Rect
                x={cx - 8}
                y="50"
                width="2.8"
                height="7.5"
                rx="1.3"
                fill={isLit ? color : '#525A6B'}
              />
              {/* Right Live Slot */}
              <Rect
                x={cx + 5.2}
                y="50"
                width="2.8"
                height="7.5"
                rx="1.3"
                fill={isLit ? color : '#525A6B'}
              />
              {/* Bottom Ground Pin */}
              <Path
                d={`M ${cx - 2.2} 63.5 a 2.2 2.2 0 0 1 4.4 0 v 2.6 h -4.4 z`}
                fill={isLit ? color : '#525A6B'}
              />
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 9999,
    elevation: 24,
    backgroundColor: '#07101F',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  layerBackground: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bgImage: {
    width: '100%',
    height: '100%',
  },
  contrastOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(7, 9, 14, 0.36)',
  },
  layerEffects: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1,
    overflow: 'hidden',
  },
  orbitStage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 60,
  },
  orbitBox: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  particleDot: {
    position: 'absolute',
  },
  scanBeamWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 72,
  },
  centerContent: {
    flex: 1,
    zIndex: 2,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 26,
  },
  logoBlock: {
    width: '100%',
    alignItems: 'center',
  },
  logoAuraStage: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  logoRadialAuraWrap: {
    position: 'absolute',
    top: -44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripBlock: {
    alignItems: 'center',
  },
  graphicWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    zIndex: 3,
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#111318',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  statusPillText: {
    fontSize: 10.5,
    letterSpacing: 0.4,
    writingDirection: 'ltr',
  },
  dividerLine: {
    width: 120,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  taglineText: {
    width: '100%',
    textAlign: 'center',
    paddingHorizontal: 24,
    fontSize: 10,
    letterSpacing: 1.6,
    writingDirection: 'ltr',
  },
});
