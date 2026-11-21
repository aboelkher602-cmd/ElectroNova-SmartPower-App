import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

function getInitialReducedMotion(): boolean {
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
  ) {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Detects whether the user has requested reduced motion in system accessibility settings
 * (prefers-reduced-motion on web, AccessibilityInfo on native).
 */
export function useReducedMotion(): boolean {
  const [reduceMotion, setReduceMotion] = useState<boolean>(
    getInitialReducedMotion
  );

  useEffect(() => {
    let mounted = true;

    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function'
    ) {
      const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReduceMotion(mql.matches);

      const handleChange = (event: MediaQueryListEvent) => {
        if (mounted) {
          setReduceMotion(event.matches);
        }
      };

      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleChange);
        return () => {
          mounted = false;
          mql.removeEventListener('change', handleChange);
        };
      }

      // Legacy Safari fallback
      mql.addListener?.(handleChange);
      return () => {
        mounted = false;
        mql.removeListener?.(handleChange);
      };
    }

    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) {
          setReduceMotion(Boolean(enabled));
        }
      })
      .catch(() => {
        // ignore if unsupported
      });

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (enabled) => {
        if (mounted) {
          setReduceMotion(Boolean(enabled));
        }
      }
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return reduceMotion;
}
