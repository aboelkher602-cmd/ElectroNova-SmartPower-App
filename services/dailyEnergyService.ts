import type { PortTelemetry } from '../types';
import { persistentStorage } from './storage';

export const MIN_PORT_LIMIT_AMPS = 0.5;
export const MAX_PORT_LIMIT_AMPS = 9.0;
export const PORT_MIN_LIMIT_AMPS = MIN_PORT_LIMIT_AMPS;
export const PORT_MAX_LIMIT_AMPS = MAX_PORT_LIMIT_AMPS;
export const DEFAULT_PORT_LIMIT_AMPS = 9.0;
export const MAX_TOTAL_STRIP_AMPS = 14.0;
export const TOTAL_WARN_AMPS_THRESHOLD = 11.0;
export const TOTAL_DANGER_AMPS_THRESHOLD = 13.0;
export const DEFAULT_LINE_VOLTAGE = 220;

const DAILY_ENERGY_STORAGE_PREFIX = 'electronova-daily-energy-v1';
const PORT_LIMITS_STORAGE_KEY = 'electronova-port-limits-v1';

export interface DailyPortEnergyRecord {
  dateKey: string; // YYYY-MM-DD in local time
  kwhByPort: [number, number, number, number];
  lastSampleAtMs: [number | null, number | null, number | null, number | null];
}

let cachedRecord: DailyPortEnergyRecord | null = null;

/**
 * Formats a timestamp (or current date) as a local `YYYY-MM-DD` date key
 * so daily energy automatically resets at local midnight.
 */
export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Clamps a per-port software current limit to the allowed [0.5 A, 9.0 A] range,
 * rounded to 1 decimal place.
 */
export function clampPortLimitAmps(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return DEFAULT_PORT_LIMIT_AMPS;
  }
  const clamped = Math.max(
    MIN_PORT_LIMIT_AMPS,
    Math.min(MAX_PORT_LIMIT_AMPS, num)
  );
  return Math.round(clamped * 10) / 10;
}

/**
 * Normalizes a 4-port limits tuple `[p0, p1, p2, p3]`, clamping each independently
 * to `0.5 A .. 9.0 A` without forcing equal splits across ports.
 */
export function normalizePortLimitsTuple(
  limits?: (number | undefined | null)[] | null
): [number, number, number, number] {
  return [
    clampPortLimitAmps(limits?.[0] ?? DEFAULT_PORT_LIMIT_AMPS),
    clampPortLimitAmps(limits?.[1] ?? DEFAULT_PORT_LIMIT_AMPS),
    clampPortLimitAmps(limits?.[2] ?? DEFAULT_PORT_LIMIT_AMPS),
    clampPortLimitAmps(limits?.[3] ?? DEFAULT_PORT_LIMIT_AMPS),
  ];
}

/**
 * Creates the initial 4-port telemetry tuple (`ports[0..3]`).
 */
export function createInitialPortsTelemetry(
  limits: [number, number, number, number] = [
    DEFAULT_PORT_LIMIT_AMPS,
    DEFAULT_PORT_LIMIT_AMPS,
    DEFAULT_PORT_LIMIT_AMPS,
    DEFAULT_PORT_LIMIT_AMPS,
  ]
): [PortTelemetry, PortTelemetry, PortTelemetry, PortTelemetry] {
  const norm = normalizePortLimitsTuple(limits);
  return [
    {
      i: 0,
      a: null,
      w: null,
      kwh: 0,
      currentAmps: null,
      powerWatts: null,
      energyKwh: 0,
      maxA: norm[0],
      tripped: false,
      tripAmps: null,
      sensorOk: true,
    },
    {
      i: 1,
      a: null,
      w: null,
      kwh: 0,
      currentAmps: null,
      powerWatts: null,
      energyKwh: 0,
      maxA: norm[1],
      tripped: false,
      tripAmps: null,
      sensorOk: true,
    },
    {
      i: 2,
      a: null,
      w: null,
      kwh: 0,
      currentAmps: null,
      powerWatts: null,
      energyKwh: 0,
      maxA: norm[2],
      tripped: false,
      tripAmps: null,
      sensorOk: true,
    },
    {
      i: 3,
      a: null,
      w: null,
      kwh: 0,
      currentAmps: null,
      powerWatts: null,
      energyKwh: 0,
      maxA: norm[3],
      tripped: false,
      tripAmps: null,
      sensorOk: true,
    },
  ];
}

/**
 * Calculates live consumed power in Watts (`portCurrentAmps * voltage`, defaulting voltage to 220V).
 */
