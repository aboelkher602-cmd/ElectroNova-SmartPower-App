import {
  formatMqttHostPort,
  generateUniqueSmartnestClientId,
  getAppSmartnestClientId,
  getDedicatedAppSmartnestDeviceId,
  getOrCreateSmartnestMqttClientId,
  getPrimarySmartnestDeviceId,
  hasConfiguredSmartnestOutlets,
  hydrateOrCreateSmartnestClientId,
  inspectSmartnestOutletMap,
  isElectroNovaStripSerial,
  isStaleSmartnestDeviceId,
  isTcpMqttEndpoint,
  isValidAppMqttClientId,
  isValidRegisteredSmartnestDeviceId,
  MAX_MQTT_CLIENT_ID_LENGTH,
  normalizeSmartnestOutletMap,
  resetSmartnestClientIdCacheForTests,
  resolveDynamicSmartnestOutletMap,
  resolveRegisteredSmartnestFallbackClientId,
  resolveSmartnestCredentialsWithDefaults,
  resolveSmartnestOutletMapWithDefaults,
  resolveSmartnestWssFallbackEndpoint,
  sanitizeSmartnestOutletDeviceId,
  SMARTNEST_APP_CLIENT_ID,
  SMARTNEST_APP_DEFAULT_CLIENT_ID,
  SMARTNEST_CLIENT_ID_PREFIX,
  SMARTNEST_DEFAULT_API_KEY,
  SMARTNEST_DEFAULT_ENDPOINT,
  SMARTNEST_DEFAULT_HOST,
  SMARTNEST_DEFAULT_OUTLET_IDS,
  SMARTNEST_DEFAULT_PORT,
  SMARTNEST_DEFAULT_USERNAME,
  SMARTNEST_ESP32_DEFAULT_OUTLET_IDS,
  SMARTNEST_INSTALL_CLIENT_ID_STORAGE_KEY,
  SMARTNEST_TCP_ENDPOINT,
  SMARTNEST_WSS_FALLBACK_ENDPOINT,
  smartnestOutletMapToArray,
  type DynamicSmartnestOutletSources,
  type SmartnestOnlineDevicesInput,
  type SmartnestOutletInspectionResult,
  type SmartnestOutletSlotKey,
} from '../constants/smartnest';
import { translate } from '../i18n';
import type {
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareInboundMessage,
  SmartnestOutletMap,
} from '../types';
import { credentialStorage } from './credentialStorage';
import type { OutboundHardwareCommand } from './deviceConnectionService';

export {
  formatMqttHostPort,
  generateUniqueSmartnestClientId,
  getAppSmartnestClientId,
  getDedicatedAppSmartnestDeviceId,
  getOrCreateSmartnestMqttClientId,
  getPrimarySmartnestDeviceId,
  hasConfiguredSmartnestOutlets,
  hydrateOrCreateSmartnestClientId,
  inspectSmartnestOutletMap,
  isElectroNovaStripSerial,
  isStaleSmartnestDeviceId,
  isTcpMqttEndpoint,
  isValidAppMqttClientId,
  isValidRegisteredSmartnestDeviceId,
  MAX_MQTT_CLIENT_ID_LENGTH,
  normalizeSmartnestOutletMap,
  resetSmartnestClientIdCacheForTests,
  resolveDynamicSmartnestOutletMap,
  resolveRegisteredSmartnestFallbackClientId,
  resolveSmartnestCredentialsWithDefaults,
  resolveSmartnestOutletMapWithDefaults,
  resolveSmartnestWssFallbackEndpoint,
  sanitizeSmartnestOutletDeviceId,
  SMARTNEST_APP_CLIENT_ID,
  SMARTNEST_APP_DEFAULT_CLIENT_ID,
  SMARTNEST_CLIENT_ID_PREFIX,
  SMARTNEST_DEFAULT_API_KEY,
  SMARTNEST_DEFAULT_ENDPOINT,
  SMARTNEST_DEFAULT_HOST,
  SMARTNEST_DEFAULT_OUTLET_IDS,
  SMARTNEST_DEFAULT_PORT,
  SMARTNEST_DEFAULT_USERNAME,
  SMARTNEST_ESP32_DEFAULT_OUTLET_IDS,
  SMARTNEST_INSTALL_CLIENT_ID_STORAGE_KEY,
  SMARTNEST_TCP_ENDPOINT,
  SMARTNEST_WSS_FALLBACK_ENDPOINT,
  smartnestOutletMapToArray,
  type DynamicSmartnestOutletSources,
  type SmartnestOnlineDevicesInput,
  type SmartnestOutletInspectionResult,
  type SmartnestOutletSlotKey,
};

export interface SmartnestOutboundDirective {
  channelNumber: 1 | 2 | 3 | 4;
  outletDeviceId: string;
  topic: string;
  payload: string;
  viaPrimaryFallback?: boolean;
}

export interface SmartnestReportStateDirective {
  channelNumber: 1 | 2 | 3 | 4;
  outletDeviceId: string;
  topic: string;
  payload: '1';
}

export interface SmartnestStatusDirective {
  outletDeviceId: string;
  topic: string;
  payload: string;
}

/**
 * Minimum spacing between outbound Smartnest MQTT publishes (500ms)
 * to prevent Smartnest broker rate-limit bans.
 */
export const SMARTNEST_MIN_PUBLISH_SPACING_MS = 500;

/**
 * Staggered interval (550ms) between sequential `<deviceIds[0..3]>/directive/reportState`
 * fallback polls on MQTT connect so older firmwares report all 4 channels safely.
 */
export const SMARTNEST_REPORT_STATE_SPACING_MS = 550;

/**
 * Silent status probe threshold (35 seconds without an inbound packet) while
 * MQTT TCP stays connected — sends `STATUS` before declaring ESP32_OFFLINE.
 */
export const ESP32_HEARTBEAT_PROBE_MS = 35_000;

/**
 * Base ESP32 heartbeat watchdog timeout (55 seconds when no live telemetry stream is active).
 */
export const ESP32_HEARTBEAT_WATCHDOG_MS = 55_000;

/**
 * Extended ESP32 watchdog grace timeout (120 seconds) when active live telemetry
 * (`temp`, `ports`, `ssid`, or `report/status`) has been received in the session,
 * preventing false `ESP32_OFFLINE` triggers on slow/simulated links such as Wokwi.
 */
export const ESP32_TELEMETRY_WATCHDOG_GRACE_MS = 120_000;

/**
 * Minimum grace window (25 seconds) after sending a silent `"STATUS"` probe
 * before the watchdog may consider the ESP32 offline.
 */
export const ESP32_POST_PROBE_GRACE_MS = 25_000;

/**
 * Resolves the dynamic primary Smartnest Device ID across slots 1..4 (never assuming
 * `deviceIds[0]` is populated) for MQTT `clientId`, `<primaryId>/directive/status`,
 * `report/status`, `report/ssid`, and `report/online`.
 */
export function resolvePrimarySmartnestDeviceId(
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string
): string | undefined {
  if (outletMap !== undefined) {
    const primaryFromMap = getPrimarySmartnestDeviceId(outletMap);
    return primaryFromMap ?? undefined;
  }
  const cleanFallback = (fallbackDeviceId ?? '').trim();
  if (cleanFallback && !isElectroNovaStripSerial(cleanFallback)) {
    return cleanFallback;
  }
  return undefined;
}

/**
 * Builds the Smartnest control/status directive topic on `deviceIds[0]`:
 * `<deviceIds[0]>/directive/status`
 */
export function buildSmartnestDirectiveStatusTopic(
  primaryOutletDeviceId: string
): string {
  return `${primaryOutletDeviceId.trim()}/directive/status`;
}

/**
 * Builds the single status check directive (`<deviceIds[0]>/directive/status` -> `"STATUS"`)
 * sent on MQTT connect / app foreground to verify live ESP32 presence.
 */
export function buildSmartnestStatusCheckDirective(
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string
): SmartnestStatusDirective | null {
  const primaryId = resolvePrimarySmartnestDeviceId(outletMap, fallbackDeviceId);
  if (!primaryId) return null;
  return {
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: 'STATUS',
  };
}

/**
 * Builds the compact per-port current limits directive on `<deviceIds[0]>/directive/status`:
 * `SET_LIMITS:<p0>,<p1>,<p2>,<p3>` (clamped strictly to `[0.5A, 9.0A]`, e.g., `SET_LIMITS:9.0,5.0,3.0,2.0`).
 */
export function buildSmartnestSetLimitsDirective(
  limits: [number, number, number, number],
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string
): SmartnestStatusDirective | null {
  const primaryId = resolvePrimarySmartnestDeviceId(outletMap, fallbackDeviceId);
  if (!primaryId) return null;
  const formatted = limits
    .map((val) => {
      const num = typeof val === 'number' && Number.isFinite(val) ? val : 9.0;
      const clamped = Math.max(0.5, Math.min(9.0, num));
      return clamped.toFixed(1);
    })
    .join(',');
  return {
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: `SET_LIMITS:${formatted}`,
  };
}

/**
 * Builds the master strip overload / thermal unlock directive on `<deviceIds[0]>/directive/status`:
 * `UNLOCK` (clears `OVERLOAD_16A` / all-ports lockout).
 */
export function buildSmartnestUnlockAllDirective(
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string
): SmartnestStatusDirective | null {
  const primaryId = resolvePrimarySmartnestDeviceId(outletMap, fallbackDeviceId);
  if (!primaryId) return null;
  return {
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: 'UNLOCK',
  };
}

/**
 * Builds the per-port overcurrent unlock directive on `<deviceIds[0]>/directive/status`:
 * `UNLOCK_PORT:<index>` (where index is `0..3`).
 */
export function buildSmartnestUnlockPortDirective(
  portIndex: 0 | 1 | 2 | 3,
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string
): SmartnestStatusDirective | null {
  const primaryId = resolvePrimarySmartnestDeviceId(outletMap, fallbackDeviceId);
  if (!primaryId) return null;
  return {
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: `UNLOCK_PORT:${portIndex}`,
  };
}

/**
 * Builds the single-tunnel fallback relay directive on `${primaryDeviceId}/directive/status`:
 * `RELAY:<index>:<ON|OFF>` (where `index` is `0..3`) when `deviceIds[index]` is empty/removed.
 */
export function buildSmartnestRelayFallbackDirective(
  portIndex: 0 | 1 | 2 | 3,
  targetState: boolean,
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string
): SmartnestStatusDirective | null {
  const primaryId = resolvePrimarySmartnestDeviceId(outletMap, fallbackDeviceId);
  if (!primaryId) return null;
  return {
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: `RELAY:${portIndex}:${targetState ? 'ON' : 'OFF'}`,
  };
}

/**
 * Builds the remote slot-sync directive (`SET_DEVICES:<id0>,<id1>,<id2>,<id3>`) published to
 * `${primaryDeviceId}/directive/status` before reconnecting so the ESP32 updates its NVS.
 */
export function buildSmartnestSetDevicesDirective(
  nextDeviceIds:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>,
  activeOutletMap?: Partial<SmartnestOutletMap>,
  fallbackPrimaryId?: string
): SmartnestStatusDirective | null {
  const sanitizeSlot = (raw?: string | null): string => {
    const clean = (raw ?? '').trim();
    return isElectroNovaStripSerial(clean) ? '' : clean;
  };
  const ids: [string, string, string, string] = Array.isArray(nextDeviceIds)
    ? [
        sanitizeSlot(nextDeviceIds[0]),
        sanitizeSlot(nextDeviceIds[1]),
        sanitizeSlot(nextDeviceIds[2]),
        sanitizeSlot(nextDeviceIds[3]),
      ]
    : smartnestOutletMapToArray(nextDeviceIds as Partial<SmartnestOutletMap>);

  const primaryId =
    (activeOutletMap !== undefined
      ? resolvePrimarySmartnestDeviceId(activeOutletMap, fallbackPrimaryId)
      : undefined) ??
    resolvePrimarySmartnestDeviceId(undefined, fallbackPrimaryId) ??
    getPrimarySmartnestDeviceId(ids) ??
    undefined;

  if (!primaryId) return null;
  return {
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: `SET_DEVICES:${ids.join(',')}`,
  };
}

