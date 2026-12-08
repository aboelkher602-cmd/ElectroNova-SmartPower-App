import { AppState, type AppStateStatus } from 'react-native';
import { translate } from '../i18n';
import type {
  CommandResult,
  ConnectionLifecycleState,
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareEventOrigin,
  HardwareInboundMessage,
  HardwareProtocol,
  HardwareSafetyAlert,
  SmartnestOutletMap,
} from '../types';
import { createId } from '../utils/format';
import {
  ensurePersistedSmartnestClientId,
  getHiveMqCloudConfig,
  isLocalLaptopBridgeUrl,
} from './credentialStorage';
import {
  clampPortLimitAmps,
  MAX_PORT_LIMIT_AMPS,
  MAX_TOTAL_STRIP_AMPS,
} from './dailyEnergyService';
import {
  getNativeMqttTcpModule,
  isNativeMqttTcpAvailable,
  subscribeToNativeMqttEvents,
  type NativeMqttTcpModuleLike,
} from './nativeMqttTcpTransport';
import {
  buildSmartnestDirectivesForCommand,
  buildSmartnestReportStateDirectives,
  buildSmartnestSetDevicesDirective,
  buildSmartnestSetLimitsDirective,
  buildSmartnestStatusCheckDirective,
  buildSmartnestSubscriptionTopics,
  buildSmartnestUnlockAllDirective,
  buildSmartnestUnlockPortDirective,
  ESP32_HEARTBEAT_PROBE_MS,
  ESP32_HEARTBEAT_WATCHDOG_MS,
  ESP32_POST_PROBE_GRACE_MS,
  ESP32_TELEMETRY_WATCHDOG_GRACE_MS,
  formatMqttHostPort,
  generateUniqueSmartnestClientId,
  getDedicatedAppSmartnestDeviceId,
  getOrCreateSmartnestMqttClientId,
  getPrimarySmartnestDeviceId,
  isElectroNovaStripSerial,
  isTcpMqttEndpoint,
  isValidAppMqttClientId,
  normalizeSmartnestOutletMap,
  parseSmartnestInboundMessage,
  resolvePrimarySmartnestDeviceId,
  resolveSmartnestClientId,
  resolveSmartnestWssFallbackEndpoint,
  SMARTNEST_APP_DEFAULT_CLIENT_ID,
  SMARTNEST_MIN_PUBLISH_SPACING_MS,
  SMARTNEST_REPORT_STATE_SPACING_MS,
  SMARTNEST_TCP_ENDPOINT,
  smartnestOutletMapToArray,
  validateSmartnestConfig,
  type SmartnestOnlineDevicesInput,
} from './smartnestService';

export {
  ESP32_HEARTBEAT_PROBE_MS,
  ESP32_HEARTBEAT_WATCHDOG_MS,
  ESP32_POST_PROBE_GRACE_MS,
  ESP32_TELEMETRY_WATCHDOG_GRACE_MS,
  type SmartnestOnlineDevicesInput,
};

export const DEFAULT_CLOUD_TRANSPORT_PROTOCOL: HardwareProtocol = 'smartnest';

/**
 * Foreground hardware-alive fail-safe (25 seconds without ANY inbound MQTT
 * message from the ESP32 transitions `isHardwareOnline` to `false` and locks controls).
 * Tolerates Wokwi simulation speed (~30%) and transient Wi-Fi jitter without flapping.
 */
export const HARDWARE_HEARTBEAT_TIMEOUT_MS = 25_000;
/** Background foreground heartbeat check cadence (2.5 seconds). */
export const HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS = 2_500;

export interface ElectronovaCloudTopics {
  cmdTopic: string;
  stateTopic: string;
  statusTopic: string;
  wildcardTopic: string;
}

/**
 * Formats the strictly device-scoped ElectroNova Cloud MQTT topics
 * (`electronova/${deviceId}/cmd`, `/state`, `/status`).
 */
export function buildElectronovaCloudTopics(
  deviceId: string
): ElectronovaCloudTopics {
  const cleanId =
    (deviceId ?? '').trim().replace(/^\/+|\/+$/g, '') || 'unassigned';
  return {
    cmdTopic: `electronova/${cleanId}/cmd`,
    stateTopic: `electronova/${cleanId}/state`,
    statusTopic: `electronova/${cleanId}/status`,
    wildcardTopic: `electronova/${cleanId}/#`,
  };
}

export interface WebSocketLike {
  binaryType?: string;
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null;
  send(data: string | Uint8Array | ArrayBuffer): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (
  url: string,
  protocols?: string | string[]
) => WebSocketLike;

export interface ConnectionDiagnosticLogEntry {
  kind: 'CONN' | 'DROP';
  message: string;
  timestamp: string;
}

export interface ConnectHardwareOptions {
  /** Force a fresh socket handshake even if already connected to the same target. */
  forceReconnect?: boolean;
}

export type InboundMessageListener = (message: HardwareInboundMessage) => void;
export type ConnectionLifecycleListener = (
  state: ConnectionLifecycleState,
  detail?: string
) => void;

export interface OutboundHardwareCommand {
  commandId: string;
  targetType:
    | 'outlet'
    | 'master'
    | 'sync'
    | 'set_limits'
    | 'unlock_port'
    | 'unlock_all'
    | 'set_devices'
    | 'status_check';
  channelNumber?: 1 | 2 | 3 | 4;
  channelNumbers?: (1 | 2 | 3 | 4)[];
  targetState?: boolean;
  portLimits?: [number, number, number, number];
  portIndex?: 0 | 1 | 2 | 3;
  smartnestDeviceIds?:
    | readonly (string | null | undefined)[]
    | Partial<SmartnestOutletMap>;
  /** True when triggered explicitly by a manual user Refresh action */
  manual?: boolean;
}

export const SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS = 25_000;

/**
 * Exponential reconnect backoff defaults: 5s -> 10s -> 20s -> 30s cap
 * so unreachable endpoints never spam logs or block the JS thread.
 */
export const DEFAULT_RECONNECT_BASE_DELAY_MS = 5_000;
export const SMARTNEST_RATE_LIMIT_COOLDOWN_MS = 10_000;
export const MAX_RECONNECT_DELAY_MS = 30_000;

export type ActiveTransportKind = 'none' | 'native-tcp' | 'websocket';

export interface MqttConnectAttemptDetails {
  timestamp: string;
  transport: 'native-tcp' | 'websocket' | 'bridge';
  protocol: HardwareProtocol;
  endpointUrl: string;
  hostPort: string;
  clientId: string;
  username: string;
  primaryDeviceId: string;
  deviceIds: [string, string, string, string];
  outcome: 'connecting' | 'connected' | 'rejected' | 'error' | 'timeout';
  returnCode?: number;
  reason?: string;
}

export function formatMqttConnectAttemptSummary(
  attempt: MqttConnectAttemptDetails | null | undefined
): string {
  if (!attempt) return '';
  const rcPart =
    attempt.returnCode !== undefined ? ` rc=${attempt.returnCode}` : '';
  const reasonPart = attempt.reason ? ` reason="${attempt.reason}"` : '';
  return `clientId="${attempt.clientId}" username="${attempt.username}" host="${attempt.hostPort}" transport="${attempt.transport}" deviceIds=[${attempt.deviceIds.join(',')}]${rcPart}${reasonPart}`;
}

export type EspOnlineListener = (
  espOnline: boolean,
  lastHeartbeatMs: number | null
) => void;

export interface IDeviceConnectionService {
  getLifecycleState(): ConnectionLifecycleState;
  getLastError(): string | null;
  getActiveConfig(): HardwareConnectionConfig | null;
  getActiveTransportKind(): ActiveTransportKind;
  getResolvedEndpointUrl(): string | null;
  getActiveClientId(): string | null;
  getLastConnectAttempt(): MqttConnectAttemptDetails | null;
  isNetworkReachable(): boolean;
  isMqttConnected(): boolean;
  isEspOnline(): boolean;
  getLastEspHeartbeatMs(): number | null;
  getLastTelemetryAtMs(): number | null;
  hasRecentTelemetry(nowMs?: number): boolean;
  getSmartnestDeviceOnlineMap(): Record<string, boolean>;
  getHardwareOfflineReason(): string | null;
  getLastPublishAtMs(): number;
  markEspHeartbeat(nowMs?: number): void;
  markHardwareHeartbeatTimedOut(reason?: string): void;
  setEspOnline(online: boolean, reason?: string): void;
  checkEspHeartbeatWatchdog(nowMs?: number): boolean;
  canSendCommandWithGrace(nowMs?: number): {
    allowed: boolean;
    mqttConnected: boolean;
    espOnline: boolean;
    hardwareOfflineReason: string | null;
    shouldProbeStatus: boolean;
  };
  setNetworkReachability(isOnline: boolean, reason?: string): void;
  notifyAppStateChange(nextState: AppStateStatus): void;
  getDiagnosticLogs(): ConnectionDiagnosticLogEntry[];
  clearDiagnosticLogs(): void;
  logDiagnostic(kind: 'CONN' | 'DROP', message: string): void;
  connect(
    config: HardwareConnectionConfig,
    credentials?: HardwareCredentials,
    options?: ConnectHardwareOptions
  ): Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  disconnect(reason?: string): void;
  publishCommand(command: OutboundHardwareCommand): Promise<CommandResult<void>>;
  publishRawDirective(
    topic: string,
    payload: string
  ): Promise<CommandResult<void>>;
  requestStateSnapshot(): Promise<CommandResult<void>>;
  onInboundMessage(listener: InboundMessageListener): () => void;
  onLifecycleChange(listener: ConnectionLifecycleListener): () => void;
  onEspOnlineChange(listener: EspOnlineListener): () => void;
}

// ============================================================================
// Minimal Standards-Compliant MQTT 3.1.1 over WebSocket Codec (Zero Node Deps)
// ============================================================================

function encodeUtf8(str: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const arr: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) {
      arr.push(code);
    } else if (code < 0x800) {
      arr.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else {
      arr.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return new Uint8Array(arr);
}

function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function encodeMqttString(str: string): Uint8Array {
  const utf8 = encodeUtf8(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let rem = length;
  do {
    let encodedByte = rem % 128;
    rem = Math.floor(rem / 128);
    if (rem > 0) {
      encodedByte |= 128;
    }
    bytes.push(encodedByte);
  } while (rem > 0);
  return bytes;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function buildMqttPacket(headerByte: number, body: Uint8Array): Uint8Array {
  const remBytes = encodeRemainingLength(body.length);
  const packet = new Uint8Array(1 + remBytes.length + body.length);
  packet[0] = headerByte;
  for (let i = 0; i < remBytes.length; i++) {
    packet[1 + i] = remBytes[i];
  }
  packet.set(body, 1 + remBytes.length);
  return packet;
}

export function encodeMqttConnectPacket(options: {
  clientId: string;
  username?: string;
  password?: string;
  keepAliveSec?: number;
}): Uint8Array {
  const protocolName = encodeMqttString('MQTT');
  const protocolLevel = new Uint8Array([0x04]); // MQTT 3.1.1
  let connectFlags = 0x02; // Clean Session
  const payloadChunks: Uint8Array[] = [encodeMqttString(options.clientId)];

  if (options.username) {
    connectFlags |= 0x80;
    payloadChunks.push(encodeMqttString(options.username));
  }
  if (options.password && options.username) {
    connectFlags |= 0x40;
    payloadChunks.push(encodeMqttString(options.password));
  }

  const keepAlive = options.keepAliveSec ?? 30;
  const variableHeader = new Uint8Array([
    ...protocolName,
    ...protocolLevel,
    connectFlags,
    (keepAlive >> 8) & 0xff,
    keepAlive & 0xff,
  ]);
  const body = concatBytes([variableHeader, ...payloadChunks]);
  return buildMqttPacket(0x10, body);
}

export function encodeMqttSubscribePacket(
  packetId: number,
  topics: string[],
  qos: 0 | 1 = 1
): Uint8Array {
  const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicChunks: Uint8Array[] = [];
  for (const topic of topics) {
    topicChunks.push(encodeMqttString(topic));
    topicChunks.push(new Uint8Array([qos]));
  }
  return buildMqttPacket(0x82, concatBytes([idBytes, ...topicChunks]));
}

export function encodeMqttPublishPacket(
  topic: string,
  payloadStr: string,
  packetId?: number
): Uint8Array {
  const topicBytes = encodeMqttString(topic);
  const payloadBytes = encodeUtf8(payloadStr);
  if (packetId !== undefined) {
    const idBytes = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
    return buildMqttPacket(
      0x32, // PUBLISH QoS 1
      concatBytes([topicBytes, idBytes, payloadBytes])
    );
  }
  return buildMqttPacket(0x30, concatBytes([topicBytes, payloadBytes]));
}

export function encodeMqttPubAckPacket(packetId: number): Uint8Array {
  return new Uint8Array([0x40, 0x02, (packetId >> 8) & 0xff, packetId & 0xff]);
}

export function encodeMqttPingReqPacket(): Uint8Array {
  return new Uint8Array([0xc0, 0x00]);
}

export function encodeMqttDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00]);
}

export interface DecodedMqttFrame {
  type: 'CONNACK' | 'PUBLISH' | 'PUBACK' | 'SUBACK' | 'PINGRESP' | 'OTHER';
  returnCode?: number;
  topic?: string;
  payload?: string;
  packetId?: number;
  qos?: number;
  retained?: boolean;
}

export function decodeMqttFrames(buffer: Uint8Array): DecodedMqttFrame[] {
  const frames: DecodedMqttFrame[] = [];
  let offset = 0;

  while (offset < buffer.length) {
    const header = buffer[offset];
    const packetType = (header & 0xf0) >> 4;
    const flags = header & 0x0f;
    offset += 1;

    let multiplier = 1;
    let remainingLength = 0;
    let byteCount = 0;
    while (offset < buffer.length) {
      const encodedByte = buffer[offset++];
      remainingLength += (encodedByte & 127) * multiplier;
      multiplier *= 128;
      byteCount++;
      if ((encodedByte & 128) === 0 || byteCount >= 4) break;
    }

    if (offset + remainingLength > buffer.length) {
      break;
    }

    const body = buffer.slice(offset, offset + remainingLength);
    offset += remainingLength;

    if (packetType === 2 && body.length >= 2) {
      // CONNACK
      frames.push({ type: 'CONNACK', returnCode: body[1] });
    } else if (packetType === 3 && body.length >= 2) {
      // PUBLISH
      const qos = (flags >> 1) & 0x03;
      const retained = Boolean(flags & 0x01);
      const topicLen = (body[0] << 8) | body[1];
      const topic = decodeUtf8(body.slice(2, 2 + topicLen));
      let payloadStart = 2 + topicLen;
      let packetId: number | undefined;
      if (qos > 0 && body.length >= payloadStart + 2) {
        packetId = (body[payloadStart] << 8) | body[payloadStart + 1];
        payloadStart += 2;
      }
      const payload = decodeUtf8(body.slice(payloadStart));
      frames.push({
        type: 'PUBLISH',
        topic,
        payload,
        packetId,
        qos,
        retained,
      });
    } else if (packetType === 4 && body.length >= 2) {
      // PUBACK
      frames.push({
        type: 'PUBACK',
        packetId: (body[0] << 8) | body[1],
      });
    } else if (packetType === 9) {
      frames.push({ type: 'SUBACK' });
    } else if (packetType === 13) {
      frames.push({ type: 'PINGRESP' });
    } else {
      frames.push({ type: 'OTHER' });
    }
  }

  return frames;
}

// ============================================================================
// Inbound Topic & Payload Normalization
// ============================================================================

function parseBooleanState(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const norm = val.trim().toUpperCase();
    if (norm === 'ON' || norm === '1' || norm === 'TRUE') return true;
    if (norm === 'OFF' || norm === '0' || norm === 'FALSE') return false;
  }
  return undefined;
}

function parseChannelNumber(val: unknown): 1 | 2 | 3 | 4 | undefined {
  const num = typeof val === 'number' ? val : Number(val);
  if (num === 1 || num === 2 || num === 3 || num === 4) {
    return num;
  }
  return undefined;
}

function parseFiniteMetric(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim().length > 0) {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseSafetyAlert(val: unknown): HardwareSafetyAlert | undefined {
  if (val === null) return 'OK';
  if (typeof val !== 'string') return undefined;
  const upper = val.trim().toUpperCase();
  if (
    upper === 'OK' ||
    upper === 'OVERHEAT' ||
    upper === 'OVERCURRENT' ||
    upper === 'OVERLOAD'
  ) {
    return upper;
  }
  return undefined;
}

function parsePortIndex(val: unknown, fallbackIdx: number): 0 | 1 | 2 | 3 {
  const num = typeof val === 'number' ? val : Number(val);
  if (num === 0 || num === 1 || num === 2 || num === 3) {
    return num;
  }
  if (fallbackIdx >= 0 && fallbackIdx <= 3) {
    return fallbackIdx as 0 | 1 | 2 | 3;
  }
  return 0;
}

function extractPortsArray(
  rawPorts: unknown,
  voltage: number
): Partial<import('../types').PortTelemetry>[] | undefined {
  if (!Array.isArray(rawPorts)) return undefined;
  const result: Partial<import('../types').PortTelemetry>[] = [];

  rawPorts.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const rec = entry as Record<string, unknown>;
    const portIdx = parsePortIndex(rec.i ?? rec.index ?? rec.port, idx);
    const a = parseFiniteMetric(
      rec.a ?? rec.current ?? rec.amps ?? rec.currentAmps
    );
    const rawW = parseFiniteMetric(
      rec.w ?? rec.power ?? rec.watts ?? rec.powerWatts
    );
    const w =
      rawW !== undefined
        ? Math.round(rawW)
        : a !== undefined
          ? Math.round(Math.max(0, a) * voltage)
          : undefined;
    const kwh = parseFiniteMetric(rec.kwh ?? rec.energy ?? rec.energyKwh);
    const rawMaxA = parseFiniteMetric(rec.maxA ?? rec.limit ?? rec.maxAmps);
    const maxA = rawMaxA !== undefined ? clampPortLimitAmps(rawMaxA) : undefined;
    const tripped =
      typeof rec.tripped === 'boolean'
        ? rec.tripped
        : a !== undefined && maxA !== undefined && a > maxA
          ? true
          : a !== undefined && a > MAX_PORT_LIMIT_AMPS
            ? true
            : undefined;
    const sensorOk =
      typeof rec.sensorOk === 'boolean' ? rec.sensorOk : undefined;
    const rawOn = parseBooleanState(
      rec.on ??
        rec.isOn ??
        rec.state ??
        (typeof rec.power !== 'number' ? rec.power : undefined)
    );
    const on = tripped === true ? false : rawOn;

    result.push({
      i: portIdx,
      on,
      a,
      w,
      kwh,
      currentAmps: a,
      powerWatts: w,
      energyKwh: kwh,
      maxA,
      tripped,
      tripAmps: tripped && a !== undefined ? a : undefined,
      sensorOk,
    });
  });

  return result.length > 0 ? result : undefined;
}

