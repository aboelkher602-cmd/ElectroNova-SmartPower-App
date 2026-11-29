import {
  Briefcase,
  Gamepad2,
  Leaf,
  Moon,
  ShieldCheck,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import {
  executeQuickScene,
  planQuickScene,
  QUICK_SCENE_PRESETS,
  type QuickSceneId,
} from '../features/scenes/quickScenes';
import { useHaptics } from '../hooks/useHaptics';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import { useDeviceStore } from '../store/useDeviceStore';
import { Badge } from './ui/Badge';
import { BottomSheet } from './ui/BottomSheet';
import { Typography } from './ui/Typography';

export interface QuickScenesModalProps {
  visible: boolean;
  onClose: () => void;
}

function getSceneIcon(sceneId: QuickSceneId, color: string) {
  switch (sceneId) {
    case 'work':
      return <Briefcase size={20} color={color} />;
    case 'sleep':
      return <Moon size={20} color={color} />;
    case 'entertainment':
      return <Gamepad2 size={20} color={color} />;
    case 'eco':
      return <Leaf size={20} color={color} />;
  }
}

export function QuickScenesModal({ visible, onClose }: QuickScenesModalProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const outlets = useDeviceStore((s) => s.outlets);
  const [executingSceneId, setExecutingSceneId] =
    useState<QuickSceneId | null>(null);

  const handleSelectScene = async (sceneId: QuickSceneId) => {
    if (executingSceneId !== null) return;
    haptics.triggerSelection();
    setExecutingSceneId(sceneId);
    try {
      const result = await executeQuickScene(sceneId);
      if (result.ok) {
        haptics.triggerSuccess();
      } else {
        haptics.triggerError();
      }
      onClose();
    } finally {
      setExecutingSceneId(null);
    }
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('dashboard:quickScenes.title')}
      subtitle={t('dashboard:quickScenes.subtitle')}
    >
      <View
        style={[
          styles.infoBanner,
          {
            flexDirection: rowDirection,
            backgroundColor: theme.colors.surfaceRecessed,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radii.md,
          },
        ]}
      >
        <ShieldCheck size={15} color={theme.colors.accent} />
        <Typography variant="caption" tone="secondary" style={styles.flex1}>
          {t('dashboard:quickScenes.protectedNote')}
        </Typography>
      </View>

      <View style={styles.sceneList}>
        {QUICK_SCENE_PRESETS.map((preset) => {
          const plan = planQuickScene(preset.id, outlets);
          const isExecuting = executingSceneId === preset.id;
          const isDisabled = executingSceneId !== null;

          const toneColor =
            preset.tone === 'emerald'
              ? theme.colors.statusOnline
              : preset.tone === 'indigo'
                ? theme.colors.statusPending
                : theme.colors.accent;
          const toneBg =
            preset.tone === 'emerald'
              ? theme.colors.statusOnlineMuted
              : preset.tone === 'indigo'
                ? theme.colors.statusPendingMuted
                : theme.colors.accentMuted;

          const statusLabel = !plan.hasTargets
            ? t('dashboard:quickScenes.noMatchTag')
            : plan.actions.length === 0
              ? t('dashboard:quickScenes.activeTag')
              : t('dashboard:quickScenes.willSwitchCount', {
                  count: plan.actions.length,
                });

          const badgeTone = !plan.hasTargets
            ? 'neutral'
            : plan.actions.length === 0
              ? 'online'
              : 'accent';

          return (
            <Pressable
              key={preset.id}
              onPress={() => void handleSelectScene(preset.id)}
              disabled={isDisabled}
              accessibilityRole="button"
              accessibilityLabel={t(preset.titleKey)}
              style={({ pressed }) => [
                styles.sceneCard,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surfaceElevated,
                  borderColor: isExecuting
                    ? toneColor
                    : theme.colors.borderDefault,
                  borderRadius: theme.radii.lg,
                  opacity: pressed ? 0.85 : isDisabled && !isExecuting ? 0.6 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.iconBox,
                  {
                    backgroundColor: toneBg,
                    borderColor: toneColor,
                    borderRadius: theme.radii.md,
                  },
                ]}
              >
                {isExecuting ? (
                  <ActivityIndicator size="small" color={toneColor} />
                ) : (
                  getSceneIcon(preset.id, toneColor)
                )}
              </View>

              <View style={[styles.textCol, { alignItems: alignStart }]}>
                <View style={[styles.titleRow, { flexDirection: rowDirection }]}>
                  <Typography
                    variant="subheadline"
                    align={isRTL ? 'right' : 'left'}
                    style={styles.flex1}
                  >
                    {t(preset.titleKey)}
                  </Typography>
                  <Badge label={statusLabel} tone={badgeTone} />
                </View>

                <Typography
                  variant="caption"
                  tone="secondary"
                  align={isRTL ? 'right' : 'left'}
                  style={styles.fullWidth}
                >
                  {t(preset.descKey)}
                </Typography>
              </View>
            </Pressable>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  infoBanner: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    marginBottom: 14,
  },
  sceneList: {
    gap: 10,
  },
  sceneCard: {
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderWidth: 1,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  titleRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fullWidth: {
    width: '100%',
  },
});
