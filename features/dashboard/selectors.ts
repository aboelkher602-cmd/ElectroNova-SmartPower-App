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

export interface DashboardTelemetryDisplayInput {
  isConnected: boolean;
  sensorsReady: boolean;
  temperatureC?: number | null;
  totalCurrentAmps?: number | null;
  totalAmps?: number | null;
  maxTotalAmps?: number | null;
  voltage?: number | null;
  isDemoMode?: boolean;
  activeOutletCount?: number;
}

export interface DashboardTelemetryDisplay {
  canShowLiveTelemetry: boolean;
  displayTempC: number | null;
  displayTotalAmps: number | null;
  displayVoltage: number;
  maxTotalAmps: number;
  /** Formatted temperature readout (`"40.1°C"` or `"--°C"`) */
  temperatureText: string;
  /** Bidi-isolated temperature readout for RTL/LTR rendering */
  temperatureBidiText: string;
  /** Formatted total strip current readout (`"2.4A / 14A"` or `"-- A / 14A"`) */
  totalCurrentText: string;
  /** Bidi-isolated total strip current readout for RTL/LTR rendering */
  totalCurrentBidiText: string;
}

/**
 * Resolves dashboard & header telemetry display strings with strict offline & uncalibrated masking:
 * - Whenever `!isConnected` OR `!sensorsReady`, temperature masks to `--°C` and total strip current
 *   masks to `-- A / 14A` so stale cached readings (`40.1°C`, `0.0A`) never leak onto the UI.
 */
export function resolveDashboardTelemetryDisplay(
  input: DashboardTelemetryDisplayInput
): DashboardTelemetryDisplay {
  const canShowLiveTelemetry = Boolean(input.isConnected && input.sensorsReady);
  const maxTotalAmps =
    typeof input.maxTotalAmps === 'number' &&
    Number.isFinite(input.maxTotalAmps) &&
    input.maxTotalAmps > 0
      ? input.maxTotalAmps
      : 14.0;
  const maxAmpsLabel =
    maxTotalAmps % 1 === 0 ? maxTotalAmps.toFixed(0) : maxTotalAmps.toFixed(1);
  const displayVoltage =
    typeof input.voltage === 'number' &&
    Number.isFinite(input.voltage) &&
    input.voltage > 0
      ? input.voltage
      : 220;

  const hasValidTemp =
    typeof input.temperatureC === 'number' && Number.isFinite(input.temperatureC);
  const displayTempC: number | null = canShowLiveTelemetry
    ? hasValidTemp
      ? (input.temperatureC as number)
      : input.isDemoMode
        ? Number((36.5 + (input.activeOutletCount ?? 0) * 1.4).toFixed(1))
        : null
    : null;

  const rawTotalAmps =
    typeof input.totalCurrentAmps === 'number' &&
    Number.isFinite(input.totalCurrentAmps)
      ? Math.max(0, input.totalCurrentAmps)
      : typeof input.totalAmps === 'number' && Number.isFinite(input.totalAmps)
        ? Math.max(0, input.totalAmps)
        : null;
  const displayTotalAmps: number | null = canShowLiveTelemetry
    ? rawTotalAmps
    : null;

  const temperatureText =
    displayTempC !== null ? `${displayTempC.toFixed(1)}°C` : '--°C';
  const totalCurrentText =
    displayTotalAmps !== null
      ? `${displayTotalAmps.toFixed(1)}A / ${maxAmpsLabel}A`
      : `-- A / ${maxAmpsLabel}A`;

  return {
    canShowLiveTelemetry,
    displayTempC,
    displayTotalAmps,
    displayVoltage,
    maxTotalAmps,
    temperatureText,
    temperatureBidiText: `\u2066${temperatureText}\u2069`,
    totalCurrentText,
    totalCurrentBidiText: `\u2066${totalCurrentText}\u2069`,
  };
}