function extractTelemetryFields(parsed: Record<string, unknown>): {
  temp?: number;
  tempExt?: number;
  tempEsp?: number;
  tempDanger?: number;
  thermalCut?: boolean;
  thermalCooldownSec?: number;
  sensorsReady?: boolean;
  sensorFault?: boolean;
  lastTrip?: string;
  uptime?: number;
  online?: boolean;
  ports?: Partial<import('../types').PortTelemetry>[];
  amps?: number;
  watts?: number;
  totalA?: number;
  totalW?: number;
  totalKwh?: number;
  maxTotalA?: number;
  totalOverload?: boolean;
  voltage?: number;
  overcurrentCut?: boolean;
  alert?: HardwareSafetyAlert;
  networkName?: string;
  ipAddress?: string;
  firmwareVersion?: string;
  signalStrength?: HardwareInboundMessage['signalStrength'];
} {
  const tempExt = parseFiniteMetric(parsed.tempExt);
  const tempEsp = parseFiniteMetric(parsed.tempEsp);
  const rawPrimaryTemp = parseFiniteMetric(
    parsed.temp ?? parsed.tempC ?? parsed.temperature ?? parsed.temperatureC
  );
  const temp =
    rawPrimaryTemp !== undefined
      ? rawPrimaryTemp
      : tempExt !== undefined
        ? tempExt
        : tempEsp;
  const tempDanger = parseFiniteMetric(parsed.tempDanger);
  const dangerLimit = tempDanger ?? 65.0;
  const thermalCut =
    typeof parsed.thermalCut === 'boolean'
      ? parsed.thermalCut
      : (temp !== undefined && temp > dangerLimit) ||
          (tempExt !== undefined && tempExt > dangerLimit)
        ? true
        : undefined;
  const thermalCooldownSec = parseFiniteMetric(parsed.thermalCooldownSec);
  const sensorsReady =
    typeof parsed.sensorsReady === 'boolean' ? parsed.sensorsReady : undefined;
  const sensorFault =
    typeof parsed.sensorFault === 'boolean' ? parsed.sensorFault : undefined;
  const lastTrip =
    typeof parsed.lastTrip === 'string' && parsed.lastTrip.trim().length > 0
      ? parsed.lastTrip.trim()
      : undefined;
  const uptime = parseFiniteMetric(parsed.uptime);
  const online =
    typeof parsed.online === 'boolean' ? parsed.online : undefined;

  const amps = parseFiniteMetric(
    parsed.current ?? parsed.amperes ?? parsed.amps ?? parsed.currentAmps
  );
  const totalA = parseFiniteMetric(
    parsed.totalA ?? parsed.totalAmps ?? parsed.totalCurrent
  );
  const totalW = parseFiniteMetric(
    parsed.totalW ?? parsed.totalWatts ?? parsed.totalPower
  );
  const totalKwh = parseFiniteMetric(
    parsed.totalKwh ?? parsed.dailyTotalKwh ?? parsed.totalEnergy
  );
  const rawMaxTotalA = parseFiniteMetric(
    parsed.maxTotalA ?? parsed.maxStripAmps
  );
  const maxTotalA =
    rawMaxTotalA !== undefined && rawMaxTotalA > 0
      ? Math.min(rawMaxTotalA, MAX_TOTAL_STRIP_AMPS)
      : undefined;
  const effectiveMaxTotalA = maxTotalA ?? MAX_TOTAL_STRIP_AMPS;

  const rawVoltage = parseFiniteMetric(parsed.voltage ?? parsed.volts);
  const rawWatts = parseFiniteMetric(
    parsed.power ?? parsed.watts ?? parsed.powerWatts
  );
  const hasElectricalMetric =
    amps !== undefined ||
    totalA !== undefined ||
    totalW !== undefined ||
    totalKwh !== undefined ||
    rawWatts !== undefined ||
    rawVoltage !== undefined ||
    Array.isArray(parsed.ports) ||
    typeof parsed.overcurrentCut === 'boolean' ||
    typeof parsed.totalOverload === 'boolean';
  const voltage = rawVoltage ?? (hasElectricalMetric ? 220 : undefined);
  const ports = extractPortsArray(parsed.ports, voltage ?? 220);
  const anyPortTripped = Boolean(ports?.some((p) => p.tripped === true));

  const portsSumA = Array.isArray(ports)
    ? ports.reduce(
        (acc, p) => acc + (typeof p.a === 'number' && p.a > 0 ? p.a : 0),
        0
      )
    : undefined;
  const candidateTotalA = totalA ?? portsSumA ?? amps;
  const normalizedLastTrip =
    typeof lastTrip === 'string' ? lastTrip.trim().toUpperCase() : '';
  const isOverload16ATrip =
    normalizedLastTrip === 'OVERLOAD_14A' ||
    normalizedLastTrip === 'OVERLOAD_15A' ||
    normalizedLastTrip === 'OVERLOAD_16A';
  const totalOverload: boolean | undefined =
    typeof parsed.totalOverload === 'boolean'
      ? parsed.totalOverload ||
        isOverload16ATrip ||
        (candidateTotalA !== undefined && candidateTotalA > effectiveMaxTotalA)
      : isOverload16ATrip ||
          (candidateTotalA !== undefined && candidateTotalA > effectiveMaxTotalA)
        ? true
        : undefined;

  const watts =
    rawWatts !== undefined
      ? rawWatts
      : totalW !== undefined
        ? totalW
        : amps !== undefined
          ? Math.round(amps * (voltage ?? 220))
          : undefined;
  const overcurrentCut =
    typeof parsed.overcurrentCut === 'boolean'
      ? parsed.overcurrentCut
      : anyPortTripped || totalOverload === true
        ? true
        : amps !== undefined && amps > effectiveMaxTotalA
          ? true
          : undefined;

  const explicitAlert = parseSafetyAlert(
    parsed.safetyAlert !== undefined ? parsed.safetyAlert : parsed.alert
  );
  const alert: HardwareSafetyAlert | undefined =
    thermalCut === true || (temp !== undefined && temp > dangerLimit)
      ? 'OVERHEAT'
      : totalOverload === true
        ? 'OVERLOAD'
        : explicitAlert && explicitAlert !== 'OK'
          ? explicitAlert
          : anyPortTripped ||
              overcurrentCut === true ||
              (amps !== undefined && amps > effectiveMaxTotalA)
            ? 'OVERCURRENT'
            : explicitAlert;

  const wifiObj =
    parsed.wifi && typeof parsed.wifi === 'object'
      ? (parsed.wifi as Record<string, unknown>)
      : undefined;
  const rawSsid =
    parsed.networkName ??
    parsed.ssid ??
    parsed.wifi_ssid ??
    parsed.wifiSsid ??
    wifiObj?.ssid;
  const networkName =
    typeof rawSsid === 'string' && rawSsid.trim().length > 0
      ? rawSsid.trim()
      : undefined;

  const rawIp = parsed.ipAddress ?? parsed.ip ?? wifiObj?.ip;
  const ipAddress =
    typeof rawIp === 'string' && rawIp.trim().length > 0
      ? rawIp.trim()
      : undefined;

  const rawFw = parsed.firmwareVersion ?? parsed.firmware ?? parsed.fw;
  const firmwareVersion =
    typeof rawFw === 'string' && rawFw.trim().length > 0
      ? rawFw.trim()
      : undefined;

  const rssiVal = parseFiniteMetric(
    parsed.rssi ?? parsed.wifi_rssi ?? wifiObj?.rssi
  );
  const rssiSignal: HardwareInboundMessage['signalStrength'] =
    rssiVal !== undefined
      ? rssiVal >= -60
        ? 'Excellent'
        : rssiVal >= -75
          ? 'Good'
          : 'Fair'
      : undefined;
  const rawSig = parsed.signalStrength;
  const signalStrength: HardwareInboundMessage['signalStrength'] =
    rawSig === 'Excellent' ||
    rawSig === 'Good' ||
    rawSig === 'Fair' ||
    rawSig === 'Offline'
      ? rawSig
      : rssiSignal;

  return {
    temp,
    tempExt,
    tempEsp,
    tempDanger,
    thermalCut,
    thermalCooldownSec,
    sensorsReady,
    sensorFault,
    lastTrip,
    uptime,
    online,
    ports,
    amps,
    watts,
    totalA,
    totalW,
    totalKwh,
    maxTotalA,
    totalOverload,
    voltage,
    overcurrentCut,
    alert,
    networkName,
    ipAddress,
    firmwareVersion,
    signalStrength,
  };
}

export function normalizeInboundHardwarePayload(
  rawPayload: string,
  topic?: string
): HardwareInboundMessage | null {
  const timestamp = new Date().toISOString();
  const trimmed = rawPayload.trim();

  // Check topic patterns first if topic is provided (e.g., smartpower/dev1/outlet/2/state or .../status)
  let topicChannel: 1 | 2 | 3 | 4 | undefined;
  let isStatusTopic = false;
  let isAckTopic = false;

  if (topic) {
    const chMatch =
      topic.match(/\/(?:outlet|channel|relay|ch)\/?([1-4])(?:\/|$)/i) ??
      topic.match(/\/([1-4])\/state$/i);
    if (chMatch) {
      topicChannel = parseChannelNumber(chMatch[1]);
    }
    if (/\/(?:status|lwt|availability)$/i.test(topic)) {
      isStatusTopic = true;
    }
    if (/\/(?:ack|response)$/i.test(topic)) {
      isAckTopic = true;
    }
  }

  // Handle plain text LWT or state payloads ("online", "offline", "ON", "OFF", "1", "0")
  if (!trimmed.startsWith('{')) {
    if (isStatusTopic) {
      const upper = trimmed.toUpperCase();
      if (upper === 'ONLINE' || upper === 'CONNECTED' || upper === '1') {
        return {
          type: 'device_online',
          online: true,
          topic,
          rawPayload,
          isLiveHeartbeat: true,
          timestamp,
        };
      }
      if (upper === 'OFFLINE' || upper === 'DISCONNECTED' || upper === '0') {
        return {
          type: 'device_offline',
          online: false,
          topic,
          rawPayload,
          timestamp,
        };
      }
    }

    if (topicChannel) {
      const boolState = parseBooleanState(trimmed);
      if (boolState !== undefined) {
        return {
          type: 'outlet_state_changed',
          channelNumber: topicChannel,
          isOn: boolState,
          origin: 'telemetry_sync',
          topic,
          rawPayload,
          timestamp,
        };
      }
    }
    return null;
  }

  // Parse JSON payload
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const msgTimestamp =
      typeof parsed.timestamp === 'string' ? parsed.timestamp : timestamp;
    const origin = (parsed.origin as HardwareEventOrigin) ?? undefined;
    const commandId =
      typeof parsed.commandId === 'string' ? parsed.commandId : undefined;
    const telemetry = extractTelemetryFields(parsed);
    if (telemetry.online === false) {
      return {
        type: 'device_offline',
        online: false,
        topic,
        rawPayload,
        ...telemetry,
        errorMessage: translate('common:errors.hwReportedOffline'),
        timestamp: msgTimestamp,
      };
    }

    const hasTelemetry =
      telemetry.temp !== undefined ||
      telemetry.tempExt !== undefined ||
      telemetry.tempEsp !== undefined ||
      telemetry.thermalCut !== undefined ||
      telemetry.sensorsReady !== undefined ||
      telemetry.sensorFault !== undefined ||
      telemetry.ports !== undefined ||
      telemetry.amps !== undefined ||
      telemetry.watts !== undefined ||
      telemetry.totalA !== undefined ||
      telemetry.totalW !== undefined ||
      telemetry.totalKwh !== undefined ||
      telemetry.maxTotalA !== undefined ||
      telemetry.totalOverload !== undefined ||
      telemetry.voltage !== undefined ||
      telemetry.overcurrentCut !== undefined ||
      telemetry.alert !== undefined ||
      telemetry.networkName !== undefined ||
      telemetry.ipAddress !== undefined ||
      telemetry.firmwareVersion !== undefined;

    // Explicit message type from firmware or backend bridge
    if (typeof parsed.type === 'string') {
      if (
        parsed.type === 'device_online' ||
        parsed.type === 'device_offline'
      ) {
        const extractedChannelStates = extractChannelStatesMap(parsed);
        return {
          type: parsed.type,
          channelStates:
            Object.keys(extractedChannelStates).length > 0
              ? extractedChannelStates
              : undefined,
          firmwareVersion:
            typeof parsed.firmwareVersion === 'string'
              ? parsed.firmwareVersion
              : undefined,
          ipAddress:
            typeof parsed.ipAddress === 'string' ? parsed.ipAddress : undefined,
          networkName:
            typeof parsed.networkName === 'string'
              ? parsed.networkName
              : undefined,
          signalStrength: parsed.signalStrength as HardwareInboundMessage['signalStrength'],
          topic,
          rawPayload,
          ...telemetry,
          timestamp: msgTimestamp,
        };
      }

      if (parsed.type === 'command_ack' || parsed.type === 'command_nack') {
        const ch =
          parseChannelNumber(parsed.channelNumber ?? parsed.channel) ??
          topicChannel;
        const isOn = parseBooleanState(
          parsed.isOn ?? parsed.state ?? parsed.power
        );
        const channelStates = extractChannelStatesMap(parsed);
        return {
          type: parsed.type,
          commandId,
          origin: origin ?? 'remote_command',
          channelNumber: ch,
          isOn,
          channelStates,
          ...telemetry,
          errorMessage:
            typeof parsed.errorMessage === 'string'
              ? parsed.errorMessage
              : typeof parsed.error === 'string'
                ? parsed.error
                : undefined,
          timestamp: msgTimestamp,
        };
      }

      if (parsed.type === 'outlet_state_changed') {
        const ch =
          parseChannelNumber(parsed.channelNumber ?? parsed.channel) ??
          topicChannel;
        const isOn = parseBooleanState(
          parsed.isOn ?? parsed.state ?? parsed.power
        );
        if (ch && isOn !== undefined) {
          return {
            type: 'outlet_state_changed',
            commandId,
            origin: origin ?? 'physical_button',
            channelNumber: ch,
            isOn,
            ...telemetry,
            timestamp: msgTimestamp,
          };
        }
      }

      if (parsed.type === 'full_state_snapshot') {
        const channelStates = extractChannelStatesMap(parsed);
        return {
          type: 'full_state_snapshot',
          commandId,
          origin: origin ?? 'telemetry_sync',
          channelStates,
          firmwareVersion:
            typeof parsed.firmwareVersion === 'string'
              ? parsed.firmwareVersion
              : undefined,
          ipAddress:
            typeof parsed.ipAddress === 'string' ? parsed.ipAddress : undefined,
          networkName:
            typeof parsed.networkName === 'string'
              ? parsed.networkName
              : undefined,
          signalStrength: parsed.signalStrength as HardwareInboundMessage['signalStrength'],
          ...telemetry,
          timestamp: msgTimestamp,
        };
      }
    }

    // Topic-driven or implicit JSON structures from ESP32 firmware
    if (isStatusTopic && typeof parsed.status === 'string') {
      const statusLower = parsed.status.trim().toLowerCase();
      if (statusLower === 'offline' || statusLower === 'disconnected') {
        return {
          type: 'device_offline',
          firmwareVersion:
            typeof parsed.firmwareVersion === 'string'
              ? parsed.firmwareVersion
              : undefined,
          ipAddress:
            typeof parsed.ipAddress === 'string' ? parsed.ipAddress : undefined,
          ...telemetry,
          timestamp: msgTimestamp,
        };
      }
      if (!hasTelemetry && (statusLower === 'online' || statusLower === 'connected')) {
        return {
          type: 'device_online',
          online: true,
          topic,
          rawPayload,
          isLiveHeartbeat: true,
          firmwareVersion:
            typeof parsed.firmwareVersion === 'string'
              ? parsed.firmwareVersion
              : undefined,
          ipAddress:
            typeof parsed.ipAddress === 'string' ? parsed.ipAddress : undefined,
          ...telemetry,
          timestamp: msgTimestamp,
        };
      }
    }

    if (isAckTopic || commandId) {
      if (parsed.ok === false || parsed.error) {
        return {
          type: 'command_nack',
          commandId,
          channelNumber:
            parseChannelNumber(parsed.channelNumber ?? parsed.channel) ??
            topicChannel,
          errorMessage:
            typeof parsed.errorMessage === 'string'
              ? parsed.errorMessage
              : typeof parsed.error === 'string'
                ? parsed.error
                : translate('common:errors.hwRejected'),
          timestamp: msgTimestamp,
        };
      }
    }

    const singleChannel =
      parseChannelNumber(parsed.channelNumber ?? parsed.channel) ??
      topicChannel;
    const singleState = parseBooleanState(
      parsed.isOn ?? parsed.state ?? parsed.power
    );

    if (singleChannel && singleState !== undefined && !Array.isArray(parsed.ports)) {
      return {
        type: commandId ? 'command_ack' : 'outlet_state_changed',
        commandId,
        origin: origin ?? (commandId ? 'remote_command' : 'physical_button'),
        channelNumber: singleChannel,
        isOn: singleState,
        topic,
        rawPayload,
        isLiveHeartbeat: true,
        ...telemetry,
        timestamp: msgTimestamp,
      };
    }

    const extractedMap = extractChannelStatesMap(parsed);
    if (Object.keys(extractedMap).length > 0 || hasTelemetry) {
      return {
        type: commandId ? 'command_ack' : 'full_state_snapshot',
        commandId,
        origin: origin ?? 'telemetry_sync',
        channelStates: extractedMap,
        topic,
        rawPayload,
        isLiveHeartbeat: true,
        firmwareVersion:
          typeof parsed.firmwareVersion === 'string'
            ? parsed.firmwareVersion
            : undefined,
        ipAddress:
          typeof parsed.ipAddress === 'string' ? parsed.ipAddress : undefined,
        networkName:
          typeof parsed.networkName === 'string'
            ? parsed.networkName
            : undefined,
        ...telemetry,
        timestamp: msgTimestamp,
      };
    }
  } catch {
    return null;
  }

  return null;
}

