import { translate } from '../../i18n';
import { useActivityStore } from '../../store/useActivityStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import type { Outlet } from '../../types';
import { isOutletConfigured } from '../../utils/format';

export type QuickSceneId = 'work' | 'sleep' | 'entertainment' | 'eco';

export interface QuickSceneDefinition {
  id: QuickSceneId;
  titleKey: string;
  descKey: string;
  tone: 'accent' | 'indigo' | 'emerald' | 'amber';
}

export const QUICK_SCENE_PRESETS: readonly QuickSceneDefinition[] = [
  {
    id: 'work',
    titleKey: 'dashboard:quickScenes.presets.work.title',
    descKey: 'dashboard:quickScenes.presets.work.desc',
    tone: 'accent',
  },
  {
    id: 'sleep',
    titleKey: 'dashboard:quickScenes.presets.sleep.title',
    descKey: 'dashboard:quickScenes.presets.sleep.desc',
    tone: 'indigo',
  },
  {
    id: 'entertainment',
    titleKey: 'dashboard:quickScenes.presets.entertainment.title',
    descKey: 'dashboard:quickScenes.presets.entertainment.desc',
    tone: 'emerald',
  },
  {
    id: 'eco',
    titleKey: 'dashboard:quickScenes.presets.eco.title',
    descKey: 'dashboard:quickScenes.presets.eco.desc',
    tone: 'amber',
  },
] as const;

export interface QuickSceneAction {
  outletId: string;
  targetState: boolean;
}

export interface QuickScenePlan {
  sceneId: QuickSceneId;
  hasTargets: boolean;
  actions: QuickSceneAction[];
  keptProtectedIds: string[];
}

export interface QuickSceneExecutionResult {
  ok: boolean;
  changedCount: number;
  failedCount: number;
  hasTargets: boolean;
  keptProtectedCount: number;
}

function isWorkOrLightingOutlet(outlet: Outlet): boolean {
  if (!isOutletConfigured(outlet)) return false;
  return (
    outlet.category === 'Workstation' ||
    outlet.category === 'Lighting' ||
    outlet.icon === 'monitor' ||
    outlet.icon === 'laptop' ||
    outlet.icon === 'cpu' ||
    outlet.icon === 'printer' ||
    outlet.icon === 'lamp' ||
    outlet.icon === 'lightbulb'
  );
}

function isEntertainmentOrAudioOutlet(outlet: Outlet): boolean {
  if (!isOutletConfigured(outlet)) return false;
  return (
    outlet.category === 'Entertainment' ||
    outlet.category === 'Audio' ||
    outlet.icon === 'tv' ||
    outlet.icon === 'gamepad' ||
    outlet.icon === 'speaker'
  );
}

/**
 * Pure planner that resolves which outlets should change state for a given
 * preset scene while respecting `isConfigured` and `protectedFromMasterOff`.
 */
