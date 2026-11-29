import * as Haptics from 'expo-haptics';
import { useCallback, useMemo } from 'react';
import { Platform } from 'react-native';
import { usePreferencesStore } from '../store/usePreferencesStore';

export function useHaptics() {
  const preference = usePreferencesStore((s) => s.haptics);

  const triggerSelection = useCallback(() => {
    if (Platform.OS === 'web' || preference === 'off') return;
    Haptics.selectionAsync().catch(() => {});
  }, [preference]);

  const triggerLightImpact = useCallback(() => {
    if (Platform.OS === 'web' || preference === 'off') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }, [preference]);

  const triggerToggle = useCallback(
    (turningOn: boolean) => {
      if (Platform.OS === 'web' || preference === 'off') return;
      if (preference === 'subtle') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        return;
      }
      Haptics.impactAsync(
        turningOn
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light
      ).catch(() => {});
    },
    [preference]
  );

  const triggerHeavy = useCallback(() => {
    if (Platform.OS === 'web' || preference === 'off') return;
    Haptics.impactAsync(
      preference === 'crisp'
        ? Haptics.ImpactFeedbackStyle.Heavy
        : Haptics.ImpactFeedbackStyle.Medium
    ).catch(() => {});
  }, [preference]);

  const triggerSuccess = useCallback(() => {
    if (Platform.OS === 'web' || preference === 'off') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
      () => {}
    );
  }, [preference]);

  const triggerError = useCallback(() => {
    if (Platform.OS === 'web' || preference === 'off') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(
      () => {}
    );
  }, [preference]);

  return useMemo(
    () => ({
      preference,
      triggerSelection,
      triggerLightImpact,
      triggerToggle,
      triggerHeavy,
      triggerSuccess,
      triggerError,
    }),
    [
      preference,
      triggerSelection,
      triggerLightImpact,
      triggerToggle,
      triggerHeavy,
      triggerSuccess,
      triggerError,
    ]
  );
}
