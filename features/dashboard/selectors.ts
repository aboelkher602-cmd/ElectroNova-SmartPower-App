import { normalizeSmartnestOutletMap } from '../../constants/smartnest';
import type {
  HardwareProtocol,
  Outlet,
  SmartnestOutletMap,
  TransportEnvironment,
} from '../../types';

export interface DashboardSummary {
  totalCount: number;
  activeCount: number;
  standbyCount: number;
  protectedActiveCount: number;
  allOn: boolean;
  allOff: boolean;
  anyPending: boolean;
  anyError: boolean;
}

export function getOrderedOutlets(outlets: Outlet[]): Outlet[] {
  return [...outlets].sort((a, b) => a.order - b.order);
}

/**
 * Filters displayed Home outlets when connected to live hardware with Smartnest configured:
 * - Only returns slots that have a non-empty trimmed Smartnest Device ID in `smartnestOutletDeviceIds`.
 * - Preserves each outlet's exact original physical `id` (`outlet-1`..`outlet-4`) and `channelNumber` (`1`..`4`)
 *   without shifting or remapping indices.
 * - Keeps all 4 slots visible in Demo Mode or when 0 Smartnest Device IDs are configured.
 */
export function getVisibleOutletsForHome(params: {
  outlets: Outlet[];
  isDemoMode: boolean;
  transportEnvironment: TransportEnvironment;
  connectionMode: HardwareProtocol | 'demo';
  smartnestOutletDeviceIds?: Partial<SmartnestOutletMap> | null;
}): Outlet[] {
  const ordered = getOrderedOutlets(params.outlets);
  if (
    params.isDemoMode ||
    params.transportEnvironment === 'mock' ||
    params.connectionMode !== 'smartnest'
  ) {
    return ordered;
  }

  const normalizedMap = normalizeSmartnestOutletMap(
    params.smartnestOutletDeviceIds ?? undefined
  );
  const hasAnyBoundSlot = Object.values(normalizedMap).some(
    (id) => id.trim().length > 0
  );
  if (!hasAnyBoundSlot) {
    return ordered;
  }

  return ordered.filter((outlet) => {
    const slotKey = String(outlet.channelNumber) as '1' | '2' | '3' | '4';
    return normalizedMap[slotKey].trim().length > 0;
  });
}

export function deriveDashboardSummary(outlets: Outlet[]): DashboardSummary {
  const totalCount = outlets.length;
  const activeCount = outlets.filter((o) => o.isOn).length;
  const standbyCount = totalCount - activeCount;
  const protectedActiveCount = outlets.filter(
    (o) => o.isOn && o.settings.protectedFromMasterOff
  ).length;
  const anyPending = outlets.some((o) => o.commandStatus === 'pending');
  const anyError = outlets.some((o) => o.commandStatus === 'error');

  return {
    totalCount,
    activeCount,
    standbyCount,
    protectedActiveCount,
    allOn: totalCount > 0 && activeCount === totalCount,
    allOff: activeCount === 0,
    anyPending,
    anyError,
  };
}
