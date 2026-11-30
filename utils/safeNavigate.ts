import type { Href } from 'expo-router';

export const NAV_LOCK_MS = 550;

export interface SafeRouterLike {
  navigate: (href: Href) => void;
  push: (href: Href) => void;
}

export interface SafeBackRouterLike {
  canGoBack?: () => boolean;
  back: () => void;
  replace: (href: Href) => void;
}

/**
 * Safely navigates back if a parent route exists on the navigation stack;
 * otherwise replaces with `fallbackHref` (`'/(tabs)'`) so React Navigation
 * never dispatches an unhandled `GO_BACK` warning/error.
 */
export function safeGoBack(
  router: SafeBackRouterLike,
  fallbackHref: Href = '/(tabs)'
): void {
  if (typeof router.canGoBack === 'function' && router.canGoBack()) {
    router.back();
  } else {
    router.replace(fallbackHref);
  }
}

const lastTriggeredByKey = new Map<string, number>();
let lastGlobalRouteTransitionAt = 0;

function serializeHref(href: Href): string {
  if (typeof href === 'string') return href;
  try {
    return JSON.stringify(href);
  } catch {
    return String(href);
  }
}

/**
 * Enforces a timestamp lock (default 550ms) so rapid double-taps cannot
 * fire duplicate actions or modal triggers.
 */
export function safeTriggerAction(
  actionKey: string,
  callback: () => void,
  lockMs: number = NAV_LOCK_MS
): boolean {
  const now = Date.now();
  const prev = lastTriggeredByKey.get(actionKey) ?? 0;
  if (now - prev < lockMs) {
    return false;
  }
  lastTriggeredByKey.set(actionKey, now);
  callback();
  return true;
}

/**
 * Deduplicated navigation helper that prevents duplicate stack pushes
 * on rapid double-taps within `NAV_LOCK_MS` (550ms) and prefers `router.navigate`.
 */
export function safeNavigate(
  router: SafeRouterLike,
  href: Href,
  options?: {
    mode?: 'navigate' | 'push';
    lockMs?: number;
  }
): boolean {
  const key = serializeHref(href);
  const lockMs = options?.lockMs ?? NAV_LOCK_MS;
  const now = Date.now();

  const prevSameRoute = lastTriggeredByKey.get(`nav:${key}`) ?? 0;
  if (now - prevSameRoute < lockMs) {
    return false;
  }
  if (now - lastGlobalRouteTransitionAt < Math.min(350, lockMs)) {
    return false;
  }

  lastTriggeredByKey.set(`nav:${key}`, now);
  lastGlobalRouteTransitionAt = now;

  if (options?.mode === 'push') {
    router.push(href);
  } else {
    router.navigate(href);
  }
  return true;
}
