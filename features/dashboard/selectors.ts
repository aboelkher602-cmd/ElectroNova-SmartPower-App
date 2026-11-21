import type { Outlet } from '../../types';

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
