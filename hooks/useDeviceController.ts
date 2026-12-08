import { useCallback, useMemo } from 'react';
import {
  deriveDashboardSummary,
  getOrderedOutlets,
  getVisibleOutletsForHome,
} from '../features/dashboard/selectors';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { Outlet } from '../types';
import { useHaptics } from './useHaptics';

/**
 * Clean application controller hook mediating between UI screens,
 * focused atomic Zustand state selectors, haptics, and confirmation policies.
 * Avoids subscribing to high-frequency heartbeat counters so screens stay snappy.
 */
export function useDeviceController() {
  const outlets = useDeviceStore((s) => s.outlets);
  const deviceInfo = useDeviceStore((s) => s.deviceInfo);
  const connectivity = useDeviceStore((s) => s.connectivity);
  const lastSyncedAt = useDeviceStore((s) => s.lastSyncedAt);
  const masterCommandStatus = useDeviceStore((s) => s.masterCommandStatus);
  const masterError = useDeviceStore((s) => s.masterError);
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
  const pairedDeviceId = useDeviceStore((s) => s.pairedDeviceId);
  const smartnestOutletDeviceIds = useDeviceStore(
    (s) => s.smartnestOutletDeviceIds
  );
  const connectionMode = useDeviceStore((s) => s.connectionMode);
  const mqttConnected = useDeviceStore((s) => s.mqttConnected);
  const espOnline = useDeviceStore((s) => s.espOnline);
  const isHardwareOnline = useDeviceStore((s) => s.isHardwareOnline);
  const lastSeenTimestamp = useDeviceStore((s) => s.lastSeenTimestamp);
  const hardwareOfflineReason = useDeviceStore((s) => s.hardwareOfflineReason);
  const hasLiveHardwareTruth = useDeviceStore((s) => s.hasLiveHardwareTruth);
  const telemetry = useDeviceStore((s) => s.telemetry);
  const ports = useDeviceStore((s) => s.ports);
  const portLimits = useDeviceStore((s) => s.portLimits);
  const sensorsReady = useDeviceStore((s) => s.sensorsReady);
  const sensorFault = useDeviceStore((s) => s.sensorFault);
  const thermalCut = useDeviceStore((s) => s.thermalCut);
  const thermalCooldownSec = useDeviceStore((s) => s.thermalCooldownSec);
  const temperature = useDeviceStore((s) => s.temperature);
  const temperatureC = useDeviceStore((s) => s.temperatureC);
  const voltage = useDeviceStore((s) => s.voltage);
  const totalCurrentAmps = useDeviceStore((s) => s.totalCurrentAmps);
  const totalAmps = useDeviceStore((s) => s.totalAmps);
  const totalWatts = useDeviceStore((s) => s.totalWatts);
  const totalKwh = useDeviceStore((s) => s.totalKwh);
  const maxTotalAmps = useDeviceStore((s) => s.maxTotalAmps);
  const totalOverload = useDeviceStore((s) => s.totalOverload);
  const safetyAlert = useDeviceStore((s) => s.safetyAlert);

  const toggleOutletAction = useDeviceStore((s) => s.toggleOutlet);
  const setMasterPowerAction = useDeviceStore((s) => s.setMasterPower);
  const syncDeviceAction = useDeviceStore((s) => s.syncDevice);
  const setPortCurrentLimit = useDeviceStore((s) => s.setPortCurrentLimit);
  const setAllPortCurrentLimits = useDeviceStore(
    (s) => s.setAllPortCurrentLimits
  );
  const unlockTrippedPort = useDeviceStore((s) => s.unlockTrippedPort);
  const unlockTotalOverload = useDeviceStore((s) => s.unlockTotalOverload);
  const showNotice = useDeviceStore((s) => s.showNotice);
  const presentErrorNotice = useDeviceStore((s) => s.presentErrorNotice);
  const clearOutletError = useDeviceStore((s) => s.clearOutletError);
  const clearMasterError = useDeviceStore((s) => s.clearMasterError);
  const setTransportEnvironment = useDeviceStore((s) => s.setTransportEnvironment);
  const setAutoFallbackEnabled = useDeviceStore((s) => s.setAutoFallbackEnabled);
  const setManualDemoOverride = useDeviceStore((s) => s.setManualDemoOverride);
  const connectHardware = useDeviceStore((s) => s.connectHardware);
  const pairSmartnestDevice = useDeviceStore((s) => s.pairSmartnestDevice);
  const updateSmartnestSlotIds = useDeviceStore(
    (s) => s.updateSmartnestSlotIds
  );
  const pairElectronovaCloudDevice = useDeviceStore(
    (s) => s.pairElectronovaCloudDevice
  );
  const clearPairedDevice = useDeviceStore((s) => s.clearPairedDevice);
  const disconnectHardware = useDeviceStore((s) => s.disconnectHardware);
  const exitDeveloperSimulationMode = useDeviceStore(
    (s) => s.exitDeveloperSimulationMode
  );

  const confirmIndividualOff = usePreferencesStore(
    (s) => s.confirmations.confirmIndividualOff
  );
  const confirmMasterOff = usePreferencesStore(
    (s) => s.confirmations.confirmMasterOff
  );
  const developerMode = usePreferencesStore((s) => s.developerMode);
  const developerModeUnlocked = usePreferencesStore(
    (s) => s.developerModeUnlocked
  );
  const setDeveloperModePref = usePreferencesStore((s) => s.setDeveloperMode);
  const unlockDeveloperModePref = usePreferencesStore(
    (s) => s.unlockDeveloperMode
  );
  const lockDeveloperModePref = usePreferencesStore((s) => s.lockDeveloperMode);
  const haptics = useHaptics();

  const setDeveloperMode = useCallback(
    (enabled: boolean) => {
      setDeveloperModePref(enabled);
      if (!enabled) {
        void exitDeveloperSimulationMode();
      }
    },
    [setDeveloperModePref, exitDeveloperSimulationMode]
  );

  const unlockDeveloperMode = useCallback(() => {
    unlockDeveloperModePref();
  }, [unlockDeveloperModePref]);

  const lockDeveloperMode = useCallback(() => {
    lockDeveloperModePref();
    void exitDeveloperSimulationMode();
  }, [lockDeveloperModePref, exitDeveloperSimulationMode]);

  const orderedOutlets = useMemo(() => getOrderedOutlets(outlets), [outlets]);
  const visibleOutlets = useMemo(
    () =>
      getVisibleOutletsForHome({
        outlets: orderedOutlets,
        isDemoMode,
        transportEnvironment,
        connectionMode,
        smartnestOutletDeviceIds,
      }),
    [
      orderedOutlets,
      isDemoMode,
      transportEnvironment,
      connectionMode,
      smartnestOutletDeviceIds,
    ]
  );
  const summary = useMemo(
    () => deriveDashboardSummary(visibleOutlets),
    [visibleOutlets]
  );
  const visibleSocketCount = isDemoMode ? 4 : visibleOutlets.length;
  const hasActiveLiveStream =
    !isDemoMode &&
    isHardwareOnline &&
    connectivity !== 'offline' &&
    transportEnvironment === 'hardware' &&
    mqttConnected &&
    hardwareOfflineReason === null &&
    (espOnline ||
      hasLiveHardwareTruth ||
      (connectionLifecycle === 'connected' && telemetry.updatedAt !== null));
  const effectiveConnectivity =
    !isDemoMode && transportEnvironment === 'hardware' && !isHardwareOnline
      ? connectivity === 'syncing'
        ? 'syncing'
        : 'offline'
      : hasActiveLiveStream
        ? 'online'
        : connectivity;

  const needsOutletOffConfirmation = useCallback(
    (outlet: Outlet): boolean => {
      if (!outlet.isOn) return false;
      return confirmIndividualOff || outlet.settings.confirmBeforeOff;
    },
    [confirmIndividualOff]
  );

  const needsMasterOffConfirmation = useCallback((): boolean => {
    const activeCount = visibleOutlets.filter((o) => o.isOn).length;
    if (activeCount === 0) return false;
    return confirmMasterOff;
  }, [confirmMasterOff, visibleOutlets]);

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
    outlets: visibleOutlets,
    visibleOutlets,
    visibleSocketCount,
    allOutlets: orderedOutlets,
    summary,
    connectivity: effectiveConnectivity,
    mqttConnected,
    espOnline,
    isHardwareOnline,
    lastSeenTimestamp,
    hardwareOfflineReason,
    lastSyncedAt,
    masterCommandStatus,
    masterError,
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
    pairedDeviceId,
    smartnestOutletDeviceIds,
    connectionMode,
    telemetry,
    ports,
    portLimits,
    sensorsReady,
    sensorFault,
    thermalCut,
    thermalCooldownSec,
    temperature,
    temperatureC,
    voltage,
    totalCurrentAmps,
    totalAmps,
    totalWatts,
    totalKwh,
    maxTotalAmps,
    totalOverload,
    safetyAlert,
    developerMode,
    developerModeUnlocked,
    setDeveloperMode,
    unlockDeveloperMode,
    lockDeveloperMode,
    needsOutletOffConfirmation,
    needsMasterOffConfirmation,
    executeToggleOutlet,
    executeMasterPower,
    executeSync,
    executeSetPortLimit: setPortCurrentLimit,
    executeUnlockPort: unlockTrippedPort,
    executeUnlockAll: unlockTotalOverload,
    setPortCurrentLimit,
    setAllPortCurrentLimits,
    unlockTrippedPort,
    unlockTotalOverload,
    showNotice,
    presentErrorNotice,
    clearOutletError,
    clearMasterError,
    setTransportEnvironment,
    setAutoFallbackEnabled,
    setManualDemoOverride,
    connectHardware,
    pairSmartnestDevice,
    updateSmartnestSlotIds,
    pairElectronovaCloudDevice,
    clearPairedDevice,
    disconnectHardware,
  };
}
