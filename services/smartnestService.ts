import { translate } from '../i18n';
import type {
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareInboundMessage,
  SmartnestOutletMap,
} from '../types';
import type { OutboundHardwareCommand } from './deviceConnectionService';

/**
 * Default Smartnest WSS endpoint (or WSS-to-TCP bridge endpoint forwarding to smartnest.cz:1883).
 */
export const SMARTNEST_DEFAULT_ENDPOINT = 'wss://smartnest.cz/mqtt';

export const SMARTNEST_DEFAULT_OUTLET_IDS: SmartnestOutletMap = {
  '1': '',
  '2': '',
  '3': '',
  '4': '',
};

export interface SmartnestOutboundDirective {
  channelNumber: 1 | 2 | 3 | 4;
  outletDeviceId: string;
  topic: string;
  payload: 'ON' | 'OFF';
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
 * Normalizes a partial Smartnest outlet map into a complete 4-channel map ('1'..'4').
 */
export function normalizeSmartnestOutletMap(
  map?: Partial<SmartnestOutletMap>
): SmartnestOutletMap {
  return {
    '1': (map?.['1'] ?? '').trim(),
    '2': (map?.['2'] ?? '').trim(),
    '3': (map?.['3'] ?? '').trim(),
    '4': (map?.['4'] ?? '').trim(),
  };
}

/**
 * Resolves the MQTT clientId for Smartnest connections.
 * Prefers the 4th configured outlet Device ID ('4'), falling back to the
 * last non-empty Device ID ('3', '2', '1') so the mobile app does not
 * collide with an ESP32 using channel 1 as its MQTT clientId.
 */
export function resolveSmartnestClientId(
  outletMap?: Partial<SmartnestOutletMap>
): string | undefined {
  const map = normalizeSmartnestOutletMap(outletMap);
  for (const key of ['4', '3', '2', '1'] as const) {
    if (map[key]) {
      return map[key];
    }
  }
  return undefined;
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
 * Subscribes to:
 * - `<outletDeviceId>/report/powerState` (physical ESP32 button changes & firmware state reports)
 * - `<outletDeviceId>/directive/powerState` (Alexa, Google Home, or Smartnest web app commands)
 * - `<outletDeviceId>/report/online` (ESP32 LWT / availability reports)
 */
export function buildSmartnestSubscriptionTopics(
  outletMap?: Partial<SmartnestOutletMap>
): string[] {
  const map = normalizeSmartnestOutletMap(outletMap);
  const topics: string[] = [];

  for (const ch of ['1', '2', '3', '4'] as const) {
    const devId = map[ch];
    if (!devId) continue;
    topics.push(buildSmartnestReportTopic(devId));
    topics.push(buildSmartnestCommandTopic(devId));
    topics.push(`${devId}/report/online`);
  }

  return topics;
}

/**
 * Translates an outbound app command (single outlet or Master Power sweep)
 * into 1 or more Smartnest MQTT directives (`<outletDeviceId>/directive/powerState` -> `"ON"` / `"OFF"`).
 */
export function buildSmartnestDirectivesForCommand(
  command: OutboundHardwareCommand,
  outletMap?: Partial<SmartnestOutletMap>
): SmartnestOutboundDirective[] {
  const map = normalizeSmartnestOutletMap(outletMap);
  const payload: 'ON' | 'OFF' = command.targetState ? 'ON' : 'OFF';
  const directives: SmartnestOutboundDirective[] = [];

  if (command.targetType === 'outlet' && command.channelNumber) {
    const key = String(command.channelNumber) as '1' | '2' | '3' | '4';
    const devId = map[key];
    if (devId) {
      directives.push({
        channelNumber: command.channelNumber,
        outletDeviceId: devId,
        topic: buildSmartnestCommandTopic(devId),
        payload,
      });
    }
    return directives;
  }

  if (command.targetType === 'master') {
    const targetChannels = command.channelNumbers ?? [1, 2, 3, 4];
    for (const ch of targetChannels) {
      const key = String(ch) as '1' | '2' | '3' | '4';
      const devId = map[key];
      if (devId) {
        directives.push({
          channelNumber: ch,
          outletDeviceId: devId,
          topic: buildSmartnestCommandTopic(devId),
          payload,
        });
      }
    }
  }

  return directives;
}

/**
 * Parses an inbound Smartnest MQTT frame (`<outletDeviceId>/report/powerState` or
 * `<outletDeviceId>/directive/powerState` with payload `"ON"` / `"OFF"`) and maps it
 * back to the corresponding strip channel (1..4).
 */
export function parseSmartnestInboundMessage(
  topic: string,
  rawPayload: string,
  outletMap?: Partial<SmartnestOutletMap>
): HardwareInboundMessage | null {
  if (!topic) return null;
  const match = topic
    .trim()
    .match(/^([^/]+)\/(report|directive)\/(powerState|online)$/i);
  if (!match) return null;

  const deviceId = match[1].trim();
  const kind = match[2].toLowerCase() as 'report' | 'directive';
  const property = match[3].toLowerCase();
  const timestamp = new Date().toISOString();

  const map = normalizeSmartnestOutletMap(outletMap);
  let matchedChannel: 1 | 2 | 3 | 4 | undefined;
  for (const ch of [1, 2, 3, 4] as const) {
    const key = String(ch) as '1' | '2' | '3' | '4';
    if (map[key] && map[key] === deviceId) {
      matchedChannel = ch;
      break;
    }
  }

  const trimmed = rawPayload.trim().toUpperCase();

  if (property === 'online') {
    if (!matchedChannel) return null;
    if (trimmed === 'TRUE' || trimmed === 'ONLINE' || trimmed === '1') {
      return { type: 'device_online', timestamp };
    }
    if (trimmed === 'FALSE' || trimmed === 'OFFLINE' || trimmed === '0') {
      return { type: 'device_offline', timestamp };
    }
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
    origin: kind === 'report' ? 'physical_button' : 'remote_command',
    timestamp,
  };
}
