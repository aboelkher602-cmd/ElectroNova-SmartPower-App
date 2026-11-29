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
 * Resolves the exact, unmodified Smartnest Device ID used by the mobile app as its
 * MQTT `clientId` on `CONNECT`:
 * - When 2 or more valid Device IDs exist:
 *   1. Prefers a valid Device ID reported as online AND distinct from `primaryDeviceId`
 *      (scanning from the last slot backwards so ESP32 keeps `primaryDeviceId`).
 *   2. If `onlineDeviceIds` is a status map (`{ [id]: boolean }`), prefers a secondary slot
 *      not explicitly marked offline (`status !== false`).
 *   3. If an explicit online set/list/map was passed and all secondary slots are offline
 *      while `primaryDeviceId` is online, falls back to `primaryDeviceId`; otherwise falls
 *      back to the last non-empty trimmed Device ID.
 * - Falls back to `primaryDeviceId` when only 1 valid Device ID exists.
 * - Never appends `-app`, `-mobile`, or random suffixes to `clientId`.
 */
export function getAppSmartnestClientId(
  deviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>
    | null,
  onlineDeviceIds?: SmartnestOnlineDevicesInput
): string | null {
  if (!deviceIds) return null;
  const list: readonly (string | null | undefined)[] = Array.isArray(deviceIds)
    ? deviceIds
    : smartnestOutletMapToArray(deviceIds as Partial<SmartnestOutletMap>);

  const validIds: string[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    const clean = (raw ?? '').trim();
    if (clean && !isElectroNovaStripSerial(clean) && !seen.has(clean)) {
      seen.add(clean);
      validIds.push(clean);
    }
  }

  if (validIds.length === 0) return null;
  const primaryId = validIds[0];
  if (validIds.length === 1) return primaryId;

  const secondaryIds = validIds.slice(1);
  if (onlineDeviceIds) {
    const onlineSet = new Set<string>();
    const offlineSet = new Set<string>();
    let isExplicitList = false;

    if (
      Array.isArray(onlineDeviceIds) ||
      onlineDeviceIds instanceof Set ||
      typeof (onlineDeviceIds as Iterable<unknown>)[Symbol.iterator] ===
        'function'
    ) {
      isExplicitList = true;
      for (const raw of onlineDeviceIds as Iterable<string | null | undefined>) {
        const clean = (raw ?? '').trim();
        if (clean && !isElectroNovaStripSerial(clean)) {
          onlineSet.add(clean);
        }
      }
    } else if (typeof onlineDeviceIds === 'object') {
      for (const [rawKey, status] of Object.entries(onlineDeviceIds)) {
        const clean = rawKey.trim();
        if (!clean || isElectroNovaStripSerial(clean)) continue;
        if (status === true) {
          onlineSet.add(clean);
        } else if (status === false) {
          offlineSet.add(clean);
        }
      }
    }

    // 1. Prefer an online Device ID distinct from primaryId (last slot -> first)
    for (let i = secondaryIds.length - 1; i >= 0; i--) {
      if (onlineSet.has(secondaryIds[i])) {
        return secondaryIds[i];
      }
    }

    // 2. For partial status maps, prefer a secondary ID not explicitly marked offline
    if (!isExplicitList && offlineSet.size > 0) {
      for (let i = secondaryIds.length - 1; i >= 0; i--) {
        if (!offlineSet.has(secondaryIds[i])) {
          return secondaryIds[i];
        }
      }
    }

    // 3. If all secondary IDs are known offline (explicit online list or all in offlineSet) and primaryId is online
    const allSecondariesKnownOffline = isExplicitList
      ? onlineSet.size > 0
      : secondaryIds.every((id) => offlineSet.has(id));
    if (allSecondariesKnownOffline && onlineSet.has(primaryId)) {
      return primaryId;
    }
  }

  return secondaryIds[secondaryIds.length - 1];
}

/**
 * Normalizes a partial Smartnest outlet map into a complete 4-channel map ('1'..'4'),
 * stripping internal ElectroNova strip serials (`EN-ESP32-*`, `sp-strip-*`) so they
 * are never sent to `smartnest.cz` as Smartnest virtual Device IDs.
 */
export function normalizeSmartnestOutletMap(
  map?: Partial<SmartnestOutletMap>
): SmartnestOutletMap {
  const sanitize = (raw?: string): string => {
    const trimmed = (raw ?? '').trim();
    return isElectroNovaStripSerial(trimmed) ? '' : trimmed;
  };
  return {
    '1': sanitize(map?.['1']),
    '2': sanitize(map?.['2']),
    '3': sanitize(map?.['3']),
    '4': sanitize(map?.['4']),
  };
}
