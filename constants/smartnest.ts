import type { SmartnestOutletMap } from '../types';

/**
 * Direct Native Android MQTT over TCP endpoint for Smartnest (`smartnest.cz:1883`).
 * Used by default on Android builds so physical ESP32 power strips can be controlled
 * directly from the mobile app without running a local WebSocket bridge or laptop.
 */
export const SMARTNEST_TCP_ENDPOINT = 'tcp://smartnest.cz:1883';

/**
 * Automatic WebSocket fallback endpoint used when running on Web or when the native
 * Android TCP module is unavailable (Expo Go / browser / WebSocket unit tests).
 */
export const SMARTNEST_WSS_FALLBACK_ENDPOINT = 'wss://smartnest.cz/mqtt';

/**
 * Default Smartnest endpoint (`tcp://smartnest.cz:1883` with automatic WSS fallback).
 */
export const SMARTNEST_DEFAULT_ENDPOINT = SMARTNEST_TCP_ENDPOINT;

export const SMARTNEST_DEFAULT_HOST = 'smartnest.cz';
export const SMARTNEST_DEFAULT_PORT = 1883;

/**
 * Default Smartnest broker credentials & 4-channel ESP32 outlet Device IDs
 * (`v3.3.3-esp32-4mqtt`), used when not overridden by valid user settings.
 * Topic/relay operations always address these 4 outlet Device IDs and are never
 * overwritten by the app's dynamic MQTT `clientId`.
 */
export const SMARTNEST_DEFAULT_USERNAME = 'nour';
export const SMARTNEST_DEFAULT_API_KEY = 'd2fb7367541eff4e6c9366bf37e7a95b';

export const SMARTNEST_ESP32_DEFAULT_OUTLET_IDS: SmartnestOutletMap = {
  '1': '6aff5889e52f7e8a70f6984f',
  '2': '6aff58e1e52f7e8a70f69851',
  '3': '6aff58f3e52f7e8a70f69852',
  '4': '6b0b3634e52f7e8a70f6988a',
};

/**
 * Dedicated 5th registered Smartnest Device ID reserved exclusively as the mobile
 * app's MQTT `clientId` on `smartnest.cz`, completely separate from all 4 ESP32
 * outlet Device IDs (`deviceIds[0..3]`).
 * Never overwritten or replaced by any outlet Device ID during re-link or reconnect.
 */
export const SMARTNEST_APP_DEFAULT_CLIENT_ID = '6b149bd9e52f7e8a70f698aa';
export const SMARTNEST_APP_CLIENT_ID = SMARTNEST_APP_DEFAULT_CLIENT_ID;

/**
 * Optional blocklist for explicitly retired/revoked IDs (empty by default so no
 * active 24-hex registered Smartnest Device ID such as `6b0b3634e52f7e8a70f6988a`
 * is ever falsely blocked).
 */
const STALE_LEGACY_SMARTNEST_CLIENT_ID_SET = new Set<string>();

/**
 * Returns true if the candidate matches an explicitly retired/stale Smartnest ID
 * that should be filtered out cleanly.
 */
export function isStaleSmartnestDeviceId(candidate?: string | null): boolean {
  const clean = (candidate ?? '').trim().toLowerCase();
  return clean.length > 0 && STALE_LEGACY_SMARTNEST_CLIENT_ID_SET.has(clean);
}

/**
 * Sanitizes a single Smartnest outlet Device ID entry, returning `''` when the
 * entry is empty, an internal ElectroNova strip serial (`EN-ESP32-*`, `sp-strip-*`),
 * an explicitly retired stale ID, or malformed (contains whitespace, slashes,
 * punctuation, or invalid length).
 */
export function sanitizeSmartnestOutletDeviceId(raw?: string | null): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (isElectroNovaStripSerial(trimmed)) return '';
  if (isStaleSmartnestDeviceId(trimmed)) return '';
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(trimmed)) return '';
  return trimmed;
}

export type SmartnestOutletSlotKey = '1' | '2' | '3' | '4';

export interface SmartnestOutletInspectionResult {
  normalized: SmartnestOutletMap;
  staleSlots: SmartnestOutletSlotKey[];
  malformedSlots: SmartnestOutletSlotKey[];
  duplicateSlots: SmartnestOutletSlotKey[];
  hasIssues: boolean;
}