function extractChannelStatesMap(
  obj: Record<string, unknown>
): Partial<Record<1 | 2 | 3 | 4, boolean>> {
  const result: Partial<Record<1 | 2 | 3 | 4, boolean>> = {};
  const candidates = [
    obj.channelStates,
    obj.states,
    obj.outlets,
    obj.channels,
    obj.relays,
    obj.state,
    obj,
  ];

  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== 'object') continue;

    if (Array.isArray(candidate)) {
      candidate.forEach((entry, idx) => {
        if (typeof entry === 'boolean' || typeof entry === 'number') {
          const ch = parseChannelNumber(idx + 1);
          const b = parseBooleanState(entry);
          if (ch && b !== undefined) result[ch] = b;
        } else if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const ch = parseChannelNumber(
            rec.channelNumber ?? rec.channel ?? rec.id ?? idx + 1
          );
          const b = parseBooleanState(rec.isOn ?? rec.state ?? rec.power ?? rec.on);
          if (ch && b !== undefined) result[ch] = b;
        }
      });
    } else {
      const rec = candidate as Record<string, unknown>;
      for (const ch of [1, 2, 3, 4] as const) {
        const raw =
          rec[String(ch)] ??
          rec[`ch${ch}`] ??
          rec[`CH${ch}`] ??
          rec[`outlet-${ch}`] ??
          rec[`outlet_${ch}`] ??
          rec[`relay${ch}`];
        const b = parseBooleanState(raw);
        if (b !== undefined) {
          result[ch] = b;
        }
      }
    }
  }

  // Per-Port Overcurrent Trip: if ports[i].tripped === true, ONLY that port is turned OFF
  if (Array.isArray(obj.ports)) {
    obj.ports.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const rec = item as Record<string, unknown>;
      const portIdx = parsePortIndex(rec.i ?? rec.index ?? rec.port, idx);
      const ch = (portIdx + 1) as 1 | 2 | 3 | 4;
      const explicitOn = parseBooleanState(
        rec.on ?? rec.isOn ?? rec.state ?? rec.power
      );
      if (explicitOn !== undefined) {
        result[ch] = explicitOn;
      }
      if (rec.tripped === true) {
        result[ch] = false;
      }
    });
  }

  // Over-Temperature (> 65°C) OR 14A Master Strip Overload (`totalOverload` / `OVERLOAD_16A` / `OVERLOAD_15A`): ALL 4 sockets turned OFF immediately
  const rawTemp = parseFiniteMetric(
    obj.temp ?? obj.tempExt ?? obj.temperature ?? obj.temperatureC
  );
  const dangerLimit = parseFiniteMetric(obj.tempDanger) ?? 65.0;
  const rawTotalA = parseFiniteMetric(
    obj.totalA ?? obj.totalAmps ?? obj.totalCurrent
  );
  const rawMaxTotalA = Math.min(
    parseFiniteMetric(obj.maxTotalA ?? obj.maxStripAmps) ?? MAX_TOTAL_STRIP_AMPS,
    MAX_TOTAL_STRIP_AMPS
  );
  const rawTripUpper =
    typeof obj.lastTrip === 'string' ? obj.lastTrip.trim().toUpperCase() : '';
  const isOverload16A =
    obj.totalOverload === true ||
    rawTripUpper === 'OVERLOAD_14A' ||
    rawTripUpper === 'OVERLOAD_15A' ||
    rawTripUpper === 'OVERLOAD_16A' ||
    (rawTotalA !== undefined && rawTotalA > rawMaxTotalA);
  if (
    obj.thermalCut === true ||
    (rawTemp !== undefined && rawTemp > dangerLimit) ||
    isOverload16A
  ) {
    result[1] = false;
    result[2] = false;
    result[3] = false;
    result[4] = false;
  }

  return result;
}

// ============================================================================
// DeviceConnectionService Implementation
// ============================================================================

const DEFAULT_WS_FACTORY: WebSocketFactory = (url, protocols) => {
  if (typeof WebSocket === 'undefined') {
    throw new Error(translate('common:errors.hwTransportUnavailable'));
  }
  return new WebSocket(url, protocols) as unknown as WebSocketLike;
};

/**
 * Returns true if `topic` is a Smartnest per-slot `<deviceId>/report/powerState`
 * (or legacy sub-channel `/report/channel/<1..4>[/powerState]`) frame.
 * Once structured `report/status` (`ports[0..3]`) telemetry is active (`v3.x`),
 * these frames MUST NOT mutate `outlets[slot].isOn` because the ESP32's internal
 * Device ID array order may differ from the app's `smartnestOutletDeviceIds` order.
 */
export function isSmartnestPowerStateTopic(topic?: string | null): boolean {
  if (!topic) return false;
  return /^[^/]+\/report\/(?:powerState|(?:channel|outlet|relay|ch)\/?[1-4](?:\/powerState)?)$/i.test(
    topic.trim()
  );
}

export class DeviceConnectionService implements IDeviceConnectionService {
  private wsFactory: WebSocketFactory;
  private socket: WebSocketLike | null = null;
  private activeTransportKind: ActiveTransportKind = 'none';
  private resolvedEndpointUrl: string | null = null;
  private nativeEventCleanup: (() => void) | null = null;
  private nativeSessionToken = 0;
  private lifecycleState: ConnectionLifecycleState = 'unconfigured';
  private lastError: string | null = null;
  private activeConfig: HardwareConnectionConfig | null = null;
  private activeCredentials: HardwareCredentials = {};

  private inboundListeners = new Set<InboundMessageListener>();
  private lifecycleListeners = new Set<ConnectionLifecycleListener>();
  private espOnlineListeners = new Set<EspOnlineListener>();

  private packetIdCounter = 1;
  private manualDisconnect = false;
  private authRejected = false;
  private reconnectAttempts = 0;
  private hasSubscribedCurrentSession = false;
  private lastReportStatePingAtMs = 0;
  private lastForegroundStatusSyncAtMs = 0;
  private reportStatePollTimers: ReturnType<typeof setTimeout>[] = [];
  private isNetworkOnline: boolean;
  private espOnline = false;
  private lastEspHeartbeatMs: number | null = null;
  private lastLivePacketAtMs: number | null = null;
  private lastTelemetryAtMs: number | null = null;
  private hardwareOfflineReason: string | null = null;
  private hasConfirmedLiveOffline = false;
  private hasStructuredPortsTelemetry = false;
  private heartbeatProbeSentAtMs: number | null = null;
  private firstProbeSinceHeartbeatMs: number | null = null;
  private smartnestDeviceOnlineMap: Record<string, boolean> = {};
  private sessionConnectedAtMs = 0;
  private lastConnectAttemptAtMs = 0;
  private externalConnectionGuard: (() => boolean) | null = null;
  private lastPublishAtMs = 0;
  private publishEpoch = 0;
  private publishChain: Promise<void> = Promise.resolve();
  private lastActivityAtMs = 0;
  private diagnosticLogs: ConnectionDiagnosticLogEntry[] = [];
  private consoleDiagnosticsEnabled: boolean;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private inFlightConnectPromise: Promise<
    CommandResult<{ state: ConnectionLifecycleState }>
  > | null = null;
  private inFlightConnectClientId: string | null = null;
  private brokerRateLimitCooldownUntilMs = 0;
  private pendingConnectSettler:
    | ((result: CommandResult<{ state: ConnectionLifecycleState }>) => void)
    | null = null;
  private runtimeCleanups: (() => void)[] = [];

  constructor(wsFactory: WebSocketFactory = DEFAULT_WS_FACTORY) {
    this.wsFactory = wsFactory;
    this.isNetworkOnline =
      typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
        ? navigator.onLine
        : true;
    const isRnRuntime =
      typeof navigator !== 'undefined' &&
      (navigator as { product?: string }).product === 'ReactNative';
    const isDevGlobal = Boolean(
      (globalThis as { __DEV__?: boolean }).__DEV__
    );
    this.consoleDiagnosticsEnabled = isRnRuntime || isDevGlobal;
    this.bindRuntimeMonitors();
    void ensurePersistedSmartnestClientId().catch(() => {});
  }

  private bindRuntimeMonitors(): void {
    try {
      const sub = AppState.addEventListener('change', (nextState) => {
        this.notifyAppStateChange(nextState);
      });
      if (sub && typeof sub.remove === 'function') {
        this.runtimeCleanups.push(() => sub.remove());
      }
    } catch {
      // Ignore if AppState is unavailable
    }

    if (
      typeof window !== 'undefined' &&
      typeof window.addEventListener === 'function'
    ) {
      const onOnline = () =>
        this.setNetworkReachability(true, 'browser_online_event');
      const onOffline = () =>
        this.setNetworkReachability(false, 'browser_offline_event');
      try {
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
        this.runtimeCleanups.push(() => {
          window.removeEventListener('online', onOnline);
          window.removeEventListener('offline', onOffline);
        });
      } catch {
        // Ignore non-DOM window shims
      }
    }
  }

  disposeRuntimeMonitors(): void {
    while (this.runtimeCleanups.length > 0) {
      const fn = this.runtimeCleanups.pop();
      try {
        fn?.();
      } catch {
        // ignore
      }
    }
  }

  private recordDiagnostic(kind: 'CONN' | 'DROP', message: string): void {
    const entry: ConnectionDiagnosticLogEntry = {
      kind,
      message,
      timestamp: new Date().toISOString(),
    };
    this.diagnosticLogs.push(entry);
    if (this.diagnosticLogs.length > 100) {
      this.diagnosticLogs.shift();
    }
    if (this.consoleDiagnosticsEnabled) {
      if (kind === 'DROP') {
        console.info(`[SMARTNEST DROP] ${message}`);
      } else {
        console.info(`[SMARTNEST CONN] ${message}`);
      }
    }
  }

  setConsoleDiagnostics(enabled: boolean): void {
    this.consoleDiagnosticsEnabled = enabled;
  }

  getDiagnosticLogs(): ConnectionDiagnosticLogEntry[] {
    return [...this.diagnosticLogs];
  }

  clearDiagnosticLogs(): void {
    this.diagnosticLogs = [];
  }

  logDiagnostic(kind: 'CONN' | 'DROP', message: string): void {
    this.recordDiagnostic(kind, message);
  }

  isNetworkReachable(): boolean {
    return this.isNetworkOnline;
  }

  private hasActiveTransportSocket(): boolean {
    if (!this.isNetworkOnline) return false;
    return (
      this.activeTransportKind === 'native-tcp' ||
      (this.socket !== null && this.socket.readyState === 1)
    );
  }

  isMqttConnected(): boolean {
    if (this.lifecycleState !== 'connected') {
      return false;
    }
    return this.hasActiveTransportSocket();
  }

  isEspOnline(): boolean {
    return this.isMqttConnected() && this.espOnline;
  }

  getLastEspHeartbeatMs(): number | null {
    return this.lastEspHeartbeatMs;
  }

  getLastTelemetryAtMs(): number | null {
    return this.lastTelemetryAtMs;
  }

  hasRecentTelemetry(nowMs: number = Date.now()): boolean {
    if (!this.isMqttConnected() || this.hasConfirmedLiveOffline) {
      return false;
    }
    return (
      this.lastTelemetryAtMs !== null &&
      nowMs - this.lastTelemetryAtMs < ESP32_TELEMETRY_WATCHDOG_GRACE_MS
    );
  }

  getSmartnestDeviceOnlineMap(): Record<string, boolean> {
    return { ...this.smartnestDeviceOnlineMap };
  }

  getHardwareOfflineReason(): string | null {
    return this.hardwareOfflineReason;
  }

  getLastPublishAtMs(): number {
    return this.lastPublishAtMs;
  }

  markEspHeartbeat(nowMs: number = Date.now()): void {
    const wasOnline = this.espOnline;
    this.lastEspHeartbeatMs = nowMs;
    this.lastLivePacketAtMs = nowMs;
    this.hardwareOfflineReason = null;
    this.hasConfirmedLiveOffline = false;
    this.heartbeatProbeSentAtMs = null;
    this.firstProbeSinceHeartbeatMs = null;
    if (this.hasActiveTransportSocket() && this.lifecycleState !== 'connected') {
      this.lastError = null;
      this.setLifecycle('connected');
    }
    this.setEspOnline(true, 'live_esp_heartbeat');
    // When espOnline was already true, setEspOnline does not emit; notify listeners with the fresh
    // timestamp so `lastSeenTimestamp` in the store stays up to date on every inbound MQTT frame.
    if (wasOnline && this.espOnline) {
      for (const listener of this.espOnlineListeners) {
        listener(this.espOnline, this.lastEspHeartbeatMs);
      }
    }
  }

  markHardwareHeartbeatTimedOut(reason?: string): void {
    this.hardwareOfflineReason =
      reason ?? translate('dashboard:header.offlineStripStopped');
    this.hasConfirmedLiveOffline = true;
    this.setEspOnline(false, 'hardware_heartbeat_8s_timeout');
  }

  setEspOnline(online: boolean, reason?: string): void {
    const next = Boolean(online) && this.isMqttConnected();
    const prev = this.espOnline;
    this.espOnline = next;
    if (next) {
      this.hardwareOfflineReason = null;
      this.hasConfirmedLiveOffline = false;
    }
    if (prev !== next) {
      this.recordDiagnostic(
        next ? 'CONN' : 'DROP',
        `ESP32 liveness changed: espOnline=${next} (${reason || 'state_change'})`
      );
    }
    if (prev !== next || (!next && this.hardwareOfflineReason !== null)) {
      for (const listener of this.espOnlineListeners) {
        listener(this.espOnline, this.lastEspHeartbeatMs);
      }
    }
  }

  private resolveEffectiveWatchdogMs(): number {
    if (this.activeConfig?.heartbeatWatchdogMs !== undefined) {
      return this.activeConfig.heartbeatWatchdogMs;
    }
    const hasSessionTelemetry =
      this.lastTelemetryAtMs !== null &&
      (this.sessionConnectedAtMs === 0 ||
        this.lastTelemetryAtMs >= this.sessionConnectedAtMs);
    return hasSessionTelemetry
      ? ESP32_TELEMETRY_WATCHDOG_GRACE_MS
      : ESP32_HEARTBEAT_WATCHDOG_MS;
  }

  private triggerSilentStatusProbe(
    nowMs: number,
    elapsedMs: number,
    hardWatchdogMs: number
  ): void {
    if (this.firstProbeSinceHeartbeatMs === null) {
      this.firstProbeSinceHeartbeatMs = nowMs;
    }
    this.heartbeatProbeSentAtMs = nowMs;
    this.recordDiagnostic(
      'CONN',
      `ESP32 quiet for ${Math.round(elapsedMs / 1000)}s — probing STATUS silently before ${Math.round(hardWatchdogMs / 1000)}s timeout`
    );
    if (this.activeConfig) {
      if (this.activeConfig.protocol === 'smartnest') {
        void this.dispatchSmartnestStatusCheck(this.activeConfig, {
          force: true,
        });
      } else {
        void this.requestStateSnapshot().catch(() => {});
      }
    }
  }

  checkEspHeartbeatWatchdog(nowMs: number = Date.now()): boolean {
    if (!this.isMqttConnected()) {
      if (this.espOnline) {
        this.setEspOnline(false, 'mqtt_not_connected');
      }
      return false;
    }

    const hardWatchdogMs = this.resolveEffectiveWatchdogMs();
    const probeMs =
      this.activeConfig?.heartbeatWatchdogMs !== undefined
        ? Math.round(hardWatchdogMs * (35 / 55))
        : ESP32_HEARTBEAT_PROBE_MS;
    const postProbeGraceMs =
      this.activeConfig?.heartbeatWatchdogMs !== undefined
        ? Math.max(1000, hardWatchdogMs - probeMs)
        : ESP32_POST_PROBE_GRACE_MS;

    const refTime =
      this.lastEspHeartbeatMs ??
      (this.sessionConnectedAtMs > 0 ? this.sessionConnectedAtMs : null);

    if (refTime !== null) {
      const elapsed = nowMs - refTime;
      const hasProbed =
        this.firstProbeSinceHeartbeatMs !== null &&
        this.firstProbeSinceHeartbeatMs >= refTime;

      // Always send at least one silent STATUS probe and wait postProbeGraceMs before ever considering ESP32_OFFLINE
      if (elapsed >= probeMs && !hasProbed) {
        this.triggerSilentStatusProbe(nowMs, elapsed, hardWatchdogMs);
        return this.espOnline;
      }

      // Send a second silent STATUS probe midway through extended 120s telemetry grace window
      if (
        hasProbed &&
        elapsed >= 75_000 &&
        elapsed < hardWatchdogMs &&
        this.heartbeatProbeSentAtMs !== null &&
        nowMs - this.heartbeatProbeSentAtMs >= ESP32_HEARTBEAT_PROBE_MS
      ) {
        this.triggerSilentStatusProbe(nowMs, elapsed, hardWatchdogMs);
        return this.espOnline;
      }

      if (
        elapsed >= hardWatchdogMs &&
        hasProbed &&
        this.firstProbeSinceHeartbeatMs !== null &&
        nowMs - this.firstProbeSinceHeartbeatMs >= postProbeGraceMs
      ) {
        if (this.espOnline || !this.hasConfirmedLiveOffline) {
          this.hardwareOfflineReason = translate('common:errors.hwReportedOffline');
          this.hasConfirmedLiveOffline = true;
          this.setEspOnline(false, `heartbeat_timeout_${hardWatchdogMs}ms`);
          if (this.lastEspHeartbeatMs !== null) {
            this.emitInbound({
              type: 'device_offline',
              online: false,
              errorMessage: translate('common:errors.hwReportedOffline'),
              timestamp: new Date(nowMs).toISOString(),
            });
          }
        }
        return false;
      }
    }

    return this.espOnline;
  }