export function calculatePortPowerWatts(
  currentAmps: number | null | undefined,
  voltage: number = DEFAULT_LINE_VOLTAGE,
  reportedWatts?: number | null
): number {
  if (
    typeof reportedWatts === 'number' &&
    Number.isFinite(reportedWatts) &&
    reportedWatts >= 0
  ) {
    return Math.round(reportedWatts);
  }
  if (
    currentAmps === null ||
    currentAmps === undefined ||
    !Number.isFinite(currentAmps)
  ) {
    return 0;
  }
  const safeV =
    Number.isFinite(voltage) && voltage > 0 ? voltage : DEFAULT_LINE_VOLTAGE;
  return Math.round(Math.max(0, currentAmps) * safeV);
}

export interface PortLoadBarParams {
  currentAmps: number | null;
  maxAmps: number;
  tripped?: boolean;
  sensorsReady?: boolean;
  sensorOk?: boolean;
}

export interface PortLoadBarStatus {
  ratio: number;
  percent: number;
  percentage: number;
  tier: 'safe' | 'warn' | 'danger';
  tone: 'green' | 'amber' | 'red';
  color: string;
}

/**
 * Resolves the 3px dynamic load bar percentage and color tier:
 * - green (`#10B981`): `< 70%`
 * - amber (`#F59E0B`): `70% – 89%`
 * - red (`#EF4444`): `>= 90%` or `tripped`
 */
export function resolvePortLoadBarStatus(
  paramsOrCurrentAmps: PortLoadBarParams | number | null | undefined,
  maxAmpsArg?: number,
  trippedArg?: boolean
): PortLoadBarStatus {
  const params: PortLoadBarParams =
    typeof paramsOrCurrentAmps === 'object' && paramsOrCurrentAmps !== null
      ? paramsOrCurrentAmps
      : {
          currentAmps:
            typeof paramsOrCurrentAmps === 'number'
              ? paramsOrCurrentAmps
              : null,
          maxAmps: maxAmpsArg ?? DEFAULT_PORT_LIMIT_AMPS,
          tripped: trippedArg,
        };
  const safeMax = clampPortLimitAmps(params.maxAmps);
  const ready = params.sensorsReady !== false && params.sensorOk !== false;
  const amps =
    ready && params.currentAmps !== null && Number.isFinite(params.currentAmps)
      ? Math.max(0, params.currentAmps)
      : 0;
  const ratio = safeMax > 0 ? amps / safeMax : 0;
  const percent = params.tripped
    ? 100
    : Math.min(100, Math.max(0, ratio * 100));

  if (params.tripped || ratio >= 0.9) {
    return {
      ratio,
      percent,
      percentage: percent,
      tier: 'danger',
      tone: 'red',
      color: '#EF4444',
    };
  }
  if (ratio >= 0.7) {
    return {
      ratio,
      percent,
      percentage: percent,
      tier: 'warn',
      tone: 'amber',
      color: '#F59E0B',
    };
  }
  return {
    ratio,
    percent,
    percentage: percent,
    tier: 'safe',
    tone: 'green',
    color: '#10B981',
  };
}

export interface ComputedStripTotals {
  totalA: number;
  totalW: number;
  totalKwh: number;
  maxTotalA: number;
  headroomA: number;
  totalOverload: boolean;
}

/**
 * Aggregates live strip totals (`totalA`, `totalW`, `totalKwh`, `maxTotalA`, `totalOverload`)
 * across all 4 ports, preferring explicit `v3.2.0-esp32` reported totals when provided and
 * always computing live fallback sums (`sum(a)`, `sum(w)`, `sum(kwh)`) when absent.
 */