/**
 * Inspects a raw 4-slot Smartnest outlet map (or 4-element tuple), filtering out:
 * - explicitly retired stale IDs,
 * - malformed entries (spaces, slashes, control chars, strip serials),
 * - duplicate/shifted entries (preserving the first slot's binding and clearing
 *   duplicate copies in later slots so two relays are never bound to the same ID).
 */
export function inspectSmartnestOutletMap(
  input?:
    | Partial<SmartnestOutletMap>
    | readonly (string | null | undefined)[]
    | null
): SmartnestOutletInspectionResult {
  const keys: SmartnestOutletSlotKey[] = ['1', '2', '3', '4'];
  const rawValues: Record<SmartnestOutletSlotKey, string> = Array.isArray(input)
    ? {
        '1': String(input[0] ?? ''),
        '2': String(input[1] ?? ''),
        '3': String(input[2] ?? ''),
        '4': String(input[3] ?? ''),
      }
    : {
        '1': String((input as Partial<SmartnestOutletMap> | null | undefined)?.['1'] ?? ''),
        '2': String((input as Partial<SmartnestOutletMap> | null | undefined)?.['2'] ?? ''),
        '3': String((input as Partial<SmartnestOutletMap> | null | undefined)?.['3'] ?? ''),
        '4': String((input as Partial<SmartnestOutletMap> | null | undefined)?.['4'] ?? ''),
      };

  const normalized: SmartnestOutletMap = { '1': '', '2': '', '3': '', '4': '' };
  const staleSlots: SmartnestOutletSlotKey[] = [];
  const malformedSlots: SmartnestOutletSlotKey[] = [];
  const duplicateSlots: SmartnestOutletSlotKey[] = [];
  const seenLower = new Set<string>();

  for (const key of keys) {
    const trimmed = rawValues[key].trim();
    if (!trimmed) {
      normalized[key] = '';
      continue;
    }
    if (isStaleSmartnestDeviceId(trimmed)) {
      staleSlots.push(key);
      normalized[key] = '';
      continue;
    }
    const clean = sanitizeSmartnestOutletDeviceId(trimmed);
    if (!clean) {
      malformedSlots.push(key);
      normalized[key] = '';
      continue;
    }
    const lower = clean.toLowerCase();
    if (seenLower.has(lower)) {
      duplicateSlots.push(key);
      normalized[key] = '';
      continue;
    }
    seenLower.add(lower);
    normalized[key] = clean;
  }

  return {
    normalized,
    staleSlots,
    malformedSlots,
    duplicateSlots,
    hasIssues:
      staleSlots.length > 0 ||
      malformedSlots.length > 0 ||
      duplicateSlots.length > 0,
  };
}

export interface DynamicSmartnestOutletSources {
  userInput?:
    | Partial<SmartnestOutletMap>
    | readonly (string | null | undefined)[]
    | null;
  persistedStorage?:
    | Partial<SmartnestOutletMap>
    | readonly (string | null | undefined)[]
    | null;
  runtimeState?:
    | Partial<SmartnestOutletMap>
    | readonly (string | null | undefined)[]
    | null;
  discoveredDeviceIds?: readonly (string | null | undefined)[] | null;
  /**
   * When true, falls back to `SMARTNEST_ESP32_DEFAULT_OUTLET_IDS` ONLY if ALL
   * dynamic sources (`userInput`, `persistedStorage`, `runtimeState`,
   * `discoveredDeviceIds`) contain zero valid Smartnest Device IDs.
   * Never overwrites user-entered, stored, runtime, or discovered outlet IDs.
   */
  allowInitialDefaultFallback?: boolean;
}

/**
 * Dynamically resolves the 4 Smartnest outlet Device IDs in strict precedence order:
 * 1. Explicit user input (e.g. Settings form or pairing modal input)
 * 2. Persisted storage (`credentialStorage`)
 * 3. Active runtime device/account state (`useDeviceStore`)
 * 4. Hardware-discovered ESP32 IDs (`/info`)
 * 5. Initial empty-state fallback (`SMARTNEST_ESP32_DEFAULT_OUTLET_IDS`) ONLY when
 *    `allowInitialDefaultFallback === true` and zero valid IDs exist anywhere above.
 */
