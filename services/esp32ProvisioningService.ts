import {
  inspectSmartnestOutletMap,
  resolveDynamicSmartnestOutletMap,
  resolveSmartnestCredentialsWithDefaults,
  sanitizeSmartnestOutletDeviceId,
  smartnestOutletMapToArray,
} from '../constants/smartnest';
import { translate } from '../i18n';
import type { SmartnestOutletMap } from '../types';
import { credentialStorage } from './credentialStorage';
import { getNativeMqttTcpModule } from './nativeMqttTcpTransport';

export const ESP32_SOFTAP_BASE_URL = 'http://192.168.4.1';
export const ESP32_DISCOVERY_TIMEOUT_MS = 4000;
export const ESP32_SCAN_TIMEOUT_MS = 6000;
export const ESP32_PROVISION_TIMEOUT_MS = 12000;
export const ESP32_POST_DROP_INFO_PROBE_MS = 1200;
export const ESP32_CHANNEL_SWITCH_RECOVERY_DELAY_MS = 2500;

/**
 * Binds the current Android process network socket traffic explicitly to the active
 * `ElectroNova-*` Wi-Fi SoftAP `Network` via `ConnectivityManager.bindProcessToNetwork(...)`
 * so `http://192.168.4.1` requests succeed even when Mobile Data (4G/5G) is enabled.
 */
export async function bindToSoftApWifi(): Promise<boolean> {
  try {
    const nativeMod = getNativeMqttTcpModule();
    if (nativeMod && typeof nativeMod.bindToSoftApWifi === 'function') {
      const res = await nativeMod.bindToSoftApWifi();
      return typeof res === 'boolean' ? res : Boolean(res?.ok);
    }
  } catch {
    // Ignore when native module is unavailable (iOS / Web / tests)
  }
  return false;
}

/**
 * Releases any process-level Wi-Fi network binding (`bindProcessToNetwork(null)`)
 * so normal Mobile Data / Home Wi-Fi and cloud MQTT traffic resume immediately.
 */
export async function unbindNetwork(): Promise<void> {
  try {
    const nativeMod = getNativeMqttTcpModule();
    if (nativeMod && typeof nativeMod.unbindNetwork === 'function') {
      await nativeMod.unbindNetwork();
      return;
    }
    if (
      nativeMod &&
      typeof nativeMod.unbindProcessFromSoftAp === 'function'
    ) {
      await nativeMod.unbindProcessFromSoftAp();
    }
  } catch {
    // Ignore when native module is unavailable
  }
}

async function withBoundSoftApWifi<T>(task: () => Promise<T>): Promise<T> {
  await bindToSoftApWifi();
  try {
    return await task();
  } finally {
    await unbindNetwork();
  }
}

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
  smartnestDeviceIds?: [string, string, string, string];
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
  /**
   * True when `192.168.4.1/info` failed while the phone still appears to be routing
   * traffic through mobile data / internet rather than the offline `ElectroNova-XXXX` SoftAP.
   */
  possibleMobileDataRouting?: boolean;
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
  | 'SOFTAP_UNREACHABLE'
  | 'PROVISION_FAILED';

export interface Esp32ProvisionOutcome {
  ok: boolean;
  /**
   * True when `POST http://192.168.4.1/provision` was sent and the SoftAP socket
   * dropped or timed out because `handlePostProvision` switched Wi-Fi channels or
   * scheduled `shouldReboot = true` (confirmed by `192.168.4.1/info` no longer
   * responding on SoftAP). Callers should proceed to home Wi-Fi + Smartnest MQTT
   * verification rather than failing immediately with `PROVISION_FAILED`.
   */
  connectionDroppedDuringTransition?: boolean;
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
    String(
      rec.firmwareVersion ?? rec.firmware_version ?? 'v3.3.3-esp32-4mqtt'
    ).trim() || 'v3.3.3-esp32-4mqtt';
  const isClaimed = Boolean(rec.isClaimed ?? rec.is_claimed ?? false);
  const isSimulated = Boolean(rec.isSimulated);

  const rawDeviceIdsCandidate =
    rec.deviceIds ??
    rec.device_ids ??
    rec.smartnestDeviceIds ??
    rec.smartnest_device_ids ??
    (rec.smartnest && typeof rec.smartnest === 'object'
      ? (rec.smartnest as Record<string, unknown>).deviceIds
      : undefined);