export function computeStripTotals(
  ports: readonly Partial<PortTelemetry>[],
  options?: {
    reportedTotalA?: number | null;
    reportedTotalW?: number | null;
    reportedTotalKwh?: number | null;
    reportedMaxTotalA?: number | null;
    reportedTotalOverload?: boolean | null;
    lastTrip?: string | null;
    voltage?: number | null;
  }
): ComputedStripTotals {
  const safeV =
    options?.voltage && Number.isFinite(options.voltage) && options.voltage > 0
      ? options.voltage
      : DEFAULT_LINE_VOLTAGE;

  let sumA = 0;
  let sumW = 0;
  let sumKwh = 0;

  for (const p of ports) {
    const a =
      typeof p?.a === 'number' && Number.isFinite(p.a) && p.a > 0 ? p.a : 0;
    const w =
      typeof p?.w === 'number' && Number.isFinite(p.w) && p.w >= 0
        ? p.w
        : a > 0
          ? Math.round(a * safeV)
          : 0;
    const kwh =
      typeof p?.kwh === 'number' && Number.isFinite(p.kwh) && p.kwh > 0
        ? p.kwh
        : 0;
    sumA += a;
    sumW += w;
    sumKwh += kwh;
  }

  const maxTotalA =
    typeof options?.reportedMaxTotalA === 'number' &&
    Number.isFinite(options.reportedMaxTotalA) &&
    options.reportedMaxTotalA > 0
      ? Math.min(
          MAX_TOTAL_STRIP_AMPS,
          Math.round(options.reportedMaxTotalA * 10) / 10
        )
      : MAX_TOTAL_STRIP_AMPS;

  const totalA =
    typeof options?.reportedTotalA === 'number' &&
    Number.isFinite(options.reportedTotalA) &&
    options.reportedTotalA >= 0
      ? Math.round(options.reportedTotalA * 100) / 100
      : Math.round(sumA * 100) / 100;

  const totalW =
    typeof options?.reportedTotalW === 'number' &&
    Number.isFinite(options.reportedTotalW) &&
    options.reportedTotalW >= 0
      ? Math.round(options.reportedTotalW)
      : sumW > 0
        ? Math.round(sumW)
        : totalA > 0
          ? Math.round(totalA * safeV)
          : 0;

  const totalKwh =
    typeof options?.reportedTotalKwh === 'number' &&
    Number.isFinite(options.reportedTotalKwh) &&
    options.reportedTotalKwh >= 0
      ? Math.round(options.reportedTotalKwh * 1000) / 1000
      : Math.round(sumKwh * 1000) / 1000;

  const normalizedTrip =
    typeof options?.lastTrip === 'string'
      ? options.lastTrip.trim().toUpperCase()
      : '';
  const isOverloadTripLabel =
    normalizedTrip === 'OVERLOAD_14A' ||
    normalizedTrip === 'OVERLOAD_15A' ||
    normalizedTrip === 'OVERLOAD_16A';

  const totalOverload =
    options?.reportedTotalOverload === true ||
    isOverloadTripLabel ||
    totalA > maxTotalA;

  const headroomA = Math.round(Math.max(0, maxTotalA - totalA) * 100) / 100;

  return {
    totalA,
    totalW,
    totalKwh,
    maxTotalA,
    headroomA,
    totalOverload,
  };
}

/**
 * Resolves the 14A master strip load zone:
 * - Safe Green (`#10B981`): `< 11.0A`
 * - Warning Amber (`#F59E0B`): `11.0A – 13.0A`
 * - Danger Red (`#EF4444`): `> 13.0A` or `totalOverload === true`
 */
export function resolveTotalStripLoadStatus(
  totalAmps: number | null | undefined,
  maxTotalAmps: number = MAX_TOTAL_STRIP_AMPS,
  totalOverload = false
): PortLoadBarStatus {
  const safeMax =
    Number.isFinite(maxTotalAmps) && maxTotalAmps > 0
      ? maxTotalAmps
      : MAX_TOTAL_STRIP_AMPS;
  const amps =
    typeof totalAmps === 'number' && Number.isFinite(totalAmps)
      ? Math.max(0, totalAmps)
      : 0;
  const ratio = safeMax > 0 ? amps / safeMax : 0;
  const percent = totalOverload
    ? 100
    : Math.min(100, Math.max(0, ratio * 100));

  const scale = safeMax / MAX_TOTAL_STRIP_AMPS;
  const warnThreshold = TOTAL_WARN_AMPS_THRESHOLD * scale;
  const dangerThreshold = TOTAL_DANGER_AMPS_THRESHOLD * scale;

  if (totalOverload || amps > dangerThreshold) {
    return {
      ratio,
      percent,
      percentage: percent,
      tier: 'danger',
      tone: 'red',
      color: '#EF4444',
    };
  }
  if (amps >= warnThreshold) {
    return {
      ratio,
      percent,
      percentage: percent,
      tier: 'warn',
      tone: 'amber',
      color: '#F59E0B',
    };
  }
  return {
    ratio,
    percent,
    percentage: percent,
    tier: 'safe',
    tone: 'green',
    color: '#10B981',
  };
}

function createFreshDailyRecord(dateKey: string): DailyPortEnergyRecord {
  return {
    dateKey,
    kwhByPort: [0, 0, 0, 0],
    lastSampleAtMs: [null, null, null, null],
  };
}

