import { translate } from '../i18n';
import type {
  CommandResult,
  ConnectionLifecycleState,
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareEventOrigin,
  HardwareInboundMessage,
} from '../types';
import { createId } from '../utils/format';
import {
  buildSmartnestDirectivesForCommand,
  buildSmartnestSubscriptionTopics,
  parseSmartnestInboundMessage,
  resolveSmartnestClientId,
  validateSmartnestConfig,
} from './smartnestService';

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

export type InboundMessageListener = (message: HardwareInboundMessage) => void;
export type ConnectionLifecycleListener = (
  state: ConnectionLifecycleState,
  detail?: string
) => void;

export interface OutboundHardwareCommand {
  commandId: string;
  targetType: 'outlet' | 'master' | 'sync';
  channelNumber?: 1 | 2 | 3 | 4;
  channelNumbers?: (1 | 2 | 3 | 4)[];
  targetState?: boolean;
}

export interface IDeviceConnectionService {
  getLifecycleState(): ConnectionLifecycleState;
  getLastError(): string | null;
  getActiveConfig(): HardwareConnectionConfig | null;
  connect(
    config: HardwareConnectionConfig,
    credentials?: HardwareCredentials
  ): Promise<CommandResult<{ state: ConnectionLifecycleState }>>;
  disconnect(reason?: string): void;
  publishCommand(command: OutboundHardwareCommand): Promise<CommandResult<void>>;
  requestStateSnapshot(): Promise<CommandResult<void>>;
  onInboundMessage(listener: InboundMessageListener): () => void;
  onLifecycleChange(listener: ConnectionLifecycleListener): () => void;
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
      const topicLen = (body[0] << 8) | body[1];
      const topic = decodeUtf8(body.slice(2, 2 + topicLen));
      let payloadStart = 2 + topicLen;
      let packetId: number | undefined;
      if (qos > 0 && body.length >= payloadStart + 2) {
        packetId = (body[payloadStart] << 8) | body[payloadStart + 1];
        payloadStart += 2;
      }
      const payload = decodeUtf8(body.slice(payloadStart));
      frames.push({ type: 'PUBLISH', topic, payload, packetId, qos });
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
        return { type: 'device_online', timestamp };
      }
      if (upper === 'OFFLINE' || upper === 'DISCONNECTED' || upper === '0') {
        return { type: 'device_offline', timestamp };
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

    // Explicit message type from firmware or backend bridge
    if (typeof parsed.type === 'string') {
      if (
        parsed.type === 'device_online' ||
        parsed.type === 'device_offline'
      ) {
        return {
          type: parsed.type,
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
          timestamp: msgTimestamp,
        };
      }
    }

    // Topic-driven or implicit JSON structures from ESP32 firmware
    if (isStatusTopic && typeof parsed.status === 'string') {
      return {
        type:
          parsed.status.toLowerCase() === 'online'
            ? 'device_online'
            : 'device_offline',
        firmwareVersion:
          typeof parsed.firmwareVersion === 'string'
            ? parsed.firmwareVersion
            : undefined,
        ipAddress:
          typeof parsed.ipAddress === 'string' ? parsed.ipAddress : undefined,
        timestamp: msgTimestamp,
      };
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

    if (singleChannel && singleState !== undefined) {
      return {
        type: commandId ? 'command_ack' : 'outlet_state_changed',
        commandId,
        origin: origin ?? (commandId ? 'remote_command' : 'physical_button'),
        channelNumber: singleChannel,
        isOn: singleState,
        timestamp: msgTimestamp,
      };
    }

    const extractedMap = extractChannelStatesMap(parsed);
    if (Object.keys(extractedMap).length > 0) {
      return {
        type: commandId ? 'command_ack' : 'full_state_snapshot',
        commandId,
        origin: origin ?? 'telemetry_sync',
        channelStates: extractedMap,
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
          const b = parseBooleanState(rec.isOn ?? rec.state ?? rec.power);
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

export class DeviceConnectionService implements IDeviceConnectionService {
  private wsFactory: WebSocketFactory;
  private socket: WebSocketLike | null = null;
  private lifecycleState: ConnectionLifecycleState = 'unconfigured';
  private lastError: string | null = null;
  private activeConfig: HardwareConnectionConfig | null = null;
  private activeCredentials: HardwareCredentials = {};

  private inboundListeners = new Set<InboundMessageListener>();
  private lifecycleListeners = new Set<ConnectionLifecycleListener>();

  private packetIdCounter = 1;
  private manualDisconnect = false;
  private reconnectAttempts = 0;
  private hasSubscribedCurrentSession = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private connectTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingConnectSettler:
    | ((result: CommandResult<{ state: ConnectionLifecycleState }>) => void)
    | null = null;

  constructor(wsFactory: WebSocketFactory = DEFAULT_WS_FACTORY) {
    this.wsFactory = wsFactory;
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
    if (detail !== undefined) {
      this.lastError = state === 'error' ? detail : null;
    }
    for (const listener of this.lifecycleListeners) {
      listener(state, detail);
    }
  }

  private emitInbound(msg: HardwareInboundMessage): void {
    for (const listener of this.inboundListeners) {
      listener(msg);
    }
  }

  private clearTimers(): void {
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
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
    const isSecureWss = /^wss:\/\/.+/i.test(trimmed);
    const isLocalDevWs =
      /^ws:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?(\/.*)?$/i.test(
        trimmed
      );

    if (!isSecureWss && !isLocalDevWs) {
      return translate('common:errors.hwInvalidEndpoint');
    }
    return null;
  }

  async connect(
    config: HardwareConnectionConfig,
    credentials: HardwareCredentials = {}
  ): Promise<CommandResult<{ state: ConnectionLifecycleState }>> {
    const timestamp = new Date().toISOString();
    const validationError = this.validateEndpointUrl(config.endpointUrl);
    if (validationError) {
      this.setLifecycle('unconfigured', validationError);
      return {
        ok: false,
        errorCode: 'UNCONFIGURED',
        errorMessage: validationError,
        timestamp,
      };
    }

    if (config.protocol === 'smartnest') {
      const smartnestErr = validateSmartnestConfig(config, credentials);
      if (smartnestErr) {
        this.setLifecycle('unconfigured', smartnestErr);
        return {
          ok: false,
          errorCode: 'UNCONFIGURED',
          errorMessage: smartnestErr,
          timestamp,
        };
      }
    }

    const isMqttProtocol =
      config.protocol === 'mqtt-wss' || config.protocol === 'smartnest';

    this.manualDisconnect = false;
    this.hasSubscribedCurrentSession = false;
    this.activeConfig = { ...config };
    this.activeCredentials = { ...credentials };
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

    return new Promise((resolve) => {
      let settled = false;

      const finish = (
        result: CommandResult<{ state: ConnectionLifecycleState }>
      ) => {
        if (settled) return;
        settled = true;
        if (this.pendingConnectSettler === finish) {
          this.pendingConnectSettler = null;
        }
        if (this.connectTimeoutTimer) {
          clearTimeout(this.connectTimeoutTimer);
          this.connectTimeoutTimer = null;
        }
        resolve(result);
      };
      this.pendingConnectSettler = finish;

      this.connectTimeoutTimer = setTimeout(() => {
        this.teardownSocketOnly();
        const timeoutMsg = translate('common:errors.hwConnectTimeout', {
          ms: config.connectTimeoutMs,
        });
        this.setLifecycle('error', timeoutMsg);
        finish({
          ok: false,
          errorCode: 'TIMEOUT',
          errorMessage: timeoutMsg,
          timestamp: new Date().toISOString(),
        });
        this.scheduleReconnectIfNeeded();
      }, config.connectTimeoutMs);

      let ws: WebSocketLike;
      try {
        ws = isMqttProtocol
          ? this.wsFactory(config.endpointUrl, 'mqtt')
          : this.wsFactory(config.endpointUrl);
        ws.binaryType = 'arraybuffer';
        this.socket = ws;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : translate('common:errors.hwTransportUnavailable');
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
        if (isMqttProtocol) {
          const smartnestClientId =
            config.protocol === 'smartnest'
              ? resolveSmartnestClientId(config.smartnestOutletDeviceIds)
              : undefined;
          const clientId =
            credentials.clientId ||
            smartnestClientId ||
            `smartpower_mobile_${Math.random().toString(36).slice(2, 8)}`;
          const connectPacket = encodeMqttConnectPacket({
            clientId,
            username: credentials.username,
            password: credentials.passwordOrToken,
            keepAliveSec: 30,
          });
          try {
            ws.send(connectPacket);
          } catch {
            // handled by onerror/onclose
          }
        } else {
          // Backend Bridge over WSS: send auth/subscribe handshake frame if token present
          if (credentials.passwordOrToken || credentials.username) {
            try {
              ws.send(
                JSON.stringify({
                  type: 'auth',
                  deviceId: config.deviceId,
                  username: credentials.username,
                  token: credentials.passwordOrToken,
                })
              );
            } catch {
              // ignore
            }
          }
          this.reconnectAttempts = 0;
          this.setLifecycle('connected');
          this.startKeepAlive(config);
          finish({
            ok: true,
            data: { state: 'connected' },
            timestamp: new Date().toISOString(),
          });
        }
      };

      ws.onmessage = (event) => {
        if (isMqttProtocol) {
          const bytes = toUint8Array(event.data);
          if (!bytes) return;
          const frames = decodeMqttFrames(bytes);

          for (const frame of frames) {
            if (frame.type === 'CONNACK') {
              if (frame.returnCode === 0) {
                this.subscribeMqttTopics(config);
                this.reconnectAttempts = 0;
                this.setLifecycle('connected');
                this.startKeepAlive(config);
                finish({
                  ok: true,
                  data: { state: 'connected' },
                  timestamp: new Date().toISOString(),
                });
              } else {
                const isAuth =
                  frame.returnCode === 4 || frame.returnCode === 5;
                const errMsg = isAuth
                  ? translate('common:errors.hwAuthFailed')
                  : translate('common:errors.hwBrokerRejected', {
                      code: frame.returnCode ?? 0,
                    });
                this.manualDisconnect = isAuth; // Do not infinite-loop on invalid password
                this.teardownSocketOnly();
                this.setLifecycle('error', errMsg);
                finish({
                  ok: false,
                  errorCode: isAuth ? 'AUTH_FAILED' : 'OFFLINE',
                  errorMessage: errMsg,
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
              const smartnestMsg =
                config.protocol === 'smartnest' && frame.topic
                  ? parseSmartnestInboundMessage(
                      frame.topic,
                      frame.payload,
                      config.smartnestOutletDeviceIds
                    )
                  : null;
              const normalized =
                smartnestMsg ??
                normalizeInboundHardwarePayload(frame.payload, frame.topic);
              if (normalized) {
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
          const normalized = normalizeInboundHardwarePayload(text);
          if (normalized) {
            this.emitInbound(normalized);
          }
        }
      };

      ws.onerror = () => {
        if (!settled) {
          const errMsg = translate('common:errors.hwEndpointUnreachable');
          this.setLifecycle('error', errMsg);
          finish({
            ok: false,
            errorCode: 'OFFLINE',
            errorMessage: errMsg,
            timestamp: new Date().toISOString(),
          });
          this.scheduleReconnectIfNeeded();
        }
      };

      ws.onclose = () => {
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        this.socket = null;

        if (!settled) {
          const closeMsg = translate('common:errors.hwHandshakeClosed');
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
          this.setLifecycle('disconnected');
        }
      };
    });
  }

  private subscribeMqttTopics(config: HardwareConnectionConfig): void {
    if (!this.socket || this.socket.readyState !== 1) return;
    if (this.hasSubscribedCurrentSession) return;
    if (config.protocol === 'smartnest') {
      const smartnestTopics = buildSmartnestSubscriptionTopics(
        config.smartnestOutletDeviceIds
      );
      if (smartnestTopics.length === 0) return;
      const packetId = this.nextPacketId();
      try {
        this.hasSubscribedCurrentSession = true;
        this.socket.send(
          encodeMqttSubscribePacket(packetId, smartnestTopics, 0)
        );
      } catch {
        this.hasSubscribedCurrentSession = false;
        // handled by socket close
      }
      return;
    }

    const prefix = config.topicPrefix.replace(/\/+$/, '');
    const topics = [
      `${prefix}/state`,
      `${prefix}/ack`,
      `${prefix}/status`,
      `${prefix}/outlet/+/state`,
    ];
    const packetId = this.nextPacketId();
    try {
      this.hasSubscribedCurrentSession = true;
      this.socket.send(encodeMqttSubscribePacket(packetId, topics, 1));
    } catch {
      this.hasSubscribedCurrentSession = false;
      // handled by socket close
    }
  }

  private startKeepAlive(config: HardwareConnectionConfig): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
    }
    this.pingTimer = setInterval(() => {
      if (!this.socket || this.socket.readyState !== 1) return;
      try {
        if (
          config.protocol === 'mqtt-wss' ||
          config.protocol === 'smartnest'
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
        // socket close will trigger reconnect
      }
    }, 20000);
  }

  private scheduleReconnectIfNeeded(): void {
    if (
      this.manualDisconnect ||
      !this.activeConfig ||
      !this.activeConfig.autoReconnect
    ) {
      return;
    }
    if (this.reconnectTimer || this.pendingConnectSettler) {
      return;
    }

    const attempt = this.reconnectAttempts;
    this.reconnectAttempts += 1;
    // Exponential backoff with minimum 3000ms floor (or custom test floor) to avoid broker rate-limiting:
    // 3s, 6s, 12s, 24s, max 30s
    const floorMs = this.activeConfig.reconnectBaseDelayMs ?? 3000;
    const baseDelay = Math.max(
      floorMs,
      Math.min(30000, floorMs * Math.pow(2, attempt))
    );
    this.setLifecycle(
      'reconnecting',
      translate('common:errors.hwReconnectingAttempt', {
        attempt: this.reconnectAttempts,
      })
    );

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.manualDisconnect || !this.activeConfig) return;
      void this.connect(this.activeConfig, this.activeCredentials);
    }, baseDelay);
  }

  private teardownSocketOnly(): void {
    this.hasSubscribedCurrentSession = false;
    if (!this.socket) return;
    const sock = this.socket;
    this.socket = null;
    sock.onopen = null;
    sock.onmessage = null;
    sock.onerror = null;
    sock.onclose = null;
    try {
      if (
        sock.readyState === 1 &&
        (this.activeConfig?.protocol === 'mqtt-wss' ||
          this.activeConfig?.protocol === 'smartnest')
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

    if (
      this.lifecycleState !== 'connected' ||
      !this.socket ||
      this.socket.readyState !== 1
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
        if (command.targetType === 'sync') {
          this.subscribeMqttTopics(this.activeConfig);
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

        const directives = buildSmartnestDirectivesForCommand(
          command,
          this.activeConfig.smartnestOutletDeviceIds
        );
        if (directives.length === 0) {
          return {
            ok: false,
            errorCode: 'UNCONFIGURED',
            errorMessage: translate('common:errors.smartnestOutletUnconfigured'),
            timestamp,
          };
        }

        const channelStates: Partial<Record<1 | 2 | 3 | 4, boolean>> = {};
        for (const directive of directives) {
          const packet = encodeMqttPublishPacket(
            directive.topic,
            directive.payload
          );
          this.socket.send(packet);
          channelStates[directive.channelNumber] =
            directive.payload === 'ON';
        }

        // Smartnest uses plain "ON" / "OFF" strings without a JSON commandId correlation field;
        // emit broker dispatch confirmation while continuing to listen for <id>/report/powerState updates.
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
        this.socket.send(packet);
      } else {
        this.socket.send(
          JSON.stringify({
            type: 'command',
            ...payloadObj,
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