  canSendCommandWithGrace(nowMs: number = Date.now()): {
    allowed: boolean;
    mqttConnected: boolean;
    espOnline: boolean;
    hardwareOfflineReason: string | null;
    shouldProbeStatus: boolean;
  } {
    this.checkEspHeartbeatWatchdog(nowMs);
    const mqttConnected = this.isMqttConnected();
    const espOnline = this.isEspOnline();

    if (!mqttConnected) {
      return {
        allowed: false,
        mqttConnected: false,
        espOnline: false,
        hardwareOfflineReason: this.hardwareOfflineReason,
        shouldProbeStatus: false,
      };
    }

    if (espOnline) {
      const quietShouldProbe =
        this.lastEspHeartbeatMs !== null &&
        nowMs - this.lastEspHeartbeatMs >= ESP32_HEARTBEAT_PROBE_MS;
      return {
        allowed: true,
        mqttConnected: true,
        espOnline: true,
        hardwareOfflineReason: null,
        shouldProbeStatus: quietShouldProbe,
      };
    }

    // If a live LWT report/online=false or hard watchdog confirmed ESP32 offline (without a newer heartbeat), block
    if (this.hasConfirmedLiveOffline) {
      return {
        allowed: false,
        mqttConnected: true,
        espOnline: false,
        hardwareOfflineReason: this.hardwareOfflineReason,
        shouldProbeStatus: false,
      };
    }

    // Otherwise MQTT is connected and either retained offline wasn't confirmed live or ESP32 had recent activity:
    // allow command through and silently probe STATUS
    const hardWatchdogMs = this.resolveEffectiveWatchdogMs();
    const recentRef =
      this.lastTelemetryAtMs ??
      this.lastLivePacketAtMs ??
      this.lastEspHeartbeatMs ??
      (this.sessionConnectedAtMs > 0 ? this.sessionConnectedAtMs : null);
    const withinWindow =
      recentRef === null || nowMs - recentRef < hardWatchdogMs;

    return {
      allowed: withinWindow,
      mqttConnected: true,
      espOnline: false,
      hardwareOfflineReason: this.hardwareOfflineReason,
      shouldProbeStatus: withinWindow,
    };
  }

  onEspOnlineChange(listener: EspOnlineListener): () => void {
    this.espOnlineListeners.add(listener);
    return () => {
      this.espOnlineListeners.delete(listener);
    };
  }

  setNetworkReachability(isOnline: boolean, reason?: string): void {
    const prevOnline = this.isNetworkOnline;
    this.isNetworkOnline = Boolean(isOnline);

    if (!this.isNetworkOnline) {
      if (this.reconnectTimer) {
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
      }

      const hadActiveOrPendingSession =
        this.activeTransportKind === 'native-tcp' ||
        this.socket !== null ||
        this.pendingConnectSettler !== null ||
        this.lifecycleState === 'connected' ||
        this.lifecycleState === 'connecting' ||
        this.lifecycleState === 'reconnecting';

      if (prevOnline || hadActiveOrPendingSession) {
        this.recordDiagnostic(
          'DROP',
          `Network connectivity lost (${reason || 'network_offline'}) — closing dead socket and pausing reconnects until network returns`
        );
      }

      if (this.pendingConnectSettler) {
        this.pendingConnectSettler({
          ok: false,
          errorCode: 'OFFLINE',
          errorMessage: translate('common:errors.hwConnectionLost'),
          timestamp: new Date().toISOString(),
        });
      }

      this.clearTimers();
      const hadSocket =
        this.activeTransportKind === 'native-tcp' || this.socket !== null;
      this.teardownSocketOnly({ sendDisconnectPacket: false });

      if (hadSocket || hadActiveOrPendingSession) {
        this.setLifecycle(
          'disconnected',
          translate('common:errors.hwConnectionLost')
        );
        this.emitInbound({
          type: 'device_offline',
          timestamp: new Date().toISOString(),
        });
      }
      return;
    }

    if (!prevOnline && this.isNetworkOnline) {
      this.reconnectAttempts = 0;
      this.recordDiagnostic(
        'CONN',
        `Network connectivity restored (${reason || 'network_online'})`
      );
      if (this.externalConnectionGuard && !this.externalConnectionGuard()) {
        return;
      }
      if (
        !this.manualDisconnect &&
        !this.authRejected &&
        this.activeConfig &&
        this.lifecycleState !== 'connected' &&
        !this.pendingConnectSettler &&
        !this.inFlightConnectPromise
      ) {
        if (this.getBrokerRateLimitCooldownRemainingMs() > 0) {
          this.scheduleReconnectIfNeeded();
          return;
        }
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        void this.connect(this.activeConfig, this.activeCredentials);
      }
    }
  }