export async function loadDailyEnergyRecord(
  nowMs: number = Date.now()
): Promise<DailyPortEnergyRecord> {
  const todayKey = getLocalDateKey(nowMs);
  if (cachedRecord && cachedRecord.dateKey === todayKey) {
    return cachedRecord;
  }

  const storageKey = `${DAILY_ENERGY_STORAGE_PREFIX}:${todayKey}`;
  try {
    const raw = await persistentStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyPortEnergyRecord>;
      if (parsed && parsed.dateKey === todayKey && Array.isArray(parsed.kwhByPort)) {
        cachedRecord = {
          dateKey: todayKey,
          kwhByPort: [
            Number(parsed.kwhByPort[0]) || 0,
            Number(parsed.kwhByPort[1]) || 0,
            Number(parsed.kwhByPort[2]) || 0,
            Number(parsed.kwhByPort[3]) || 0,
          ],
          lastSampleAtMs: Array.isArray(parsed.lastSampleAtMs)
            ? [
                parsed.lastSampleAtMs[0] ?? null,
                parsed.lastSampleAtMs[1] ?? null,
                parsed.lastSampleAtMs[2] ?? null,
                parsed.lastSampleAtMs[3] ?? null,
              ]
            : [null, null, null, null],
        };
        return cachedRecord;
      }
    }
  } catch {
    // Fall back to fresh record
  }

  cachedRecord = createFreshDailyRecord(todayKey);
  return cachedRecord;
}

/**
 * Synchronously updates and returns the daily kWh for a given port (`0..3`),
 * preferring `reportedKwh` from the ESP32 when provided, and falling back to
 * a local `YYYY-MM-DD` trapezoidal/step energy integrator in AsyncStorage that
 * automatically resets at local midnight.
 */
export function accumulatePortDailyEnergySync(params: {
  portIndex: 0 | 1 | 2 | 3;
  reportedKwh?: number | null;
  powerWatts: number | null;
  nowMs?: number;
}): number {
  const nowMs = params.nowMs ?? Date.now();
  const todayKey = getLocalDateKey(nowMs);

  if (!cachedRecord || cachedRecord.dateKey !== todayKey) {
    cachedRecord = createFreshDailyRecord(todayKey);
  }

  const idx = params.portIndex;

  if (
    typeof params.reportedKwh === 'number' &&
    Number.isFinite(params.reportedKwh) &&
    params.reportedKwh >= 0
  ) {
    const rounded = Math.round(params.reportedKwh * 1000) / 1000;
    cachedRecord.kwhByPort[idx] = rounded;
    cachedRecord.lastSampleAtMs[idx] = nowMs;
    persistDailyRecordAsync(cachedRecord);
    return rounded;
  }

  const prevMs = cachedRecord.lastSampleAtMs[idx];
  cachedRecord.lastSampleAtMs[idx] = nowMs;

  if (
    params.powerWatts !== null &&
    Number.isFinite(params.powerWatts) &&
    params.powerWatts > 0 &&
    prevMs !== null &&
    nowMs > prevMs
  ) {
    // Cap single integration step at 5 minutes so long offline gaps do not overestimate
    const elapsedHours = Math.min(nowMs - prevMs, 5 * 60 * 1000) / 3_600_000;
    const addedKwh = (params.powerWatts / 1000) * elapsedHours;
    cachedRecord.kwhByPort[idx] =
      Math.round((cachedRecord.kwhByPort[idx] + addedKwh) * 10000) / 10000;
    persistDailyRecordAsync(cachedRecord);
  }

  return Math.round(cachedRecord.kwhByPort[idx] * 100) / 100;
}

function persistDailyRecordAsync(record: DailyPortEnergyRecord): void {
  const storageKey = `${DAILY_ENERGY_STORAGE_PREFIX}:${record.dateKey}`;
  void Promise.resolve(
    persistentStorage.setItem(storageKey, JSON.stringify(record))
  ).catch(() => {});
}

export function resetDailyEnergyCacheForTests(dateKey?: string): void {
  cachedRecord = dateKey ? createFreshDailyRecord(dateKey) : null;
}

export async function savePersistedPortLimits(
  limits: [number, number, number, number]
): Promise<void> {
  const normalized = normalizePortLimitsTuple(limits);
  await persistentStorage.setItem(
    PORT_LIMITS_STORAGE_KEY,
    JSON.stringify(normalized)
  );
}

export async function loadPersistedPortLimits(): Promise<
  [number, number, number, number]
> {
  try {
    const raw = await persistentStorage.getItem(PORT_LIMITS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return normalizePortLimitsTuple(parsed as number[]);
      }
    }
  } catch {
    // ignore
  }
  return [
    DEFAULT_PORT_LIMIT_AMPS,
    DEFAULT_PORT_LIMIT_AMPS,
    DEFAULT_PORT_LIMIT_AMPS,
    DEFAULT_PORT_LIMIT_AMPS,
  ];
}