export function resolveDynamicSmartnestOutletMap(
  sources: DynamicSmartnestOutletSources
): SmartnestOutletMap {
  const candidates = [
    sources.userInput,
    sources.persistedStorage,
    sources.runtimeState,
    sources.discoveredDeviceIds,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const cleaned = inspectSmartnestOutletMap(candidate).normalized;
    if (Object.values(cleaned).some((id) => id.length > 0)) {
      return cleaned;
    }
  }

  if (sources.allowInitialDefaultFallback) {
    return { ...SMARTNEST_ESP32_DEFAULT_OUTLET_IDS };
  }

  return { ...SMARTNEST_DEFAULT_OUTLET_IDS };
}

/**
 * Returns true if the candidate is a valid 24-character hex Smartnest Device ID
 * (e.g. `6aff5889e52f7e8a70f6984f`).
 */
export function isValidRegisteredSmartnestDeviceId(
  candidate?: string | null
): boolean {
  const clean = (candidate ?? '').trim();
  return /^[0-9a-f]{24}$/i.test(clean);
}

/**
 * Selects a registered 24-hex Smartnest Device ID from the strip's 4 outlet slots
 * (without modifying the 4 outlet slots) to use as a fallback MQTT `clientId`
 * when `smartnest.cz:1883` rejects a dynamic `electronova-...` clientId with `rc=5`.
 *
 * Scans backwards from slot 4 -> 3 -> 2 -> 1 so the strip's primary anchor
 * (`primaryDeviceId` in slot 1) is preserved whenever a secondary slot is available.
 */
export function resolveRegisteredSmartnestFallbackClientId(
  outletDeviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null,
  fallbackDeviceId?: string | null,
  excludeClientIds?: Iterable<string> | null
): string | null {
  const excluded = new Set<string>();
  if (excludeClientIds) {
    for (const raw of excludeClientIds) {
      const clean = (raw ?? '').trim().toLowerCase();
      if (clean) excluded.add(clean);
    }
  }

  const orderedSlots: (string | null | undefined)[] = outletDeviceIds
    ? Array.isArray(outletDeviceIds)
      ? [...outletDeviceIds]
      : smartnestOutletMapToArray(outletDeviceIds as Partial<SmartnestOutletMap>)
    : [];

  for (let i = orderedSlots.length - 1; i >= 0; i--) {
    const clean = (orderedSlots[i] ?? '').trim();
    if (
      clean &&
      isValidRegisteredSmartnestDeviceId(clean) &&
      !excluded.has(clean.toLowerCase())
    ) {
      return clean;
    }
  }

  const cleanFallback = (fallbackDeviceId ?? '').trim();
  if (
    cleanFallback &&
    isValidRegisteredSmartnestDeviceId(cleanFallback) &&
    !excluded.has(cleanFallback.toLowerCase())
  ) {
    return cleanFallback;
  }

  return null;
}

/**
 * Extracts a concise `host:port` string from an MQTT TCP/WSS endpoint URL
 * for diagnostic logs and developer error details (e.g. `smartnest.cz:1883`).
 */
