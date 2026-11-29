import {
  isElectroNovaStripSerial,
  normalizeSmartnestOutletMap,
} from '../constants/smartnest';
import { translate } from '../i18n';
import type { SmartnestOutletMap } from '../types';
import { credentialStorage } from './credentialStorage';

export const ESP32_SOFTAP_BASE_URL = 'http://192.168.4.1';
export const ESP32_DISCOVERY_TIMEOUT_MS = 4000;
export const ESP32_SCAN_TIMEOUT_MS = 6000;

export interface Esp32SmartnestProvisionBundle {
  username: string;
  apiKey: string;
  deviceIds: [string, string, string, string];
}

export interface Esp32ProvisionRequestBody {
  ssid: string;
  password: string;
  smartnest?: Esp32SmartnestProvisionBundle;
}

export interface Esp32SoftApDeviceInfo {
  deviceId: string;
  mac: string;
  firmwareVersion: string;
  isClaimed: boolean;
  isSimulated?: boolean;
}

export interface Esp32DiscoveryValidationResult {
  allowed: boolean;
  blockedByClaimGuard: boolean;
  blockedReason?: 'ALREADY_CLAIMED_ON_HARDWARE' | 'INVALID_INFO';
  warningMessage?: string;
  info?: Esp32SoftApDeviceInfo;
}

export interface Esp32DiscoveryOutcome {
  ok: boolean;
  blockedByClaimGuard: boolean;
  info?: Esp32SoftApDeviceInfo;
  errorMessage?: string;
}

export interface Esp32ScannedWifiNetwork {
  ssid: string;
  rssi: number;
  secure: boolean;
}

export interface Esp32WifiScanOutcome {
  ok: boolean;
  networks: Esp32ScannedWifiNetwork[];
  errorMessage?: string;
}

export type Esp32ProvisionErrorCode =
  | 'SSID_REQUIRED'
  | 'WIFI_AUTH_FAILED'
  | 'PROVISION_FAILED';

export interface Esp32ProvisionOutcome {
  ok: boolean;
  errorCode?: Esp32ProvisionErrorCode;
  errorMessage?: string;
}

/**
 * Validates the `/info` JSON payload returned by the ESP32 SoftAP (`192.168.4.1/info`)
 * and enforces the hardware-level duplicate claim guard (`isClaimed === true`).
 */
export function validateEsp32DiscoveryInfo(
  raw: unknown
): Esp32DiscoveryValidationResult {
  if (!raw || typeof raw !== 'object') {
    return {
      allowed: false,
      blockedByClaimGuard: false,
      blockedReason: 'INVALID_INFO',
      warningMessage: translate('settings:pairing.errors.invalidDeviceId'),
    };
  }

  const rec = raw as Record<string, unknown>;
  const deviceId = String(rec.deviceId ?? rec.device_id ?? '').trim();
  if (!deviceId) {
    return {
      allowed: false,
      blockedByClaimGuard: false,
      blockedReason: 'INVALID_INFO',
      warningMessage: translate('settings:pairing.errors.invalidDeviceId'),
    };
  }

  const mac =
    String(rec.mac ?? 'A0:B7:65:4E:8A:4F')
      .trim()
      .toUpperCase() || 'A0:B7:65:4E:8A:4F';
  const firmwareVersion =
    String(rec.firmwareVersion ?? rec.firmware_version ?? 'v2.4.0-esp32').trim() ||
    'v2.4.0-esp32';
  const isClaimed = Boolean(rec.isClaimed ?? rec.is_claimed ?? false);
  const isSimulated = Boolean(rec.isSimulated);

  const info: Esp32SoftApDeviceInfo = {
    deviceId,
    mac,
    firmwareVersion,
    isClaimed,
    isSimulated,
  };

  if (isClaimed) {
    return {
      allowed: false,
      blockedByClaimGuard: true,
      blockedReason: 'ALREADY_CLAIMED_ON_HARDWARE',
      warningMessage: translate(
        'settings:pairing.step2.alreadyClaimedHardwareWarning'
      ),
      info,
    };
  }

  return {
    allowed: true,
    blockedByClaimGuard: false,
    info,
  };
}

