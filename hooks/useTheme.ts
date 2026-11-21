import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { createTheme, type AppTheme } from '../theme';
import type { ResolvedThemeMode } from '../types';

export function useTheme(): AppTheme {
  const systemScheme = useColorScheme();
  const themeMode = usePreferencesStore((s) => s.themeMode);
  const accentColor = usePreferencesStore((s) => s.accentColor);

  return useMemo(() => {
    const resolvedMode: ResolvedThemeMode =
      themeMode === 'system'
        ? systemScheme === 'light'
          ? 'light'
          : 'dark'
        : themeMode;

    return createTheme(resolvedMode, accentColor);
  }, [themeMode, systemScheme, accentColor]);
}