export function formatMqttHostPort(endpointUrl?: string | null): string {
  const clean = (endpointUrl ?? '').trim();
  if (!clean) return '(none)';
  const match = clean.match(/^([a-z][a-z0-9+.-]*):\/\/([^/:?#]+)(?::(\d+))?/i);
  if (!match) return clean;
  const scheme = match[1].toLowerCase();
  const host = match[2];
  const explicitPort = match[3];
  if (explicitPort) {
    return `${host}:${explicitPort}`;
  }
  if (scheme === 'wss' || scheme === 'https') return `${host}:443`;
  if (scheme === 'ws' || scheme === 'http') return `${host}:80`;
  if (scheme === 'ssl' || scheme === 'mqtts' || scheme === 'tls') {
    return `${host}:8883`;
  }
  return `${host}:${SMARTNEST_DEFAULT_PORT}`;
}

/**
 * Persistent storage key & format constraints for the dynamically generated
 * per-installation MQTT `clientId` (`electronova-<10 lowercase alphanumeric chars>`,
 * 22 ASCII bytes total — zero spaces, <= 23-byte strict MQTT 3.1.1 limit).
 */
export const SMARTNEST_INSTALL_CLIENT_ID_STORAGE_KEY =
  'smartpower_mqtt_install_client_id_v1';
export const SMARTNEST_CLIENT_ID_PREFIX = 'electronova-';
export const MAX_MQTT_CLIENT_ID_LENGTH = 23;

const CLIENT_ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const GENERATED_CLIENT_ID_SUFFIX_LENGTH = 10;

let cachedInstallMqttClientId: string | null = null;
let installClientIdHydrationPromise: Promise<string> | null = null;

/**
 * Generates a fresh, collision-free MQTT `clientId` (`electronova-<10 chars>`, 22 chars)
 * using safe ASCII `[a-z0-9-]`, zero spaces, and strictly within the 23-byte MQTT limit.
 */
export function generateUniqueSmartnestClientId(): string {
  let suffix = '';
  const cryptoObj = (
    globalThis as unknown as {
      crypto?: { getRandomValues?: (buf: Uint8Array) => Uint8Array };
    }
  ).crypto;

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(GENERATED_CLIENT_ID_SUFFIX_LENGTH);
    cryptoObj.getRandomValues(bytes);
    for (let i = 0; i < GENERATED_CLIENT_ID_SUFFIX_LENGTH; i++) {
      suffix += CLIENT_ID_ALPHABET[bytes[i] % CLIENT_ID_ALPHABET.length];
    }
  } else {
    const timePart = Date.now().toString(36).toLowerCase().slice(-4);
    suffix = timePart;
    while (suffix.length < GENERATED_CLIENT_ID_SUFFIX_LENGTH) {
      const idx = Math.floor(Math.random() * CLIENT_ID_ALPHABET.length);
      suffix += CLIENT_ID_ALPHABET[idx];
    }
    suffix = suffix.slice(0, GENERATED_CLIENT_ID_SUFFIX_LENGTH);
  }

  return `${SMARTNEST_CLIENT_ID_PREFIX}${suffix}`;
}

/**
 * Extracts the ordered 4-slot tuple `[slot0, slot1, slot2, slot3]` from either an
 * array or partial `SmartnestOutletMap` without compacting empty slots.
 */
function extractRawSmartnestSlots(
  outletDeviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null
): [string, string, string, string] {
  if (!outletDeviceIds) {
    return ['', '', '', ''];
  }
  if (Array.isArray(outletDeviceIds)) {
    return [
      String(outletDeviceIds[0] ?? '').trim(),
      String(outletDeviceIds[1] ?? '').trim(),
      String(outletDeviceIds[2] ?? '').trim(),
      String(outletDeviceIds[3] ?? '').trim(),
    ];
  }
  return smartnestOutletMapToArray(
    outletDeviceIds as Partial<SmartnestOutletMap>
  );
}

/**
 * Resolves the dedicated 5th Smartnest Device ID (`SMARTNEST_APP_DEFAULT_CLIENT_ID`
 * = `"6b149bd9e52f7e8a70f698aa"`) reserved exclusively as the mobile app's MQTT
 * `clientId` on `smartnest.cz`, completely separate from all 4 ESP32 outlet
 * Device IDs (`deviceIds[0..3]`).
 * NEVER returns any of `deviceIds[0..3]`.
 */
export function getDedicatedAppSmartnestDeviceId(
  _outletDeviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null
): string {
  return SMARTNEST_APP_DEFAULT_CLIENT_ID;
}

/**
 * Validates an app-side MQTT `clientId`:
 * - Always requires safe ASCII `[A-Za-z0-9_-]` with no spaces and rejects internal
 *   ElectroNova hardware serials (`EN-ESP32-*`, `sp-strip-*`).
 * - STRICTLY FORBIDS ALL 4 ESP32 outlet Device IDs (`deviceIds[0..3]` — both
 *   configured and default) so the mobile app NEVER collides with or kicks any
 *   of the ESP32's MQTT sessions off `smartnest.cz`.
 * - ALWAYS PERMITS the dedicated 5th Smartnest app Device ID
 *   (`SMARTNEST_APP_DEFAULT_CLIENT_ID`).
 * - REJECTS arbitrary unregistered 24-hex Smartnest Device IDs.
 * - PERMITS dynamic app IDs (`<= 23` chars, e.g. `electronova-<10chars>`) for
 *   non-Smartnest MQTT brokers (EMQX / generic MQTT-WSS).
 */
export function isValidAppMqttClientId(
  candidate?: string | null,
  outletDeviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null
): boolean {
  const clean = (candidate ?? '').trim();
  if (!clean) {
    return false;
  }
  if (!/^[A-Za-z0-9_-]+$/.test(clean)) {
    return false;
  }
  if (isElectroNovaStripSerial(clean)) {
    return false;
  }

  const lower = clean.toLowerCase();

  // Strictly forbid ALL 4 default ESP32 outlet Device IDs (slots 1..4)
  for (const espId of Object.values(SMARTNEST_ESP32_DEFAULT_OUTLET_IDS)) {
    if (espId && espId.trim().toLowerCase() === lower) {
      return false;
    }
  }

  // Strictly forbid ALL 4 configured ESP32 outlet Device IDs (deviceIds[0..3])
  const slots = extractRawSmartnestSlots(outletDeviceIds);
  for (const rawSlot of slots) {
    const slotLower = rawSlot.trim().toLowerCase();
    if (slotLower && slotLower === lower) {
      return false;
    }
  }

  // Dedicated 5th Smartnest app Device ID (always permitted as long as not in slots 1..4)
  if (SMARTNEST_APP_DEFAULT_CLIENT_ID.toLowerCase() === lower) {
    return true;
  }

  // Reject any other 24-hex Smartnest Device ID (unregistered or unknown device)
  if (isValidRegisteredSmartnestDeviceId(clean)) {
    return false;
  }

  return clean.length <= MAX_MQTT_CLIENT_ID_LENGTH;
}

/**
 * Returns the cached per-installation MQTT `clientId` synchronously, generating one
 * in memory if not yet initialized so callers always receive a valid `electronova-...` ID.
 */
export function getOrCreateSmartnestMqttClientId(): string {
  if (
    cachedInstallMqttClientId &&
    isValidAppMqttClientId(cachedInstallMqttClientId) &&
    cachedInstallMqttClientId.startsWith(SMARTNEST_CLIENT_ID_PREFIX)
  ) {
    return cachedInstallMqttClientId;
  }
  cachedInstallMqttClientId = generateUniqueSmartnestClientId();
  return cachedInstallMqttClientId;
}

export interface SimpleAsyncStorageLike {
  getItem(key: string): string | PromiseLike<string | null> | null;
  setItem(key: string, value: string): unknown | PromiseLike<unknown>;
}

/**
 * Hydrates (or generates and persists once per app installation) the dynamic
 * `electronova-<installId>` MQTT `clientId` from persistent storage.
 */
export async function hydrateOrCreateSmartnestClientId(
  storage: SimpleAsyncStorageLike
): Promise<string> {
  if (installClientIdHydrationPromise) {
    return installClientIdHydrationPromise;
  }

  installClientIdHydrationPromise = (async () => {
    try {
      const stored = await storage.getItem(
        SMARTNEST_INSTALL_CLIENT_ID_STORAGE_KEY
      );
      const trimmed = (stored ?? '').trim();
      if (
        isValidAppMqttClientId(trimmed) &&
        trimmed.startsWith(SMARTNEST_CLIENT_ID_PREFIX)
      ) {
        cachedInstallMqttClientId = trimmed;
        return trimmed;
      }
    } catch {
      // Fall through to generate & persist
    }

    const generated =
      cachedInstallMqttClientId &&
      isValidAppMqttClientId(cachedInstallMqttClientId) &&
      cachedInstallMqttClientId.startsWith(SMARTNEST_CLIENT_ID_PREFIX)
        ? cachedInstallMqttClientId
        : generateUniqueSmartnestClientId();
    cachedInstallMqttClientId = generated;

    try {
      await storage.setItem(SMARTNEST_INSTALL_CLIENT_ID_STORAGE_KEY, generated);
    } catch {
      // Ignore storage write failure; in-memory session ID remains stable
    }
    return generated;
  })();

  try {
    return await installClientIdHydrationPromise;
  } finally {
    installClientIdHydrationPromise = null;
  }
}

/**
 * Test helper to reset (or seed) the in-memory cached MQTT `clientId`.
 */
export function resetSmartnestClientIdCacheForTests(
  seedClientId?: string | null
): void {
  cachedInstallMqttClientId = seedClientId?.trim() || null;
  installClientIdHydrationPromise = null;
}

/**
 * Returns true if the URL targets a raw TCP or TLS MQTT socket (`tcp://`, `mqtt://`, `ssl://`, `mqtts://`, `tls://`).
 */
export function isTcpMqttEndpoint(url?: string | null): boolean {
  const clean = (url ?? '').trim();
  if (!clean) return false;
  return /^(?:tcp|mqtt|ssl|mqtts|tls):\/\/.+/i.test(clean);
}

/**
 * Resolves a WebSocket (`wss://` / local `ws://`) fallback URL for a TCP MQTT endpoint
 * when running in environments without the native Android TCP socket module.
 */
export function resolveSmartnestWssFallbackEndpoint(endpointUrl: string): string {
  const clean = (endpointUrl ?? '').trim();
  if (!isTcpMqttEndpoint(clean)) {
    return clean || SMARTNEST_WSS_FALLBACK_ENDPOINT;
  }
  if (/smartnest\.cz/i.test(clean)) {
    return SMARTNEST_WSS_FALLBACK_ENDPOINT;
  }
  const match = clean.match(
    /^(?:tcp|mqtt|ssl|mqtts|tls):\/\/([^/:]+)(?::(\d+))?/i
  );
  if (!match) {
    return SMARTNEST_WSS_FALLBACK_ENDPOINT;
  }
  const host = match[1];
  const isLocalHost =
    /^(?:localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/i.test(
      host
    );
  return isLocalHost ? `ws://${host}:8088` : `wss://${host}/mqtt`;
}

export const SMARTNEST_DEFAULT_OUTLET_IDS: SmartnestOutletMap = {
  '1': '',
  '2': '',
  '3': '',
  '4': '',
};

/**
 * Returns true if the identifier is an internal ElectroNova hardware strip serial
 * (`EN-ESP32-*` or `sp-strip-*`) rather than a Smartnest virtual Device ID.
 * Smartnest's MQTT broker (`smartnest.cz:1883`) validates `clientId` against
 * devices owned by the user and rejects internal hardware serials with `rc=5`.
 */
export function isElectroNovaStripSerial(id?: string | null): boolean {
  const clean = (id ?? '').trim();
  if (!clean) return false;
  return /^(?:EN-ESP32-|sp-strip-)/i.test(clean);
}

/**
 * Converts a 4-channel Smartnest outlet map into an ordered 4-element tuple `[slot1, slot2, slot3, slot4]`.
 */
export function smartnestOutletMapToArray(
  map?: Partial<SmartnestOutletMap> | null
): [string, string, string, string] {
  const norm = normalizeSmartnestOutletMap(map ?? undefined);
  return [norm['1'], norm['2'], norm['3'], norm['4']];
}

/**
 * Returns the first non-empty, trimmed Smartnest Device ID across all 4 slots
 * (ignoring internal ElectroNova strip serials `EN-ESP32-*` / `sp-strip-*`),
 * or `null` only when all 4 slots are empty.
 */
export function getPrimarySmartnestDeviceId(
  deviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null
): string | null {
  if (!deviceIds) return null;
  const list: readonly (string | null | undefined)[] = Array.isArray(deviceIds)
    ? deviceIds
    : smartnestOutletMapToArray(deviceIds as Partial<SmartnestOutletMap>);

  for (const raw of list) {
    const clean = (raw ?? '').trim();
    if (clean && !isElectroNovaStripSerial(clean)) {
      return clean;
    }
  }
  return null;
}

export type SmartnestOnlineDevicesInput =
  | Iterable<string>
  | ReadonlySet<string>
  | readonly (string | null | undefined)[]
  | Record<string, boolean | null | undefined>
  | null
  | undefined;

/**
 * Resolves the dedicated 5th registered Smartnest Device ID
 * (`SMARTNEST_APP_DEFAULT_CLIENT_ID` = `"6b149bd9e52f7e8a70f698aa"`) used by the
 * mobile app on Smartnest MQTT `CONNECT`:
 * - Completely separate from ALL 4 ESP32 outlet Device IDs (`deviceIds[0..3]`),
 *   so there is zero MQTT session collision on `smartnest.cz`.
 * - Returns `null` only when an explicit `deviceIds` argument is passed with
 *   zero valid Smartnest outlet Device IDs configured.
 */
export function getAppSmartnestClientId(
  deviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null,
  _onlineDeviceIds?: SmartnestOnlineDevicesInput
): string | null {
  if (deviceIds !== undefined) {
    if (!deviceIds) return null;
    const primary = getPrimarySmartnestDeviceId(deviceIds);
    if (!primary) return null;
  }
  return SMARTNEST_APP_DEFAULT_CLIENT_ID;
}

/**
 * Returns true if at least one slot in the 4-channel Smartnest outlet map has a
 * non-empty, valid Smartnest Device ID.
 */
export function hasConfiguredSmartnestOutlets(
  map?: Partial<SmartnestOutletMap> | null
): boolean {
  const norm = normalizeSmartnestOutletMap(map ?? undefined);
  return Object.values(norm).some((id) => id.length > 0);
}

/**
 * Returns the user's normalized 4-slot Smartnest outlet map if at least one slot is
 * configured (or `preserveExplicitEmpty` is true), falling back to the 4 default ESP32
 * outlet Device IDs (`6aff5889e52f7e8a70f6984f`..`6aff58f3e52f7e8a70f69852`).
 */
export function resolveSmartnestOutletMapWithDefaults(
  map?: Partial<SmartnestOutletMap> | null,
  options?: { preserveExplicitEmpty?: boolean }
): SmartnestOutletMap {
  const normalized = normalizeSmartnestOutletMap(map ?? undefined);
  if (
    hasConfiguredSmartnestOutlets(normalized) ||
    options?.preserveExplicitEmpty
  ) {
    return normalized;
  }
  return { ...SMARTNEST_ESP32_DEFAULT_OUTLET_IDS };
}

/**
 * Resolves Smartnest broker credentials (`username` & `passwordOrToken` API key),
 * preserving valid user-configured credentials and falling back to the default
 * Smartnest account (`nour` / `d2fb7367541eff4e6c9366bf37e7a95b`) unless disabled.
 */
export function resolveSmartnestCredentialsWithDefaults(
  credentials?: {
    username?: string;
    passwordOrToken?: string;
    clientId?: string;
  } | null,
  options?: { allowFallbackDefaults?: boolean }
): { username?: string; passwordOrToken?: string; clientId?: string } {
  const cleanUser = credentials?.username?.trim() || undefined;
  const cleanKey = credentials?.passwordOrToken?.trim() || undefined;
  const cleanClientId =
    credentials?.clientId && isValidAppMqttClientId(credentials.clientId)
      ? credentials.clientId.trim()
      : undefined;

  if (cleanUser && cleanKey) {
    return {
      username: cleanUser,
      passwordOrToken: cleanKey,
      clientId: cleanClientId,
    };
  }

  // If the user explicitly typed a different custom username without an API key, do not silently mix keys
  if (
    cleanUser &&
    cleanUser.toLowerCase() !== SMARTNEST_DEFAULT_USERNAME.toLowerCase()
  ) {
    return {
      username: cleanUser,
      passwordOrToken: cleanKey,
      clientId: cleanClientId,
    };
  }

  if (options?.allowFallbackDefaults === false) {
    return {
      username: cleanUser,
      passwordOrToken: cleanKey,
      clientId: cleanClientId,
    };
  }

  return {
    username: cleanUser || SMARTNEST_DEFAULT_USERNAME,
    passwordOrToken: cleanKey || SMARTNEST_DEFAULT_API_KEY,
    clientId: cleanClientId,
  };
}

/**
 * Normalizes a partial Smartnest outlet map into a complete 4-channel map ('1'..'4'),
 * stripping internal ElectroNova strip serials (`EN-ESP32-*`, `sp-strip-*`),
 * explicitly retired IDs, malformed values, and shifted duplicates.
 */
export function normalizeSmartnestOutletMap(
  map?: Partial<SmartnestOutletMap>
): SmartnestOutletMap {
  return inspectSmartnestOutletMap(map).normalized;
}