/**
 * Builds the exact Smartnest command topic for an individual outlet Device ID:
 * `<outletDeviceId>/directive/powerState`
 */
export function buildSmartnestCommandTopic(outletDeviceId: string): string {
  return `${outletDeviceId.trim()}/directive/powerState`;
}

/**
 * Builds the exact Smartnest state report topic for an individual outlet Device ID:
 * `<outletDeviceId>/report/powerState`
 */
export function buildSmartnestReportTopic(outletDeviceId: string): string {
  return `${outletDeviceId.trim()}/report/powerState`;
}

/**
 * Builds the active state-query directive topic for an individual Smartnest outlet Device ID:
 * `<outletDeviceId>/directive/reportState`
 */
export function buildSmartnestReportStateTopic(outletDeviceId: string): string {
  return `${outletDeviceId.trim()}/directive/reportState`;
}

/**
 * Builds active `<outletDeviceId>/directive/reportState` (payload `"1"`) ping directives
 * for all 4 configured Smartnest channels (or a targeted subset) so the ESP32/Wokwi
 * immediately publishes fresh `<outletDeviceId>/report/powerState` frames.
 */
export function buildSmartnestReportStateDirectives(
  outletMap?: Partial<SmartnestOutletMap>,
  channelNumbers?: (1 | 2 | 3 | 4)[]
): SmartnestReportStateDirective[] {
  const map = normalizeSmartnestOutletMap(outletMap);
  const targets = channelNumbers ?? ([1, 2, 3, 4] as const);
  const directives: SmartnestReportStateDirective[] = [];
  const seenDeviceIds = new Set<string>();

  for (const ch of targets) {
    const key = String(ch) as '1' | '2' | '3' | '4';
    const devId = map[key];
    if (!devId || seenDeviceIds.has(devId)) continue;
    seenDeviceIds.add(devId);
    directives.push({
      channelNumber: ch,
      outletDeviceId: devId,
      topic: buildSmartnestReportStateTopic(devId),
      payload: '1',
    });
  }

  return directives;
}

/**
 * Resolves the dedicated 5th registered Smartnest Device ID
 * (`SMARTNEST_APP_DEFAULT_CLIENT_ID` = `"6b149bd9e52f7e8a70f698aa"`) for Smartnest
 * MQTT connections, completely separate from ALL 4 ESP32 outlet Device IDs
 * (`deviceIds[0..3]`).
 * Returns `undefined` when zero valid Smartnest Device IDs are configured.
 */
export function resolveSmartnestClientId(
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackDeviceId?: string,
  _onlineDeviceIds?: SmartnestOnlineDevicesInput
): string | undefined {
  const primary = resolvePrimarySmartnestDeviceId(outletMap, fallbackDeviceId);
  if (!primary) {
    return undefined;
  }
  return getDedicatedAppSmartnestDeviceId(outletMap);
}

/**
 * Validates Smartnest provider configuration and credentials before connecting.
 * Returns null if valid, or a descriptive error message if incomplete.
 */
export function validateSmartnestConfig(
  config: HardwareConnectionConfig,
  credentials?: HardwareCredentials
): string | null {
  if (!credentials?.username || !credentials.username.trim()) {
    return translate('common:errors.smartnestUsernameRequired');
  }
  if (!credentials?.passwordOrToken || !credentials.passwordOrToken.trim()) {
    return translate('common:errors.smartnestApiKeyRequired');
  }
  const map = normalizeSmartnestOutletMap(config.smartnestOutletDeviceIds);
  const configuredCount = Object.values(map).filter((id) => id.length > 0).length;
  if (configuredCount === 0) {
    return translate('common:errors.smartnestOutletRequired');
  }
  return null;
}

/**
 * Builds all MQTT subscription topics for the configured Smartnest Outlet Device IDs.
 * Immediately subscribes (QoS 1) to:
 * - `<outletDeviceId>/report/+` (`powerState`, `online`, `status`, `wifi`, `temperature`, `ssid`, `ip`, `firmware`, `rssi`)
 * - `<outletDeviceId>/directive/#` (Alexa, Google Home, Smartnest web app, and channel directives)
 */
export function buildSmartnestSubscriptionTopics(
  outletMap?: Partial<SmartnestOutletMap>
): string[] {
  const map = normalizeSmartnestOutletMap(outletMap);
  const topics: string[] = [];
  const seenDeviceIds = new Set<string>();

  for (const ch of ['1', '2', '3', '4'] as const) {
    const devId = map[ch];
    if (!devId || seenDeviceIds.has(devId)) continue;
    seenDeviceIds.add(devId);
    topics.push(`${devId}/report/+`);
    topics.push(`${devId}/directive/#`);
  }

  return topics;
}

/**
 * Maps a physical strip channel (`1..4`, fixed per `outlet-N`) to the deterministic
 * ESP32 relay index (`0..3`). NEVER derive the relay index from a filtered/visible
 * array position or from the Device ID order — only from the physical channel.
 */
export function channelToRelayIndex(channelNumber: 1 | 2 | 3 | 4): 0 | 1 | 2 | 3 {
  return (channelNumber - 1) as 0 | 1 | 2 | 3;
}

/**
 * Builds the deterministic physical relay directive on `${primaryDeviceId}/directive/status`:
 * `RELAY:<relayIndex>:<ON|OFF>` for the given physical channel (`1..4` -> relay `0..3`).
 */
export function buildSmartnestRelayDirective(
  channelNumber: 1 | 2 | 3 | 4,
  targetState: boolean,
  primaryDeviceId: string
): SmartnestOutboundDirective {
  const primaryId = primaryDeviceId.trim();
  return {
    channelNumber,
    outletDeviceId: primaryId,
    topic: buildSmartnestDirectiveStatusTopic(primaryId),
    payload: `RELAY:${channelToRelayIndex(channelNumber)}:${targetState ? 'ON' : 'OFF'}`,
    viaPrimaryFallback: true,
  };
}

/**
 * Builds the per-slot Smartnest powerState directive on `${slotDeviceId}/directive/powerState`:
 * `"ON"` or `"OFF"` for the bound channel's virtual Smartnest Device ID.
 */
export function buildSmartnestPowerStateDirective(
  channelNumber: 1 | 2 | 3 | 4,
  targetState: boolean,
  slotDeviceId: string
): SmartnestOutboundDirective {
  const cleanSlotId = slotDeviceId.trim();
  return {
    channelNumber,
    outletDeviceId: cleanSlotId,
    topic: buildSmartnestCommandTopic(cleanSlotId),
    payload: targetState ? 'ON' : 'OFF',
    viaPrimaryFallback: false,
  };
}

/**
 * Translates an outbound app command (single outlet or Master Power sweep) into
 * deterministic Smartnest directives for every targeted channel (`1..4`, relay `0..3`):
 * 1. ALWAYS `<primaryDeviceId>/directive/status` -> `"RELAY:<0..3>:<ON|OFF>"`
 *    (guarantees instant deterministic relay switching on ESP32 firmware `v3.x`,
 *    especially port 4 / index 3 regardless of slot ordering or secondary MQTT client lag).
 * 2. IN ADDITION, `<slotDeviceId>/directive/powerState` -> `"ON" | "OFF"` whenever
 *    the slot has a configured Smartnest Device ID (keeps Smartnest cloud / Alexa /
 *    Google Home virtual devices and per-slot MQTT clients immediately in sync).
 *
 * The relay index is derived only from `command.channelNumber(s)` (physical channel),
 * never from Device ID order, `appClientId`, or visible card position.
 */
export function buildSmartnestDirectivesForCommand(
  command: OutboundHardwareCommand,
  outletMap?: Partial<SmartnestOutletMap>,
  fallbackPrimaryId?: string
): SmartnestOutboundDirective[] {
  const normalizedMap = normalizeSmartnestOutletMap(outletMap);
  const primaryId = resolvePrimarySmartnestDeviceId(
    outletMap,
    fallbackPrimaryId
  );
  if (!primaryId) return [];
  const targetState = Boolean(command.targetState);

  const appendChannelDirectives = (
    ch: 1 | 2 | 3 | 4,
    list: SmartnestOutboundDirective[]
  ) => {
    list.push(buildSmartnestRelayDirective(ch, targetState, primaryId));
    const slotKey = String(ch) as '1' | '2' | '3' | '4';
    const slotDeviceId = normalizedMap[slotKey];
    if (slotDeviceId) {
      list.push(buildSmartnestPowerStateDirective(ch, targetState, slotDeviceId));
    }
  };

  if (command.targetType === 'outlet') {
    const ch = command.channelNumber;
    if (ch !== 1 && ch !== 2 && ch !== 3 && ch !== 4) return [];
    const directives: SmartnestOutboundDirective[] = [];
    appendChannelDirectives(ch, directives);
    return directives;
  }

  if (command.targetType === 'master') {
    const directives: SmartnestOutboundDirective[] = [];
    const seen = new Set<number>();
    const targetChannels = command.channelNumbers ?? [1, 2, 3, 4];
    for (const ch of targetChannels) {
      if ((ch !== 1 && ch !== 2 && ch !== 3 && ch !== 4) || seen.has(ch)) continue;
      seen.add(ch);
      appendChannelDirectives(ch, directives);
    }
    return directives;
  }

  return [];
}

/**
 * Parses an inbound Smartnest MQTT frame (`<outletDeviceId>/report/#` or
 * `<outletDeviceId>/directive/#`, including `powerState`, `online`, channel subtopics,
 * and firmware/network metadata) and maps it back to the corresponding strip channel (1..4).
 */
