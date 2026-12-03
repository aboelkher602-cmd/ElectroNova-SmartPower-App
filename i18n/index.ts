import { useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import arCommon from '../locales/ar/common.json';
import arDashboard from '../locales/ar/dashboard.json';
import arSettings from '../locales/ar/settings.json';
import arVoice from '../locales/ar/voice.json';
import enCommon from '../locales/en/common.json';
import enDashboard from '../locales/en/dashboard.json';
import enSettings from '../locales/en/settings.json';
import enVoice from '../locales/en/voice.json';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { AppLanguage } from '../types';

export type TranslationNamespace = 'common' | 'dashboard' | 'settings' | 'voice';

const RESOURCES: Record<
  AppLanguage,
  Record<TranslationNamespace, Record<string, unknown>>
> = {
  ar: {
    common: arCommon as Record<string, unknown>,
    dashboard: arDashboard as Record<string, unknown>,
    settings: arSettings as Record<string, unknown>,
    voice: arVoice as Record<string, unknown>,
  },
  en: {
    common: enCommon as Record<string, unknown>,
    dashboard: enDashboard as Record<string, unknown>,
    settings: enSettings as Record<string, unknown>,
    voice: enVoice as Record<string, unknown>,
  },
};

function resolveNestedPath(
  obj: Record<string, unknown> | undefined,
  pathParts: string[]
): string | undefined {
  let cursor: unknown = obj;
  for (const part of pathParts) {
    if (!cursor || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[part];
  }
  return typeof cursor === 'string' ? cursor : undefined;
}

function interpolate(
  template: string,
  params?: Record<string, string | number | undefined>
): string {
  if (!params) return template;
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, token: string) => {
    const val = params[token];
    return val !== undefined ? String(val) : '';
  });
}

export function getCurrentLanguage(): AppLanguage {
  return usePreferencesStore.getState().language ?? 'ar';
}

export function isLanguageRTL(lang?: AppLanguage): boolean {
  const active = lang ?? getCurrentLanguage();
  return active === 'ar';
}

/**
 * Resolves a translation key across `common`, `dashboard`, or `settings` namespaces.
 * Accepts either `namespace:path.to.key`, `namespace.path.to.key`, or `path.to.key` (defaults to `common`).
 */
export function translate(
  key: string,
  params?: Record<string, string | number | undefined>,
  explicitLang?: AppLanguage
): string {
  const lang = explicitLang ?? getCurrentLanguage();
  const bundle = RESOURCES[lang] ?? RESOURCES.ar;
  const fallbackBundle = lang === 'en' ? RESOURCES.en : RESOURCES.ar;

  let namespace: TranslationNamespace = 'common';
  let keyPath = key;

  if (key.includes(':')) {
    const [ns, rest] = key.split(':', 2);
    if (
      ns === 'common' ||
      ns === 'dashboard' ||
      ns === 'settings' ||
      ns === 'voice'
    ) {
      namespace = ns;
      keyPath = rest;
    }
  } else {
    const parts = key.split('.');
    const first = parts[0];
    if (
      (first === 'common' ||
        first === 'dashboard' ||
        first === 'settings' ||
        first === 'voice') &&
      parts.length > 1 &&
      RESOURCES[lang]?.[first as TranslationNamespace]?.[parts[1]] !== undefined
    ) {
      namespace = first as TranslationNamespace;
      keyPath = parts.slice(1).join('.');
    }
  }

  const pathParts = keyPath.split('.');
  const found =
    resolveNestedPath(bundle[namespace], pathParts) ??
    resolveNestedPath(bundle.common, pathParts) ??
    resolveNestedPath(bundle.dashboard, pathParts) ??
    resolveNestedPath(bundle.settings, pathParts) ??
    resolveNestedPath(bundle.voice, pathParts) ??
    resolveNestedPath(fallbackBundle[namespace], pathParts) ??
    key;

  return interpolate(found, params);
}

export function computeDirectionalStyles(language: AppLanguage): {
  isRTL: boolean;
  rowDirection: 'row' | 'row-reverse';
  textAlign: 'left' | 'right';
  alignStart: 'flex-start' | 'flex-end';
  alignEnd: 'flex-start' | 'flex-end';
  writingDirection: 'ltr' | 'rtl';
} {
  const isRTL = language === 'ar';
  // On Web, document.documentElement.dir is updated dynamically ('rtl' / 'ltr'),
  // so standard 'row' / 'flex-start' / 'flex-end' automatically follow dir.
  // On Native, native I18nManager mirroring is disabled (allowRTL(false), forceRTL(false)),
  // so JS controls direction explicitly without double-mirroring.
  const rowDirection: 'row' | 'row-reverse' =
    Platform.OS === 'web' ? 'row' : isRTL ? 'row-reverse' : 'row';

  const textAlign: 'left' | 'right' = isRTL ? 'right' : 'left';

  const alignStart: 'flex-start' | 'flex-end' =
    Platform.OS === 'web' ? 'flex-start' : isRTL ? 'flex-end' : 'flex-start';

  const alignEnd: 'flex-start' | 'flex-end' =
    Platform.OS === 'web' ? 'flex-end' : isRTL ? 'flex-start' : 'flex-end';

  return {
    isRTL,
    rowDirection,
    textAlign,
    alignStart,
    alignEnd,
    writingDirection: isRTL ? 'rtl' : 'ltr',
  };
}

export function useTranslation() {
  const language = usePreferencesStore((s) => s.language);
  const setLanguage = usePreferencesStore((s) => s.setLanguage);
  const nativeRtlReloadSuggested = usePreferencesStore(
    (s) => s.nativeRtlReloadSuggested
  );
  const dismissRtlReloadNotice = usePreferencesStore(
    (s) => s.dismissRtlReloadNotice
  );

  const t = useCallback(
    (key: string, params?: Record<string, string | number | undefined>) =>
      translate(key, params, language),
    [language]
  );

  const directional = useMemo(
    () => computeDirectionalStyles(language),
    [language]
  );

  return {
    t,
    language,
    ...directional,
    setLanguage,
    nativeRtlReloadSuggested,
    dismissRtlReloadNotice,
  };
}