  notifyAppStateChange(nextState: AppStateStatus): void {
    if (nextState === 'background' || nextState === 'inactive') {
      if (this.lifecycleState === 'connected') {
        this.recordDiagnostic(
          'CONN',
          `AppState="${nextState}" — preserving active persistent hardware session`
        );
      }
      return;
    }

    if (nextState === 'active') {
      if (this.externalConnectionGuard && !this.externalConnectionGuard()) {
        return;
      }

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.onLine === 'boolean' &&
        !navigator.onLine
      ) {
        this.setNetworkReachability(false, 'foreground_navigator_offline');
        return;
      }

      if (
        this.lifecycleState === 'connected' &&
        (this.activeTransportKind === 'native-tcp' ||
          (this.socket && this.socket.readyState === 1))
      ) {
        this.recordDiagnostic(
          'CONN',
          'AppState="active" — active hardware session verified healthy; refreshing retained states'
        );
        if (this.activeConfig) {
          if (this.activeTransportKind === 'native-tcp') {
            const subTopics = this.getSubscriptionTopicsForConfig(
              this.activeConfig
            );
            if (subTopics.length > 0) {
              void getNativeMqttTcpModule()
                ?.subscribe(subTopics, 1)
                .catch(() => {});
            }
          }
          if (this.activeConfig.protocol === 'smartnest') {
            const nowMs = Date.now();
            if (nowMs - this.lastForegroundStatusSyncAtMs >= 1500) {
              this.lastForegroundStatusSyncAtMs = nowMs;
              void this.dispatchSmartnestStatusCheck(this.activeConfig, {
                force: true,
              });
            }
          } else {
            void this.requestStateSnapshot().catch(() => {});
          }
          if (Date.now() - this.lastActivityAtMs >= 15_000) {
            this.sendKeepAliveFrame(this.activeConfig);
          }
        }
        return;
      }

      if (
        !this.manualDisconnect &&
        !this.authRejected &&
        this.isNetworkOnline &&
        this.activeConfig &&
        !this.pendingConnectSettler &&
        !this.inFlightConnectPromise &&
        !this.reconnectTimer &&
        (this.lifecycleState === 'disconnected' ||
          this.lifecycleState === 'error' ||
          this.lifecycleState === 'reconnecting')
      ) {
        const minCooldownMs =
          this.activeConfig.reconnectBaseDelayMs ??
          DEFAULT_RECONNECT_BASE_DELAY_MS;
        if (
          this.getBrokerRateLimitCooldownRemainingMs() > 0 ||
          Date.now() - this.lastConnectAttemptAtMs < minCooldownMs
        ) {
          this.scheduleReconnectIfNeeded();
          return;
        }
        this.reconnectAttempts = 0;
        this.recordDiagnostic(
          'CONN',
          'AppState="active" — restoring hardware session after background interruption'
        );
        void this.connect(this.activeConfig, this.activeCredentials);
      }
    }
  }

  /**
   * Returns the remaining broker rate-limit backoff cooldown in milliseconds
   * (armed for >= 10s on `rc=32109` or `CONNACK rc=5` on `smartnest.cz`).
   */
  getBrokerRateLimitCooldownRemainingMs(nowMs = Date.now()): number {
    return Math.max(0, this.brokerRateLimitCooldownUntilMs - nowMs);
  }

  private armBrokerRateLimitCooldown(
    reason: string,
    config?: HardwareConnectionConfig | null
  ): number {
    if (config && config.protocol !== 'smartnest') {
      return 0;
    }
    const cooldownMs =
      config?.reconnectBaseDelayMs !== undefined
        ? Math.max(config.reconnectBaseDelayMs, 0)
        : SMARTNEST_RATE_LIMIT_COOLDOWN_MS;
    if (cooldownMs <= 0) {
      return 0;
    }
    const targetUntil = Date.now() + cooldownMs;
    if (targetUntil > this.brokerRateLimitCooldownUntilMs) {
      this.brokerRateLimitCooldownUntilMs = targetUntil;
    }
    this.recordDiagnostic(
      'CONN',
      `Armed Smartnest broker rate-limit cooldown (${cooldownMs}ms) after ${reason}`
    );
    return cooldownMs;
  }

  /**
   * Registers an application-level guard (e.g., returning `false` while Demo Mode is active)
   * so background sockets and reconnect timers never fire in Demo Mode.
   */
  setExternalConnectionGuard(guard?: (() => boolean) | null): void {
    this.externalConnectionGuard = guard ?? null;
  }

  private isSameSessionTarget(
    nextConfig: HardwareConnectionConfig,
    nextCreds: HardwareCredentials
  ): boolean {
    if (!this.activeConfig) return false;
    const prev = this.activeConfig;
    if (
      prev.protocol !== nextConfig.protocol ||
      prev.endpointUrl.trim() !== nextConfig.endpointUrl.trim() ||
      (prev.deviceId ?? '').trim() !== (nextConfig.deviceId ?? '').trim() ||
      (prev.topicPrefix ?? '').trim() !== (nextConfig.topicPrefix ?? '').trim()
    ) {
      return false;
    }
    const prevMap = normalizeSmartnestOutletMap(prev.smartnestOutletDeviceIds);
    const nextMap = normalizeSmartnestOutletMap(
      nextConfig.smartnestOutletDeviceIds
    );
    if (
      prevMap['1'] !== nextMap['1'] ||
      prevMap['2'] !== nextMap['2'] ||
      prevMap['3'] !== nextMap['3'] ||
      prevMap['4'] !== nextMap['4']
    ) {
      return false;
    }
    const prevUser = (this.activeCredentials.username ?? '').trim();
    const nextUser = (nextCreds.username ?? '').trim();
    const prevPass = this.activeCredentials.passwordOrToken ?? '';
    const nextPass = nextCreds.passwordOrToken ?? '';
    const prevResolvedClient =
      this.activeClientId ||
      this.resolveSessionMqttClientId(prev, this.activeCredentials);
    const nextResolvedClient = this.resolveSessionMqttClientId(
      nextConfig,
      nextCreds
    );
    return (
      prevUser === nextUser &&
      prevPass === nextPass &&
      prevResolvedClient === nextResolvedClient
    );
  }

  getLifecycleState(): ConnectionLifecycleState {
    return this.lifecycleState;
  }

  getLastError(): string | null {
    return this.lastError;
  }

  getActiveConfig(): HardwareConnectionConfig | null {
    return this.activeConfig ? { ...this.activeConfig } : null;
  }

  getActiveTransportKind(): ActiveTransportKind {
    return this.activeTransportKind;
  }

  private activeClientId: string | null = null;
  private lastConnectAttempt: MqttConnectAttemptDetails | null = null;

  getResolvedEndpointUrl(): string | null {
    return this.resolvedEndpointUrl;
  }

  getActiveClientId(): string | null {
    return this.activeClientId;
  }

  getLastConnectAttempt(): MqttConnectAttemptDetails | null {
    return this.lastConnectAttempt
      ? {
          ...this.lastConnectAttempt,
          deviceIds: [...this.lastConnectAttempt.deviceIds] as [
            string,
            string,
            string,
            string,
          ],
        }
      : null;
  }

  private recordConnectAttempt(
    attempt: Omit<MqttConnectAttemptDetails, 'timestamp'>
  ): MqttConnectAttemptDetails {
    const entry: MqttConnectAttemptDetails = {
      ...attempt,
      deviceIds: [...attempt.deviceIds] as [string, string, string, string],
      timestamp: new Date().toISOString(),
    };
    this.lastConnectAttempt = entry;
    return entry;
  }

  private resolveSessionMqttClientId(
    config: HardwareConnectionConfig,
    credentials: HardwareCredentials
  ): string {
    const rawCustom = credentials.clientId?.trim();

    if (config.protocol === 'smartnest') {
      const dedicatedAppId =
        resolveSmartnestClientId(
          config.smartnestOutletDeviceIds,
          config.deviceId,
          this.smartnestDeviceOnlineMap
        )?.trim() || SMARTNEST_APP_DEFAULT_CLIENT_ID;
      if (
        rawCustom &&
        rawCustom.toLowerCase() !== dedicatedAppId.toLowerCase()
      ) {
        this.recordDiagnostic(
          'CONN',
          `Discarded non-dedicated/outlet clientId="${rawCustom}" — enforcing dedicated 5th Smartnest app clientId="${dedicatedAppId}"`
        );
      }
      return dedicatedAppId;
    }

    if (rawCustom) {
      if (isValidAppMqttClientId(rawCustom, config.smartnestOutletDeviceIds)) {
        return rawCustom;
      }
      const fallbackDynamic = getOrCreateSmartnestMqttClientId();
      const safeFallback = isValidAppMqttClientId(
        fallbackDynamic,
        config.smartnestOutletDeviceIds
      )
        ? fallbackDynamic
        : generateUniqueSmartnestClientId();
      this.recordDiagnostic(
        'CONN',
        `Discarded ESP32/device clientId="${rawCustom}" — using unique app clientId="${safeFallback}"`
      );
      return safeFallback;
    }

    const appClientId = getOrCreateSmartnestMqttClientId();
    return isValidAppMqttClientId(appClientId, config.smartnestOutletDeviceIds)
      ? appClientId
      : generateUniqueSmartnestClientId();
  }

  /**
   * True when the current disconnected state resulted from an explicit manual disconnect
   * rather than a transient MQTT socket drop that is auto-reconnecting.
   */
  isManualDisconnect(): boolean {
    return this.manualDisconnect;
  }

  /**
   * True once at least one structured `report/status` (`ports[0..3]`) telemetry
   * frame has arrived in the active session (`v3.x` firmware), making `ports[0..3]`
   * the single authoritative source of outlet `isOn` states.
   */
  hasReceivedStructuredPortsTelemetry(): boolean {
    return this.hasStructuredPortsTelemetry;
  }

  /** Allows unit tests to swap the WebSocket factory cleanly. */
  setWebSocketFactory(factory?: WebSocketFactory): void {
    this.wsFactory = factory ?? DEFAULT_WS_FACTORY;
  }

  onInboundMessage(listener: InboundMessageListener): () => void {
    this.inboundListeners.add(listener);
    return () => {
      this.inboundListeners.delete(listener);
    };
  }

  onLifecycleChange(listener: ConnectionLifecycleListener): () => void {
    this.lifecycleListeners.add(listener);
    return () => {
      this.lifecycleListeners.delete(listener);
    };
  }

  private setLifecycle(state: ConnectionLifecycleState, detail?: string): void {
    this.lifecycleState = state;
    if (state !== 'connected' && this.espOnline) {
      this.espOnline = false;
      for (const listener of this.espOnlineListeners) {
        listener(false, this.lastEspHeartbeatMs);
      }
    }
    if (detail !== undefined) {
      this.lastError = state === 'error' ? detail : null;
    }
    for (const listener of this.lifecycleListeners) {
      listener(state, detail);
    }
  }

  private cancelPendingReportStatePolls(): void {
    while (this.reportStatePollTimers.length > 0) {
      const timer = this.reportStatePollTimers.pop();
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  /**
   * Schedules staggered `<deviceIds[0..3]>/directive/reportState` (`"1"`) polls spaced by 550ms
   * after initial connect `"STATUS"` so legacy firmwares report all 4 relay states without hitting rate limits.
   * Automatically cancelled if an authoritative `report/status` JSON with per-port `on` / `states` arrives first.
   */
  private scheduleSmartnestReportStateFallback(
    config: HardwareConnectionConfig,
    sessionTokenSnapshot?: number
  ): void {
    this.cancelPendingReportStatePolls();
    if (config.protocol !== 'smartnest') return;

    const directives = buildSmartnestReportStateDirectives(
      config.smartnestOutletDeviceIds
    );
    if (directives.length === 0) return;

    const spacingMs = SMARTNEST_REPORT_STATE_SPACING_MS;
    const initialDelayMs = 560;

    directives.forEach((directive, idx) => {
      const delayMs = initialDelayMs + idx * spacingMs;
      const timer = setTimeout(() => {
        if (
          this.manualDisconnect ||
          !this.isMqttConnected() ||
          this.activeConfig?.protocol !== 'smartnest'
        ) {
          return;
        }
        if (
          sessionTokenSnapshot !== undefined &&
          sessionTokenSnapshot !== this.nativeSessionToken
        ) {
          return;
        }
        void this.transmitMqttPublish(directive.topic, directive.payload, {
          qos: 1,
          spacingMs,
        }).catch(() => {});
      }, delayMs);

      const maybeNodeTimer = timer as unknown as { unref?: () => void };
      if (typeof maybeNodeTimer.unref === 'function') {
        maybeNodeTimer.unref();
      }
      this.reportStatePollTimers.push(timer);
    });
  }

  private formatConnackReason(rc?: number): string {
    if (rc === 4) return 'code=4 Bad User/Pass';
    if (rc === 5) return 'code=5 Not Authorized';
    if (rc === 1) return 'code=1 Unacceptable Protocol Version';
    if (rc === 2) return 'code=2 Identifier Rejected';
    if (rc === 3) return 'code=3 Server Unavailable';
    return `code=${rc ?? -1}`;
  }

  private buildAuthFailedMessage(
    config: HardwareConnectionConfig,
    rejectedClientId?: string,
    _returnCode?: number
  ): string {
    if (config.protocol === 'smartnest') {
      const actualClientId = (rejectedClientId ?? '').trim();
      if (actualClientId && !isElectroNovaStripSerial(actualClientId)) {
        return translate('common:errors.smartnestAuthFailedWithId', {
          deviceId: actualClientId,
        });
      }
      return translate('common:errors.smartnestAuthFailedGeneric');
    }
    return translate('common:errors.hwAuthFailed');
  }

  private recordSmartnestTopicOnlineState(
    topic?: string,
    online?: boolean
  ): void {
    if (!topic) return;
    const devId = topic.trim().split('/')[0]?.trim();
    if (!devId || isElectroNovaStripSerial(devId)) return;
    if (online !== undefined) {
      this.smartnestDeviceOnlineMap[devId] = online;
    }
  }

  private emitInbound(msg: HardwareInboundMessage): void {
    const hasAuthoritativeStructuredPorts =
      Array.isArray(msg.ports) &&
      msg.ports.length > 0 &&
      (Boolean(msg.topic && /\/status$/i.test(msg.topic)) ||
        msg.type === 'full_state_snapshot');
    if (hasAuthoritativeStructuredPorts) {
      this.hasStructuredPortsTelemetry = true;
      this.cancelPendingReportStatePolls();
    }

    // If authoritative report/status JSON arrived with per-port booleans (`ports[i].on` / `states`),
    // cancel any remaining staggered `reportState` polls immediately.
    if (
      ((msg.topic && /\/status$/i.test(msg.topic)) ||
        msg.type === 'full_state_snapshot') &&
      msg.channelStates &&
      Object.keys(msg.channelStates).length > 0
    ) {
      this.cancelPendingReportStatePolls();
    }

    if (msg.type === 'device_offline' || msg.online === false) {
      if (msg.topic && /\/online$/i.test(msg.topic)) {
        this.recordSmartnestTopicOnlineState(msg.topic, false);
      }
      // Only honor a retained report/online="false" if no fresh live report/status or powerState packet has arrived
      if (msg.retained === true && this.lastLivePacketAtMs !== null) {
        this.recordDiagnostic(
          'CONN',
          `Ignoring stale retained offline packet on ${msg.topic || 'report/online'} after newer live ESP32 packet`
        );
        return;
      }
      this.hardwareOfflineReason =
        msg.errorMessage ?? translate('common:errors.hwReportedOffline');
      this.hasConfirmedLiveOffline = msg.retained !== true;
      this.setEspOnline(
        false,
        msg.retained === true ? 'inbound_retained_offline' : 'inbound_device_offline'
      );
    } else {
      const nowMs = Date.now();
      const hasTelemetryPayload =
        msg.temp !== undefined ||
        msg.tempExt !== undefined ||
        msg.tempEsp !== undefined ||
        (Array.isArray(msg.ports) && msg.ports.length > 0) ||
        msg.amps !== undefined ||
        msg.watts !== undefined ||
        msg.voltage !== undefined ||
        msg.networkName !== undefined ||
        Boolean(msg.topic && /\/status$/i.test(msg.topic));

      if (msg.retained !== true && msg.topic && /\/online$/i.test(msg.topic)) {
        this.recordSmartnestTopicOnlineState(msg.topic, true);
      }

      const isLiveRecoveryPacket =
        (msg.retained !== true &&
          (Boolean(msg.topic && /\/status$/i.test(msg.topic)) ||
            msg.type === 'full_state_snapshot' ||
            msg.type === 'outlet_state_changed' ||
            hasTelemetryPayload ||
            msg.type === 'device_online')) ||
        (msg.isLiveHeartbeat === true && msg.retained !== true);

      if (isLiveRecoveryPacket) {
        if (hasTelemetryPayload) {
          this.lastTelemetryAtMs = nowMs;
        }
        this.markEspHeartbeat(nowMs);
      } else if (
        !this.hasConfirmedLiveOffline &&
        (msg.type === 'outlet_state_changed' ||
          msg.type === 'full_state_snapshot' ||
          hasTelemetryPayload ||
          (msg.type === 'command_ack' && msg.origin !== 'telemetry_sync'))
      ) {
        if (hasTelemetryPayload) {
          this.lastTelemetryAtMs = nowMs;
        }
        this.markEspHeartbeat(nowMs);
      }
    }

    // Single Source of Truth (`v3.x`): Once structured `report/status` (`ports[0..3]`) telemetry
    // is active, ignore `<deviceId>/report/powerState` for mutating outlet states so a Device ID
    // slot-order mismatch between the app and ESP32/Wokwi can NEVER ghost-flicker another socket.
    if (
      this.hasStructuredPortsTelemetry &&
      !Array.isArray(msg.ports) &&
      isSmartnestPowerStateTopic(msg.topic)
    ) {
      this.recordDiagnostic(
        'CONN',
        `Ignoring ${msg.topic} (${msg.rawPayload ?? String(msg.isOn)}) — authoritative report/status ports[0..3] is active`
      );
      return;
    }

    for (const listener of this.inboundListeners) {
      listener(msg);
    }
  }

  private clearTimers(): void {
    this.cancelPendingReportStatePolls();
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private validateEndpointUrl(url: string): string | null {
    if (!url || !url.trim()) {
      return translate('common:errors.hwUnconfigured');
    }
    const trimmed = url.trim();
    const isDirectTcpOrTlsMqtt = /^(tcp|mqtt|ssl|mqtts|tls):\/\/.+/i.test(
      trimmed
    );
    const isSecureWss = /^wss:\/\/.+/i.test(trimmed);
    const isLocalDevWs =
      /^ws:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/.*)?$/i.test(
        trimmed
      );

    if (!isDirectTcpOrTlsMqtt && !isSecureWss && !isLocalDevWs) {
      return translate('common:errors.hwInvalidEndpoint');
    }
    return null;
  }

  async connect(
    config: HardwareConnectionConfig,
    credentials: HardwareCredentials = {},
    options?: ConnectHardwareOptions
  ): Promise<CommandResult<{ state: ConnectionLifecycleState }>> {
    const timestamp = new Date().toISOString();

    if (this.externalConnectionGuard && !this.externalConnectionGuard()) {
      this.manualDisconnect = true;
      this.clearTimers();
      this.teardownSocketOnly({ sendDisconnectPacket: false });
      const demoMsg = translate('common:notices.demoModeActiveTitle');
      this.setLifecycle('disconnected', demoMsg);
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: demoMsg,
        timestamp,
      };
    }

    const rawProtocol: HardwareProtocol =
      config.protocol || DEFAULT_CLOUD_TRANSPORT_PROTOCOL;
    const rawEndpointTrimmed = (config.endpointUrl ?? '').trim();
    const nativeTcpReady = isNativeMqttTcpAvailable();

    // On Android with Native TCP MQTT (`ElectroNovaMqttTcp`), NEVER fall back to
    // hammering a local laptop bridge (`ws://10.0.2.2:8088` / `ws://localhost:8088`):
    // upgrade directly to `tcp://smartnest.cz:1883` when credentials exist, or mark unconfigured.
    const shouldPromoteLocalBridgeOnNative =
      nativeTcpReady &&
      rawProtocol === 'backend-bridge-wss' &&
      (!rawEndpointTrimmed || isLocalLaptopBridgeUrl(rawEndpointTrimmed));

    const activeProtocol: HardwareProtocol = shouldPromoteLocalBridgeOnNative
      ? 'smartnest'
      : rawProtocol;

    const hiveMq =
      activeProtocol === 'electronova_cloud' ? getHiveMqCloudConfig() : null;

    const normalizedSmartnestMap = normalizeSmartnestOutletMap(
      config.smartnestOutletDeviceIds
    );
    const rawCredentialClientId = credentials.clientId?.trim();
    const isAllowedCredentialClientId =
      Boolean(rawCredentialClientId) &&
      isValidAppMqttClientId(rawCredentialClientId, normalizedSmartnestMap) &&
      (activeProtocol !== 'smartnest' ||
        rawCredentialClientId?.toLowerCase() ===
          SMARTNEST_APP_DEFAULT_CLIENT_ID.toLowerCase());
    const sanitizedCredentialClientId = isAllowedCredentialClientId
      ? rawCredentialClientId
      : activeProtocol === 'smartnest'
        ? SMARTNEST_APP_DEFAULT_CLIENT_ID
        : undefined;
    if (
      rawCredentialClientId &&
      (!isAllowedCredentialClientId || !sanitizedCredentialClientId)
    ) {
      const replacementClientId =
        activeProtocol === 'smartnest'
          ? getDedicatedAppSmartnestDeviceId(normalizedSmartnestMap)
          : getOrCreateSmartnestMqttClientId();
      this.recordDiagnostic(
        'CONN',
        `Discarded invalid/outlet clientId="${rawCredentialClientId}" from credentials — enforcing ${activeProtocol === 'smartnest' ? 'dedicated 5th Smartnest app' : 'dynamic'} clientId="${replacementClientId}"`
      );
    }

    const effectiveCredentials: HardwareCredentials =
      activeProtocol === 'electronova_cloud'
        ? {
            ...credentials,
            username:
              credentials.username?.trim() || hiveMq?.username?.trim() || undefined,
            passwordOrToken:
              credentials.passwordOrToken?.trim() ||
              hiveMq?.password?.trim() ||
              undefined,
            clientId: sanitizedCredentialClientId,
          }
        : {
            ...credentials,
            username: credentials.username?.trim() || undefined,
            passwordOrToken: credentials.passwordOrToken?.trim() || undefined,
            clientId: sanitizedCredentialClientId,
          };

    const hasSmartnestCreds = Boolean(
      effectiveCredentials.username?.trim() &&
        effectiveCredentials.passwordOrToken?.trim()
    );
    const hasAnySmartnestOutlet = Object.values(normalizedSmartnestMap).some(
      (id) => id.length > 0
    );

    const rawSmartnestEndpoint = shouldPromoteLocalBridgeOnNative
      ? ''
      : rawEndpointTrimmed;
    const shouldUpgradeLegacySmartnestUrl =
      !rawSmartnestEndpoint ||
      (nativeTcpReady &&
        (isLocalLaptopBridgeUrl(rawSmartnestEndpoint) ||
          /^wss:\/\/(www\.)?smartnest\.cz\/mqtt\/?$/i.test(
            rawSmartnestEndpoint
          )));

    const resolvedSmartnestOutletMap: HardwareConnectionConfig['smartnestOutletDeviceIds'] =
      config.smartnestOutletDeviceIds !== undefined ||
      hasAnySmartnestOutlet ||
      !config.deviceId?.trim() ||
      isElectroNovaStripSerial(config.deviceId)
        ? normalizedSmartnestMap
        : {
            ...normalizedSmartnestMap,
            '1': config.deviceId.trim(),
          };
    const resolvedSmartnestPrimaryId =
      getPrimarySmartnestDeviceId(resolvedSmartnestOutletMap) ?? '';

    const effectiveConfig: HardwareConnectionConfig =
      activeProtocol === 'electronova_cloud'
        ? {
            ...config,
            protocol: 'electronova_cloud',
            endpointUrl: (config.endpointUrl?.trim() || hiveMq?.url || '').trim(),
            topicPrefix: `electronova/${(config.deviceId ?? '').trim()}`,
          }
        : activeProtocol === 'smartnest'
          ? {
              ...config,
              protocol: 'smartnest',
              deviceId: resolvedSmartnestPrimaryId,
              topicPrefix: `smartpower/${resolvedSmartnestPrimaryId || 'sp-strip-s4-01'}`,
              endpointUrl: (
                shouldUpgradeLegacySmartnestUrl
                  ? hasSmartnestCreds
                    ? SMARTNEST_TCP_ENDPOINT
                    : ''
                  : rawSmartnestEndpoint
              ).trim(),
              smartnestOutletDeviceIds: resolvedSmartnestOutletMap,
            }
          : {
              ...config,
              protocol: activeProtocol,
              smartnestOutletDeviceIds: normalizedSmartnestMap,
            };

    const validationError = this.validateEndpointUrl(effectiveConfig.endpointUrl);
    if (validationError) {
      this.manualDisconnect = true;
      this.clearTimers();
      this.setLifecycle('unconfigured', validationError);
      return {
        ok: false,
        errorCode: 'UNCONFIGURED',
        errorMessage: validationError,
        timestamp,
      };
    }

    if (
      effectiveConfig.protocol === 'electronova_cloud' &&
      !effectiveConfig.deviceId.trim()
    ) {
      const missingIdMsg = translate('common:errors.hwUnconfigured');
      this.manualDisconnect = true;
      this.clearTimers();
      this.setLifecycle('unconfigured', missingIdMsg);
      return {
        ok: false,
        errorCode: 'UNCONFIGURED',
        errorMessage: missingIdMsg,
        timestamp,
      };
    }

    if (effectiveConfig.protocol === 'smartnest') {
      const smartnestErr = validateSmartnestConfig(
        effectiveConfig,
        effectiveCredentials
      );
      if (smartnestErr) {
        this.manualDisconnect = true;
        this.clearTimers();
        this.teardownSocketOnly({ sendDisconnectPacket: false });
        this.setLifecycle('unconfigured', smartnestErr);
        return {
          ok: false,
          errorCode: 'UNCONFIGURED',
          errorMessage: smartnestErr,
          timestamp,
        };
      }
    }

    const resolvedTargetClientId = this.resolveSessionMqttClientId(
      effectiveConfig,
      effectiveCredentials
    );
    const matchesSameSessionTarget = this.isSameSessionTarget(
      effectiveConfig,
      effectiveCredentials
    );
    const matchesSameClientId =
      Boolean(resolvedTargetClientId) &&
      (this.inFlightConnectClientId === resolvedTargetClientId ||
        (this.activeClientId === resolvedTargetClientId &&
          this.activeConfig?.protocol === effectiveConfig.protocol &&
          this.activeConfig?.endpointUrl.trim() ===
            effectiveConfig.endpointUrl.trim() &&
          (this.activeCredentials.username ?? '').trim() ===
            (effectiveCredentials.username ?? '').trim()));

    // Strict Single-Flight Connection Mutex:
    // 1) Reuse active session when already connected to the exact same target (same endpoint, creds, clientId & 4 outlet IDs).
    if (
      !options?.forceReconnect &&
      matchesSameSessionTarget &&
      this.lifecycleState === 'connected' &&
      (this.activeTransportKind === 'native-tcp' ||
        (this.socket && this.socket.readyState === 1))
    ) {
      this.manualDisconnect = false;
      this.activeConfig = { ...effectiveConfig };
      this.recordDiagnostic(
        'CONN',
        `Reusing active persistent session (${effectiveConfig.protocol} -> ${this.resolvedEndpointUrl || effectiveConfig.endpointUrl}, clientId=${resolvedTargetClientId})`
      );
      return {
        ok: true,
        data: { state: 'connected' },
        timestamp,
      };
    }

    // 2) Deduplicate concurrent connect() calls by awaiting the existing in-flight handshake
    //    instead of incrementing nativeSessionToken and opening overlapping sockets to smartnest.cz.
    if (
      this.inFlightConnectPromise &&
      ((!options?.forceReconnect &&
        (matchesSameSessionTarget || matchesSameClientId)) ||
        (effectiveConfig.protocol === 'smartnest' &&
          this.inFlightConnectClientId === resolvedTargetClientId))
    ) {
      this.recordDiagnostic(
        'CONN',
        `Joining in-flight connection handshake (single-flight mutex, ${effectiveConfig.protocol} -> ${effectiveConfig.endpointUrl}, clientId=${resolvedTargetClientId})`
      );
      return this.inFlightConnectPromise;
    }

    // 3) Respect Smartnest broker rate-limit cooldown (>= 10s after rc=32109 or code=5)
    //    so callers never burst-retry multiple TCP handshakes within the same second.
    const brokerCooldownRemainingMs =
      this.getBrokerRateLimitCooldownRemainingMs();
    if (
      !options?.forceReconnect &&
      effectiveConfig.protocol === 'smartnest' &&
      brokerCooldownRemainingMs > 0 &&
      (matchesSameSessionTarget || matchesSameClientId)
    ) {
      this.recordDiagnostic(
        'CONN',
        `Deferring Smartnest connect for ${brokerCooldownRemainingMs}ms due to broker rate-limit cooldown (clientId=${resolvedTargetClientId})`
      );
      if (!this.authRejected) {
        this.scheduleReconnectIfNeeded();
      }
      return {
        ok: false,
        errorCode: this.authRejected ? 'AUTH_FAILED' : 'OFFLINE',
        errorMessage:
          this.lastError || translate('common:errors.hwConnectionLost'),
        timestamp,
      };
    }

    if (!this.isNetworkOnline) {
      this.manualDisconnect = false;
      this.activeConfig = { ...effectiveConfig };
      this.activeCredentials = { ...effectiveCredentials };
      const offlineMsg = translate('common:errors.hwConnectionLost');
      this.recordDiagnostic(
        'DROP',
        `Connect deferred because network is unreachable (${effectiveConfig.protocol} -> ${effectiveConfig.endpointUrl})`
      );
      this.setLifecycle('disconnected', offlineMsg);
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: offlineMsg,
        timestamp,
      };
    }

    const isMqttProtocol =
      effectiveConfig.protocol === 'mqtt-wss' ||
      effectiveConfig.protocol === 'smartnest' ||
      effectiveConfig.protocol === 'electronova_cloud';

    const switchingTarget = !matchesSameSessionTarget;
    if (switchingTarget) {
      this.hasStructuredPortsTelemetry = false;
    }
    this.manualDisconnect = false;
    this.authRejected = false;
    this.hasSubscribedCurrentSession = false;
    this.lastConnectAttemptAtMs = Date.now();
    this.activeConfig = { ...effectiveConfig };
    this.activeCredentials = { ...effectiveCredentials };
    if (this.pendingConnectSettler) {
      this.pendingConnectSettler({
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: translate('common:errors.hwHandshakeClosed'),
        timestamp,
      });
    }
    this.teardownSocketOnly();
    this.clearTimers();

    const isRetry = this.reconnectAttempts > 0;
    this.setLifecycle(isRetry ? 'reconnecting' : 'connecting');
    this.inFlightConnectClientId = resolvedTargetClientId;

    let settledSync = false;
    const handshakePromise = new Promise<
      CommandResult<{ state: ConnectionLifecycleState }>
    >((resolve) => {
      let settled = false;

      const finish = (
        result: CommandResult<{ state: ConnectionLifecycleState }>
      ) => {
        if (settled) return;
        settled = true;
        settledSync = true;
        if (this.pendingConnectSettler === finish) {
          this.pendingConnectSettler = null;
        }
        if (this.inFlightConnectPromise === handshakePromise) {
          this.inFlightConnectPromise = null;
          this.inFlightConnectClientId = null;
        }
        if (this.connectTimeoutTimer) {
          clearTimeout(this.connectTimeoutTimer);
          this.connectTimeoutTimer = null;
        }
        resolve(result);
      };
      this.pendingConnectSettler = finish;

      const attemptDeviceIds = smartnestOutletMapToArray(
        effectiveConfig.smartnestOutletDeviceIds
      );
      const attemptDeviceIdsLabel = `[${attemptDeviceIds.join(',')}]`;
      const attemptUsername = effectiveCredentials.username?.trim() || '(none)';

      this.connectTimeoutTimer = setTimeout(() => {
        const timeoutMsg = translate('common:errors.hwConnectTimeout', {
          ms: effectiveConfig.connectTimeoutMs,
        });
        const activeTargetUrl =
          this.resolvedEndpointUrl || effectiveConfig.endpointUrl;
        const timeoutHostPort = formatMqttHostPort(activeTargetUrl);
        const timeoutClientId =
          this.activeClientId || getOrCreateSmartnestMqttClientId();
        this.recordConnectAttempt({
          transport:
            this.activeTransportKind === 'native-tcp'
              ? 'native-tcp'
              : isMqttProtocol
                ? 'websocket'
                : 'bridge',
          protocol: effectiveConfig.protocol,
          endpointUrl: activeTargetUrl,
          hostPort: timeoutHostPort,
          clientId: timeoutClientId,
          username: attemptUsername,
          primaryDeviceId: effectiveConfig.deviceId || '',
          deviceIds: attemptDeviceIds,
          outcome: 'timeout',
          reason: `timeout=${effectiveConfig.connectTimeoutMs}ms`,
        });
        this.recordDiagnostic(
          'DROP',
          `Connect handshake timed out after ${effectiveConfig.connectTimeoutMs}ms (${effectiveConfig.protocol} -> ${activeTargetUrl}) host="${timeoutHostPort}" clientId="${timeoutClientId}" username="${attemptUsername}" deviceIds=${attemptDeviceIdsLabel}`
        );
        this.teardownSocketOnly();
        this.setLifecycle('error', timeoutMsg);
        finish({
          ok: false,
          errorCode: 'TIMEOUT',
          errorMessage: timeoutMsg,
          timestamp: new Date().toISOString(),
        });
        this.scheduleReconnectIfNeeded();
      }, effectiveConfig.connectTimeoutMs);

      const wantsTcpMqtt = isTcpMqttEndpoint(effectiveConfig.endpointUrl);
      const nativeMod = wantsTcpMqtt ? getNativeMqttTcpModule() : null;

      if (wantsTcpMqtt && nativeMod) {
        this.activeTransportKind = 'native-tcp';
        this.resolvedEndpointUrl = effectiveConfig.endpointUrl;
        const nativeHostPort = formatMqttHostPort(effectiveConfig.endpointUrl);
        const sessionToken = ++this.nativeSessionToken;

        void (async () => {
          await ensurePersistedSmartnestClientId().catch(() => {});
          if (settled || sessionToken !== this.nativeSessionToken) {
            return;
          }
          const clientId = this.resolveSessionMqttClientId(
            effectiveConfig,
            effectiveCredentials
          );
          this.activeClientId = clientId;
          this.recordConnectAttempt({
            transport: 'native-tcp',
            protocol: effectiveConfig.protocol,
            endpointUrl: effectiveConfig.endpointUrl,
            hostPort: nativeHostPort,
            clientId,
            username: attemptUsername,
            primaryDeviceId: effectiveConfig.deviceId || '',
            deviceIds: attemptDeviceIds,
            outcome: 'connecting',
          });
          this.recordDiagnostic(
            'CONN',
            `Initiating Native TCP MQTT connect (${effectiveConfig.protocol} -> ${effectiveConfig.endpointUrl}) host="${nativeHostPort}" clientId=${clientId} username="${attemptUsername}" primaryDeviceId=${effectiveConfig.deviceId || 'none'} deviceIds=${attemptDeviceIdsLabel}`
          );

          try {
            const connectRes = await nativeMod.connect({
              brokerUrl: effectiveConfig.endpointUrl.trim(),
              clientId,
              username: effectiveCredentials.username?.trim(),
              password: effectiveCredentials.passwordOrToken?.trim(),
              keepAliveSec: 60,
              connectTimeoutMs: effectiveConfig.connectTimeoutMs,
              cleanSession: true,
            });

            if (settled || sessionToken !== this.nativeSessionToken) {
              return;
            }

            if (!connectRes.ok) {
              const rc = connectRes.returnCode;
              const isAuth = rc === 4 || rc === 5;
              const rcDesc = this.formatConnackReason(rc);
              const errMsg = isAuth
                ? this.buildAuthFailedMessage(effectiveConfig, clientId, rc)
                : rc && rc > 0
                  ? translate('common:errors.hwBrokerRejected', { code: rc })
                  : connectRes.errorMessage?.trim() ||
                    translate('common:errors.hwEndpointUnreachable');
              this.recordConnectAttempt({
                transport: 'native-tcp',
                protocol: effectiveConfig.protocol,
                endpointUrl: effectiveConfig.endpointUrl,
                hostPort: nativeHostPort,
                clientId,
                username: attemptUsername,
                primaryDeviceId: effectiveConfig.deviceId || '',
                deviceIds: attemptDeviceIds,
                outcome: isAuth ? 'rejected' : 'error',
                returnCode: rc,
                reason: rcDesc,
              });
              this.recordDiagnostic(
                'DROP',
                `Native TCP MQTT connect failed (${rcDesc}) clientId="${clientId}" username="${attemptUsername}" host="${nativeHostPort}" deviceIds=${attemptDeviceIdsLabel} transport="native-tcp (${effectiveConfig.endpointUrl})"${isAuth ? ' — AUTH_FAILED halting auto-reconnect' : ''}`
              );
              if (rc === 5 && effectiveConfig.protocol === 'smartnest') {
                this.armBrokerRateLimitCooldown(
                  'native TCP CONNACK rc=5 Not Authorized',
                  effectiveConfig
                );
              }
              this.authRejected = isAuth;
              this.manualDisconnect = isAuth;
              this.teardownSocketOnly({ sendDisconnectPacket: false });
              this.setLifecycle('error', errMsg);
              finish({
                ok: false,
                errorCode: isAuth ? 'AUTH_FAILED' : 'OFFLINE',
                errorMessage: errMsg,
                timestamp: new Date().toISOString(),
              });
              if (!isAuth) {
                this.scheduleReconnectIfNeeded();
              }
              return;
            }

            this.nativeEventCleanup = subscribeToNativeMqttEvents((evt) => {
              if (sessionToken !== this.nativeSessionToken) return;
              this.lastActivityAtMs = Date.now();

              if (evt.type === 'message' && evt.payload !== undefined) {
                const topic = evt.topic ?? '';
                const primaryId = resolvePrimarySmartnestDeviceId(
                  effectiveConfig.smartnestOutletDeviceIds,
                  effectiveConfig.deviceId
                );
                if (
                  effectiveConfig.protocol === 'smartnest' &&
                  topic &&
                  /^[^/]+\/(?:report|directive)\/online$/i.test(topic)
                ) {
                  const msgDevId = topic.split('/')[0]?.trim();
                  const isOfflinePayload = /^(?:false|offline|0)$/i.test(
                    evt.payload.trim()
                  );
                  const isOnlinePayload = /^(?:true|online|1)$/i.test(
                    evt.payload.trim()
                  );
                  if (msgDevId && !isElectroNovaStripSerial(msgDevId)) {
                    if (isOfflinePayload) {
                      this.smartnestDeviceOnlineMap[msgDevId] = false;
                    } else if (isOnlinePayload) {
                      this.smartnestDeviceOnlineMap[msgDevId] = true;
                    }
                  }
                  if (isOfflinePayload && primaryId && msgDevId && msgDevId !== primaryId) {
                    this.recordDiagnostic(
                      'CONN',
                      `Ignoring secondary virtual-channel online="${evt.payload.trim()}" on ${topic}`
                    );
                    return;
                  }
                }
                const activeSlotMap = (this.activeConfig ?? effectiveConfig)
                  .smartnestOutletDeviceIds;
                const smartnestMsg =
                  effectiveConfig.protocol === 'smartnest' && topic
                    ? parseSmartnestInboundMessage(
                        topic,
                        evt.payload,
                        activeSlotMap,
                        { retained: Boolean(evt.retained) }
                      )
                    : null;
                const normalized =
                  smartnestMsg ??
                  normalizeInboundHardwarePayload(evt.payload, topic);
                if (normalized) {
                  if (evt.retained !== undefined && normalized.retained === undefined) {
                    normalized.retained = Boolean(evt.retained);
                  }
                  this.emitInbound(normalized);
                }
                return;
              }

              if (evt.type === 'disconnected') {
                this.nativeEventCleanup?.();
                this.nativeEventCleanup = null;
                this.activeTransportKind = 'none';
                this.hasSubscribedCurrentSession = false;
                if (this.pingTimer) {
                  clearInterval(this.pingTimer);
                  this.pingTimer = null;
                }

                if (!this.manualDisconnect) {
                  this.recordDiagnostic(
                    'DROP',
                    `Active native TCP MQTT session lost (rc=${evt.reasonCode ?? 0}, reason="${evt.errorMessage || 'connection_lost'}", netOnline=${this.isNetworkOnline})`
                  );
                  if (
                    effectiveConfig.protocol === 'smartnest' &&
                    evt.reasonCode === 32109
                  ) {
                    this.armBrokerRateLimitCooldown(
                      'rc=32109 Connection lost',
                      effectiveConfig
                    );
                  }
                  if (effectiveConfig.autoReconnect && this.isNetworkOnline) {
                    // Transient socket drop: enter reconnecting immediately without emitting
                    // a hard device_offline event so live outlet telemetry stays intact
                    // unless the full 25-second heartbeat timeout expires.
                    this.scheduleReconnectIfNeeded();
                  } else {
                    this.setLifecycle(
                      'disconnected',
                      translate('common:errors.hwConnectionLost')
                    );
                    this.emitInbound({
                      type: 'device_offline',
                      timestamp: new Date().toISOString(),
                    });
                    this.scheduleReconnectIfNeeded();
                  }
                } else {
                  this.setLifecycle('disconnected');
                }
              }
            });

            const subTopics = this.getSubscriptionTopicsForConfig(effectiveConfig);
            if (subTopics.length > 0) {
              await nativeMod.subscribe(subTopics, 1);
              this.hasSubscribedCurrentSession = true;
            }
            this.sessionConnectedAtMs = Date.now();
            this.lastEspHeartbeatMs = null;
            this.lastLivePacketAtMs = null;
            this.lastTelemetryAtMs = null;
            this.hardwareOfflineReason = null;
            this.hasConfirmedLiveOffline = false;
            this.heartbeatProbeSentAtMs = null;
            this.firstProbeSinceHeartbeatMs = null;
            this.espOnline = effectiveConfig.protocol !== 'smartnest';
            await this.dispatchSmartnestStatusCheck(effectiveConfig, {
              force: true,
            });
            this.scheduleSmartnestReportStateFallback(
              effectiveConfig,
              sessionToken
            );

            if (settled || sessionToken !== this.nativeSessionToken) {
              return;
            }

            this.lastActivityAtMs = Date.now();
            this.reconnectAttempts = 0;
            this.authRejected = false;
            this.recordConnectAttempt({
              transport: 'native-tcp',
              protocol: effectiveConfig.protocol,
              endpointUrl: effectiveConfig.endpointUrl,
              hostPort: nativeHostPort,
              clientId,
              username: attemptUsername,
              primaryDeviceId: effectiveConfig.deviceId || '',
              deviceIds: attemptDeviceIds,
              outcome: 'connected',
              returnCode: 0,
            });
            this.recordDiagnostic(
              'CONN',
              `Persistent Native TCP MQTT session established (${effectiveConfig.protocol} -> ${effectiveConfig.endpointUrl}, host="${nativeHostPort}", clientId=${clientId}, username="${attemptUsername}", deviceIds=${attemptDeviceIdsLabel})`
            );
            this.setLifecycle('connected');
            this.startKeepAlive(effectiveConfig);
            this.startEspHeartbeatWatchdog();
            finish({
              ok: true,
              data: { state: 'connected' },
              timestamp: new Date().toISOString(),
            });
          } catch (err) {
            if (settled || sessionToken !== this.nativeSessionToken) {
              return;
            }
            const errMsg =
              err instanceof Error && err.message.trim()
                ? err.message.trim()
                : translate('common:errors.hwEndpointUnreachable');
            this.recordConnectAttempt({
              transport: 'native-tcp',
              protocol: effectiveConfig.protocol,
              endpointUrl: effectiveConfig.endpointUrl,
              hostPort: nativeHostPort,
              clientId,
              username: attemptUsername,
              primaryDeviceId: effectiveConfig.deviceId || '',
              deviceIds: attemptDeviceIds,
              outcome: 'error',
              reason: errMsg,
            });
            this.recordDiagnostic(
              'DROP',
              `Native TCP MQTT exception (${effectiveConfig.protocol} -> ${effectiveConfig.endpointUrl}) host="${nativeHostPort}" clientId="${clientId}" username="${attemptUsername}" deviceIds=${attemptDeviceIdsLabel}: ${errMsg}`
            );
            this.teardownSocketOnly({ sendDisconnectPacket: false });
            this.setLifecycle('error', errMsg);
            finish({
              ok: false,
              errorCode: 'OFFLINE',
              errorMessage: errMsg,
              timestamp: new Date().toISOString(),
            });
            this.scheduleReconnectIfNeeded();
          }
        })();
        return;
      }

      const wsTargetUrl = wantsTcpMqtt
        ? resolveSmartnestWssFallbackEndpoint(effectiveConfig.endpointUrl)
        : effectiveConfig.endpointUrl;

      if (wantsTcpMqtt) {
        this.recordDiagnostic(
          'CONN',
          `Native TCP module unavailable — using WebSocket MQTT fallback (${wsTargetUrl})`
        );
      }

      this.activeTransportKind = 'websocket';
      this.resolvedEndpointUrl = wsTargetUrl;

      let attemptedWsClientId = '';
      const wsHostPort = formatMqttHostPort(wsTargetUrl);
      void ensurePersistedSmartnestClientId().catch(() => {});

      const openWebSocketAttempt = () => {
        let ws: WebSocketLike;
        try {
          ws = isMqttProtocol
            ? this.wsFactory(wsTargetUrl, 'mqtt')
            : this.wsFactory(wsTargetUrl);
          ws.binaryType = 'arraybuffer';
          this.socket = ws;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : translate('common:errors.hwTransportUnavailable');
          this.recordDiagnostic(
            'DROP',
            `WebSocket creation failed (${effectiveConfig.protocol}): ${msg}`
          );
          this.setLifecycle('error', msg);
          finish({
            ok: false,
            errorCode: 'OFFLINE',
            errorMessage: msg,
            timestamp: new Date().toISOString(),
          });
          return;
        }

        ws.onopen = () => {
          this.lastActivityAtMs = Date.now();
          if (isMqttProtocol) {
            const clientId = this.resolveSessionMqttClientId(
              effectiveConfig,
              effectiveCredentials
            );
            attemptedWsClientId = clientId;
            this.activeClientId = clientId;
            this.recordConnectAttempt({
              transport: 'websocket',
              protocol: effectiveConfig.protocol,
              endpointUrl: wsTargetUrl,
              hostPort: wsHostPort,
              clientId,
              username: attemptUsername,
              primaryDeviceId: effectiveConfig.deviceId || '',
              deviceIds: attemptDeviceIds,
              outcome: 'connecting',
            });
            this.recordDiagnostic(
              'CONN',
              `Initiating WebSocket MQTT connect (${effectiveConfig.protocol} -> ${wsTargetUrl}) host="${wsHostPort}" clientId=${clientId} username="${attemptUsername}" primaryDeviceId=${effectiveConfig.deviceId || 'none'} deviceIds=${attemptDeviceIdsLabel}`
            );
            const connectPacket = encodeMqttConnectPacket({
              clientId,
              username: effectiveCredentials.username?.trim(),
              password: effectiveCredentials.passwordOrToken?.trim(),
              keepAliveSec: 60,
            });
            try {
              ws.send(connectPacket);
            } catch {
              // handled by onerror/onclose
            }
          } else {
            // Backend Bridge over WSS: only send `auth` frame when a non-empty secret/token is present
            // so cloud-restored usernames without local API keys never trigger `rc=5` broker rejections.
            const trimmedSecret = (
              effectiveCredentials.passwordOrToken ?? ''
            ).trim();
            const trimmedUser = (effectiveCredentials.username ?? '').trim();
            const sentBridgeAuth = Boolean(trimmedSecret);

            if (sentBridgeAuth) {
              const resolvedBridgeClientId =
                effectiveCredentials.clientId &&
                isValidAppMqttClientId(
                  effectiveCredentials.clientId,
                  effectiveConfig.smartnestOutletDeviceIds
                )
                  ? effectiveCredentials.clientId.trim()
                  : undefined;
              if (resolvedBridgeClientId) {
                this.activeClientId = resolvedBridgeClientId;
              }
              this.recordConnectAttempt({
                transport: 'bridge',
                protocol: effectiveConfig.protocol,
                endpointUrl: wsTargetUrl,
                hostPort: wsHostPort,
                clientId: resolvedBridgeClientId || '(bridge-managed)',
                username: trimmedUser || '(none)',
                primaryDeviceId: effectiveConfig.deviceId || '',
                deviceIds: attemptDeviceIds,
                outcome: 'connected',
              });
              try {
                ws.send(
                  JSON.stringify({
                    type: 'auth',
                    deviceId: effectiveConfig.deviceId,
                    clientId: resolvedBridgeClientId,
                    username: trimmedUser || undefined,
                    password: trimmedSecret,
                    apiKey: trimmedSecret,
                    token: trimmedSecret,
                    passwordOrToken: trimmedSecret,
                    outletDeviceIds: effectiveConfig.smartnestOutletDeviceIds,
                  })
                );
              } catch {
                // ignore
              }
            } else {
              this.reconnectAttempts = 0;
            }
            this.sessionConnectedAtMs = Date.now();
            this.espOnline = true;
            this.recordDiagnostic(
              'CONN',
              `Persistent WebSocket bridge session established (${effectiveConfig.endpointUrl}) host="${wsHostPort}" username="${trimmedUser || '(none)'}" deviceIds=${attemptDeviceIdsLabel}`
            );
            this.setLifecycle('connected');
            this.startKeepAlive(effectiveConfig);
            this.startEspHeartbeatWatchdog();
            finish({
              ok: true,
              data: { state: 'connected' },
              timestamp: new Date().toISOString(),
            });
          }
        };

        ws.onmessage = (event) => {
          this.lastActivityAtMs = Date.now();
          if (isMqttProtocol) {
            const bytes = toUint8Array(event.data);
            if (!bytes) return;
            const frames = decodeMqttFrames(bytes);

            for (const frame of frames) {
              if (frame.type === 'CONNACK') {
                if (frame.returnCode === 0) {
                  this.sessionConnectedAtMs = Date.now();
                  this.lastEspHeartbeatMs = null;
                  this.lastLivePacketAtMs = null;
                  this.lastTelemetryAtMs = null;
                  this.hardwareOfflineReason = null;
                  this.hasConfirmedLiveOffline = false;
                  this.heartbeatProbeSentAtMs = null;
                  this.firstProbeSinceHeartbeatMs = null;
                  this.espOnline = effectiveConfig.protocol !== 'smartnest';
                  this.subscribeMqttTopics(effectiveConfig);
                  void this.dispatchSmartnestStatusCheck(effectiveConfig, {
                    force: true,
                  });
                  this.scheduleSmartnestReportStateFallback(effectiveConfig);
                  this.reconnectAttempts = 0;
                  this.authRejected = false;
                  this.recordConnectAttempt({
                    transport: 'websocket',
                    protocol: effectiveConfig.protocol,
                    endpointUrl: wsTargetUrl,
                    hostPort: wsHostPort,
                    clientId: attemptedWsClientId,
                    username: attemptUsername,
                    primaryDeviceId: effectiveConfig.deviceId || '',
                    deviceIds: attemptDeviceIds,
                    outcome: 'connected',
                    returnCode: 0,
                  });
                  this.recordDiagnostic(
                    'CONN',
                    `Persistent MQTT session established (${effectiveConfig.protocol} -> ${wsTargetUrl}, host="${wsHostPort}", clientId=${attemptedWsClientId}, username="${attemptUsername}", deviceIds=${attemptDeviceIdsLabel})`
                  );
                  this.setLifecycle('connected');
                  this.startKeepAlive(effectiveConfig);
                  this.startEspHeartbeatWatchdog();
                  finish({
                    ok: true,
                    data: { state: 'connected' },
                    timestamp: new Date().toISOString(),
                  });
                } else {
                  const isAuth =
                    frame.returnCode === 4 || frame.returnCode === 5;
                  const rcDesc = this.formatConnackReason(frame.returnCode);
                  const errMsg = isAuth
                    ? this.buildAuthFailedMessage(
                        effectiveConfig,
                        attemptedWsClientId,
                        frame.returnCode
                      )
                    : translate('common:errors.hwBrokerRejected', {
                        code: frame.returnCode ?? 0,
                      });
                  this.recordConnectAttempt({
                    transport: 'websocket',
                    protocol: effectiveConfig.protocol,
                    endpointUrl: wsTargetUrl,
                    hostPort: wsHostPort,
                    clientId: attemptedWsClientId,
                    username: attemptUsername,
                    primaryDeviceId: effectiveConfig.deviceId || '',
                    deviceIds: attemptDeviceIds,
                    outcome: isAuth ? 'rejected' : 'error',
                    returnCode: frame.returnCode,
                    reason: rcDesc,
                  });
                  this.recordDiagnostic(
                    'DROP',
                    `Broker rejected MQTT CONNECT (${rcDesc}) clientId="${attemptedWsClientId}" username="${attemptUsername}" host="${wsHostPort}" deviceIds=${attemptDeviceIdsLabel} transport="websocket (${wsTargetUrl})"${isAuth ? ' — AUTH_FAILED halting auto-reconnect' : ''}`
                  );
                  if (
                    frame.returnCode === 5 &&
                    effectiveConfig.protocol === 'smartnest'
                  ) {
                    this.armBrokerRateLimitCooldown(
                      'websocket CONNACK rc=5 Not Authorized',
                      effectiveConfig
                    );
                  }
                  this.authRejected = isAuth;
                  this.manualDisconnect = isAuth; // Do not infinite-loop on rc=4/5 auth failure
                  this.teardownSocketOnly({ sendDisconnectPacket: false });
                  this.setLifecycle('error', errMsg);
                  finish({
                    ok: false,
                    errorCode: isAuth ? 'AUTH_FAILED' : 'OFFLINE',
                    errorMessage: errMsg,
                    timestamp: new Date().toISOString(),
                  });
                  if (!isAuth) {
                    this.scheduleReconnectIfNeeded();
                  }
                }
            } else if (frame.type === 'PUBACK' && frame.packetId !== undefined) {
              const ackedCmd = this.pendingPubAcks.get(frame.packetId);
              if (ackedCmd) {
                this.pendingPubAcks.delete(frame.packetId);
                const channelStates: Partial<Record<1 | 2 | 3 | 4, boolean>> = {};
                if (
                  ackedCmd.targetType === 'outlet' &&
                  ackedCmd.channelNumber &&
                  ackedCmd.targetState !== undefined
                ) {
                  channelStates[ackedCmd.channelNumber] = ackedCmd.targetState;
                } else if (
                  ackedCmd.targetType === 'master' &&
                  ackedCmd.channelNumbers &&
                  ackedCmd.targetState !== undefined
                ) {
                  for (const ch of ackedCmd.channelNumbers) {
                    channelStates[ch] = ackedCmd.targetState;
                  }
                }
                this.emitInbound({
                  type: 'command_ack',
                  commandId: ackedCmd.commandId,
                  origin: 'remote_command',
                  channelNumber: ackedCmd.channelNumber,
                  isOn: ackedCmd.targetState,
                  channelStates,
                  timestamp: new Date().toISOString(),
                });
              }
            } else if (frame.type === 'PUBLISH' && frame.payload !== undefined) {
              if (frame.qos === 1 && frame.packetId !== undefined && this.socket) {
                try {
                  this.socket.send(encodeMqttPubAckPacket(frame.packetId));
                } catch {
                  // ignore
                }
              }
              const primaryId = resolvePrimarySmartnestDeviceId(
                effectiveConfig.smartnestOutletDeviceIds,
                effectiveConfig.deviceId
              );
              if (
                effectiveConfig.protocol === 'smartnest' &&
                frame.topic &&
                /^[^/]+\/(?:report|directive)\/online$/i.test(frame.topic)
              ) {
                const msgDevId = frame.topic.split('/')[0]?.trim();
                const isOfflinePayload = /^(?:false|offline|0)$/i.test(
                  frame.payload.trim()
                );
                const isOnlinePayload = /^(?:true|online|1)$/i.test(
                  frame.payload.trim()
                );
                if (msgDevId && !isElectroNovaStripSerial(msgDevId)) {
                  if (isOfflinePayload) {
                    this.smartnestDeviceOnlineMap[msgDevId] = false;
                  } else if (isOnlinePayload) {
                    this.smartnestDeviceOnlineMap[msgDevId] = true;
                  }
                }
                if (isOfflinePayload && primaryId && msgDevId && msgDevId !== primaryId) {
                  this.recordDiagnostic(
                    'CONN',
                    `Ignoring secondary virtual-channel online="${frame.payload.trim()}" on ${frame.topic}`
                  );
                  continue;
                }
              }
              const activeWsSlotMap = (this.activeConfig ?? effectiveConfig)
                .smartnestOutletDeviceIds;
              const smartnestMsg =
                effectiveConfig.protocol === 'smartnest' && frame.topic
                  ? parseSmartnestInboundMessage(
                      frame.topic,
                      frame.payload,
                      activeWsSlotMap,
                      { retained: Boolean(frame.retained) }
                    )
                  : null;
              const normalized =
                smartnestMsg ??
                normalizeInboundHardwarePayload(frame.payload, frame.topic);
              if (normalized) {
                if (
                  frame.retained !== undefined &&
                  normalized.retained === undefined
                ) {
                  normalized.retained = Boolean(frame.retained);
                }
                this.emitInbound(normalized);
              }
            }
          }
        } else {
          // Backend Bridge JSON frame
          const text =
            typeof event.data === 'string'
              ? event.data
              : (() => {
                  const arr = toUint8Array(event.data);
                  return arr ? decodeUtf8(arr) : '';
                })();
          if (!text) return;

          try {
            const rawJson = JSON.parse(text) as Record<string, unknown>;
            const rc =
              typeof rawJson.returnCode === 'number'
                ? rawJson.returnCode
                : undefined;
            const isBridgeAuthRejected =
              rawJson.type === 'auth_error' ||
              rawJson.errorCode === 'AUTH_FAILED' ||
              rawJson.authFailed === true ||
              rc === 4 ||
              rc === 5;

            if (isBridgeAuthRejected) {
              const authErrMsg =
                typeof rawJson.errorMessage === 'string' &&
                rawJson.errorMessage.trim()
                  ? rawJson.errorMessage.trim()
                  : translate('common:errors.hwAuthFailed');
              const bridgeClientId =
                (typeof rawJson.clientId === 'string' &&
                  rawJson.clientId.trim()) ||
                this.activeClientId ||
                '(bridge-managed)';
              this.authRejected = true;
              this.manualDisconnect = true;
              this.recordConnectAttempt({
                transport: 'bridge',
                protocol: effectiveConfig.protocol,
                endpointUrl: wsTargetUrl,
                hostPort: wsHostPort,
                clientId: bridgeClientId,
                username: attemptUsername,
                primaryDeviceId: effectiveConfig.deviceId || '',
                deviceIds: attemptDeviceIds,
                outcome: 'rejected',
                returnCode: rc ?? 5,
                reason: authErrMsg,
              });
              this.recordDiagnostic(
                'DROP',
                `Bridge reported MQTT auth rejection rc=${rc ?? 5} clientId="${bridgeClientId}" username="${attemptUsername}" host="${wsHostPort}" deviceIds=${attemptDeviceIdsLabel} (${authErrMsg}) — halting auto-reconnect`
              );
              this.clearTimers();
              this.teardownSocketOnly({ sendDisconnectPacket: false });
              this.setLifecycle('error', authErrMsg);
              this.emitInbound({
                type: 'device_offline',
                authFailed: true,
                returnCode: rc ?? 5,
                errorMessage: authErrMsg,
                timestamp: new Date().toISOString(),
              });
              return;
            }

            if (
              rawJson.type === 'device_online' ||
              rawJson.type === 'suback' ||
              rawJson.type === 'outlet_state_changed' ||
              rawJson.type === 'full_state_snapshot' ||
              rawJson.type === 'command_ack'
            ) {
              this.reconnectAttempts = 0;
              this.authRejected = false;
            }
          } catch {
            // Non-JSON payload handled below
          }

          const normalized = normalizeInboundHardwarePayload(text);
          if (normalized) {
            this.emitInbound(normalized);
          }
        }
      };

      ws.onerror = () => {
        if (!settled) {
          const errMsg = translate('common:errors.hwEndpointUnreachable');
          this.recordDiagnostic(
            'DROP',
            `WebSocket handshake error before open (${effectiveConfig.protocol} -> ${effectiveConfig.endpointUrl})`
          );
          this.setLifecycle('error', errMsg);
          finish({
            ok: false,
            errorCode: 'OFFLINE',
            errorMessage: errMsg,
            timestamp: new Date().toISOString(),
          });
          this.scheduleReconnectIfNeeded();
          return;
        }

        if (ws.readyState === 1) {
          this.recordDiagnostic(
            'CONN',
            `Ignoring transient non-fatal ws.onerror while socket remains OPEN (${effectiveConfig.protocol})`
          );
        }
      };

      ws.onclose = (ev) => {
        if (this.socket !== null && this.socket !== ws) {
          return;
        }
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.socket = null;
        this.activeTransportKind = 'none';

        const closeCode = ev?.code ?? 1006;
        const closeReason = ev?.reason || 'socket_closed';

        if (!settled) {
          const closeMsg = translate('common:errors.hwHandshakeClosed');
          this.recordDiagnostic(
            'DROP',
            `Handshake closed before ready (code=${closeCode}, reason="${closeReason}", netOnline=${this.isNetworkOnline})`
          );
          this.setLifecycle('disconnected', closeMsg);
          finish({
            ok: false,
            errorCode: 'OFFLINE',
            errorMessage: closeMsg,
            timestamp: new Date().toISOString(),
          });
          this.scheduleReconnectIfNeeded();
          return;
        }

        if (!this.manualDisconnect) {
          this.recordDiagnostic(
            'DROP',
            `Active socket closed unexpectedly (code=${closeCode}, reason="${closeReason}", netOnline=${this.isNetworkOnline})`
          );
          this.setLifecycle(
            'disconnected',
            translate('common:errors.hwConnectionLost')
          );
          this.emitInbound({
            type: 'device_offline',
            timestamp: new Date().toISOString(),
          });
          this.scheduleReconnectIfNeeded();
        } else {
          this.recordDiagnostic(
            'DROP',
            `Disconnected by explicit request (code=${closeCode}, reason="${closeReason}")`
          );
          this.setLifecycle('disconnected');
        }
      };
      };

      openWebSocketAttempt();
    });

    if (!settledSync) {
      this.inFlightConnectPromise = handshakePromise;
    } else if (this.inFlightConnectClientId === resolvedTargetClientId) {
      this.inFlightConnectClientId = null;
    }
    return handshakePromise;
  }

  private getSubscriptionTopicsForConfig(
    config: HardwareConnectionConfig
  ): string[] {
    if (config.protocol === 'electronova_cloud') {
      const cloudTopics = buildElectronovaCloudTopics(config.deviceId);
      return [cloudTopics.stateTopic, cloudTopics.statusTopic];
    }

    if (config.protocol === 'smartnest') {
      return buildSmartnestSubscriptionTopics(config.smartnestOutletDeviceIds);
    }

    const prefix = config.topicPrefix.replace(/\/+$/, '');
    return [
      `${prefix}/state`,
      `${prefix}/ack`,
      `${prefix}/status`,
      `${prefix}/outlet/+/state`,
    ];
  }

  private subscribeMqttTopics(config: HardwareConnectionConfig): void {
    if (this.hasSubscribedCurrentSession) return;
    const topics = this.getSubscriptionTopicsForConfig(config);
    if (topics.length === 0) return;

    if (this.activeTransportKind === 'native-tcp') {
      const nativeMod = getNativeMqttTcpModule();
      if (!nativeMod) return;
      this.hasSubscribedCurrentSession = true;
      void nativeMod.subscribe(topics, 1).catch(() => {
        this.hasSubscribedCurrentSession = false;
      });
      return;
    }

    if (!this.socket || this.socket.readyState !== 1) return;
    const packetId = this.nextPacketId();
    try {
      this.hasSubscribedCurrentSession = true;
      this.socket.send(encodeMqttSubscribePacket(packetId, topics, 1));
    } catch {
      this.hasSubscribedCurrentSession = false;
      // handled by socket close
    }
  }

  private resolvePublishSpacingMs(config?: HardwareConnectionConfig | null): number {
    if (config?.publishSpacingMs !== undefined) {
      return Math.max(0, config.publishSpacingMs);
    }
    if (config?.protocol === 'smartnest') {
      return SMARTNEST_MIN_PUBLISH_SPACING_MS;
    }
    return 0;
  }

  private enqueueRateLimitedPublish(
    spacingMs: number,
    publishTask: () => Promise<void> | void
  ): Promise<void> {
    const epochSnapshot = this.publishEpoch;
    const next = this.publishChain.then(async () => {
      if (epochSnapshot !== this.publishEpoch) return;
      if (spacingMs > 0 && this.lastPublishAtMs > 0) {
        const elapsed = Date.now() - this.lastPublishAtMs;
        if (elapsed < spacingMs) {
          await new Promise((r) => setTimeout(r, spacingMs - elapsed));
        }
      }
      if (epochSnapshot !== this.publishEpoch) return;
      this.lastPublishAtMs = Date.now();
      await publishTask();
    });
    this.publishChain = next.catch(() => {});
    return next;
  }

  private async publishNativeOrThrow(
    nativeMod: NativeMqttTcpModuleLike,
    topic: string,
    payload: string,
    qos: 0 | 1
  ): Promise<void> {
    const pubRes = await nativeMod.publish(topic, payload, qos, false);
    if (
      pubRes === false ||
      (typeof pubRes === 'object' && pubRes !== null && pubRes.ok === false)
    ) {
      const errMsg =
        typeof pubRes === 'object' && pubRes !== null && pubRes.errorMessage
          ? pubRes.errorMessage
          : translate('common:errors.hwDisconnected');
      throw new Error(errMsg);
    }
  }

  private async transmitMqttPublish(
    topic: string,
    payload: string,
    options?: { qos?: 0 | 1; packetId?: number; spacingMs?: number }
  ): Promise<void> {
    const spacingMs =
      options?.spacingMs ?? this.resolvePublishSpacingMs(this.activeConfig);
    await this.enqueueRateLimitedPublish(spacingMs, async () => {
      if (this.activeTransportKind === 'native-tcp') {
        const nativeMod = getNativeMqttTcpModule();
        if (!nativeMod) {
          throw new Error(translate('common:errors.hwDisconnected'));
        }
        await this.publishNativeOrThrow(
          nativeMod,
          topic,
          payload,
          options?.qos ?? 1
        );
        this.lastActivityAtMs = Date.now();
        return;
      }

      if (!this.socket || this.socket.readyState !== 1) {
        throw new Error(translate('common:errors.hwDisconnected'));
      }
      this.socket.send(
        encodeMqttPublishPacket(topic, payload, options?.packetId)
      );
      this.lastActivityAtMs = Date.now();
    });
  }

  private async dispatchSmartnestStatusCheck(
    config: HardwareConnectionConfig,
    options?: { force?: boolean }
  ): Promise<void> {
    if (config.protocol !== 'smartnest') return;
    const now = Date.now();
    if (
      !options?.force &&
      this.lastReportStatePingAtMs > 0 &&
      now - this.lastReportStatePingAtMs < SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS
    ) {
      return;
    }

    const statusDirective = buildSmartnestStatusCheckDirective(
      config.smartnestOutletDeviceIds,
      config.deviceId
    );
    if (!statusDirective) return;
    this.lastReportStatePingAtMs = now;

    try {
      // Initial connect status check uses 0ms pre-delay if first publish in session, or 500ms if back-to-back
      await this.transmitMqttPublish(
        statusDirective.topic,
        statusDirective.payload,
        {
          qos: 1,
          spacingMs: options?.force ? 0 : this.resolvePublishSpacingMs(config),
        }
      );
    } catch {
      // ignore transient status check failure; connectionLost handles real disconnect
    }
  }

  private async dispatchSmartnestReportStatePing(
    config: HardwareConnectionConfig,
    options?: { force?: boolean }
  ): Promise<void> {
    return this.dispatchSmartnestStatusCheck(config, options);
  }

  private startEspHeartbeatWatchdog(): void {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
    }
    this.watchdogTimer = setInterval(() => {
      this.checkEspHeartbeatWatchdog();
    }, 1000);
  }

  private sendKeepAliveFrame(config: HardwareConnectionConfig): void {
    if (this.activeTransportKind === 'native-tcp') {
      const nativeMod = getNativeMqttTcpModule();
      if (!nativeMod) return;
      this.lastActivityAtMs = Date.now();
      void nativeMod.ping().catch(() => {
        // Paho connectionLost callback handles actual TCP loss
      });
      return;
    }

    if (!this.socket || this.socket.readyState !== 1) return;
    try {
      this.lastActivityAtMs = Date.now();
      if (
        config.protocol === 'mqtt-wss' ||
        config.protocol === 'smartnest' ||
        config.protocol === 'electronova_cloud'
      ) {
        this.socket.send(encodeMqttPingReqPacket());
      } else {
        this.socket.send(
          JSON.stringify({
            type: 'ping',
            deviceId: config.deviceId,
            timestamp: new Date().toISOString(),
          })
        );
      }
    } catch {
      // Actual socket failure will fire ws.onclose and trigger recovery
    }
  }

  private startKeepAlive(config: HardwareConnectionConfig): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
    }
    // Paired with 60s MQTT keepAliveSec (~90s broker timeout), 25s heartbeats
    // survive single delayed pongs and NAT idle windows without false drops.
    this.pingTimer = setInterval(() => {
      this.sendKeepAliveFrame(config);
    }, 25_000);
  }

  isAuthRejected(): boolean {
    return this.authRejected;
  }

  private scheduleReconnectIfNeeded(): void {
    if (this.externalConnectionGuard && !this.externalConnectionGuard()) {
      return;
    }
    if (
      this.manualDisconnect ||
      this.authRejected ||
      !this.isNetworkOnline ||
      !this.activeConfig ||
      !this.activeConfig.autoReconnect
    ) {
      return;
    }
    // Never hammer an unstarted local dev bridge (`ws://10.0.2.2:8088` / `ws://localhost:8088`)
    // in a tight loop when no session has ever connected and no explicit test delay override was set.
    if (
      this.activeConfig.protocol === 'backend-bridge-wss' &&
      isLocalLaptopBridgeUrl(this.activeConfig.endpointUrl) &&
      this.sessionConnectedAtMs === 0 &&
      this.activeConfig.reconnectBaseDelayMs === undefined
    ) {
      this.manualDisconnect = true;
      return;
    }
    if (
      this.reconnectTimer ||
      this.pendingConnectSettler ||
      this.inFlightConnectPromise
    ) {
      return;
    }

    const attempt = this.reconnectAttempts;
    this.reconnectAttempts += 1;
    // Exponential backoff: 5s -> 10s -> 20s -> 30s cap (or explicit test floor override),
    // always respecting any active >=10s broker rate-limit cooldown (rc=32109 / code=5).
    const floorMs =
      this.activeConfig.reconnectBaseDelayMs ?? DEFAULT_RECONNECT_BASE_DELAY_MS;
    const expDelay = Math.max(
      floorMs,
      Math.min(MAX_RECONNECT_DELAY_MS, floorMs * Math.pow(2, attempt))
    );
    const cooldownRemainingMs = this.getBrokerRateLimitCooldownRemainingMs();
    const baseDelay = Math.max(expDelay, cooldownRemainingMs);
    this.setLifecycle(
      'reconnecting',
      translate('common:errors.hwReconnectingAttempt', {
        attempt: this.reconnectAttempts,
      })
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.externalConnectionGuard && !this.externalConnectionGuard()) {
        return;
      }
      if (
        this.manualDisconnect ||
        !this.isNetworkOnline ||
        !this.activeConfig ||
        this.inFlightConnectPromise
      ) {
        return;
      }
      void this.connect(this.activeConfig, this.activeCredentials);
    }, baseDelay);
  }

  private pendingPubAcks = new Map<number, OutboundHardwareCommand>();

  private teardownSocketOnly(options?: { sendDisconnectPacket?: boolean }): void {
    this.nativeSessionToken += 1;
    this.publishEpoch += 1;
    this.heartbeatProbeSentAtMs = null;
    this.hasSubscribedCurrentSession = false;
    this.cancelPendingReportStatePolls();
    this.pendingPubAcks.clear();

    if (this.nativeEventCleanup) {
      this.nativeEventCleanup();
      this.nativeEventCleanup = null;
    }

    if (this.activeTransportKind === 'native-tcp') {
      this.activeTransportKind = 'none';
      const nativeMod = getNativeMqttTcpModule();
      if (nativeMod) {
        void nativeMod.disconnect().catch(() => {
          // ignore
        });
      }
    }

    if (!this.socket) {
      this.activeTransportKind = 'none';
      return;
    }
    const sock = this.socket;
    this.socket = null;
    this.activeTransportKind = 'none';
    sock.onopen = null;
    sock.onmessage = null;
    sock.onerror = null;
    sock.onclose = null;
    try {
      if (
        options?.sendDisconnectPacket !== false &&
        sock.readyState === 1 &&
        (this.activeConfig?.protocol === 'mqtt-wss' ||
          this.activeConfig?.protocol === 'smartnest' ||
          this.activeConfig?.protocol === 'electronova_cloud')
      ) {
        sock.send(encodeMqttDisconnectPacket());
      }
      sock.close(1000, 'Client disconnect');
    } catch {
      // ignore
    }
  }

  disconnect(reason?: string): void {
    this.manualDisconnect = true;
    this.reconnectAttempts = 0;
    this.hasStructuredPortsTelemetry = false;
    this.inFlightConnectPromise = null;
    this.inFlightConnectClientId = null;
    this.brokerRateLimitCooldownUntilMs = 0;
    if (
      this.activeTransportKind === 'native-tcp' ||
      this.socket ||
      this.lifecycleState === 'connected'
    ) {
      this.recordDiagnostic(
        'DROP',
        `Explicit disconnect requested (${reason || 'manual_disconnect'})`
      );
    }
    if (this.pendingConnectSettler) {
      this.pendingConnectSettler({
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: reason ?? translate('common:errors.hwDisconnected'),
        timestamp: new Date().toISOString(),
      });
    }
    this.clearTimers();
    this.teardownSocketOnly();
    this.setLifecycle('disconnected', reason);
  }

  async publishRawDirective(
    topic: string,
    payload: string
  ): Promise<CommandResult<void>> {
    const timestamp = new Date().toISOString();
    if (!this.isMqttConnected()) {
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: translate('common:errors.hwDisconnected'),
        timestamp,
      };
    }

    try {
      await this.transmitMqttPublish(topic.trim(), payload, { qos: 1 });
      return { ok: true, timestamp };
    } catch (err) {
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage:
          err instanceof Error
            ? err.message
            : translate('common:errors.hwTransmitFailed'),
        timestamp,
      };
    }
  }

  async publishCommand(
    command: OutboundHardwareCommand
  ): Promise<CommandResult<void>> {
    const timestamp = new Date().toISOString();
    if (!this.activeConfig) {
      return {
        ok: false,
        errorCode: 'UNCONFIGURED',
        errorMessage: translate('common:errors.hwUnconfigured'),
        timestamp,
      };
    }

    const isNativeSessionActive = this.activeTransportKind === 'native-tcp';
    const isWsSessionActive =
      this.socket !== null && this.socket.readyState === 1;

    if (
      this.lifecycleState !== 'connected' ||
      (!isNativeSessionActive && !isWsSessionActive)
    ) {
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: translate('common:errors.hwDisconnected'),
        timestamp,
      };
    }

    const prefix = this.activeConfig.topicPrefix.replace(/\/+$/, '');
    const payloadObj = {
      commandId: command.commandId || createId('cmd'),
      deviceId: this.activeConfig.deviceId,
      targetType: command.targetType,
      channelNumber: command.channelNumber,
      channelNumbers: command.channelNumbers,
      state: command.targetState ? 'ON' : 'OFF',
      isOn: command.targetState,
      timestamp,
    };
    const payloadJson = JSON.stringify(payloadObj);

    try {
      if (this.activeConfig.protocol === 'smartnest') {
        if (
          command.targetType === 'sync' ||
          command.targetType === 'status_check'
        ) {
          this.subscribeMqttTopics(this.activeConfig);
          await this.dispatchSmartnestStatusCheck(this.activeConfig, {
            force: Boolean(command.manual),
          });
          setTimeout(() => {
            this.emitInbound({
              type: 'command_ack',
              commandId: command.commandId,
              origin: 'telemetry_sync',
              channelStates: {},
              timestamp: new Date().toISOString(),
            });
          }, 15);
          return { ok: true, timestamp };
        }

        if (command.targetType === 'set_limits' && command.portLimits) {
          const directive = buildSmartnestSetLimitsDirective(
            command.portLimits,
            this.activeConfig.smartnestOutletDeviceIds,
            this.activeConfig.deviceId
          );
          if (!directive) {
            return {
              ok: false,
              errorCode: 'UNCONFIGURED',
              errorMessage: translate(
                'common:errors.smartnestOutletUnconfigured'
              ),
              timestamp,
            };
          }
          await this.transmitMqttPublish(directive.topic, directive.payload, {
            qos: 1,
          });
          return { ok: true, timestamp };
        }

        if (
          command.targetType === 'unlock_port' &&
          command.portIndex !== undefined
        ) {
          const directive = buildSmartnestUnlockPortDirective(
            command.portIndex,
            this.activeConfig.smartnestOutletDeviceIds,
            this.activeConfig.deviceId
          );
          if (!directive) {
            return {
              ok: false,
              errorCode: 'UNCONFIGURED',
              errorMessage: translate(
                'common:errors.smartnestOutletUnconfigured'
              ),
              timestamp,
            };
          }
          await this.transmitMqttPublish(directive.topic, directive.payload, {
            qos: 1,
          });
          return { ok: true, timestamp };
        }

        if (command.targetType === 'unlock_all') {
          const directive = buildSmartnestUnlockAllDirective(
            this.activeConfig.smartnestOutletDeviceIds,
            this.activeConfig.deviceId
          );
          if (!directive) {
            return {
              ok: false,
              errorCode: 'UNCONFIGURED',
              errorMessage: translate(
                'common:errors.smartnestOutletUnconfigured'
              ),
              timestamp,
            };
          }
          await this.transmitMqttPublish(directive.topic, directive.payload, {
            qos: 1,
          });
          return { ok: true, timestamp };
        }

        if (
          command.targetType === 'set_devices' &&
          command.smartnestDeviceIds !== undefined
        ) {
          const directive = buildSmartnestSetDevicesDirective(
            command.smartnestDeviceIds,
            this.activeConfig.smartnestOutletDeviceIds,
            this.activeConfig.deviceId
          );
          if (!directive) {
            return {
              ok: false,
              errorCode: 'UNCONFIGURED',
              errorMessage: translate(
                'common:errors.smartnestOutletUnconfigured'
              ),
              timestamp,
            };
          }
          await this.transmitMqttPublish(directive.topic, directive.payload, {
            qos: 1,
          });
          return { ok: true, timestamp };
        }

        const directives = buildSmartnestDirectivesForCommand(
          command,
          this.activeConfig.smartnestOutletDeviceIds,
          this.activeConfig.deviceId
        );
        if (directives.length === 0) {
          return {
            ok: false,
            errorCode: 'UNCONFIGURED',
            errorMessage: translate(
              'common:errors.smartnestOutletUnconfigured'
            ),
            timestamp,
          };
        }

        // Publish each channel's primary `RELAY:<0..3>:<ON|OFF>` directive through the
        // rate-limiter, and immediately dispatch its paired `<slotDeviceId>/directive/powerState`
        // mirror on the companion topic with zero extra delay so port 4 (index 3) and all
        // other ports respond instantaneously without a 500ms inter-topic stall.
        // Requirement 6: Do NOT emit a fake optimistic command_ack here — wait for
        // the ESP32 to confirm back via `report/status` (`ports[0..3]`) or `<deviceIds[i]>/report/powerState`.
        let prevChannel: number | null = null;
        let prevTopic = '';
        for (const directive of directives) {
          const isPairedPowerStateMirror =
            directive.viaPrimaryFallback === false &&
            prevChannel === directive.channelNumber &&
            directive.topic !== prevTopic;
          await this.transmitMqttPublish(directive.topic, directive.payload, {
            qos: 1,
            spacingMs: isPairedPowerStateMirror ? 0 : undefined,
          });
          prevChannel = directive.channelNumber;
          prevTopic = directive.topic;
        }
        return { ok: true, timestamp };
      }

      if (isNativeSessionActive) {
        const nativeMod = getNativeMqttTcpModule();
        if (!nativeMod) {
          return {
            ok: false,
            errorCode: 'OFFLINE',
            errorMessage: translate('common:errors.hwDisconnected'),
            timestamp,
          };
        }

        if (this.activeConfig.protocol === 'electronova_cloud') {
          const cloudTopics = buildElectronovaCloudTopics(
            this.activeConfig.deviceId
          );
          if (command.targetType === 'sync') {
            this.subscribeMqttTopics(this.activeConfig);
            await this.publishNativeOrThrow(
              nativeMod,
              cloudTopics.cmdTopic,
              JSON.stringify({ type: 'sync' }),
              1
            );
            setTimeout(() => {
              this.emitInbound({
                type: 'command_ack',
                commandId: command.commandId,
                origin: 'telemetry_sync',
                channelStates: {},
                timestamp: new Date().toISOString(),
              });
            }, 15);
            return { ok: true, timestamp };
          }

          const cmdBody =
            command.targetType === 'outlet' && command.channelNumber
              ? {
                  type: 'outlet' as const,
                  id: command.channelNumber,
                  state: Boolean(command.targetState),
                }
              : {
                  type: 'all' as const,
                  state: Boolean(command.targetState),
                };

          await this.publishNativeOrThrow(
            nativeMod,
            cloudTopics.cmdTopic,
            JSON.stringify(cmdBody),
            1
          );
          const channelStates: Partial<Record<1 | 2 | 3 | 4, boolean>> = {};
          if (
            command.targetType === 'outlet' &&
            command.channelNumber &&
            command.targetState !== undefined
          ) {
            channelStates[command.channelNumber] = command.targetState;
          } else if (
            command.targetType === 'master' &&
            command.channelNumbers &&
            command.targetState !== undefined
          ) {
            for (const ch of command.channelNumbers) {
              channelStates[ch] = command.targetState;
            }
          }
          setTimeout(() => {
            this.emitInbound({
              type: 'command_ack',
              commandId: command.commandId,
              origin: 'remote_command',
              channelNumber: command.channelNumber,
              isOn: command.targetState,
              channelStates,
              timestamp: new Date().toISOString(),
            });
          }, 15);
          return { ok: true, timestamp };
        }

        const topic =
          command.targetType === 'outlet' && command.channelNumber
            ? `${prefix}/outlet/${command.channelNumber}/set`
            : command.targetType === 'master'
              ? `${prefix}/master/set`
              : `${prefix}/state/get`;
        await this.publishNativeOrThrow(nativeMod, topic, payloadJson, 1);
        this.lastActivityAtMs = Date.now();
        return { ok: true, timestamp };
      }

      const activeSocket = this.socket!;

      if (this.activeConfig.protocol === 'electronova_cloud') {
        const cloudTopics = buildElectronovaCloudTopics(
          this.activeConfig.deviceId
        );
        if (command.targetType === 'sync') {
          this.subscribeMqttTopics(this.activeConfig);
          const syncPacket = encodeMqttPublishPacket(
            cloudTopics.cmdTopic,
            JSON.stringify({ type: 'sync' }),
            this.nextPacketId()
          );
          activeSocket.send(syncPacket);
          setTimeout(() => {
            this.emitInbound({
              type: 'command_ack',
              commandId: command.commandId,
              origin: 'telemetry_sync',
              channelStates: {},
              timestamp: new Date().toISOString(),
            });
          }, 15);
          return { ok: true, timestamp };
        }

        const cmdBody =
          command.targetType === 'outlet' && command.channelNumber
            ? {
                type: 'outlet' as const,
                id: command.channelNumber,
                state: Boolean(command.targetState),
              }
            : {
                type: 'all' as const,
                state: Boolean(command.targetState),
              };

        const packetId = this.nextPacketId();
        this.pendingPubAcks.set(packetId, command);
        const packet = encodeMqttPublishPacket(
          cloudTopics.cmdTopic,
          JSON.stringify(cmdBody),
          packetId
        );
        activeSocket.send(packet);
        return { ok: true, timestamp };
      }

      if (this.activeConfig.protocol === 'mqtt-wss') {
        const topic =
          command.targetType === 'outlet' && command.channelNumber
            ? `${prefix}/outlet/${command.channelNumber}/set`
            : command.targetType === 'master'
              ? `${prefix}/master/set`
              : `${prefix}/state/get`;
        const packet = encodeMqttPublishPacket(
          topic,
          payloadJson,
          this.nextPacketId()
        );
        activeSocket.send(packet);
      } else {
        activeSocket.send(
          JSON.stringify({
            type: 'command',
            ...payloadObj,
            outletDeviceIds: this.activeConfig.smartnestOutletDeviceIds,
          })
        );
      }
      return { ok: true, timestamp };
    } catch (err) {
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage:
          err instanceof Error
            ? err.message
            : translate('common:errors.hwTransmitFailed'),
        timestamp,
      };
    }
  }

  async requestStateSnapshot(): Promise<CommandResult<void>> {
    return this.publishCommand({
      commandId: createId('sync'),
      targetType: 'sync',
    });
  }

  private nextPacketId(): number {
    this.packetIdCounter = (this.packetIdCounter % 65534) + 1;
    return this.packetIdCounter;
  }
}

function toUint8Array(data: unknown): Uint8Array | null {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (typeof data === 'string') return encodeUtf8(data);
  return null;
}

export const deviceConnectionService = new DeviceConnectionService();