  let smartnestDeviceIds: [string, string, string, string] | undefined;
  if (
    Array.isArray(rawDeviceIdsCandidate) ||
    (rawDeviceIdsCandidate && typeof rawDeviceIdsCandidate === 'object')
  ) {
    const parsedTuple = normalizeSmartnestDeviceIdsTuple(
      rawDeviceIdsCandidate as string[] | Partial<SmartnestOutletMap>
    );
    if (parsedTuple.some((id) => id.length > 0)) {
      smartnestDeviceIds = parsedTuple;
    }
  }

  const info: Esp32SoftApDeviceInfo = {
    deviceId,
    mac,
    firmwareVersion,
    isClaimed,
    isSimulated,
    ...(smartnestDeviceIds ? { smartnestDeviceIds } : {}),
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
    firmwareVersion: options?.firmwareVersion?.trim() || 'v3.3.3-esp32-4mqtt',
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
    if (!ssid || /^ElectroNova-/i.test(ssid)) continue;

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

  return withBoundSoftApWifi(async () => {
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
  });
}

/**
 * Queries `GET http://192.168.4.1/info` with a 4-second `AbortController` timeout,
 * enforces the hardware duplicate-claim guard (`isClaimed === true`), and detects
 * when mobile data routing is likely preventing traffic from reaching SoftAP.
 */
export async function discoverEsp32SoftAp(options?: {
  baseUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** Optional phone network inspector to detect cellular/internet routing bypassing SoftAP */
  inspectPhoneNetwork?: () => Promise<{
    isConnected: boolean;
    isInternetReachable: boolean;
    type?: string;
  }>;
}): Promise<Esp32DiscoveryOutcome> {
  const baseUrl = (options?.baseUrl ?? ESP32_SOFTAP_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const timeoutMs = options?.timeoutMs ?? ESP32_DISCOVERY_TIMEOUT_MS;
  const fetchFn = options?.fetchImpl ?? globalThis.fetch;

  const buildUnreachableOutcome = async (): Promise<Esp32DiscoveryOutcome> => {
    await unbindNetwork();
    let possibleMobileDataRouting = false;
    if (options?.inspectPhoneNetwork) {
      try {
        const net = await options.inspectPhoneNetwork();
        if (
          net.type === 'cellular' ||
          (net.isConnected && net.isInternetReachable)
        ) {
          possibleMobileDataRouting = true;
        }
      } catch {
        // Ignore network inspection error
      }
    }
    return {
      ok: false,
      blockedByClaimGuard: false,
      possibleMobileDataRouting,
      errorMessage: translate(
        possibleMobileDataRouting
          ? 'settings:pairing.errors.softApMobileDataHint'
          : 'settings:pairing.errors.softApUnreachable'
      ),
    };
  };

  return withBoundSoftApWifi(async () => {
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
        return await buildUnreachableOutcome();
      }

      let body: unknown;
      try {
        body = (await response.json()) as unknown;
      } catch {
        return await buildUnreachableOutcome();
      }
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
      return await buildUnreachableOutcome();
    } finally {
      clearTimeout(timer);
    }
  });
}

/**
 * Normalizes either a 4-channel `SmartnestOutletMap` or string array into a
 * fixed 4-element tuple `[ch1, ch2, ch3, ch4]` for ESP32 firmware consumption.
 */
