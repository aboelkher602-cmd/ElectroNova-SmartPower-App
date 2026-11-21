import { useCallback, useMemo } from 'react';
import {
  deriveDashboardSummary,
  getOrderedOutlets,
} from '../features/dashboard/selectors';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { Outlet } from '../types';
import { useHaptics } from './useHaptics';

/**
 * Clean application controller hook mediating between UI screens,
 * Zustand state, haptics, and confirmation policies.
 */
export function useDeviceController() {
  const outlets = useDeviceStore((s) => s.outlets);
  const deviceInfo = useDeviceStore((s) => s.deviceInfo);
  const connectivity = useDeviceStore((s) => s.connectivity);
  const lastSyncedAt = useDeviceStore((s) => s.lastSyncedAt);
  const masterCommandStatus = useDeviceStore((s) => s.masterCommandStatus);
  const masterError = useDeviceStore((s) => s.masterError);
  const pendingOutletIds = useDeviceStore((s) => s.pendingOutletIds);
  const isSyncing = useDeviceStore((s) => s.isSyncing);
  const simulation = useDeviceStore((s) => s.simulation);
  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const isDemoMode = useDeviceStore((s) => s.isDemoMode);
  const manualDemoOverride = useDeviceStore((s) => s.manualDemoOverride);
  const autoFallbackEnabled = useDeviceStore((s) => s.autoFallbackEnabled);
  const autoFallbackActive = useDeviceStore((s) => s.autoFallbackActive);
  const isProbingHardware = useDeviceStore((s) => s.isProbingHardware);
  const connectionLifecycle = useDeviceStore((s) => s.connectionLifecycle);
  const connectionDetail = useDeviceStore((s) => s.connectionDetail);

  const toggleOutletAction = useDeviceStore((s) => s.toggleOutlet);
  const setMasterPowerAction = useDeviceStore((s) => s.setMasterPower);
  const syncDeviceAction = useDeviceStore((s) => s.syncDevice);
  const clearOutletError = useDeviceStore((s) => s.clearOutletError);
  const clearMasterError = useDeviceStore((s) => s.clearMasterError);
  const setTransportEnvironment = useDeviceStore((s) => s.setTransportEnvironment);
  const setAutoFallbackEnabled = useDeviceStore((s) => s.setAutoFallbackEnabled);
  const setManualDemoOverride = useDeviceStore((s) => s.setManualDemoOverride);
  const connectHardware = useDeviceStore((s) => s.connectHardware);
  const disconnectHardware = useDeviceStore((s) => s.disconnectHardware);

  const confirmations = usePreferencesStore((s) => s.confirmations);
  const haptics = useHaptics();

  const orderedOutlets = useMemo(() => getOrderedOutlets(outlets), [outlets]);
  const summary = useMemo(
    () => deriveDashboardSummary(orderedOutlets),
    [orderedOutlets]
  );

  const needsOutletOffConfirmation = useCallback(
    (outlet: Outlet): boolean => {
      if (!outlet.isOn) return false;
      return confirmations.confirmIndividualOff || outlet.settings.confirmBeforeOff;
    },
    [confirmations.confirmIndividualOff]
  );

  const needsMasterOffConfirmation = useCallback((): boolean => {
    const activeCount = useDeviceStore
      .getState()
      .outlets.filter((o) => o.isOn).length;
    if (activeCount === 0) return false;
    return confirmations.confirmMasterOff;
  }, [confirmations.confirmMasterOff]);

  const executeToggleOutlet = useCallback(
    async (outletId: string, explicitTarget?: boolean) => {
      const currentOutlets = useDeviceStore.getState().outlets;
      const targetOutlet = currentOutlets.find((o) => o.id === outletId);
      const nextState =
        explicitTarget !== undefined
          ? explicitTarget
          : !(targetOutlet?.isOn ?? false);

      haptics.triggerToggle(nextState);
      const result = await toggleOutletAction(outletId, nextState);
      if (!result.ok && result.errorCode !== 'CONFLICT') {
        haptics.triggerError();
      }
      return result;
    },
    [haptics, toggleOutletAction]
  );

  const executeMasterPower = useCallback(
    async (targetState: boolean, overrideProtected = false) => {
      haptics.triggerHeavy();
      const result = await setMasterPowerAction(targetState, {
        overrideProtected,
      });
      if (!result.ok && result.errorCode !== 'CONFLICT') {
        haptics.triggerError();
      }
      return result;
    },
    [haptics, setMasterPowerAction]
  );

  const executeSync = useCallback(async () => {
    haptics.triggerSelection();
    const result = await syncDeviceAction();
    if (result.ok) {
      haptics.triggerSuccess();
    } else if (result.errorCode !== 'CONFLICT') {
      haptics.triggerError();
    }
    return result;
  }, [haptics, syncDeviceAction]);

  return {
    deviceInfo,
    outlets: orderedOutlets,
    summary,
    connectivity,
    lastSyncedAt,
    masterCommandStatus,
    masterError,
    pendingOutletIds,
    isSyncing,
    simulation,
    transportEnvironment,
    isDemoMode,
    manualDemoOverride,
    autoFallbackEnabled,
    autoFallbackActive,
    isProbingHardware,
    connectionLifecycle,
    connectionDetail,
    confirmations,
    needsOutletOffConfirmation,
    needsMasterOffConfirmation,
    executeToggleOutlet,
    executeMasterPower,
    executeSync,
    clearOutletError,
    clearMasterError,
    setTransportEnvironment,
    setAutoFallbackEnabled,
    setManualDemoOverride,
    connectHardware,
    disconnectHardware,
  };
}
