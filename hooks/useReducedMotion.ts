import { useSyncExternalStore } from 'react';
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

let cachedReducedMotion = getInitialReducedMotion();
let initialized = false;
const listeners = new Set<() => void>();

function notifyListeners(): void {
  for (const listener of listeners) {
    listener();
  }
}

function ensureSubscribed(): void {
  if (initialized) return;
  initialized = true;

  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function'
  ) {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    cachedReducedMotion = mql.matches;
    const handleChange = (event: MediaQueryListEvent) => {
      cachedReducedMotion = event.matches;
      notifyListeners();
    };
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleChange);
    } else {
      mql.addListener?.(handleChange);
    }
    return;
  }

  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      const next = Boolean(enabled);
      if (next !== cachedReducedMotion) {
        cachedReducedMotion = next;
        notifyListeners();
      }
    })
    .catch(() => {
      // ignore if unsupported
    });

  AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
    const next = Boolean(enabled);
    if (next !== cachedReducedMotion) {
      cachedReducedMotion = next;
      notifyListeners();
    }
  });
}

function subscribe(listener: () => void): () => void {
  ensureSubscribed();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): boolean {
  return cachedReducedMotion;
}

/**
 * Shared reduced-motion detector backed by `useSyncExternalStore` and a single
 * module-level AccessibilityInfo subscription so cards/buttons avoid redundant
 * native bridge calls on mount.
 */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