export function planQuickScene(
  sceneId: QuickSceneId,
  outlets: Outlet[]
): QuickScenePlan {
  const ordered = [...outlets].sort((a, b) => a.order - b.order);
  const actions: QuickSceneAction[] = [];
  const keptProtectedIds: string[] = [];
  let hasTargets = false;

  if (sceneId === 'work') {
    for (const outlet of ordered) {
      if (isWorkOrLightingOutlet(outlet)) {
        hasTargets = true;
        if (!outlet.isOn) {
          actions.push({ outletId: outlet.id, targetState: true });
        }
      } else if (isEntertainmentOrAudioOutlet(outlet)) {
        hasTargets = true;
        if (outlet.settings.protectedFromMasterOff) {
          if (outlet.isOn) keptProtectedIds.push(outlet.id);
        } else if (outlet.isOn) {
          actions.push({ outletId: outlet.id, targetState: false });
        }
      }
    }
    return { sceneId, hasTargets, actions, keptProtectedIds };
  }

  if (sceneId === 'sleep') {
    hasTargets = ordered.length > 0;
    for (const outlet of ordered) {
      if (outlet.settings.protectedFromMasterOff) {
        if (outlet.isOn) keptProtectedIds.push(outlet.id);
        continue;
      }
      if (outlet.isOn) {
        actions.push({ outletId: outlet.id, targetState: false });
      }
    }
    return { sceneId, hasTargets, actions, keptProtectedIds };
  }

  if (sceneId === 'entertainment') {
    for (const outlet of ordered) {
      if (isEntertainmentOrAudioOutlet(outlet)) {
        hasTargets = true;
        if (!outlet.isOn) {
          actions.push({ outletId: outlet.id, targetState: true });
        }
      }
    }
    return { sceneId, hasTargets, actions, keptProtectedIds };
  }

  // Eco Mode: turns OFF all outlets except the primary protected device.
  hasTargets = ordered.length > 0;
  const primaryProtected = ordered.find(
    (outlet) => outlet.settings.protectedFromMasterOff
  );
  if (primaryProtected?.isOn) {
    keptProtectedIds.push(primaryProtected.id);
  }
  for (const outlet of ordered) {
    if (outlet.id === primaryProtected?.id) continue;
    if (outlet.isOn) {
      actions.push({ outletId: outlet.id, targetState: false });
    }
  }
  return { sceneId, hasTargets, actions, keptProtectedIds };
}

/**
 * Executes a preset scene locally via `useDeviceStore`, records an activity
 * timeline entry in `useActivityStore`, and surfaces a localized toast notice.
 */
export async function executeQuickScene(
  sceneId: QuickSceneId
): Promise<QuickSceneExecutionResult> {
  const store = useDeviceStore.getState();
  const plan = planQuickScene(sceneId, store.outlets);
  const preset = QUICK_SCENE_PRESETS.find((p) => p.id === sceneId)!;
  const sceneTitle = translate(preset.titleKey);
  const source = store.transportEnvironment === 'hardware' ? 'hardware' : 'demo';

  if (!plan.hasTargets) {
    store.showNotice(
      'info',
      sceneTitle,
      translate('dashboard:quickScenes.noMatchingDesc')
    );
    return {
      ok: true,
      changedCount: 0,
      failedCount: 0,
      hasTargets: false,
      keptProtectedCount: 0,
    };
  }

  if (plan.actions.length === 0) {
    store.showNotice(
      'info',
      sceneTitle,
      translate('dashboard:quickScenes.alreadyActiveDesc')
    );
    return {
      ok: true,
      changedCount: 0,
      failedCount: 0,
      hasTargets: true,
      keptProtectedCount: plan.keptProtectedIds.length,
    };
  }

  let changedCount = 0;
  let failedCount = 0;

  for (const step of plan.actions) {
    const res = await useDeviceStore
      .getState()
      .toggleOutlet(step.outletId, step.targetState);
    if (res.ok) {
      changedCount += 1;
    } else {
      failedCount += 1;
    }
  }

  const isPowerUpScene = sceneId === 'work' || sceneId === 'entertainment';
  const summaryDesc = translate('dashboard:quickScenes.appliedDesc', {
    count: changedCount,
  });

  useActivityStore.getState().recordEvent({
    source,
    type:
      failedCount > 0 && changedCount === 0
        ? 'command_failed'
        : isPowerUpScene
          ? 'master_on'
          : 'master_off',
    outcome: failedCount === 0 ? 'success' : 'failure',
    title: translate('dashboard:quickScenes.appliedTitle', {
      scene: sceneTitle,
    }),
    description: summaryDesc,
  });

  if (failedCount > 0) {
    store.showNotice(
      'error',
      translate('dashboard:quickScenes.partialErrorTitle'),
      summaryDesc
    );
  } else {
    store.showNotice(
      'success',
      translate('dashboard:quickScenes.appliedTitle', { scene: sceneTitle }),
      summaryDesc
    );
  }

  return {
    ok: failedCount === 0,
    changedCount,
    failedCount,
    hasTargets: true,
    keptProtectedCount: plan.keptProtectedIds.length,
  };
}