/**
 * Generates a realistic simulated ESP32 SoftAP discovery response so the entire
 * 4-step pairing wizard can be verified end-to-end without physical hardware.
 */
export function createSimulatedEsp32Info(options?: {
  deviceId?: string;
  mac?: string;
  firmwareVersion?: string;
  isClaimed?: boolean;
}): Esp32DiscoveryValidationResult {
  const payload: Esp32SoftApDeviceInfo = {
    deviceId: options?.deviceId?.trim() || 'EN-ESP32-S4-8A4F',
    mac: options?.mac?.trim() || 'A0:B7:65:4E:8A:4F',
    firmwareVersion: options?.firmwareVersion?.trim() || 'v2.4.0-esp32',
    isClaimed: Boolean(options?.isClaimed),
    isSimulated: true,
  };
  return validateEsp32DiscoveryInfo(payload);
}

/**
 * Deduplicates scanned 2.4GHz Wi-Fi networks by SSID (keeping the strongest RSSI)
 * and sorts them descending by signal strength (`rssi`).
 */
export function normalizeAndSortWifiNetworks(
  raw: unknown
): Esp32ScannedWifiNetwork[] {
  const list = Array.isArray(raw)
    ? raw
    : raw &&
        typeof raw === 'object' &&
        Array.isArray((raw as { networks?: unknown }).networks)
      ? (raw as { networks: unknown[] }).networks
      : [];

  const bySsid = new Map<string, Esp32ScannedWifiNetwork>();

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const ssid = String(rec.ssid ?? '').trim();
    if (!ssid) continue;

    const rawRssi =
      typeof rec.rssi === 'number' ? rec.rssi : Number(rec.rssi ?? -75);
    const rssi = Number.isFinite(rawRssi) ? rawRssi : -75;
    const secure =
      rec.secure !== undefined
        ? Boolean(rec.secure)
        : rec.encrypted !== undefined
          ? Boolean(rec.encrypted)
          : true;

    const existing = bySsid.get(ssid);
    if (!existing || rssi > existing.rssi) {
      bySsid.set(ssid, {
        ssid,
        rssi,
        secure: existing ? existing.secure || secure : secure,
      });
    }
  }

  return Array.from(bySsid.values()).sort((a, b) => b.rssi - a.rssi);
}

/**
 * Returns 3 realistic mock 2.4GHz Wi-Fi networks for the simulated ESP32 flow.
 */
export function getSimulatedWifiNetworks(): Esp32ScannedWifiNetwork[] {
  return [
    { ssid: 'Home_WiFi_2.4G', rssi: -46, secure: true },
    { ssid: 'ElectroNova_Studio_2.4G', rssi: -61, secure: true },
    { ssid: 'Guest_Network', rssi: -78, secure: false },
  ];
}

/**
 * Calls `GET http://192.168.4.1/scan` with a 6-second `AbortController` timeout,
 * deduplicates by SSID (keeping the strongest RSSI), and sorts descending by RSSI.
 */