export function normalizeSmartnestDeviceIdsTuple(
  rawIds?: string[] | Partial<SmartnestOutletMap> | null,
  fallbackDeviceId?: string
): [string, string, string, string] {
  const map = inspectSmartnestOutletMap(rawIds ?? undefined).normalized;
  const tuple: [string, string, string, string] = [
    map['1'],
    map['2'],
    map['3'],
    map['4'],
  ];

  const hasAny = tuple.some((id) => id.length > 0);
  const cleanFallback = sanitizeSmartnestOutletDeviceId(fallbackDeviceId);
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
 * Resolves the effective Smartnest provisioning bundle for the 4-step ESP32 pairing
 * wizard: prefers valid user-saved Smartnest credentials & outlet Device IDs in
 * `credentialStorage`, falling back to the default Smartnest strip profile
 * (`nour`, `d2fb7367541eff4e6c9366bf37e7a95b`, and the 4 ESP32 outlet Device IDs
 * `6aff5889e52f7e8a70f6984f`..`6aff58f3e52f7e8a70f69852`) unless credentials were
 * explicitly cleared.
 */
export async function resolveEffectiveSmartnestProvisionBundle(
  fallbackDeviceId?: string,
  discoveredDeviceIds?: [string, string, string, string],
  runtimeOutletDeviceIds?: Partial<SmartnestOutletMap> | null
): Promise<Esp32SmartnestProvisionBundle | null> {
  const storedBundle =
    await resolveStoredSmartnestProvisionBundle(fallbackDeviceId);

  if (storedBundle) {
    const resolvedMap = resolveDynamicSmartnestOutletMap({
      persistedStorage: storedBundle.deviceIds,
      runtimeState: runtimeOutletDeviceIds,
      discoveredDeviceIds,
      allowInitialDefaultFallback:
        !credentialStorage.wasCredentialsExplicitlyCleared(),
    });
    return {
      username: storedBundle.username,
      apiKey: storedBundle.apiKey,
      deviceIds: smartnestOutletMapToArray(resolvedMap),
    };
  }

  if (credentialStorage.wasCredentialsExplicitlyCleared()) {
    return null;
  }

  const storedConfig = await credentialStorage.getConnectionConfig();
  const resolvedCreds = resolveSmartnestCredentialsWithDefaults(undefined, {
    allowFallbackDefaults: true,
  });
  if (!resolvedCreds.username || !resolvedCreds.passwordOrToken) {
    return null;
  }

  const resolvedMap = resolveDynamicSmartnestOutletMap({
    persistedStorage: storedConfig.smartnestOutletDeviceIds,
    runtimeState: runtimeOutletDeviceIds,
    discoveredDeviceIds,
    allowInitialDefaultFallback: true,
  });

  return {
    username: resolvedCreds.username,
    apiKey: resolvedCreds.passwordOrToken,
    deviceIds: normalizeSmartnestDeviceIdsTuple(resolvedMap, fallbackDeviceId),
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

type ProvisionHttpAttempt =
  | { kind: 'response'; outcome: Esp32ProvisionOutcome }
  | { kind: 'network_error' };

async function sendSingleProvisionAttempt(
  baseUrl: string,
  requestPayload: Esp32ProvisionRequestBody,
  timeoutMs: number,
  fetchFn: typeof fetch
): Promise<ProvisionHttpAttempt> {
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

    const rawErrCode = String(parsedBody?.error ?? '')
      .trim()
      .toLowerCase();

    if (rawErrCode === 'ssid_required') {
      return {
        kind: 'response',
        outcome: {
          ok: false,
          errorCode: 'SSID_REQUIRED',
          errorMessage: translate('settings:pairing.errors.ssidRequired'),
        },
      };
    }

    const isWifiAuthFailed =
      response.status === 400 ||
      response.status === 401 ||
      rawErrCode === 'wifi_auth_failed' ||
      rawErrCode === 'auth_failed' ||
      rawErrCode === 'wifi_connect_failed';

    if (isWifiAuthFailed) {
      return {
        kind: 'response',
        outcome: {
          ok: false,
          errorCode: 'WIFI_AUTH_FAILED',
          errorMessage: translate('settings:pairing.errors.wifiAuthFailed'),
        },
      };
    }

    if (!response.ok || parsedBody?.ok === false || Boolean(rawErrCode)) {
      return {
        kind: 'response',
        outcome: {
          ok: false,
          errorCode: 'PROVISION_FAILED',
          errorMessage: translate('settings:pairing.errors.provisionFailed'),
        },
      };
    }

    return {
      kind: 'response',
      outcome: { ok: true },
    };
  } catch {
    return { kind: 'network_error' };
  } finally {
    clearTimeout(timer);
  }
}

async function probeSoftApClaimState(
  baseUrl: string,
  fetchFn: typeof fetch
): Promise<{ reachable: boolean; isClaimed: boolean }> {
  const probeCtrl = new AbortController();
  const probeTimer = setTimeout(() => {
    probeCtrl.abort();
  }, ESP32_POST_DROP_INFO_PROBE_MS);

  try {
    const probeRes = await fetchFn(`${baseUrl}/info`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: probeCtrl.signal,
    });
    if (!probeRes.ok) {
      return { reachable: false, isClaimed: false };
    }
    let body: Record<string, unknown> | null = null;
    try {
      body = (await probeRes.json()) as Record<string, unknown>;
    } catch {
      body = null;
    }
    const isClaimed = Boolean(body?.isClaimed ?? body?.is_claimed ?? false);
    return { reachable: true, isClaimed };
  } catch {
    return { reachable: false, isClaimed: false };
  } finally {
    clearTimeout(probeTimer);
  }
}

/**
 * Sends `POST http://192.168.4.1/provision` with `{ ssid, password, smartnest? }`
 * to configure the ESP32's home 2.4GHz Wi-Fi and (when linked) Smartnest MQTT credentials.
 * - Detects HTTP `400` or `{ error: "wifi_auth_failed" }` and returns `WIFI_AUTH_FAILED`.
 * - On network drop (e.g. ESP32 `WIFI_AP_STA` SoftAP channel switch while joining the
 *   home router), waits `2500ms`, probes `GET /info` (`isClaimed === true`), and retries
 *   `POST /provision` once before surfacing an error or transition-drop recovery.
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
  wasSoftApVerifiedInSession?: boolean;
  verifyTransitionOnDrop?: boolean;
  channelSwitchRecoveryDelayMs?: number;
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
  const timeoutMs = params.timeoutMs ?? ESP32_PROVISION_TIMEOUT_MS;
  const fetchFn = params.fetchImpl ?? globalThis.fetch;
  const startedAtMs = Date.now();

  return withBoundSoftApWifi(async () => {
    const firstAttempt = await sendSingleProvisionAttempt(
      baseUrl,
      requestPayload,
      timeoutMs,
      fetchFn
    );
    if (firstAttempt.kind === 'response') {
      return firstAttempt.outcome;
    }

    // Handle ESP32 WIFI_AP_STA SoftAP channel-switch drop:
    // Wait 2500ms for Android Wi-Fi to auto-reattach on the new channel, re-bind
    // process sockets to the active SoftAP Wi-Fi Network, probe GET /info
    // (checking isClaimed === true), and retry POST /provision once.
    const recoveryDelayMs = Math.max(
      0,
      params.channelSwitchRecoveryDelayMs ?? ESP32_CHANNEL_SWITCH_RECOVERY_DELAY_MS
    );
    if (recoveryDelayMs > 0) {
      await new Promise((r) => setTimeout(r, recoveryDelayMs));
    }
    await bindToSoftApWifi();

    const infoProbe = await probeSoftApClaimState(baseUrl, fetchFn);
    if (infoProbe.reachable && infoProbe.isClaimed) {
      return { ok: true };
    }

    const retryAttempt = await sendSingleProvisionAttempt(
      baseUrl,
      requestPayload,
      timeoutMs,
      fetchFn
    );
    if (retryAttempt.kind === 'response') {
      return retryAttempt.outcome;
    }

    const elapsedMs = Date.now() - startedAtMs;
    const allowTransitionRecovery = params.verifyTransitionOnDrop ?? false;

    // In ESP32 firmware (`handlePostProvision`), connecting to the target router
    // switches the radio channel and sets `shouldReboot = true`, which routinely
    // closes `192.168.4.1` SoftAP completely right as provisioning succeeds.
    if (
      !infoProbe.reachable &&
      allowTransitionRecovery &&
      (params.wasSoftApVerifiedInSession || elapsedMs >= 250)
    ) {
      return {
        ok: true,
        connectionDroppedDuringTransition: true,
      };
    }

    if (infoProbe.reachable) {
      return {
        ok: false,
        errorCode: 'PROVISION_FAILED',
        errorMessage: translate('settings:pairing.errors.provisionFailed'),
      };
    }

    return {
      ok: false,
      errorCode: 'SOFTAP_UNREACHABLE',
      errorMessage: translate('settings:pairing.errors.softApUnreachable'),
    };
  });
}

export const provisionEsp32SoftAp = provisionEsp32Wifi;