export function parseSmartnestInboundMessage(
  topic: string,
  rawPayload: string,
  outletMap?: Partial<SmartnestOutletMap>,
  options?: { retained?: boolean }
): HardwareInboundMessage | null {
  if (!topic) return null;
  const match = topic
    .trim()
    .match(/^([^/]+)\/(report|directive)\/(.+)$/i);
  if (!match) return null;

  const deviceId = match[1].trim();
  const kind = match[2].toLowerCase() as 'report' | 'directive';
  const subPath = match[3].trim();
  const property = subPath.toLowerCase();
  const timestamp = new Date().toISOString();
  const isRetained = Boolean(options?.retained);

  const map = normalizeSmartnestOutletMap(outletMap);
  const primaryId = resolvePrimarySmartnestDeviceId(map);
  let matchedChannel: 1 | 2 | 3 | 4 | undefined;
  for (const ch of [1, 2, 3, 4] as const) {
    const key = String(ch) as '1' | '2' | '3' | '4';
    if (map[key] && map[key] === deviceId) {
      matchedChannel = ch;
      break;
    }
  }

  // Support explicit Smartnest sub-channel topics (<deviceId>/(report|directive)/channel/2[/powerState])
  const subChannelMatch = subPath.match(
    /^(?:channel|outlet|relay|ch)\/?([1-4])(?:\/powerState)?$/i
  );
  if (subChannelMatch && matchedChannel) {
    matchedChannel = Number(subChannelMatch[1]) as 1 | 2 | 3 | 4;
  }

  const trimmedRaw = rawPayload.trim();
  const trimmed = trimmedRaw.toUpperCase();

  if (property === 'online') {
    if (!matchedChannel || kind !== 'report') return null;
    if (trimmed === 'TRUE' || trimmed === 'ONLINE' || trimmed === '1') {
      return {
        type: 'device_online',
        online: true,
        topic,
        rawPayload,
        retained: isRetained,
        isLiveHeartbeat: !isRetained,
        timestamp,
      };
    }
    if (trimmed === 'FALSE' || trimmed === 'OFFLINE' || trimmed === '0') {
      // Honor `<primaryId>/report/online` ("false") as true ESP32 offline signal,
      // while ignoring secondary virtual channel `online = "false"` reports on other slots.
      if (primaryId ? deviceId === primaryId : matchedChannel === 1) {
        return {
          type: 'device_offline',
          online: false,
          topic,
          rawPayload,
          retained: isRetained,
          errorMessage: translate('common:errors.hwReportedOffline'),
          timestamp,
        };
      }
    }
    return null;
  }

  if (kind === 'report' && matchedChannel && trimmedRaw.length > 0) {
    if (property === 'firmware' || property === 'firmwareversion') {
      return {
        type: 'device_online',
        firmwareVersion: trimmedRaw,
        topic,
        rawPayload,
        retained: isRetained,
        isLiveHeartbeat: !isRetained,
        timestamp,
      };
    }
    if (property === 'ip' || property === 'ipaddress') {
      return {
        type: 'device_online',
        ipAddress: trimmedRaw,
        topic,
        rawPayload,
        retained: isRetained,
        isLiveHeartbeat: !isRetained,
        timestamp,
      };
    }
    if (
      property === 'ssid' ||
      property === 'wifi_ssid' ||
      property === 'wifissid' ||
      property === 'network' ||
      property === 'networkname'
    ) {
      return {
        type: 'device_online',
        networkName: trimmedRaw,
        topic,
        rawPayload,
        retained: isRetained,
        isLiveHeartbeat: !isRetained,
        timestamp,
      };
    }
    if (property === 'wifi') {
      if (trimmedRaw.startsWith('{')) {
        try {
          const parsedWifi = JSON.parse(trimmedRaw) as Record<string, unknown>;
          const ssidVal =
            typeof parsedWifi.ssid === 'string' && parsedWifi.ssid.trim()
              ? parsedWifi.ssid.trim()
              : undefined;
          const ipVal =
            typeof parsedWifi.ip === 'string' && parsedWifi.ip.trim()
              ? parsedWifi.ip.trim()
              : undefined;
          const rssiNum = Number(parsedWifi.rssi);
          const signalStrength = Number.isFinite(rssiNum)
            ? rssiNum >= -60
              ? 'Excellent'
              : rssiNum >= -75
                ? 'Good'
                : 'Fair'
            : undefined;
          return {
            type: 'device_online',
            networkName: ssidVal,
            ipAddress: ipVal,
            signalStrength,
            topic,
            rawPayload,
            retained: isRetained,
            isLiveHeartbeat: !isRetained,
            timestamp,
          };
        } catch {
          // Fall through to plain string networkName
        }
      }
      return {
        type: 'device_online',
        networkName: trimmedRaw,
        topic,
        rawPayload,
        retained: isRetained,
        isLiveHeartbeat: !isRetained,
        timestamp,
      };
    }
    if (
      property === 'current' ||
      property === 'amperes' ||
      property === 'amps'
    ) {
      const ampsNum = Number(trimmedRaw);
      if (Number.isFinite(ampsNum)) {
        const portIdx = (matchedChannel - 1) as 0 | 1 | 2 | 3;
        const tripped = ampsNum > 9.0;
        return {
          type: 'device_online',
          amps: ampsNum,
          watts: Math.round(ampsNum * 220),
          voltage: 220,
          sensorsReady: true,
          ports: [
            {
              i: portIdx,
              a: ampsNum,
              w: Math.round(ampsNum * 220),
              tripped,
              tripAmps: tripped ? ampsNum : null,
              sensorOk: true,
            },
          ],
          overcurrentCut: tripped,
          alert: tripped ? 'OVERCURRENT' : undefined,
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
    }
    if (property === 'power' || property === 'watts') {
      const wattsNum = Number(trimmedRaw);
      if (Number.isFinite(wattsNum)) {
        return {
          type: 'device_online',
          watts: wattsNum,
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
    }
    if (property === 'voltage' || property === 'volts') {
      const voltNum = Number(trimmedRaw);
      if (Number.isFinite(voltNum)) {
        return {
          type: 'device_online',
          voltage: voltNum,
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
    }
    if (property === 'temperature' || property === 'temp') {
      const tempNum = Number(trimmedRaw);
      if (Number.isFinite(tempNum)) {
        return {
          type: 'device_online',
          temp: tempNum,
          thermalCut: tempNum > 65.0 ? true : undefined,
          alert: tempNum > 65.0 ? 'OVERHEAT' : undefined,
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
    }
    if (property === 'status') {
      if (trimmedRaw.startsWith('{')) {
        // Delegate JSON <id>/report/status payload to normalizeInboundHardwarePayload
        return null;
      }
      if (
        trimmed === 'ONLINE' ||
        trimmed === 'OK' ||
        trimmed === 'CONNECTED' ||
        trimmed === 'TRUE'
      ) {
        return {
          type: 'device_online',
          online: true,
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
      if (trimmed === 'ON' || trimmed === 'OFF') {
        return {
          type: 'outlet_state_changed',
          channelNumber: matchedChannel,
          isOn: trimmed === 'ON',
          origin: 'physical_button',
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
    }
    if (property === 'rssi' || property === 'wifi_rssi') {
      const rssiNum = Number(trimmedRaw);
      const signalStrength = Number.isFinite(rssiNum)
        ? rssiNum >= -60
          ? 'Excellent'
          : rssiNum >= -75
            ? 'Good'
            : 'Fair'
        : undefined;
      if (signalStrength) {
        return {
          type: 'device_online',
          signalStrength,
          topic,
          rawPayload,
          retained: isRetained,
          isLiveHeartbeat: !isRetained,
          timestamp,
        };
      }
    }
  }

  // Requirement 6: Only confirm powerState changes when the ESP32 reports back on `<id>/report/powerState`.
  // Never treat broker echo of outbound `<id>/directive/powerState` as hardware confirmation.
  if (kind !== 'report') {
    return null;
  }

  if (property !== 'powerstate' && !subChannelMatch) {
    return null;
  }

  if (!matchedChannel) return null;

  const isOn =
    trimmed === 'ON' || trimmed === '1' || trimmed === 'TRUE'
      ? true
      : trimmed === 'OFF' || trimmed === '0' || trimmed === 'FALSE'
        ? false
        : undefined;

  if (isOn === undefined) return null;

  return {
    type: 'outlet_state_changed',
    channelNumber: matchedChannel,
    isOn,
    origin: 'physical_button',
    topic,
    rawPayload,
    retained: isRetained,
    isLiveHeartbeat: true,
    timestamp,
  };
}

// ============================================================================
// Smartnest WebView Auto-Connect Extraction, Validation & Masking Helpers
// ============================================================================

export const SMARTNEST_LOGIN_ENTRY_URL = 'https://www.smartnest.cz/login';
export const SMARTNEST_WEB_PORTAL_URL = SMARTNEST_LOGIN_ENTRY_URL;
export const SMARTNEST_FALLBACK_PORTAL_URL = 'https://www.smartnest.cz/';
export const SMARTNEST_SYNC_TIMEOUT_MS = 12_000;

/**
 * Clean Mobile Chrome User-Agent without the Android WebView `; wv` token so
 * Smartnest login & OAuth/Cloudflare checks render standard mobile web views.
 */
export const SMARTNEST_CLEAN_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.6478.122 Mobile Safari/537.36';

export interface SmartnestCapturedDeviceItem {
  id: string;
  name?: string;
  channelNumber?: 1 | 2 | 3 | 4;
}

export interface SmartnestCapturedPayload {
  type: 'SMARTNEST_CAPTURED';
  username: string;
  apiKey: string;
  devices: SmartnestCapturedDeviceItem[];
}

export interface SmartnestAuthDetectedMessage {
  type: 'SMARTNEST_AUTH_DETECTED';
  url?: string;
}

export interface SmartnestPartialDataMessage {
  type: 'SMARTNEST_PARTIAL_DATA';
  username?: string;
  apiKey?: string;
  devices?: SmartnestCapturedDeviceItem[];
  scannedView?: 'account' | 'devices' | 'other';
  accountRouteHint?: string;
  devicesRouteHint?: string;
}

export interface SmartnestStatusMessage {
  type: 'SMARTNEST_STATUS';
  stage: 'waiting_login' | 'extracting' | 'captured' | 'incomplete';
  hasUsername?: boolean;
  hasApiKey?: boolean;
  deviceCount?: number;
}

export interface SmartnestNoticeMessage {
  type: 'SMARTNEST_NOTICE';
  noticeCode: string;
  message?: string;
}

export type SmartnestWebViewInboundEvent =
  | SmartnestCapturedPayload
  | SmartnestAuthDetectedMessage
  | SmartnestPartialDataMessage
  | SmartnestStatusMessage
  | SmartnestNoticeMessage;

export interface SmartnestPendingCapture {
  username: string;
  apiKey: string;
  devices: SmartnestCapturedDeviceItem[];
  scannedAccountView: boolean;
  scannedDevicesView: boolean;
  accountRouteHint: string | null;
  devicesRouteHint: string | null;
}

export function createInitialSmartnestPendingCapture(): SmartnestPendingCapture {
  return {
    username: '',
    apiKey: '',
    devices: [],
    scannedAccountView: false,
    scannedDevicesView: false,
    accountRouteHint: null,
    devicesRouteHint: null,
  };
}

export const SMARTNEST_HEX32_API_KEY_RE = /^[a-f0-9]{32}$/i;
export const SMARTNEST_USERNAME_FORMAT_RE = /^[a-zA-Z0-9._@-]{2,40}$/;

const INVALID_SMARTNEST_USERNAME_RE =
  /^(?:loading(?:\.{0,3})?|fetching(?:\.{0,3})?|please\s*wait(?:\.{0,3})?|wait(?:\.{0,3})?|pending|syncing|null|undefined|none|n\/a|na|not\s*verified|unverified|verified|verify|verify\s*e-?mail|username\s*:?|user\s*name\s*:?|name\s*:?|e-?mail\s*:?|api[-_\s]?key\s*:?|update\s*info|update|delete\s*account|delete|upgrade|basic|monthly\s*report|monthly|report|my\s*account|account|currency|timezone|language|plan|limit|devices?|copy|copied|content_copy|edit|save|change|submit|cancel|close|logout|login|password)$/i;

/**
 * Validates that a candidate Smartnest `username` is a genuine account username:
 * - Strictly matches `/^[a-zA-Z0-9._@-]{2,40}$/` (rejects any whitespace)
 * - Rejects transient async placeholders (`"loading"`, `"fetching"`) and UI
 *   buttons/labels (`"Update Info"`, `"Update"`, `"Delete Account"`, `"Basic"`, etc.).
 */
export function isValidSmartnestUsername(value?: unknown): value is string {
  if (typeof value !== 'string') return false;
  const clean = value.trim();
  if (INVALID_SMARTNEST_USERNAME_RE.test(clean)) return false;
  if (!SMARTNEST_USERNAME_FORMAT_RE.test(clean)) return false;
  if (/^[-.:_@]+$/.test(clean)) return false;
  return true;
}

/**
 * Validates that a candidate Smartnest `apiKey` is strictly a 32-character
 * hexadecimal token (`/^[a-f0-9]{32}$/i`), rejecting UI labels like `"Monthly"`.
 */
export function isValidSmartnestApiKey(value?: unknown): value is string {
  if (typeof value !== 'string') return false;
  return SMARTNEST_HEX32_API_KEY_RE.test(value.trim());
}

/**
 * Merges incremental Smartnest data discovered across passive network hooks,
 * active background `fetch()` calls, and silent route transitions so partial
 * data found on one page is never lost when scanning another page.
 */
export function mergeSmartnestPartialCapture(
  current: SmartnestPendingCapture,
  incoming: {
    username?: string;
    apiKey?: string;
    devices?: SmartnestCapturedDeviceItem[];
    scannedView?: 'account' | 'devices' | 'other';
    accountRouteHint?: string;
    devicesRouteHint?: string;
  }
): SmartnestPendingCapture {
  const nextUsername = isValidSmartnestUsername(incoming.username)
    ? incoming.username.trim()
    : isValidSmartnestUsername(current.username)
      ? current.username.trim()
      : '';
  const nextApiKey = isValidSmartnestApiKey(incoming.apiKey)
    ? incoming.apiKey.trim()
    : isValidSmartnestApiKey(current.apiKey)
      ? current.apiKey.trim()
      : '';

  const mergedDevices = [...current.devices];
  if (Array.isArray(incoming.devices)) {
    for (const dev of incoming.devices) {
      const cleanId = (dev?.id ?? '').trim();
      if (!cleanId) continue;
      const existingIdx = mergedDevices.findIndex((d) => d.id === cleanId);
      if (existingIdx >= 0) {
        if (dev.name && !mergedDevices[existingIdx].name) {
          mergedDevices[existingIdx] = {
            ...mergedDevices[existingIdx],
            name: dev.name.trim(),
          };
        }
      } else if (mergedDevices.length < 4) {
        mergedDevices.push({
          id: cleanId,
          name: dev.name?.trim() || undefined,
          channelNumber: dev.channelNumber,
        });
      }
    }
  }

  return {
    username: nextUsername,
    apiKey: nextApiKey,
    devices: mergedDevices,
    scannedAccountView:
      current.scannedAccountView ||
      Boolean(nextUsername && nextApiKey),
    scannedDevicesView:
      current.scannedDevicesView ||
      incoming.scannedView === 'devices' ||
      mergedDevices.length > 0,
    accountRouteHint:
      incoming.accountRouteHint?.trim() || current.accountRouteHint,
    devicesRouteHint:
      incoming.devicesRouteHint?.trim() || current.devicesRouteHint,
  };
}

/**
 * Returns true when valid Smartnest credentials (`username` + 32-hex `apiKey`) and
 * device IDs have been assembled (either >= 1 device discovered or the devices
 * view/endpoint was already scanned).
 */
export function isSmartnestCaptureComplete(
  pending: SmartnestPendingCapture,
  options?: { allowZeroDevices?: boolean; minDevices?: number }
): boolean {
  const hasCredentials =
    isValidSmartnestUsername(pending.username) &&
    isValidSmartnestApiKey(pending.apiKey);
  if (!hasCredentials) return false;
  if (options?.minDevices && options.minDevices > 0) {
    return (
      pending.devices.length >= options.minDevices ||
      Boolean(options.allowZeroDevices)
    );
  }
  return (
    pending.devices.length > 0 ||
    pending.scannedDevicesView ||
    Boolean(options?.allowZeroDevices)
  );
}

/**
 * Checks whether a navigated Smartnest URL indicates the user has completed
 * sign-in and entered an authenticated dashboard/account/devices route.
 */
export function isSmartnestAuthenticatedUrl(
  rawUrl: string,
  sawLoginScreen = false
): boolean {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    if (!/smartnest\.cz$/i.test(u.hostname)) {
      return false;
    }
    const combined = `${u.pathname}${u.hash}`.toLowerCase();
    if (
      /\/(login|signin|sign-in|register|signup|sign-up|forgot|reset|recover|logout)\b/i.test(
        combined
      )
    ) {
      return false;
    }
    if (
      /\/(devices|dashboard|account|profile|settings|groups|notifications|apikey|api-key|user|home|things)\b/i.test(
        combined
      )
    ) {
      return true;
    }
    if (sawLoginScreen && /\/app\/.+$/i.test(u.pathname)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Masks an API key or token for safe display in Settings summary cards
 * (e.g. `"sn_live_987654321"` -> `"sn_••••4321"`), never exposing the full secret.
 */
export function maskSmartnestSecret(secret?: string | null): string {
  const clean = (secret ?? '').trim();
  if (!clean) return '';
  if (clean.length <= 4) {
    return '••••';
  }
  if (clean.length <= 8) {
    return `••••${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 2)}••••••${clean.slice(-4)}`;
}

/**
 * Maps an array of discovered Smartnest devices (up to 4 channels) into a
 * normalized `SmartnestOutletMap` (`'1'..'4'`), respecting explicit channel numbers
 * in device names (e.g. "Outlet 2", "CH 3", or Arabic socket labels) and preserving existing
 * fallback IDs for any unmapped slots.
 */
export function mapCapturedSmartnestDevicesToOutlets(
  devices: (SmartnestCapturedDeviceItem | string)[] | undefined | null,
  fallbackMap?: Partial<SmartnestOutletMap>
): SmartnestOutletMap {
  const base = normalizeSmartnestOutletMap(fallbackMap);
  if (!Array.isArray(devices) || devices.length === 0) {
    return base;
  }

  const normalizedItems: SmartnestCapturedDeviceItem[] = [];
  const seenIds = new Set<string>();

  for (const raw of devices) {
    const item: SmartnestCapturedDeviceItem =
      typeof raw === 'string'
        ? { id: raw.trim() }
        : {
            id: String(raw?.id ?? '').trim(),
            name: typeof raw?.name === 'string' ? raw.name.trim() : undefined,
            channelNumber: raw?.channelNumber,
          };

    if (!item.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    normalizedItems.push(item);
  }

  if (normalizedItems.length === 0) {
    return base;
  }

  const result: SmartnestOutletMap = { '1': '', '2': '', '3': '', '4': '' };
  const assignedIds = new Set<string>();

  // First pass: honor explicit channel numbers or channel numbers in device names
  for (const item of normalizedItems) {
    let ch = item.channelNumber;
    if (!ch && item.name) {
      const nameMatch = item.name.match(
        /(?:outlet|socket|channel|ch|relay|plug|\u0645\u0642\u0628\u0633|\u0645\u0646\u0641\u0630|\u0642\u0646\u0627\u0629)\s*#?\s*([1-4])\b/i
      );
      if (nameMatch) {
        ch = Number(nameMatch[1]) as 1 | 2 | 3 | 4;
      }
    }
    if (ch && ch >= 1 && ch <= 4) {
      const key = String(ch) as '1' | '2' | '3' | '4';
      if (!result[key]) {
        result[key] = item.id;
        assignedIds.add(item.id);
      }
    }
  }

  // Second pass: fill remaining slots '1'..'4' sequentially
  const remaining = normalizedItems.filter((item) => !assignedIds.has(item.id));
  let remIdx = 0;
  for (const key of ['1', '2', '3', '4'] as const) {
    if (!result[key] && remIdx < remaining.length) {
      result[key] = remaining[remIdx].id;
      remIdx += 1;
    }
  }

  // Third pass: preserve existing fallback IDs for any still-empty slots
  for (const key of ['1', '2', '3', '4'] as const) {
    if (!result[key] && base[key] && !Object.values(result).includes(base[key])) {
      result[key] = base[key];
    }
  }

  return result;
}

/**
 * Parses and validates a JSON postMessage payload from `SmartnestWebViewModal`.
 * Enforces strict security checks:
 * - Rejects malformed or unknown message types
 * - Requires non-empty `username` and `apiKey` for `SMARTNEST_CAPTURED`
 * - Deduplicates and sanitizes up to 4 discovered device IDs
 */
export function parseSmartnestWebViewMessage(
  rawData: unknown
): SmartnestWebViewInboundEvent | null {
  if (typeof rawData !== 'string' || !rawData.trim()) {
    return null;
  }

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(rawData) as unknown;
    if (!obj || typeof obj !== 'object') return null;
    parsed = obj as Record<string, unknown>;
  } catch {
    return null;
  }

  if (parsed.type === 'SMARTNEST_AUTH_DETECTED') {
    return {
      type: 'SMARTNEST_AUTH_DETECTED',
      url: typeof parsed.url === 'string' ? parsed.url.trim() : undefined,
    };
  }

  if (parsed.type === 'SMARTNEST_PARTIAL_DATA') {
    const partialUsername = isValidSmartnestUsername(parsed.username)
      ? parsed.username.trim()
      : undefined;
    const partialApiKey = isValidSmartnestApiKey(parsed.apiKey)
      ? parsed.apiKey.trim()
      : undefined;
    const rawPartialDevices = Array.isArray(parsed.devices)
      ? parsed.devices
      : [];
    const partialDevices: SmartnestCapturedDeviceItem[] = [];
    const seenPartial = new Set<string>();
    for (const entry of rawPartialDevices) {
      if (typeof entry === 'string') {
        const cleanId = entry.trim();
        if (cleanId && !seenPartial.has(cleanId)) {
          seenPartial.add(cleanId);
          partialDevices.push({ id: cleanId });
        }
      } else if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        const cleanId = String(
          rec.id ?? rec._id ?? rec.deviceId ?? rec.device_id ?? ''
        ).trim();
        const cleanName =
          typeof rec.name === 'string' && rec.name.trim()
            ? rec.name.trim()
            : undefined;
        if (cleanId && !seenPartial.has(cleanId)) {
          seenPartial.add(cleanId);
          partialDevices.push({ id: cleanId, name: cleanName });
        }
      }
      if (partialDevices.length >= 4) break;
    }

    const viewRaw = String(parsed.scannedView ?? '');
    const scannedView: SmartnestPartialDataMessage['scannedView'] =
      viewRaw === 'account' || viewRaw === 'devices' || viewRaw === 'other'
        ? viewRaw
        : undefined;

    return {
      type: 'SMARTNEST_PARTIAL_DATA',
      username: partialUsername,
      apiKey: partialApiKey,
      devices: partialDevices,
      scannedView,
      accountRouteHint:
        typeof parsed.accountRouteHint === 'string' &&
        parsed.accountRouteHint.trim()
          ? parsed.accountRouteHint.trim()
          : undefined,
      devicesRouteHint:
        typeof parsed.devicesRouteHint === 'string' &&
        parsed.devicesRouteHint.trim()
          ? parsed.devicesRouteHint.trim()
          : undefined,
    };
  }

  if (parsed.type === 'SMARTNEST_NOTICE') {
    return {
      type: 'SMARTNEST_NOTICE',
      noticeCode:
        typeof parsed.noticeCode === 'string' && parsed.noticeCode.trim()
          ? parsed.noticeCode.trim()
          : 'alert_suppressed',
      message:
        typeof parsed.message === 'string' ? parsed.message.trim() : undefined,
    };
  }

  if (parsed.type === 'SMARTNEST_STATUS') {
    const stageRaw = String(parsed.stage ?? '');
    const stage: SmartnestStatusMessage['stage'] =
      stageRaw === 'extracting' ||
      stageRaw === 'captured' ||
      stageRaw === 'incomplete'
        ? stageRaw
        : 'waiting_login';
    return {
      type: 'SMARTNEST_STATUS',
      stage,
      hasUsername: Boolean(parsed.hasUsername),
      hasApiKey: Boolean(parsed.hasApiKey),
      deviceCount:
        typeof parsed.deviceCount === 'number' ? parsed.deviceCount : 0,
    };
  }

  if (parsed.type !== 'SMARTNEST_CAPTURED') {
    return null;
  }

  const username =
    typeof parsed.username === 'string' ? parsed.username.trim() : '';
  const apiKey =
    typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';

  if (
    !isValidSmartnestUsername(username) ||
    !isValidSmartnestApiKey(apiKey)
  ) {
    return null;
  }

  const rawDevices = Array.isArray(parsed.devices) ? parsed.devices : [];
  const devices: SmartnestCapturedDeviceItem[] = [];
  const seen = new Set<string>();

  for (const entry of rawDevices) {
    if (typeof entry === 'string') {
      const cleanId = entry.trim();
      if (cleanId && !seen.has(cleanId)) {
        seen.add(cleanId);
        devices.push({ id: cleanId });
      }
    } else if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const cleanId = String(
        rec.id ?? rec._id ?? rec.deviceId ?? rec.device_id ?? ''
      ).trim();
      const cleanName =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim()
          : undefined;
      if (cleanId && !seen.has(cleanId)) {
        seen.add(cleanId);
        devices.push({ id: cleanId, name: cleanName });
      }
    }
    if (devices.length >= 4) break;
  }

  return {
    type: 'SMARTNEST_CAPTURED',
    username,
    apiKey,
    devices,
  };
}

export interface SmartnestCapturePersistResult {
  config: HardwareConnectionConfig;
  username: string;
  apiKey: string;
  clientId?: string;
  linkedDeviceCount: number;
}

/**
 * Validates and persists captured Smartnest credentials exclusively in SecureStore
 * (`credentialStorage.saveCredentials` with `rememberOnDevice: true`) and
 * UNCONDITIONALLY replaces all 4 stored `smartnestOutletDeviceIds` (including slot 4)
 * with the freshly fetched Device IDs from the authenticated Smartnest account
 * (never preserving stale cached or default IDs like `6b0b3634e52f7e8a70f6988a`).
 */
export async function persistCapturedSmartnestCredentials(
  payload: SmartnestCapturedPayload
): Promise<SmartnestCapturePersistResult> {
  const cleanUsername = (payload.username ?? '').trim();
  const cleanApiKey = (payload.apiKey ?? '').trim();
  if (
    !isValidSmartnestUsername(cleanUsername) ||
    !isValidSmartnestApiKey(cleanApiKey)
  ) {
    throw new Error('Invalid Smartnest username or 32-hex API key');
  }

  const existingConfig = await credentialStorage.getConnectionConfig();
  // Unconditionally overwrite all 4 slots with freshly fetched devices (no stale fallback merge)
  const nextOutletMap: SmartnestOutletMap =
    Array.isArray(payload.devices) && payload.devices.length > 0
      ? mapCapturedSmartnestDevicesToOutlets(payload.devices, {
          '1': '',
          '2': '',
          '3': '',
          '4': '',
        })
      : { '1': '', '2': '', '3': '', '4': '' };

  const configuredIds = Object.values(nextOutletMap).filter(
    (id) => id.trim().length > 0
  );
  const primaryDeviceId = getPrimarySmartnestDeviceId(nextOutletMap) ?? '';
  // Always keep the dedicated 5th Smartnest Device ID as the mobile app's MQTT clientId —
  // never replace it with any of the 4 ESP32 outlet Device IDs.
  const dedicatedAppClientId = SMARTNEST_APP_DEFAULT_CLIENT_ID;

  const existingTrimmedUrl = existingConfig.endpointUrl.trim();
  const isLegacyDefaultOrBridgeUrl =
    !existingTrimmedUrl ||
    /^wss:\/\/(www\.)?smartnest\.cz\/mqtt\/?$/i.test(existingTrimmedUrl) ||
    /^ws:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:8088)?(\/.*)?$/i.test(
      existingTrimmedUrl
    );
  const nextEndpoint =
    existingConfig.protocol === 'smartnest' && !isLegacyDefaultOrBridgeUrl
      ? existingTrimmedUrl
      : SMARTNEST_TCP_ENDPOINT;

  const nextConfig: HardwareConnectionConfig = {
    ...existingConfig,
    protocol: 'smartnest',
    endpointUrl: nextEndpoint,
    deviceId: primaryDeviceId,
    topicPrefix: `smartpower/${primaryDeviceId || 'sp-strip-s4-01'}`,
    smartnestOutletDeviceIds: nextOutletMap,
  };

  // Save connection config FIRST, then save credentials with dedicated 5th app clientId in SecureStore
  await credentialStorage.saveConnectionConfig(nextConfig);
  await credentialStorage.saveCredentials(
    {
      username: cleanUsername,
      passwordOrToken: cleanApiKey,
      clientId: dedicatedAppClientId,
    },
    { rememberOnDevice: true }
  );

  return {
    config: nextConfig,
    username: cleanUsername,
    apiKey: cleanApiKey,
    clientId: dedicatedAppClientId,
    linkedDeviceCount: configuredIds.length,
  };
}

/**
 * Builds the early-injection script (`injectedJavaScriptBeforeContentLoaded`)
 * that passively wraps `window.fetch` and `XMLHttpRequest` to inspect Smartnest
 * JSON responses for account `username`, `apiKey`, and `devices` without ever
 * inspecting request bodies or login password inputs.
 */
export function buildSmartnestBeforeLoadScript(): string {
  return `
(function() {
  if (window.__EN_SN_INTERCEPTOR_INSTALLED__) return;
  window.__EN_SN_INTERCEPTOR_INSTALLED__ = true;

  var state = window.__EN_SN_STATE__ = window.__EN_SN_STATE__ || {
    username: '',
    emailFallback: '',
    apiKey: '',
    devices: [],
    authDetected: false,
    activeProbeStarted: false,
    hamburgerTriggered: false,
    accountNavTriggered: false,
    scannedAccount: false,
    scannedDevices: false,
    accountRouteHint: '',
    devicesRouteHint: '',
    capturedSent: false,
    lastStage: 'waiting_login'
  };

  function postToApp(payload) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    } catch (e) {}
  }

  // Suppress blocking window.alert on Smartnest (e.g., "Please verify your e-mail address...")
  // so synchronous modal alerts on '/account' never freeze background DOM scanning.
  try {
    var origAlert = typeof window.alert === 'function' ? window.alert : null;
    window.__EN_SN_ORIG_ALERT__ = origAlert;
    window.__EN_SN_ALERT_PATCHED__ = true;
    window.alert = function(msg) {
      var alertText = String(msg == null ? '' : msg).trim();
      var currentPath = String((window.location && window.location.pathname) || '').toLowerCase();
      var isLoginView = /\\/(login|signin|sign-in|register|signup|forgot|reset)\\b/i.test(currentPath);
      var isVerifyReminder = /verify\\s+your\\s+e-?mail|e-?mail.*verif|unverified|confirm\\s+your\\s+e-?mail/i.test(alertText);
      if (isVerifyReminder || state.authDetected || !isLoginView) {
        postToApp({
          type: 'SMARTNEST_NOTICE',
          noticeCode: isVerifyReminder ? 'email_verify_suppressed' : 'alert_suppressed',
          message: alertText
        });
        return;
      }
      if (origAlert) {
        return origAlert.apply(window, arguments);
      }
    };
  } catch (e) {}

  function notifyAuthDetected() {
    if (state.authDetected) return;
    state.authDetected = true;
    postToApp({
      type: 'SMARTNEST_AUTH_DETECTED',
      url: String(window.location.href || '')
    });
  }

  function isValidSnUsername(val) {
    if (typeof val !== 'string') return false;
    var clean = val.trim();
    if (/^(loading(?:\\.{0,3})?|fetching(?:\\.{0,3})?|please\\s*wait(?:\\.{0,3})?|wait(?:\\.{0,3})?|pending|syncing|null|undefined|none|n\\/a|na|not\\s*verified|unverified|verified|verify|verify\\s*e-?mail|username\\s*:?|user\\s*name\\s*:?|name\\s*:?|e-?mail\\s*:?|api[-_\\s]?key\\s*:?|update\\s*info|update|delete\\s*account|delete|upgrade|basic|monthly\\s*report|monthly|report|my\\s*account|account|currency|timezone|language|plan|limit|devices?|copy|copied|content_copy|edit|save|change|submit|cancel|close|logout|login|password)$/i.test(clean)) {
      return false;
    }
    if (!/^[a-zA-Z0-9._@-]{2,40}$/.test(clean)) return false;
    if (/^[-.:_@]+$/.test(clean)) return false;
    return true;
  }

  function isValidSnApiKey(val) {
    if (typeof val !== 'string') return false;
    return /^[a-f0-9]{32}$/i.test(val.trim());
  }

  function emitPartial(scannedView) {
    postToApp({
      type: 'SMARTNEST_PARTIAL_DATA',
      username: isValidSnUsername(state.username) ? state.username.trim() : undefined,
      apiKey: isValidSnApiKey(state.apiKey) ? state.apiKey.trim() : undefined,
      devices: state.devices.slice(0, 4),
      scannedView: scannedView || 'other',
      accountRouteHint: state.accountRouteHint || undefined,
      devicesRouteHint: state.devicesRouteHint || undefined
    });
  }

  function addDeviceCandidate(id, name) {
    if (!id || typeof id !== 'string') return;
    var clean = id.trim();
    if (clean.length < 12 || clean.length > 64) return;
    if (/^(true|false|null|undefined|application|Bearer)$/i.test(clean)) return;
    for (var i = 0; i < state.devices.length; i++) {
      if (state.devices[i].id === clean) {
        if (name && !state.devices[i].name) state.devices[i].name = String(name).trim();
        return;
      }
    }
    if (state.devices.length < 8) {
      state.devices.push({ id: clean, name: name ? String(name).trim() : undefined });
    }
  }

  function inspectJsonPayload(data, urlHint) {
    if (!data || typeof data !== 'object') return;
    var urlStr = String(urlHint || '').toLowerCase();
    // Never inspect login/register auth mutation responses for raw password echoes
    if (urlStr.indexOf('/login') !== -1 || urlStr.indexOf('/signin') !== -1 || urlStr.indexOf('/register') !== -1) {
      if (isValidSnUsername(data.username)) {
        state.username = data.username.trim();
      }
    }

    if (Array.isArray(data)) {
      for (var i = 0; i < data.length; i++) {
        var item = data[i];
        if (item && typeof item === 'object') {
          var devId = item.deviceId || item.device_id || item._id || item.id;
          if (typeof devId === 'string' && (item.name || item.type || urlStr.indexOf('device') !== -1)) {
            addDeviceCandidate(devId, item.name || item.title);
          }
        }
      }
      return;
    }

    var u = data.username || data.user_name || data.nick || (data.user && (data.user.username || data.user.user_name)) || (data.account && (data.account.username || data.account.user_name));
    if (isValidSnUsername(u)) {
      state.username = u.trim();
    }
    var em = data.email || (data.user && data.user.email) || (data.account && data.account.email);
    if (typeof em === 'string' && em.indexOf('@') !== -1 && isValidSnUsername(em)) {
      state.emailFallback = em.trim();
    }

    // Only extract explicit 32-char hex API key / MQTT broker key fields — NEVER raw 'password' fields
    var k = data.apiKey || data.api_key || data.apikey || data.mqttKey || data.mqtt_key || data.mqttApiKey || data.brokerKey || (urlStr.indexOf('account') !== -1 || urlStr.indexOf('key') !== -1 ? data.key : '') || (data.user && (data.user.apiKey || data.user.api_key || data.user.apikey)) || (data.account && (data.account.apiKey || data.account.api_key || data.account.apikey || data.account.key)) || (data.data && (data.data.apiKey || data.data.api_key || data.data.apikey));
    if (isValidSnApiKey(k)) {
      state.apiKey = k.trim();
      if (!isValidSnUsername(state.username) && isValidSnUsername(state.emailFallback)) {
        state.username = state.emailFallback;
      }
    }

    var devList = data.devices || data.items || (data.data && data.data.devices);
    if (Array.isArray(devList)) {
      state.scannedDevices = true;
      for (var j = 0; j < devList.length; j++) {
        var d = devList[j];
        if (d && typeof d === 'object') {
          var idVal = d.deviceId || d.device_id || d._id || d.id;
          if (typeof idVal === 'string') {
            addDeviceCandidate(idVal, d.name || d.title);
          }
        }
      }
    }

    if (state.username || state.apiKey || state.devices.length > 0) {
      notifyAuthDetected();
      emitPartial(urlStr.indexOf('device') !== -1 ? 'devices' : (urlStr.indexOf('account') !== -1 || urlStr.indexOf('profile') !== -1 ? 'account' : 'other'));
    }

    if (typeof window.__EN_SN_CHECK_STATE__ === 'function') {
      window.__EN_SN_CHECK_STATE__(false);
    }
  }

  window.__EN_SN_INSPECT_JSON__ = inspectJsonPayload;
  window.__EN_SN_ADD_DEVICE__ = addDeviceCandidate;
  window.__EN_SN_POST__ = postToApp;
  window.__EN_SN_NOTIFY_AUTH__ = notifyAuthDetected;
  window.__EN_SN_EMIT_PARTIAL__ = emitPartial;
  window.__EN_SN_VALID_USER__ = isValidSnUsername;
  window.__EN_SN_VALID_KEY__ = isValidSnApiKey;

  // Passive window.fetch wrapper
  if (typeof window.fetch === 'function') {
    var origFetch = window.fetch;
    window.__EN_SN_ORIG_FETCH__ = origFetch;
    window.fetch = function() {
      var args = arguments;
      var urlHint = args[0] && typeof args[0] === 'object' ? args[0].url : args[0];
      return origFetch.apply(this, args).then(function(response) {
        try {
          var cloned = response.clone();
          cloned.json().then(function(json) {
            inspectJsonPayload(json, urlHint);
          }).catch(function() {});
        } catch (e) {}
        return response;
      });
    };
  }

  // Passive XMLHttpRequest wrapper
  if (typeof window.XMLHttpRequest === 'function') {
    var origOpen = XMLHttpRequest.prototype.open;
    var origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url) {
      this.__en_url = url;
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function() {
      var xhr = this;
      xhr.addEventListener('load', function() {
        try {
          if (xhr.responseText && xhr.responseText[0] === '{' || xhr.responseText[0] === '[') {
            var parsed = JSON.parse(xhr.responseText);
            inspectJsonPayload(parsed, xhr.__en_url);
          }
        } catch (e) {}
      });
      return origSend.apply(this, arguments);
    };
  }

  // Hook SPA route transitions so post-login redirects fire immediately
  try {
    var origPush = window.history && window.history.pushState;
    var origReplace = window.history && window.history.replaceState;
    if (typeof origPush === 'function') {
      window.history.pushState = function() {
        var r = origPush.apply(this, arguments);
        setTimeout(function() {
          if (typeof window.__EN_SN_CHECK_STATE__ === 'function') window.__EN_SN_CHECK_STATE__(false);
        }, 50);
        return r;
      };
    }
    if (typeof origReplace === 'function') {
      window.history.replaceState = function() {
        var r = origReplace.apply(this, arguments);
        setTimeout(function() {
          if (typeof window.__EN_SN_CHECK_STATE__ === 'function') window.__EN_SN_CHECK_STATE__(false);
        }, 50);
        return r;
      };
    }
    window.addEventListener('popstate', function() {
      if (typeof window.__EN_SN_CHECK_STATE__ === 'function') window.__EN_SN_CHECK_STATE__(false);
    });
    window.addEventListener('hashchange', function() {
      if (typeof window.__EN_SN_CHECK_STATE__ === 'function') window.__EN_SN_CHECK_STATE__(false);
    });
  } catch (e) {}
})();
true;
`;
}

/**
 * Builds the post-load DOM & storage scanner script (`injectedJavaScript`)
 * that inspects `localStorage`/`sessionStorage` and rendered Smartnest account/device
 * elements via `MutationObserver` and exposes `window.__ELECTRONOVA_SMARTNEST_EXTRACT_NOW__(manual)`.
 */
export function buildSmartnestDomScannerScript(): string {
  return `
(function() {
  var state = window.__EN_SN_STATE__ = window.__EN_SN_STATE__ || {
    username: '',
    apiKey: '',
    devices: [],
    capturedSent: false,
    lastStage: 'waiting_login'
  };

  var postToApp = window.__EN_SN_POST__ || function(payload) {
    try {
      if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    } catch (e) {}
  };

  if (!window.__EN_SN_ALERT_PATCHED__) {
    try {
      var fallbackOrigAlert = typeof window.alert === 'function' ? window.alert : null;
      window.__EN_SN_ALERT_PATCHED__ = true;
      window.alert = function(msg) {
        var alertText = String(msg == null ? '' : msg).trim();
        var currentPath = String((window.location && window.location.pathname) || '').toLowerCase();
        var isLoginView = /\\/(login|signin|sign-in|register|signup|forgot|reset)\\b/i.test(currentPath);
        var isVerifyReminder = /verify\\s+your\\s+e-?mail|e-?mail.*verif|unverified|confirm\\s+your\\s+e-?mail/i.test(alertText);
        if (isVerifyReminder || state.authDetected || !isLoginView) {
          postToApp({
            type: 'SMARTNEST_NOTICE',
            noticeCode: isVerifyReminder ? 'email_verify_suppressed' : 'alert_suppressed',
            message: alertText
          });
          return;
        }
        if (fallbackOrigAlert) {
          return fallbackOrigAlert.apply(window, arguments);
        }
      };
    } catch (e) {}
  }

  var addDeviceCandidate = window.__EN_SN_ADD_DEVICE__ || function(id, name) {
    if (!id || typeof id !== 'string') return;
    var clean = id.trim();
    if (clean.length < 12 || clean.length > 64) return;
    for (var i = 0; i < state.devices.length; i++) {
      if (state.devices[i].id === clean) return;
    }
    if (state.devices.length < 8) {
      state.devices.push({ id: clean, name: name ? String(name).trim() : undefined });
    }
  };

  var inspectJson = window.__EN_SN_INSPECT_JSON__ || function() {};
  var notifyAuthDetected = window.__EN_SN_NOTIFY_AUTH__ || function() {
    if (state.authDetected) return;
    state.authDetected = true;
    postToApp({ type: 'SMARTNEST_AUTH_DETECTED', url: String(window.location.href || '') });
  };
  var isValidSnUsername = window.__EN_SN_VALID_USER__ || function(val) {
    if (typeof val !== 'string') return false;
    var clean = val.trim();
    if (/^(loading(?:\\.{0,3})?|fetching(?:\\.{0,3})?|please\\s*wait(?:\\.{0,3})?|wait(?:\\.{0,3})?|pending|syncing|null|undefined|none|n\\/a|na|not\\s*verified|unverified|verified|verify|verify\\s*e-?mail|username\\s*:?|user\\s*name\\s*:?|name\\s*:?|e-?mail\\s*:?|api[-_\\s]?key\\s*:?|update\\s*info|update|delete\\s*account|delete|upgrade|basic|monthly\\s*report|monthly|report|my\\s*account|account|currency|timezone|language|plan|limit|devices?|copy|copied|content_copy|edit|save|change|submit|cancel|close|logout|login|password)$/i.test(clean)) {
      return false;
    }
    if (!/^[a-zA-Z0-9._@-]{2,40}$/.test(clean)) return false;
    if (/^[-.:_@]+$/.test(clean)) return false;
    return true;
  };
  var isValidSnApiKey = window.__EN_SN_VALID_KEY__ || function(val) {
    if (typeof val !== 'string') return false;
    return /^[a-f0-9]{32}$/i.test(val.trim());
  };

  var emitPartial = window.__EN_SN_EMIT_PARTIAL__ || function(scannedView) {
    postToApp({
      type: 'SMARTNEST_PARTIAL_DATA',
      username: isValidSnUsername(state.username) ? state.username.trim() : undefined,
      apiKey: isValidSnApiKey(state.apiKey) ? state.apiKey.trim() : undefined,
      devices: state.devices.slice(0, 4),
      scannedView: scannedView || 'other',
      accountRouteHint: state.accountRouteHint || undefined,
      devicesRouteHint: state.devicesRouteHint || undefined
    });
  };
  var hasStorageSession = false;

  function scanWebStorage() {
    var stores = [];
    try { if (window.localStorage) stores.push(window.localStorage); } catch (e) {}
    try { if (window.sessionStorage) stores.push(window.sessionStorage); } catch (e) {}

    for (var s = 0; s < stores.length; s++) {
      var store = stores[s];
      try {
        for (var i = 0; i < store.length; i++) {
          var key = store.key(i);
          if (!key) continue;
          var val = store.getItem(key);
          if (!val) continue;
          var lowerKey = key.toLowerCase();

          if (/^(auth|session|jwt|user_session|smartnest_session)$/i.test(lowerKey) && val.length > 8) {
            hasStorageSession = true;
          }
          if ((lowerKey === 'username' || lowerKey === 'smartnest_username' || lowerKey === 'user_name') && val[0] !== '{' && isValidSnUsername(val)) {
            state.username = val.trim();
            hasStorageSession = true;
          }
          if ((lowerKey === 'apikey' || lowerKey === 'api_key' || lowerKey === 'smartnest_api_key' || lowerKey === 'mqtt_key') && val[0] !== '{' && isValidSnApiKey(val)) {
            state.apiKey = val.trim();
            hasStorageSession = true;
          }

          if (val[0] === '{' || val[0] === '[') {
            try {
              inspectJson(JSON.parse(val), key);
            } catch (e) {}
          }
        }
      } catch (e) {}
    }
  }

  function getAncestorContextText(el) {
    var parts = [];
    try {
      var idAttr = el.getAttribute && (el.getAttribute('id') || '');
      var nameAttr = el.getAttribute && (el.getAttribute('name') || el.getAttribute('formcontrolname') || el.getAttribute('placeholder') || '');
      if (idAttr) {
        parts.push(idAttr);
        var explicitLbl = el.ownerDocument && el.ownerDocument.querySelector('label[for="' + idAttr.replace(/"/g, '') + '"]');
        if (explicitLbl) parts.push(explicitLbl.innerText || explicitLbl.textContent || '');
      }
      if (nameAttr) parts.push(nameAttr);
      var prev = el.previousElementSibling;
      if (prev) parts.push(prev.innerText || prev.textContent || '');
      var node = el.parentElement;
      var depth = 0;
      while (node && depth < 3) {
        var txt = String(node.innerText || node.textContent || '');
        if (txt.length <= 260) parts.push(txt);
        if (node.previousElementSibling) {
          var pTxt = String(node.previousElementSibling.innerText || node.previousElementSibling.textContent || '');
          if (pTxt.length <= 140) parts.push(pTxt);
        }
        node = node.parentElement;
        depth++;
      }
    } catch (e) {}
    return parts.join(' ').toLowerCase();
  }

  function scanContainer(rootDoc, isLoginPage) {
    if (!rootDoc || !rootDoc.querySelectorAll) return;
    var bodyEl = rootDoc.body || rootDoc;

    // Discover same-origin Account & Devices route links for background sync.
    // IMPORTANT: On Smartnest, '/profile' renders 'My devices', NOT Account/API Key!
    var anchors = rootDoc.querySelectorAll('a[href]');
    for (var aIdx = 0; aIdx < anchors.length; aIdx++) {
      var aEl = anchors[aIdx];
      var rawHref = aEl.getAttribute('href') || '';
      var aText = String(aEl.innerText || aEl.textContent || '').trim();
      if (!rawHref || rawHref === '#' || /^javascript:/i.test(rawHref)) continue;
      var fullHref = '';
      try { fullHref = new URL(rawHref, window.location.origin).toString(); } catch (e) {}
      if (!fullHref || fullHref.indexOf(window.location.origin) !== 0) continue;
      if (/logout|signout|login|register|delete|remove/i.test(fullHref) || /logout|sign\s*out|delete/i.test(aText)) continue;

      var fullPath = '';
      try { fullPath = new URL(fullHref).pathname.toLowerCase(); } catch (e) {}

      // Exclude '/profile' from accountRouteHint because '/profile' is Smartnest's devices page
      if (
        !state.accountRouteHint &&
        fullPath !== '/profile' &&
        (/\\/(account|my-?account|account-?settings|apikey|api-?key|settings|user)(\\/|$|\\?)/i.test(fullHref) ||
          /^(account|my\\s*account|api\\s*key|settings)$/i.test(aText))
      ) {
        state.accountRouteHint = fullHref;
      }
      if (!state.devicesRouteHint && /\\/(profile|devices?|dashboard|home|things)(\\/|$|\\?)/i.test(fullHref)) {
        state.devicesRouteHint = fullHref;
      }
    }

    function isInteractiveControlElement(el) {
      if (!el) return false;
      var tag = String(el.tagName || '').toLowerCase();
      if (tag === 'button' || tag === 'a' || tag === 'select' || tag === 'option') return true;
      var role = String((el.getAttribute && el.getAttribute('role')) || '').toLowerCase();
      if (role === 'button' || role === 'link' || role === 'menuitem') return true;
      var inpType = tag === 'input' ? String((el.getAttribute && el.getAttribute('type')) || '').toLowerCase() : '';
      if (inpType === 'submit' || inpType === 'button' || inpType === 'reset') return true;
      return false;
    }

    function isInsideInteractiveControl(el) {
      var curr = el;
      for (var d = 0; d < 4 && curr; d++) {
        if (isInteractiveControlElement(curr)) return true;
        curr = curr.parentElement;
      }
      return false;
    }

    // 1. Check data-* attributes, inputs, code/span/p blocks & copy buttons outside login forms (never input[type="password"])
    var inputs = rootDoc.querySelectorAll('input:not([type="password"]), textarea, code, pre, button, [role="button"], [data-api-key], [data-username], [data-device-id], [data-clipboard-text], [data-copy], [onclick]');
    for (var i = 0; i < inputs.length; i++) {
      var el = inputs[i];
      var dataUser = el.getAttribute && el.getAttribute('data-username');
      var dataKey = el.getAttribute && el.getAttribute('data-api-key');
      var dataDev = el.getAttribute && el.getAttribute('data-device-id');
      var clipText = el.getAttribute && (el.getAttribute('data-clipboard-text') || el.getAttribute('data-copy'));
      var onclickText = el.getAttribute && el.getAttribute('onclick');
      if (!isInsideInteractiveControl(el) && isValidSnUsername(dataUser)) state.username = dataUser.trim();
      if (isValidSnApiKey(dataKey)) state.apiKey = dataKey.trim();
      if (dataDev) addDeviceCandidate(dataDev, el.getAttribute('data-device-name') || undefined);

      if (isLoginPage) continue;

      var labelContext = getAncestorContextText(el);
      if (clipText && clipText.trim().length >= 6) {
        if (!state.apiKey && /(?:api[-_\\s]?key|mqtt|\\bkey\\b)/i.test(labelContext)) {
          var clipHex = clipText.match(/\\b([a-f0-9]{32})\\b/i);
          if (clipHex && clipHex[1] && isValidSnApiKey(clipHex[1])) {
            state.apiKey = clipHex[1].trim();
          }
        } else if (/^[a-f0-9]{24}$/i.test(clipText.trim())) {
          addDeviceCandidate(clipText.trim(), undefined);
        }
      }
      if (!state.apiKey && onclickText && /(?:api[-_\\s]?key|copy|clipboard)/i.test(labelContext + ' ' + onclickText)) {
        var onclickHex = onclickText.match(/\\b([a-f0-9]{32})\\b/i);
        if (onclickHex && onclickHex[1] && isValidSnApiKey(onclickHex[1])) {
          state.apiKey = onclickHex[1].trim();
        }
      }

      var val = String(el.value !== undefined && el.value !== '' ? el.value : (el.innerText || el.textContent || '')).trim();
      if (!val || val.length > 160) continue;

      if (!state.apiKey && /(?:api[-_\\s]?key|mqtt\\s*(?:key|pass)|broker\\s*key)/i.test(labelContext)) {
        var valHex32 = val.match(/\\b([a-f0-9]{32})\\b/i);
        if (valHex32 && valHex32[1] && isValidSnApiKey(valHex32[1])) {
          state.apiKey = valHex32[1].trim();
        }
      }

      // Only accept username from explicit text <input name="username"|"id=username"> — never from buttons/links/ancestor card text
      var elTag = String(el.tagName || '').toLowerCase();
      var ownFieldKey = String((el.getAttribute && (el.getAttribute('name') || el.getAttribute('id') || '')) || '').toLowerCase();
      if (
        !state.username &&
        elTag === 'input' &&
        !isInsideInteractiveControl(el) &&
        /^(username|user_name|mqtt_user)$/i.test(ownFieldKey) &&
        isValidSnUsername(val)
      ) {
        state.username = val;
      }
    }

    // 1b. Dedicated two-column row/sibling extractor for Smartnest '/account' ("Username:" & "API-key:")
    var sawUsernameRowInDom = false;
    if (!isLoginPage && (!state.apiKey || !state.username)) {
      var labels = rootDoc.querySelectorAll('label, th, td, dt, strong, b, h4, h5, h6, span, p, div');
      for (var lIdx = 0; lIdx < labels.length; lIdx++) {
        var lblEl = labels[lIdx];
        if (isInsideInteractiveControl(lblEl)) continue;
        if (lblEl.children && lblEl.children.length > 2) continue;
        var lblTxt = String(lblEl.innerText || lblEl.textContent || '').trim();
        if (!lblTxt || lblTxt.length > 36) continue;

        var isApiLbl = /^(?:api[-_\\s]?key|mqtt\\s*(?:key|password)|broker\\s*key)\\s*:?$/i.test(lblTxt);
        var isUserLbl = /^username\\s*:?$/i.test(lblTxt);
        if (!isApiLbl && !isUserLbl) continue;

        // Strict immediate-sibling-only extraction for 'Username:' (never walk up to form/card container)
        if (isUserLbl) {
          sawUsernameRowInDom = true;
          if (!state.username) {
            var immediateUserCell = lblEl.nextElementSibling;
            if (!immediateUserCell && lblEl.parentElement) {
              var lblParent = lblEl.parentElement;
              var lblParentTag = String(lblParent.tagName || '').toLowerCase();
              var lblParentTxt = String(lblParent.innerText || lblParent.textContent || '').trim();
              if (
                lblParentTag !== 'form' &&
                lblParentTag !== 'body' &&
                /^username\\s*:?$/i.test(lblParentTxt)
              ) {
                immediateUserCell = lblParent.nextElementSibling;
              }
            }
            if (immediateUserCell && !isInteractiveControlElement(immediateUserCell)) {
              var directInp = immediateUserCell.querySelector && immediateUserCell.querySelector('input:not([type="password"]):not([type="submit"]):not([type="button"]):not([type="reset"])');
              var extractedUserCandidate = '';
              if (directInp && !isInsideInteractiveControl(directInp) && directInp.value) {
                extractedUserCandidate = String(directInp.value).trim();
              } else {
                var hasInteractiveChild = Boolean(
                  immediateUserCell.querySelector &&
                  immediateUserCell.querySelector('button, a, select, option, [role="button"]')
                );
                if (!hasInteractiveChild) {
                  extractedUserCandidate = String(immediateUserCell.innerText || immediateUserCell.textContent || '')
                    .split(/\\r?\\n/)[0]
                    .replace(/^:+\\s*/, '')
                    .trim();
                } else if (immediateUserCell.children) {
                  for (var ucIdx = 0; ucIdx < immediateUserCell.children.length; ucIdx++) {
                    var ucChild = immediateUserCell.children[ucIdx];
                    if (isInteractiveControlElement(ucChild)) continue;
                    var ucTxt = String(ucChild.innerText || ucChild.textContent || '').trim();
                    if (ucTxt) {
                      extractedUserCandidate = ucTxt.split(/\\r?\\n/)[0].replace(/^:+\\s*/, '').trim();
                      break;
                    }
                  }
                }
              }
              if (isValidSnUsername(extractedUserCandidate)) {
                state.username = extractedUserCandidate;
              }
            }
          }
          continue;
        }

        var valueNodes = [];
        if (lblEl.nextElementSibling) {
          valueNodes.push(lblEl.nextElementSibling);
        }
        var currRowNode = lblEl;
        for (var up = 0; up < 2 && currRowNode && currRowNode.parentElement; up++) {
          var rowParent = currRowNode.parentElement;
          var rowTag = String(rowParent.tagName || '').toLowerCase();
          var rowCls = String(rowParent.className && typeof rowParent.className === 'string' ? rowParent.className : '');
          var isRowContainer =
            rowTag === 'tr' ||
            rowTag === 'dl' ||
            /\\b(row|form-group|form-row|field|item|line|grid)\\b/i.test(rowCls) ||
            (rowParent.children && rowParent.children.length === 2);
          if (isRowContainer && rowParent.children && rowParent.children.length >= 2) {
            var passedLabelCol = false;
            for (var cIdx = 0; cIdx < rowParent.children.length; cIdx++) {
              var colChild = rowParent.children[cIdx];
              if (colChild === currRowNode || (colChild.contains && colChild.contains(lblEl))) {
                passedLabelCol = true;
                continue;
              }
              if (passedLabelCol && valueNodes.indexOf(colChild) === -1) {
                valueNodes.push(colChild);
              }
            }
            if (valueNodes.length > 0) break;
          }
          currRowNode = rowParent;
        }

        for (var vIdx = 0; vIdx < valueNodes.length; vIdx++) {
          var sib = valueNodes[vIdx];
          if (!sib) continue;

          if (isApiLbl && !state.apiKey) {
            var candidateEls = [sib];
            if (sib.querySelectorAll) {
              var subEls = sib.querySelectorAll('*');
              for (var seIdx = 0; seIdx < subEls.length; seIdx++) {
                candidateEls.push(subEls[seIdx]);
              }
            }
            for (var ceIdx = 0; ceIdx < candidateEls.length && !state.apiKey; ceIdx++) {
              var cEl = candidateEls[ceIdx];
              var attrBlob = [
                cEl.getAttribute && cEl.getAttribute('data-clipboard-text'),
                cEl.getAttribute && cEl.getAttribute('data-copy'),
                cEl.getAttribute && cEl.getAttribute('data-api-key'),
                cEl.getAttribute && cEl.getAttribute('onclick'),
                cEl.value,
                cEl.innerText || cEl.textContent
              ].join(' ');
              var hex32 = attrBlob.match(/\\b([a-f0-9]{32})\\b/i);
              if (hex32 && hex32[1] && isValidSnApiKey(hex32[1])) {
                state.apiKey = hex32[1].trim();
                break;
              }
            }
          }
        }
      }
    }

    // 2. Scan links and cards for Smartnest 24-hex ObjectIds or device routes
    var links = rootDoc.querySelectorAll('a[href*="device"], [id*="device"], .device-card, .device-item, .card, tr, li');
    for (var j = 0; j < links.length; j++) {
      var node = links[j];
      var href = (node.getAttribute && node.getAttribute('href')) || '';
      var hrefMatch = href.match(/devices?\\/([a-f0-9]{24}|[A-Za-z0-9_-]{14,36})/i);
      if (hrefMatch) {
        var cardTitle = (node.innerText || node.textContent || '').trim().split(/\\r?\\n/)[0];
        addDeviceCandidate(hrefMatch[1], cardTitle);
      }
      var text = String(node.innerText || node.textContent || '');
      var hexMatch = text.match(/\\b([a-f0-9]{24})\\b/i);
      if (hexMatch) {
        var lines = text.trim().split(/\\r?\\n/);
        var firstLine = lines[0] && lines[0].trim() !== hexMatch[1] ? lines[0].trim() : undefined;
        addDeviceCandidate(hexMatch[1], firstLine);
      }
    }

    // 3. Fallback page-wide scan across document.body.innerText (strict 32-hex API-key & non-DOM Username fallback)
    if (!isLoginPage && bodyEl) {
      var bodyText = String(bodyEl.innerText || bodyEl.textContent || '');
      var normalizedBody = bodyText.replace(/\\s+/g, ' ').trim();
      if (!state.apiKey) {
        var mHex32 = normalizedBody.match(/api[-_\\s]?key\\s*:?\\s*([a-f0-9]{32})\\b/i);
        if (mHex32 && mHex32[1] && isValidSnApiKey(mHex32[1])) {
          state.apiKey = mHex32[1].trim();
        }
      }
      if (!state.username && !sawUsernameRowInDom) {
        var mUserLine = bodyText.match(/(?:^|[\\r\\n])\\s*Username\\s*:\\s*\\r?\\n?\\s*([^\\r\\n]+)/i);
        var mUserNorm = normalizedBody.match(/\\bUsername\\s*:\\s*([A-Za-z0-9_.@-]{2,40})\\b/i);
        var rawMatchedUser = (mUserLine && mUserLine[1]) ? mUserLine[1] : (mUserNorm && mUserNorm[1] ? mUserNorm[1] : '');
        var cleanMatchedUser = String(rawMatchedUser || '').trim().replace(/\\s+(?:Not\\s+Verified|Verified|Edit|Copy|Update\\s+Info).*$/i, '').trim();
        if (isValidSnUsername(cleanMatchedUser)) {
          state.username = cleanMatchedUser;
        }
      }
    }
  }

  function scanDomForCredentialsAndDevices() {
    if (!document || !document.body) return;
    var pathAndHash = String((window.location.pathname || '') + (window.location.hash || '')).toLowerCase();
    var isLoginPage = /login|signin|sign-in|register|signup|forgot|reset/i.test(pathAndHash);

    // If landed on bare marketing homepage without login form or session, auto-follow login link once
    if (!state.authDetected && !isLoginPage && (window.location.pathname === '/' || window.location.pathname === '')) {
      var hasLoginInput = document.querySelectorAll('form input').length >= 2;
      var hasLogoutLink = Boolean(document.querySelector('a[href*="logout"], a[href*="signout"]'));
      if (!hasLoginInput && !hasLogoutLink && !window.__EN_SN_JUMPED_LOGIN__) {
        var loginLink = document.querySelector('a[href*="login"], a[href*="signin"], a[href*="/app"]');
        if (loginLink && loginLink.href) {
          window.__EN_SN_JUMPED_LOGIN__ = true;
          window.location.replace(loginLink.href);
          return;
        }
      }
    }

    scanContainer(document, isLoginPage);

    // Note: on Smartnest, '/profile' is the My devices dashboard, whereas '/account' is Account/API Key
    if (/\\/(account|my-?account|account-?settings|apikey|api-?key)(\\/|$)/i.test(pathAndHash)) {
      state.scannedAccount = true;
    }
    if (/\\/(profile|devices?|dashboard|home|things)(\\/|$)/i.test(pathAndHash)) {
      state.scannedDevices = true;
    }

    var isAuthenticatedRoute = !isLoginPage && /\\/(profile|devices?|dashboard|account|settings|groups|notifications|apikey|home|things)\\b/i.test(pathAndHash);
    var hasLogoutDom = !isLoginPage && Boolean(document.querySelector('a[href*="logout"], a[href*="signout"]'));
    if (isAuthenticatedRoute || hasLogoutDom || hasStorageSession || state.apiKey || state.devices.length > 0) {
      notifyAuthDetected();
    }
  }

  function clickAccountMenuItemInDom() {
    if (!document || !document.querySelectorAll || state.apiKey) return false;
    var currentPath = String(window.location.pathname || '').toLowerCase();
    var candidates = document.querySelectorAll('a, button, [role="menuitem"], [role="button"], .nav-link, .dropdown-item, li');
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      var txt = String(el.innerText || el.textContent || '').trim();
      var rawHref = (el.getAttribute && el.getAttribute('href')) || '';
      var aria = (el.getAttribute && el.getAttribute('aria-label')) || '';
      if (/logout|sign\s*out|delete|remove|register|sign\s*up|alexa|google/i.test(txt + ' ' + rawHref)) continue;

      var fullHref = '';
      var targetPath = '';
      if (rawHref && rawHref !== '#' && !/^javascript:/i.test(rawHref)) {
        try {
          var parsedUrl = new URL(rawHref, window.location.origin);
          if (parsedUrl.origin === window.location.origin) {
            fullHref = parsedUrl.toString();
            targetPath = parsedUrl.pathname.toLowerCase();
          }
        } catch (e) {}
      }

      if (targetPath === '/profile' || (targetPath && targetPath === currentPath)) continue;

      var hrefMatchesAccount = Boolean(targetPath && /\\/(account|my-?account|user|apikey|api-?key|settings)(\\/|$)/i.test(targetPath));
      var textMatchesAccount = /^(account|my\\s*account|account\\s*settings|api\\s*key|api|user\\s*settings)$/i.test(txt) || /^(account|api\\s*key)$/i.test(aria);

      if (hrefMatchesAccount || textMatchesAccount) {
        if (fullHref) {
          state.accountRouteHint = fullHref;
        }
        try { el.click(); } catch (e) {}
        if (fullHref) {
          setTimeout(function() {
            if (!state.apiKey && window.location.href !== fullHref) {
              window.location.href = fullHref;
            }
          }, 300);
        }
        return true;
      }
    }
    return false;
  }

  function triggerHamburgerAndOpenAccount() {
    if (state.apiKey || !document || !document.body) return;
    if (/^\\/(account|my-?account|apikey|api-?key)(\\/|$)/i.test(String(window.location.pathname || ''))) {
      scanContainer(document, false);
      return;
    }

    // 1. Try clicking Account link/item directly if already rendered in navbar/drawer DOM
    if (!state.accountNavTriggered && clickAccountMenuItemInDom()) {
      state.accountNavTriggered = true;
      return;
    }

    // 2. Open top-right hamburger / drawer toggle button ('☰'), then click Account
    if (!state.hamburgerTriggered) {
      var toggles = document.querySelectorAll(
        'button.navbar-toggler, [data-toggle="collapse"], [data-bs-toggle="collapse"], [data-target*="nav"], [data-bs-target*="nav"], .sidenav-trigger, .hamburger, .menu-toggle, [aria-label*="menu" i], [aria-label*="navigation" i], header button, nav button, header a, nav a'
      );
      for (var tIdx = 0; tIdx < toggles.length; tIdx++) {
        var btn = toggles[tIdx];
        var btnTxt = String(btn.innerText || btn.textContent || '').trim();
        var btnHtml = String(btn.innerHTML || '').toLowerCase();
        var btnHref = (btn.getAttribute && btn.getAttribute('href')) || '';
        if (/logout|sign\s*out/i.test(btnTxt + ' ' + btnHref)) continue;
        var looksLikeMenu =
          btn.classList && (btn.classList.contains('navbar-toggler') || btn.classList.contains('sidenav-trigger') || btn.classList.contains('hamburger')) ||
          btnTxt === '☰' ||
          btnTxt.toLowerCase() === 'menu' ||
          /fa-bars|menu|navbar-toggler-icon|hamburger|<svg|icon-bar/i.test(btnHtml);
        if (looksLikeMenu) {
          state.hamburgerTriggered = true;
          try { btn.click(); } catch (e) {}
          break;
        }
      }

      setTimeout(function() {
        if (state.apiKey) return;
        scanContainer(document, false);
        if (!state.accountNavTriggered && clickAccountMenuItemInDom()) {
          state.accountNavTriggered = true;
        }
        setTimeout(function() {
          evaluateAndNotify(false);
        }, 450);
      }, 280);
    }
  }

  window.__EN_SN_OPEN_ACCOUNT__ = triggerHamburgerAndOpenAccount;

  function runActiveBackgroundProbes() {
    if (state.activeProbeStarted || !state.authDetected) return;
    var fetchFn = window.__EN_SN_ORIG_FETCH__ || window.fetch;
    state.activeProbeStarted = true;

    // Immediately trigger hamburger -> Account navigation if on '/profile' without apiKey
    if (!state.apiKey) {
      setTimeout(function() {
        triggerHamburgerAndOpenAccount();
      }, 150);
    }

    if (typeof fetchFn !== 'function') return;

    var accountPaths = [];
    if (state.accountRouteHint) accountPaths.push(state.accountRouteHint);
    accountPaths.push('/account', '/myAccount', '/user', '/settings', '/api/account', '/api/user', '/api/users/me', '/app/account');

    var devicePaths = [];
    if (state.devicesRouteHint) devicePaths.push(state.devicesRouteHint);
    devicePaths.push('/profile', '/devices', '/api/devices', '/api/user/devices');

    function probeUrl(targetPath, viewKind) {
      var url = targetPath.indexOf('http') === 0 ? targetPath : (window.location.origin + targetPath);
      return fetchFn(url, {
        method: 'GET',
        credentials: 'include',
        headers: { 'Accept': 'application/json, text/html;q=0.9' }
      }).then(function(res) {
        if (!res || !res.ok) return;
        var finalUrl = String(res.url || url).toLowerCase();
        if (/login|signin|register/i.test(finalUrl)) return;
        var ct = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
        return res.text().then(function(txt) {
          if (!txt) return;
          var trimmed = txt.trim();
          if (ct.indexOf('json') !== -1 || trimmed[0] === '{' || trimmed[0] === '[') {
            try { inspectJson(JSON.parse(trimmed), url); } catch (e) {}
          } else if (typeof DOMParser === 'function' && trimmed.indexOf('<') !== -1) {
            try {
              var doc = new DOMParser().parseFromString(trimmed, 'text/html');
              scanContainer(doc, false);
            } catch (e) {}
          }
          if (viewKind === 'account' && isValidSnUsername(state.username) && isValidSnApiKey(state.apiKey)) {
            state.scannedAccount = true;
          }
          if (viewKind === 'devices') state.scannedDevices = true;
          emitPartial(viewKind);
        });
      }).catch(function() {});
    }

    var tasks = [];
    for (var i = 0; i < accountPaths.length; i++) {
      tasks.push(probeUrl(accountPaths[i], 'account'));
    }
    for (var j = 0; j < devicePaths.length; j++) {
      tasks.push(probeUrl(devicePaths[j], 'devices'));
    }
    Promise.all(tasks).then(function() {
      state.scannedDevices = true;
      emitPartial('devices');
      evaluateAndNotify(false);
    });
  }

  function evaluateAndNotify(isManualTrigger) {
    scanWebStorage();
    scanDomForCredentialsAndDevices();

    if (!isValidSnUsername(state.username)) {
      state.username = '';
    }
    if (!isValidSnApiKey(state.apiKey)) {
      state.apiKey = '';
    }

    var hasUser = isValidSnUsername(state.username);
    var hasKey = isValidSnApiKey(state.apiKey);
    var devCount = state.devices.length;

    if (hasUser || hasKey || devCount > 0 || state.accountRouteHint || state.devicesRouteHint) {
      var viewHint = state.scannedDevices ? 'devices' : (state.scannedAccount ? 'account' : 'other');
      emitPartial(viewHint);
    }

    if (hasUser && hasKey && window.__EN_SN_HYDRATION_TIMER__ && typeof window.clearInterval === 'function') {
      window.clearInterval(window.__EN_SN_HYDRATION_TIMER__);
      window.__EN_SN_HYDRATION_TIMER__ = null;
    }

    if (state.authDetected && (!hasUser || !hasKey || (!devCount && !state.scannedDevices))) {
      runActiveBackgroundProbes();
    }

    if (hasUser && hasKey && (devCount > 0 || state.scannedDevices || isManualTrigger)) {
      if (!state.capturedSent || isManualTrigger) {
        state.capturedSent = true;
        state.lastStage = 'captured';
        if (window.__EN_SN_HYDRATION_TIMER__ && typeof window.clearInterval === 'function') {
          window.clearInterval(window.__EN_SN_HYDRATION_TIMER__);
          window.__EN_SN_HYDRATION_TIMER__ = null;
        }
        postToApp({
          type: 'SMARTNEST_STATUS',
          stage: 'captured',
          hasUsername: true,
          hasApiKey: true,
          deviceCount: devCount
        });
        postToApp({
          type: 'SMARTNEST_CAPTURED',
          username: state.username,
          apiKey: state.apiKey,
          devices: state.devices.slice(0, 4)
        });
      }
      return;
    }

    var nextStage = (state.authDetected || hasUser || hasKey || devCount > 0) ? 'extracting' : 'waiting_login';
    if (isManualTrigger) {
      postToApp({
        type: 'SMARTNEST_STATUS',
        stage: (hasUser || hasKey || devCount > 0) ? 'incomplete' : 'waiting_login',
        hasUsername: hasUser,
        hasApiKey: hasKey,
        deviceCount: devCount
      });
      return;
    }

    if (nextStage !== state.lastStage) {
      state.lastStage = nextStage;
      postToApp({
        type: 'SMARTNEST_STATUS',
        stage: nextStage,
        hasUsername: hasUser,
        hasApiKey: hasKey,
        deviceCount: devCount
      });
    }
  }

  window.__EN_SN_CHECK_STATE__ = evaluateAndNotify;
  window.__ELECTRONOVA_SMARTNEST_EXTRACT_NOW__ = function() {
    evaluateAndNotify(true);
  };

  evaluateAndNotify(false);

  if (typeof MutationObserver === 'function' && document.body && !window.__EN_SN_OBSERVER_INSTALLED__) {
    window.__EN_SN_OBSERVER_INSTALLED__ = true;
    var debounceTimer = null;
    var observer = new MutationObserver(function() {
      if (state.capturedSent) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function() {
        evaluateAndNotify(false);
      }, 200);
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true
    });
  }

  // 400ms retry poll while '/account' hydrates async fields (e.g., replacing "loading" with real username & 32-hex API-key)
  if (
    !state.capturedSent &&
    !window.__EN_SN_HYDRATION_TIMER__ &&
    typeof window.setInterval === 'function' &&
    (!isValidSnUsername(state.username) || !isValidSnApiKey(state.apiKey))
  ) {
    var hydrationTicks = 0;
    window.__EN_SN_HYDRATION_TIMER__ = window.setInterval(function() {
      hydrationTicks += 1;
      if (state.capturedSent || hydrationTicks > 30) {
        if (window.__EN_SN_HYDRATION_TIMER__ && typeof window.clearInterval === 'function') {
          window.clearInterval(window.__EN_SN_HYDRATION_TIMER__);
          window.__EN_SN_HYDRATION_TIMER__ = null;
        }
        return;
      }
      evaluateAndNotify(false);
    }, 400);
  }
})();
true;
`;
}