export async function scanEsp32WifiNetworks(options?: {
  isSimulated?: boolean;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<Esp32WifiScanOutcome> {
  if (options?.isSimulated) {
    await new Promise((r) => setTimeout(r, 120));
    return {
      ok: true,
      networks: getSimulatedWifiNetworks(),
    };
  }

  const baseUrl = (options?.baseUrl ?? ESP32_SOFTAP_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const timeoutMs = options?.timeoutMs ?? ESP32_SCAN_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/scan`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        networks: [],
        errorMessage: translate('settings:pairing.errors.scanFailed'),
      };
    }

    const body = (await response.json()) as unknown;
    const networks = normalizeAndSortWifiNetworks(body);

    return {
      ok: true,
      networks,
    };
  } catch {
    return {
      ok: false,
      networks: [],
      errorMessage: translate('settings:pairing.errors.scanFailed'),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries `GET http://192.168.4.1/info` with a 4-second `AbortController` timeout
 * and enforces the hardware duplicate-claim guard (`isClaimed === true`).
 */
export async function discoverEsp32SoftAp(options?: {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<Esp32DiscoveryOutcome> {
  const baseUrl = (options?.baseUrl ?? ESP32_SOFTAP_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const timeoutMs = options?.timeoutMs ?? ESP32_DISCOVERY_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/info`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        blockedByClaimGuard: false,
        errorMessage: translate('settings:pairing.errors.softApUnreachable'),
      };
    }

    const body = (await response.json()) as unknown;
    const validation = validateEsp32DiscoveryInfo(body);

    if (!validation.allowed) {
      return {
        ok: false,
        blockedByClaimGuard: validation.blockedByClaimGuard,
        info: validation.info,
        errorMessage:
          validation.warningMessage ??
          translate('settings:pairing.errors.invalidDeviceId'),
      };
    }

    return {
      ok: true,
      blockedByClaimGuard: false,
      info: validation.info,
    };
  } catch {
    return {
      ok: false,
      blockedByClaimGuard: false,
      errorMessage: translate('settings:pairing.errors.softApUnreachable'),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Normalizes either a 4-channel `SmartnestOutletMap` or string array into a
 * fixed 4-element tuple `[ch1, ch2, ch3, ch4]` for ESP32 firmware consumption.
 */
export function normalizeSmartnestDeviceIdsTuple(
  rawIds?: string[] | Partial<SmartnestOutletMap> | null,
  fallbackDeviceId?: string
): [string, string, string, string] {
  const cleanItem = (val?: string): string => {
    const trimmed = String(val ?? '').trim();
    return isElectroNovaStripSerial(trimmed) ? '' : trimmed;
  };

  let tuple: [string, string, string, string];
  if (Array.isArray(rawIds)) {
    tuple = [
      cleanItem(rawIds[0]),
      cleanItem(rawIds[1]),
      cleanItem(rawIds[2]),
      cleanItem(rawIds[3]),
    ];
  } else {
    const map = normalizeSmartnestOutletMap(rawIds ?? undefined);
    tuple = [map['1'], map['2'], map['3'], map['4']];
  }

  const hasAny = tuple.some((id) => id.length > 0);
  const cleanFallback = cleanItem(fallbackDeviceId);
  if (!hasAny && cleanFallback) {
    tuple[0] = cleanFallback;
  }
  return tuple;
}

/**
 * Reads locally stored Smartnest credentials from SecureStore (`credentialStorage`)
 * and builds the optional Smartnest provisioning bundle for `POST /provision`.
 * Returns `null` when Smartnest is not yet linked on this device.
 *
 * Security invariant: `apiKey` is transmitted strictly over the local ESP32 SoftAP
 * (`192.168.4.1/provision`) and is NEVER synced to Supabase (`settings_snapshot` or `devices`).
 */
export async function resolveStoredSmartnestProvisionBundle(
  fallbackDeviceId?: string
): Promise<Esp32SmartnestProvisionBundle | null> {
  const creds = await credentialStorage.getCredentials();
  const username = (creds.username ?? '').trim();
  const apiKey = (creds.passwordOrToken ?? '').trim();

  if (!username || !apiKey) {
    return null;
  }

  const cfg = await credentialStorage.getConnectionConfig();
  const deviceIds = normalizeSmartnestDeviceIdsTuple(
    cfg.smartnestOutletDeviceIds,
    fallbackDeviceId || cfg.deviceId
  );

  return {
    username,
    apiKey,
    deviceIds,
  };
}

/**
 * Builds the exact JSON request body sent to `POST http://192.168.4.1/provision`.
 * Keeps backward compatibility (`{ ssid, password }`) when Smartnest is not linked.
 */
export function buildEsp32ProvisionPayload(params: {
  ssid: string;
  password: string;
  smartnest?: {
    username?: string;
    apiKey?: string;
    deviceIds?: string[] | Partial<SmartnestOutletMap>;
  } | null;
  fallbackDeviceId?: string;
}): Esp32ProvisionRequestBody {
  const body: Esp32ProvisionRequestBody = {
    ssid: params.ssid.trim(),
    password: params.password ?? '',
  };

  if (params.smartnest) {
    const snUser = (params.smartnest.username ?? '').trim();
    const snKey = (params.smartnest.apiKey ?? '').trim();
    if (snUser && snKey) {
      body.smartnest = {
        username: snUser,
        apiKey: snKey,
        deviceIds: normalizeSmartnestDeviceIdsTuple(
          params.smartnest.deviceIds,
          params.fallbackDeviceId
        ),
      };
    }
  }

  return body;
}

/**
 * Sends `POST http://192.168.4.1/provision` with `{ ssid, password, smartnest? }`
 * to configure the ESP32's home 2.4GHz Wi-Fi and (when linked) Smartnest MQTT credentials.
 * Detects HTTP `400` or `{ error: "wifi_auth_failed" }` and returns `WIFI_AUTH_FAILED`.
 */
export async function provisionEsp32Wifi(params: {
  ssid: string;
  password: string;
  smartnest?: {
    username?: string;
    apiKey?: string;
    deviceIds?: string[] | Partial<SmartnestOutletMap>;
  } | null;
  includeStoredSmartnest?: boolean;
  fallbackDeviceId?: string;
  isSimulated?: boolean;
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<Esp32ProvisionOutcome> {
  const ssid = (params.ssid ?? '').trim();
  if (!ssid) {
    return {
      ok: false,
      errorCode: 'SSID_REQUIRED',
      errorMessage: translate('settings:pairing.errors.ssidRequired'),
    };
  }

  const resolvedSmartnest =
    params.smartnest !== undefined
      ? params.smartnest
      : params.includeStoredSmartnest === false
        ? null
        : await resolveStoredSmartnestProvisionBundle(params.fallbackDeviceId);

  const requestPayload = buildEsp32ProvisionPayload({
    ssid,
    password: params.password ?? '',
    smartnest: resolvedSmartnest,
    fallbackDeviceId: params.fallbackDeviceId,
  });

  if (params.isSimulated) {
    await new Promise((r) => setTimeout(r, 120));
    return { ok: true };
  }

  const baseUrl = (params.baseUrl ?? ESP32_SOFTAP_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const timeoutMs = params.timeoutMs ?? ESP32_DISCOVERY_TIMEOUT_MS;
  const fetchFn = params.fetchImpl ?? globalThis.fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchFn(`${baseUrl}/provision`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(requestPayload),
      signal: controller.signal,
    });

    let parsedBody: Record<string, unknown> | null = null;
    try {
      parsedBody = (await response.json()) as Record<string, unknown>;
    } catch {
      parsedBody = null;
    }

    const isWifiAuthFailed =
      response.status === 400 ||
      String(parsedBody?.error ?? '')
        .trim()
        .toLowerCase() === 'wifi_auth_failed';

    if (isWifiAuthFailed) {
      return {
        ok: false,
        errorCode: 'WIFI_AUTH_FAILED',
        errorMessage: translate('settings:pairing.errors.wifiAuthFailed'),
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        errorCode: 'PROVISION_FAILED',
        errorMessage: translate('settings:pairing.errors.provisionFailed'),
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      errorCode: 'PROVISION_FAILED',
      errorMessage: translate('settings:pairing.errors.provisionFailed'),
    };
  } finally {
    clearTimeout(timer);
  }
}

export const provisionEsp32SoftAp = provisionEsp32Wifi;
