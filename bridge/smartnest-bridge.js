#!/usr/bin/env node
'use strict';

const { Buffer } = require('buffer');
const net = require('net');
const os = require('os');
const wsLib = require('ws');

const WebSocketServer = wsLib.WebSocketServer || wsLib.Server;
const WebSocket = wsLib.WebSocket || wsLib;

const DEFAULT_PORT = Number(process.env.PORT) || 8088;
const DEFAULT_HOST = process.env.HOST || '0.0.0.0';
const DEFAULT_MQTT_HOST = process.env.MQTT_HOST || 'smartnest.cz';
const DEFAULT_MQTT_PORT = Number(process.env.MQTT_PORT) || 1883;

const CONNACK_CODES = {
  0: 'Connection Accepted',
  1: 'Unacceptable protocol version',
  2: 'Identifier rejected',
  3: 'Server unavailable',
  4: 'Bad username or password/API key',
  5: 'Not authorized',
};

const JSON_CONTROL_TYPES = new Set([
  'auth',
  'connect',
  'subscribe',
  'unsubscribe',
  'publish',
  'command',
  'ping',
  'disconnect',
]);

// ============================================================================
// Standards-Compliant MQTT v3.1.1 Wire Codec (Pure Node Buffer)
// ============================================================================

function encodeMqttString(str) {
  const utf8 = Buffer.from(String(str ?? ''), 'utf8');
  const header = Buffer.allocUnsafe(2);
  header[0] = (utf8.length >> 8) & 0xff;
  header[1] = utf8.length & 0xff;
  return Buffer.concat([header, utf8]);
}

function encodeRemainingLength(length) {
  const bytes = [];
  let rem = length;
  do {
    let encodedByte = rem % 128;
    rem = Math.floor(rem / 128);
    if (rem > 0) {
      encodedByte |= 0x80;
    }
    bytes.push(encodedByte);
  } while (rem > 0);
  return Buffer.from(bytes);
}

function buildMqttPacket(headerByte, bodyBuf) {
  const body = bodyBuf || Buffer.alloc(0);
  const remBytes = encodeRemainingLength(body.length);
  return Buffer.concat([Buffer.from([headerByte]), remBytes, body]);
}

function encodeMqttConnect(options = {}) {
  const clientId = String(options.clientId || 'electronova_bridge_client').trim();
  const username = options.username ? String(options.username).trim() : '';
  const password = options.password ? String(options.password) : '';
  const keepAliveSec =
    typeof options.keepAliveSec === 'number' && options.keepAliveSec > 0
      ? Math.min(65535, Math.floor(options.keepAliveSec))
      : 30;

  const protocolName = encodeMqttString('MQTT');
  const protocolLevel = Buffer.from([0x04]); // MQTT v3.1.1
  let connectFlags = 0x02; // Clean Session

  const payloadParts = [encodeMqttString(clientId)];
  if (username) {
    connectFlags |= 0x80;
    payloadParts.push(encodeMqttString(username));
    if (password) {
      connectFlags |= 0x40;
      payloadParts.push(encodeMqttString(password));
    }
  }

  const variableHeader = Buffer.concat([
    protocolName,
    protocolLevel,
    Buffer.from([
      connectFlags,
      (keepAliveSec >> 8) & 0xff,
      keepAliveSec & 0xff,
    ]),
  ]);

  return buildMqttPacket(
    0x10,
    Buffer.concat([variableHeader, ...payloadParts])
  );
}

function encodeMqttSubscribe(packetId, topics, defaultQos = 0) {
  const idBuf = Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]);
  const chunks = [idBuf];
  for (const entry of topics) {
    const topic =
      typeof entry === 'string' ? entry.trim() : String(entry?.topic || '').trim();
    const qos =
      typeof entry === 'object' && entry !== null && typeof entry.qos === 'number'
        ? entry.qos & 0x01
        : defaultQos & 0x01;
    if (!topic) continue;
    chunks.push(encodeMqttString(topic));
    chunks.push(Buffer.from([qos]));
  }
  return buildMqttPacket(0x82, Buffer.concat(chunks));
}

function encodeMqttUnsubscribe(packetId, topics) {
  const idBuf = Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]);
  const chunks = [idBuf];
  for (const rawTopic of topics) {
    const topic = String(rawTopic || '').trim();
    if (!topic) continue;
    chunks.push(encodeMqttString(topic));
  }
  return buildMqttPacket(0xa2, Buffer.concat(chunks));
}

function encodeMqttPublish(topic, payload, options = {}) {
  const cleanTopic = String(topic || '').trim();
  const payloadBuf = Buffer.isBuffer(payload)
    ? payload
    : Buffer.from(String(payload ?? ''), 'utf8');
  const qos = options.qos === 1 ? 1 : 0;
  const retain = Boolean(options.retain);
  const headerByte = 0x30 | (qos << 1) | (retain ? 0x01 : 0x00);

  const topicBytes = encodeMqttString(cleanTopic);
  if (qos === 1) {
    const packetId = options.packetId || 1;
    const idBuf = Buffer.from([(packetId >> 8) & 0xff, packetId & 0xff]);
    return buildMqttPacket(
      headerByte,
      Buffer.concat([topicBytes, idBuf, payloadBuf])
    );
  }
  return buildMqttPacket(headerByte, Buffer.concat([topicBytes, payloadBuf]));
}

function encodeMqttPubAck(packetId) {
  return Buffer.from([0x40, 0x02, (packetId >> 8) & 0xff, packetId & 0xff]);
}

function encodeMqttPingReq() {
  return Buffer.from([0xc0, 0x00]);
}

function encodeMqttDisconnect() {
  return Buffer.from([0xe0, 0x00]);
}

function isPrintableTopic(topic) {
  if (!topic || topic.length === 0 || topic.length > 256) return false;
  for (let i = 0; i < topic.length; i += 1) {
    const code = topic.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

/**
 * Stateful MQTT v3.1.1 TCP stream reassembler & parser.
 * Handles coalesced or fragmented TCP segments cleanly.
 */
class MqttStreamParser {
  constructor() {
    this.buffer = Buffer.alloc(0);
  }

  push(chunk) {
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.buffer =
      this.buffer.length === 0
        ? incoming
        : Buffer.concat([this.buffer, incoming]);

    const packets = [];
    let offset = 0;

    while (offset < this.buffer.length) {
      const startOffset = offset;
      const header = this.buffer[offset];
      const packetType = (header & 0xf0) >> 4;
      const flags = header & 0x0f;
      offset += 1;

      let multiplier = 1;
      let remLen = 0;
      let byteCount = 0;
      let completeRemLen = false;

      while (offset < this.buffer.length) {
        const b = this.buffer[offset];
        offset += 1;
        remLen += (b & 0x7f) * multiplier;
        multiplier *= 128;
        byteCount += 1;
        if ((b & 0x80) === 0) {
          completeRemLen = true;
          break;
        }
        if (byteCount >= 4) {
          // Malformed remaining length (> 4 bytes)
          this.buffer = Buffer.alloc(0);
          return packets;
        }
      }

      if (!completeRemLen || offset + remLen > this.buffer.length) {
        // Incomplete packet — wait for next TCP data chunk
        offset = startOffset;
        break;
      }

      const rawPacket = this.buffer.subarray(startOffset, offset + remLen);
      const body = this.buffer.subarray(offset, offset + remLen);
      offset += remLen;

      packets.push(decodeSingleMqttBody(packetType, flags, body, rawPacket));
    }

    this.buffer =
      offset > 0 ? Buffer.from(this.buffer.subarray(offset)) : this.buffer;
    return packets;
  }
}

function decodeSingleMqttBody(packetType, flags, body, rawPacket) {
  if (packetType === 1 && body.length >= 6) {
    // CONNECT
    const protoLen = (body[0] << 8) | body[1];
    let p = 2 + protoLen;
    const protocolName = body.subarray(2, p).toString('utf8');
    const protocolLevel = body[p++];
    const connectFlags = body[p++];
    const keepAliveSec = (body[p] << 8) | body[p + 1];
    p += 2;
    let clientId = '';
    let username;
    let password;
    if (p + 2 <= body.length) {
      const cidLen = (body[p] << 8) | body[p + 1];
      p += 2;
      clientId = body.subarray(p, p + cidLen).toString('utf8');
      p += cidLen;
    }
    // Skip Will Topic & Will Message if Will Flag (0x04) is set per MQTT v3.1.1
    if ((connectFlags & 0x04) !== 0) {
      if (p + 2 <= body.length) {
        const wtLen = (body[p] << 8) | body[p + 1];
        p += 2 + wtLen;
      }
      if (p + 2 <= body.length) {
        const wmLen = (body[p] << 8) | body[p + 1];
        p += 2 + wmLen;
      }
    }
    if ((connectFlags & 0x80) !== 0 && p + 2 <= body.length) {
      const uLen = (body[p] << 8) | body[p + 1];
      p += 2;
      username = body.subarray(p, p + uLen).toString('utf8');
      p += uLen;
    }
    if ((connectFlags & 0x40) !== 0 && p + 2 <= body.length) {
      const pwLen = (body[p] << 8) | body[p + 1];
      p += 2;
      password = body.subarray(p, p + pwLen).toString('utf8');
    }
    return {
      type: 'CONNECT',
      packetType,
      flags,
      protocolName,
      protocolLevel,
      keepAliveSec,
      clientId,
      username,
      password,
      rawPacket,
    };
  }

  if (packetType === 2 && body.length >= 2) {
    return {
      type: 'CONNACK',
      packetType,
      flags,
      sessionPresent: Boolean(body[0] & 0x01),
      returnCode: body[1],
      rawPacket,
    };
  }

  if (packetType === 3 && body.length >= 2) {
    const qos = (flags >> 1) & 0x03;
    const retain = Boolean(flags & 0x01);
    const topicLen = (body[0] << 8) | body[1];
    if (2 + topicLen <= body.length) {
      const topic = body.subarray(2, 2 + topicLen).toString('utf8');
      let p = 2 + topicLen;
      let packetId;
      if (qos > 0 && p + 2 <= body.length) {
        packetId = (body[p] << 8) | body[p + 1];
        p += 2;
      }
      const payload = body.subarray(p).toString('utf8');
      return {
        type: 'PUBLISH',
        packetType,
        flags,
        qos,
        retain,
        topic,
        packetId,
        payload,
        rawPacket,
      };
    }
  }

  if (packetType === 4 && body.length >= 2) {
    return {
      type: 'PUBACK',
      packetType,
      flags,
      packetId: (body[0] << 8) | body[1],
      rawPacket,
    };
  }

  if (packetType === 8 && body.length >= 2) {
    const packetId = (body[0] << 8) | body[1];
    const topics = [];
    let p = 2;
    while (p + 2 <= body.length) {
      const tLen = (body[p] << 8) | body[p + 1];
      p += 2;
      if (p + tLen > body.length) break;
      const topic = body.subarray(p, p + tLen).toString('utf8');
      p += tLen;
      const qos = p < body.length ? body[p++] : 0;
      topics.push({ topic, qos });
    }
    return {
      type: 'SUBSCRIBE',
      packetType,
      flags,
      packetId,
      topics,
      rawPacket,
    };
  }

  if (packetType === 9 && body.length >= 2) {
    return {
      type: 'SUBACK',
      packetType,
      flags,
      packetId: (body[0] << 8) | body[1],
      granted: Array.from(body.subarray(2)),
      rawPacket,
    };
  }

  if (packetType === 10 && body.length >= 2) {
    const packetId = (body[0] << 8) | body[1];
    const topics = [];
    let p = 2;
    while (p + 2 <= body.length) {
      const tLen = (body[p] << 8) | body[p + 1];
      p += 2;
      if (p + tLen > body.length) break;
      topics.push(body.subarray(p, p + tLen).toString('utf8'));
      p += tLen;
    }
    return {
      type: 'UNSUBSCRIBE',
      packetType,
      flags,
      packetId,
      topics,
      rawPacket,
    };
  }

  if (packetType === 11 && body.length >= 2) {
    return {
      type: 'UNSUBACK',
      packetType,
      flags,
      packetId: (body[0] << 8) | body[1],
      rawPacket,
    };
  }

  if (packetType === 12) {
    return { type: 'PINGREQ', packetType, flags, rawPacket };
  }

  if (packetType === 13) {
    return { type: 'PINGRESP', packetType, flags, rawPacket };
  }

  if (packetType === 14) {
    return { type: 'DISCONNECT', packetType, flags, rawPacket };
  }

  return {
    type: `UNKNOWN_${packetType}`,
    packetType,
    flags,
    rawPacket,
  };
}

/**
 * Strictly classifies an incoming WebSocket message as either:
 * - `{ kind: 'json', message }` for JSON control frames (`auth`, `connect`, `subscribe`, `publish`, `command`, `ping`)
 * - `{ kind: 'binary_mqtt', buffer, packets }` for valid binary MQTT v3.1.1 packets
 * - `{ kind: 'invalid', reason }` so non-MQTT text is NEVER forwarded as raw bytes to TCP
 */
function classifyIncomingWsFrame(data, isBinary) {
  const isStringFrame =
    typeof data === 'string' ||
    (typeof isBinary === 'boolean' && isBinary === false);
  const rawBuf = Buffer.isBuffer(data)
    ? data
    : data instanceof Uint8Array
      ? Buffer.from(data)
      : data instanceof ArrayBuffer
        ? Buffer.from(new Uint8Array(data))
        : Buffer.from(String(data ?? ''), 'utf8');

  if (rawBuf.length === 0) {
    return { kind: 'invalid', reason: 'Empty WebSocket frame' };
  }

  // Find first non-ASCII-whitespace byte to detect JSON payloads even if wrapped in a Buffer
  let firstNonWs = -1;
  for (let i = 0; i < rawBuf.length; i += 1) {
    const b = rawBuf[i];
    if (b !== 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d) {
      firstNonWs = b;
      break;
    }
  }

  if (isStringFrame || firstNonWs === 0x7b /* '{' */) {
    const text = rawBuf.toString('utf8').trim();
    if (text.startsWith('{') && text.endsWith('}')) {
      try {
        const parsed = JSON.parse(text);
        if (
          parsed &&
          typeof parsed === 'object' &&
          !Array.isArray(parsed) &&
          typeof parsed.type === 'string' &&
          JSON_CONTROL_TYPES.has(parsed.type.trim().toLowerCase())
        ) {
          return {
            kind: 'json',
            message: {
              ...parsed,
              type: parsed.type.trim().toLowerCase(),
            },
          };
        }
        return {
          kind: 'invalid',
          reason: `Unsupported JSON frame type "${String(parsed?.type ?? 'missing')}"`,
        };
      } catch (err) {
        return {
          kind: 'invalid',
          reason: `Malformed JSON WebSocket frame: ${err.message}`,
        };
      }
    }
    if (isStringFrame) {
      return {
        kind: 'invalid',
        reason: `Unexpected plain-text WebSocket frame (${rawBuf.length}B)`,
      };
    }
  }

  // Validate binary MQTT v3.1.1 client->broker packets strictly
  const parser = new MqttStreamParser();
  const packets = parser.push(rawBuf);
  if (packets.length === 0 || parser.buffer.length !== 0) {
    return {
      kind: 'invalid',
      reason: `Incomplete or non-MQTT binary frame (${rawBuf.length}B, header=0x${rawBuf[0].toString(16)})`,
    };
  }

  for (const pkt of packets) {
    if (pkt.type === 'CONNECT') {
      if (
        pkt.flags !== 0x00 ||
        (pkt.protocolName !== 'MQTT' && pkt.protocolName !== 'MQIsdp')
      ) {
        return {
          kind: 'invalid',
          reason: `Invalid MQTT CONNECT protocol header "${pkt.protocolName}"`,
        };
      }
    } else if (pkt.type === 'PUBLISH') {
      if (!isPrintableTopic(pkt.topic)) {
        return {
          kind: 'invalid',
          reason: 'Invalid MQTT PUBLISH topic characters',
        };
      }
    } else if (pkt.type === 'SUBSCRIBE') {
      if (
        pkt.flags !== 0x02 ||
        pkt.topics.length === 0 ||
        !pkt.topics.every((t) => isPrintableTopic(t.topic))
      ) {
        return {
          kind: 'invalid',
          reason: 'Invalid MQTT SUBSCRIBE packet',
        };
      }
    } else if (pkt.type === 'UNSUBSCRIBE') {
      if (
        pkt.flags !== 0x02 ||
        pkt.topics.length === 0 ||
        !pkt.topics.every((t) => isPrintableTopic(t))
      ) {
        return {
          kind: 'invalid',
          reason: 'Invalid MQTT UNSUBSCRIBE packet',
        };
      }
    } else if (
      pkt.type !== 'PUBACK' &&
      pkt.type !== 'PINGREQ' &&
      pkt.type !== 'DISCONNECT'
    ) {
      return {
        kind: 'invalid',
        reason: `Disallowed client MQTT packet type "${pkt.type}"`,
      };
    }
  }

  return { kind: 'binary_mqtt', buffer: rawBuf, packets };
}

// ============================================================================
// Smartnest Topic & Payload Normalization Helpers
// ============================================================================

function encodeMqttConnAck(returnCode = 0, sessionPresent = false) {
  return Buffer.from([
    0x20,
    0x02,
    sessionPresent ? 0x01 : 0x00,
    returnCode & 0xff,
  ]);
}

function isElectroNovaStripSerial(id) {
  const clean = String(id || '').trim();
  if (!clean) return false;
  return /^(?:EN-ESP32-|sp-strip-)/i.test(clean);
}

function extractJsonCredentials(msg) {
  if (!msg || typeof msg !== 'object') {
    return { username: undefined, apiKey: undefined, clientId: undefined };
  }
  const nested =
    msg.credentials && typeof msg.credentials === 'object'
      ? msg.credentials
      : {};
  const rawUser = msg.username ?? msg.user ?? nested.username;
  const rawSecret =
    msg.apiKey ??
    msg.password ??
    msg.passwordOrToken ??
    msg.token ??
    msg.secret ??
    nested.passwordOrToken ??
    nested.apiKey ??
    nested.password ??
    nested.token;
  const rawClientId = msg.clientId ?? nested.clientId;

  return {
    username:
      typeof rawUser === 'string' && rawUser.trim()
        ? rawUser.trim()
        : undefined,
    apiKey:
      typeof rawSecret === 'string' && rawSecret.trim()
        ? rawSecret.trim()
        : undefined,
    clientId:
      typeof rawClientId === 'string' && rawClientId.trim()
        ? rawClientId.trim()
        : undefined,
  };
}

function normalizeOutletDeviceMap(rawMap, rawArray, fallbackDeviceId) {
  const map = { 1: '', 2: '', 3: '', 4: '' };
  if (Array.isArray(rawArray)) {
    for (let i = 0; i < 4; i += 1) {
      if (typeof rawArray[i] === 'string' && rawArray[i].trim()) {
        const candidate = rawArray[i].trim();
        if (!isElectroNovaStripSerial(candidate)) {
          map[String(i + 1)] = candidate;
        }
      }
    }
  }
  if (rawMap && typeof rawMap === 'object' && !Array.isArray(rawMap)) {
    for (const ch of ['1', '2', '3', '4']) {
      const val = rawMap[ch] ?? rawMap[`outlet-${ch}`] ?? rawMap[`ch${ch}`];
      if (typeof val === 'string' && val.trim()) {
        const candidate = val.trim();
        if (!isElectroNovaStripSerial(candidate)) {
          map[ch] = candidate;
        }
      }
    }
  }
  const hasAny = Object.values(map).some((v) => v.length > 0);
  const cleanFallback = String(fallbackDeviceId || '').trim();
  if (!hasAny && cleanFallback && !isElectroNovaStripSerial(cleanFallback)) {
    map['1'] = cleanFallback;
  }
  return map;
}

function collectConfiguredDeviceIds(outletMap, primaryDeviceId) {
  const ids = [];
  const seen = new Set();
  for (const ch of ['1', '2', '3', '4']) {
    const id = (outletMap[ch] || '').trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  const cleanPrimary = String(primaryDeviceId || '').trim();
  if (
    cleanPrimary &&
    !isElectroNovaStripSerial(cleanPrimary) &&
    !seen.has(cleanPrimary) &&
    ids.length === 0
  ) {
    ids.push(cleanPrimary);
  }
  return ids;
}

function buildSmartnestTopicsForDevices(deviceIds) {
  const topics = [];
  const seen = new Set();
  const add = (t) => {
    if (t && !seen.has(t)) {
      seen.add(t);
      topics.push(t);
    }
  };
  for (const rawId of deviceIds) {
    const id = String(rawId || '').trim();
    if (!id) continue;
    add(`${id}/directive/powerState`);
    add(`${id}/directive/reportState`);
    add(`${id}/report/powerState`);
    add(`${id}/report/online`);
  }
  return topics;
}

function resolveSmartnestMqttClientId(
  outletMap,
  fallbackDeviceId,
  clientSeq,
  activeBrokerClientIds
) {
  const inUse = activeBrokerClientIds instanceof Set ? activeBrokerClientIds : new Set();
  // Prefer a configured Smartnest Device ID not already used by another active bridge client
  for (const ch of ['4', '3', '2', '1']) {
    const candidate = (outletMap?.[ch] || '').trim();
    if (
      candidate &&
      !isElectroNovaStripSerial(candidate) &&
      !inUse.has(candidate)
    ) {
      return candidate;
    }
  }
  for (const ch of ['4', '3', '2', '1']) {
    const candidate = (outletMap?.[ch] || '').trim();
    if (candidate && !isElectroNovaStripSerial(candidate)) {
      return candidate;
    }
  }
  const cleanFallback = String(fallbackDeviceId || '').trim();
  if (cleanFallback && !isElectroNovaStripSerial(cleanFallback)) {
    return cleanFallback;
  }
  if (cleanFallback) {
    return cleanFallback;
  }
  return `electronova_bridge_${clientSeq}_${Date.now().toString(36)}`;
}

function parsePowerBoolean(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const upper = val.trim().toUpperCase();
    if (upper === 'ON' || upper === 'TRUE' || upper === '1') return true;
    if (upper === 'OFF' || upper === 'FALSE' || upper === '0') return false;
  }
  return undefined;
}

function formatSmartnestPublishPayload(topic, rawPayload) {
  if (rawPayload === undefined || rawPayload === null) {
    return '';
  }
  if (/\/powerState$/i.test(topic)) {
    if (typeof rawPayload === 'boolean') {
      return rawPayload ? 'ON' : 'OFF';
    }
    const str = String(rawPayload).trim();
    const upper = str.toUpperCase();
    if (upper === 'ON' || upper === 'OFF') return upper;
    if (upper === 'TRUE') return str.toLowerCase() === 'true' ? 'true' : 'ON';
    if (upper === 'FALSE') return str.toLowerCase() === 'false' ? 'false' : 'OFF';
    if (upper === '1') return 'ON';
    if (upper === '0') return 'OFF';
    return str;
  }
  if (typeof rawPayload === 'object') {
    return JSON.stringify(rawPayload);
  }
  return String(rawPayload);
}

function getLanAddresses() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const [name, list] of Object.entries(interfaces)) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addresses.push({ name, address: iface.address });
      }
    }
  }
  return addresses;
}

// ============================================================================
// Reusable Bridge Server Factory
// ============================================================================

function createSmartnestBridgeServer(options = {}) {
  const host = options.host ?? DEFAULT_HOST;
  const port = options.port ?? DEFAULT_PORT;
  const mqttHost = options.mqttHost ?? DEFAULT_MQTT_HOST;
  const mqttPort = options.mqttPort ?? DEFAULT_MQTT_PORT;
  const baseAuthCooldownMs = options.authRejectCooldownMs ?? 10_000;
  const silent = Boolean(options.silent);
  const log = silent ? () => {} : console.log.bind(console);
  const logError = silent ? () => {} : console.error.bind(console);

  const wss = new WebSocketServer({ host, port });
  const activeCleanupSet = new Set();
  const activeBrokerClientIds = new Set();
  const verifiedAccountOutlets = new Map();
  const authRejectionTracker = new Map();
  let nextClientId = 1;

  const buildAuthKey = (mode, username, clientId, password) =>
    `${mode || 'any'}|${username || ''}|${clientId || ''}|${password || ''}`;

  const getActiveAuthCooldown = (authKey) => {
    const entry = authRejectionTracker.get(authKey);
    if (!entry) return null;
    if (Date.now() >= entry.cooldownUntil) {
      return null;
    }
    return entry;
  };

  const recordAuthRejection = (authKey, returnCode, errorMessage) => {
    const prev = authRejectionTracker.get(authKey);
    const failures = (prev ? prev.failures : 0) + 1;
    const cooldownMs = Math.min(
      60_000,
      baseAuthCooldownMs * Math.pow(2, Math.max(0, failures - 1))
    );
    const entry = {
      failures,
      returnCode,
      errorMessage,
      cooldownMs,
      cooldownUntil: Date.now() + cooldownMs,
      suppressedCount: 0,
    };
    authRejectionTracker.set(authKey, entry);
    return entry;
  };

  wss.on('listening', () => {
    const addr = wss.address();
    const boundPort = typeof addr === 'object' && addr ? addr.port : port;
    log('==========================================================');
    log(' Electronova SmartPower — Smartnest WS-to-MQTT Bridge');
    log('==========================================================');
    log(` Target Broker : tcp://${mqttHost}:${mqttPort}`);
    log(` Listening On  : ws://${host}:${boundPort}`);
    const lans = getLanAddresses();
    if (lans.length > 0) {
      log(' Local LAN URLs (paste into Smartnest / Bridge Endpoint):');
      for (const { name, address } of lans) {
        log(`   - [${name}] ws://${address}:${boundPort}`);
      }
    }
    log(`   - [Emulator] ws://10.0.2.2:${boundPort}`);
    log('==========================================================');
  });

  wss.on('error', (err) => {
    logError('[BRIDGE ERR] WebSocketServer error:', err.message);
  });

  wss.on('connection', (ws, req) => {
    const clientSeq = nextClientId++;
    const remoteAddr = req?.socket?.remoteAddress || 'unknown';
    log(
      `[BRIDGE AUTH] Client #${clientSeq} WebSocket connected from ${remoteAddr} (${req?.url || '/'})`
    );

    let closed = false;
    let tcpConnected = false;
    let tcpSocket = null;
    let sessionMode = null; // 'json' | 'binary'
    let mqttConnectSent = false;
    let mqttReady = false;
    let packetIdSeq = 1;
    let activeAuthKey = null;
    let registeredBrokerClientId = null;

    const session = {
      deviceId: 'sp-strip-s4-01',
      username: process.env.SMARTNEST_USERNAME || '',
      apiKey: process.env.SMARTNEST_API_KEY || '',
      clientId: '',
      outletMap: { 1: '', 2: '', 3: '', 4: '' },
      subscribedTopics: new Set(),
      lastKnownStates: {},
    };

    const pendingTcpBuffers = [];
    const pendingJsonActions = [];
    const tcpStreamParser = new MqttStreamParser();

    const nextPacketId = () => {
      packetIdSeq = (packetIdSeq % 65534) + 1;
      return packetIdSeq;
    };

    let mqttPingTimer = null;
    const wsPingTimer = setInterval(() => {
      if (closed || ws.readyState !== WebSocket.OPEN) return;
      try {
        if (typeof ws.ping === 'function') {
          ws.ping();
        }
      } catch {
        // ignore
      }
    }, 25_000);
    if (wsPingTimer && typeof wsPingTimer.unref === 'function') {
      wsPingTimer.unref();
    }

    const startAutonomousMqttKeepAlive = () => {
      if (mqttPingTimer) {
        clearInterval(mqttPingTimer);
      }
      mqttPingTimer = setInterval(() => {
        if (closed || !tcpConnected || !tcpSocket || tcpSocket.destroyed) return;
        writeTcpRaw(encodeMqttPingReq());
      }, 25_000);
      if (mqttPingTimer && typeof mqttPingTimer.unref === 'function') {
        mqttPingTimer.unref();
      }
    };

    const sendWsJson = (payloadObj) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(payloadObj));
      }
    };

    const sendWsBinary = (buf) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(buf, { binary: true });
      }
    };

    const ensureTcpSocket = () => {
      if (tcpSocket || closed) return tcpSocket;
      const sock = net.createConnection({ host: mqttHost, port: mqttPort });
      tcpSocket = sock;
      sock.setNoDelay(true);
      if (typeof sock.setKeepAlive === 'function') {
        sock.setKeepAlive(true, 15_000);
      }

      sock.on('connect', () => {
        tcpConnected = true;
        log(
          `[BRIDGE AUTH] Client #${clientSeq} TCP connected to ${mqttHost}:${mqttPort}`
        );
        while (pendingTcpBuffers.length > 0 && !sock.destroyed) {
          sock.write(pendingTcpBuffers.shift());
        }
      });

      sock.on('data', (chunk) => {
        const parsedPackets = tcpStreamParser.push(chunk);
        for (const pkt of parsedPackets) {
          handleInboundBrokerPacket(pkt);
        }
      });

      sock.on('error', (err) => {
        logError(
          `[BRIDGE ERR] Client #${clientSeq} TCP error (${mqttHost}:${mqttPort}): ${err.message}`
        );
        teardown('tcp_error');
      });

      sock.on('close', (hadError) => {
        teardown(hadError ? 'tcp_closed_with_error' : 'tcp_closed');
      });

      return sock;
    };

    const writeTcpRaw = (buf) => {
      if (closed) return;
      const sock = ensureTcpSocket();
      if (!sock || sock.destroyed) return;
      if (!tcpConnected) {
        pendingTcpBuffers.push(buf);
        return;
      }
      sock.write(buf);
    };

    const rejectQueuedJsonCommands = (errorMessage) => {
      while (pendingJsonActions.length > 0) {
        const item = pendingJsonActions.shift();
        if (item?.commandId) {
          sendWsJson({
            type: 'command_nack',
            commandId: item.commandId,
            errorMessage,
            timestamp: new Date().toISOString(),
          });
        }
      }
    };

    const teardown = (reason, closeCode = 1000) => {
      if (closed) return;
      closed = true;
      activeCleanupSet.delete(teardown);
      if (registeredBrokerClientId) {
        activeBrokerClientIds.delete(registeredBrokerClientId);
        registeredBrokerClientId = null;
      }
      if (mqttPingTimer) {
        clearInterval(mqttPingTimer);
        mqttPingTimer = null;
      }
      if (wsPingTimer) {
        clearInterval(wsPingTimer);
      }
      rejectQueuedJsonCommands(`Bridge closed (${reason})`);
      log(
        `[BRIDGE AUTH] [SMARTNEST DROP] Client #${clientSeq} disconnected (${reason})`
      );

      if (tcpSocket && !tcpSocket.destroyed) {
        tcpSocket.destroy();
      }
      if (
        ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING
      ) {
        try {
          ws.close(closeCode, reason);
        } catch {
          if (typeof ws.terminate === 'function') {
            ws.terminate();
          }
        }
      }
    };

    activeCleanupSet.add(teardown);

    const emitJsonAuthRejectionAndClose = (
      returnCode,
      errorMessage,
      reasonTag
    ) => {
      rejectQueuedJsonCommands(errorMessage);
      const timestamp = new Date().toISOString();
      sendWsJson({
        type: 'auth_error',
        returnCode,
        errorCode: 'AUTH_FAILED',
        authFailed: true,
        errorMessage,
        timestamp,
      });
      sendWsJson({
        type: 'device_offline',
        returnCode,
        errorCode: 'AUTH_FAILED',
        authFailed: true,
        errorMessage,
        timestamp,
      });
      teardown(reasonTag, 4005);
    };

    const sendJsonModeConnectIfNeeded = () => {
      if (mqttConnectSent || closed) return;

      // Hydrate Smartnest outletMap from an already-verified session on this bridge
      // ONLY when both `username` AND `apiKey` match 100%
      const hasMappedOutlets = Object.values(session.outletMap).some(
        (id) => id && !isElectroNovaStripSerial(id)
      );
      if (!hasMappedOutlets && session.username && session.apiKey) {
        const accountKey = `${session.username}\u0000${session.apiKey}`;
        const cachedMap = verifiedAccountOutlets.get(accountKey);
        if (cachedMap) {
          session.outletMap = { ...cachedMap };
        }
      }

      const explicitValidClientId =
        session.clientId &&
        !isElectroNovaStripSerial(session.clientId) &&
        !activeBrokerClientIds.has(session.clientId)
          ? session.clientId
          : '';

      const resolvedClientId =
        explicitValidClientId ||
        resolveSmartnestMqttClientId(
          session.outletMap,
          session.clientId || session.deviceId,
          clientSeq,
          activeBrokerClientIds
        );
      session.clientId = resolvedClientId;

      // Guard 1: Never send an unauthenticated username-without-password CONNECT to Smartnest
      const requiresPassword =
        Boolean(session.username) || /smartnest\.cz$/i.test(mqttHost);
      if (requiresPassword && !session.apiKey) {
        mqttConnectSent = true;
        const missingPwKey = buildAuthKey(
          'json',
          session.username,
          resolvedClientId,
          '__missing_password__'
        );
        const activeCooldown = getActiveAuthCooldown(missingPwKey);
        if (activeCooldown) {
          activeCooldown.suppressedCount += 1;
          if (
            activeCooldown.suppressedCount === 1 ||
            activeCooldown.suppressedCount % 20 === 0
          ) {
            logError(
              `[BRIDGE AUTH] Suppressed repeated missing-password reconnect (#${activeCooldown.suppressedCount}) for user="${session.username || '(none)'}" clientId="${resolvedClientId}"`
            );
          }
          emitJsonAuthRejectionAndClose(
            5,
            activeCooldown.errorMessage,
            'mqtt_auth_missing_password_cooldown'
          );
          return;
        }
        const missingMsg = `Smartnest API key / password is missing for user "${session.username || '(none)'}"`;
        recordAuthRejection(missingPwKey, 5, missingMsg);
        logError(
          `[BRIDGE ERR] [SMARTNEST DROP] Client #${clientSeq} rejected before broker CONNECT: ${missingMsg} (clientId="${resolvedClientId}")`
        );
        emitJsonAuthRejectionAndClose(
          5,
          missingMsg,
          'mqtt_auth_missing_password'
        );
        return;
      }

      // Guard 2: Suppress tight reconnect storms for recently rc=4/rc=5 rejected credentials
      activeAuthKey = buildAuthKey(
        'json',
        session.username,
        resolvedClientId,
        session.apiKey
      );
      const cooldownEntry = getActiveAuthCooldown(activeAuthKey);
      if (cooldownEntry) {
        mqttConnectSent = true;
        cooldownEntry.suppressedCount += 1;
        const remainingSec = Math.max(
          1,
          Math.ceil((cooldownEntry.cooldownUntil - Date.now()) / 1000)
        );
        if (
          cooldownEntry.suppressedCount === 1 ||
          cooldownEntry.suppressedCount % 20 === 0
        ) {
          logError(
            `[BRIDGE AUTH] Cooldown active (${remainingSec}s left) — suppressed repeated rc=${cooldownEntry.returnCode} reconnect (#${cooldownEntry.suppressedCount}) for user="${session.username || '(none)'}" clientId="${resolvedClientId}"`
          );
        }
        emitJsonAuthRejectionAndClose(
          cooldownEntry.returnCode,
          cooldownEntry.errorMessage,
          `mqtt_connack_${cooldownEntry.returnCode}_cooldown`
        );
        return;
      }

      mqttConnectSent = true;
      log(
        `[BRIDGE AUTH] Client #${clientSeq} -> MQTT CONNECT host=${mqttHost}:${mqttPort} clientId="${resolvedClientId}" user="${session.username || '(none)'}" hasPassword=${Boolean(session.apiKey)} deviceId="${session.deviceId}"`
      );
      if (
        /smartnest\.cz$/i.test(mqttHost) &&
        isElectroNovaStripSerial(resolvedClientId)
      ) {
        logError(
          `[BRIDGE AUTH] Warning: Client #${clientSeq} clientId="${resolvedClientId}" is an ElectroNova hardware serial; smartnest.cz requires a Smartnest Device ID owned by user="${session.username || '(none)'}"`
        );
      }
      const connectPkt = encodeMqttConnect({
        clientId: resolvedClientId,
        username: session.username || undefined,
        password: session.apiKey || undefined,
        keepAliveSec: 60,
      });
      writeTcpRaw(connectPkt);
    };

    const subscribeJsonSessionTopics = (topicsToSub) => {
      const freshTopics = topicsToSub
        .map((t) => String(t || '').trim())
        .filter((t) => t.length > 0 && !session.subscribedTopics.has(t));
      if (freshTopics.length === 0) return;
      for (const t of freshTopics) {
        session.subscribedTopics.add(t);
      }
      const pktId = nextPacketId();
      log(
        `[BRIDGE SUB] Client #${clientSeq} -> MQTT SUBSCRIBE packetId=${pktId} topics=${JSON.stringify(freshTopics)}`
      );
      writeTcpRaw(encodeMqttSubscribe(pktId, freshTopics, 0));
    };

    const updateSessionMappingFromMsg = (msg) => {
      if (typeof msg.deviceId === 'string' && msg.deviceId.trim()) {
        session.deviceId = msg.deviceId.trim();
      }
      const rawMap =
        msg.outletDeviceIds || msg.smartnestOutletDeviceIds || undefined;
      const rawArr = Array.isArray(msg.deviceIds) ? msg.deviceIds : undefined;
      if (rawMap || rawArr || !session.outletMap['1']) {
        const merged = normalizeOutletDeviceMap(
          rawMap || session.outletMap,
          rawArr,
          session.deviceId
        );
        session.outletMap = merged;
      }
    };

    const executeJsonActionWhenMqttReady = (msg) => {
      const timestamp = new Date().toISOString();

      if (msg.type === 'subscribe') {
        updateSessionMappingFromMsg(msg);
        const explicitTopics = Array.isArray(msg.topics)
          ? msg.topics
          : typeof msg.topic === 'string'
            ? [msg.topic]
            : buildSmartnestTopicsForDevices(
                collectConfiguredDeviceIds(session.outletMap, session.deviceId)
              );
        subscribeJsonSessionTopics(explicitTopics);
        return;
      }

      if (msg.type === 'unsubscribe') {
        const topics = Array.isArray(msg.topics)
          ? msg.topics
          : typeof msg.topic === 'string'
            ? [msg.topic]
            : [];
        const cleanTopics = topics
          .map((t) => String(t || '').trim())
          .filter(Boolean);
        if (cleanTopics.length > 0) {
          for (const t of cleanTopics) {
            session.subscribedTopics.delete(t);
          }
          const pktId = nextPacketId();
          log(
            `[BRIDGE SUB] Client #${clientSeq} -> MQTT UNSUBSCRIBE packetId=${pktId} topics=${JSON.stringify(cleanTopics)}`
          );
          writeTcpRaw(encodeMqttUnsubscribe(pktId, cleanTopics));
        }
        return;
      }

      if (msg.type === 'publish') {
        updateSessionMappingFromMsg(msg);
        let targetTopic = typeof msg.topic === 'string' ? msg.topic.trim() : '';
        if (!targetTopic) {
          const chKey = msg.channelNumber ? String(msg.channelNumber) : '1';
          const targetDevId =
            (typeof msg.deviceId === 'string' && msg.deviceId.trim()) ||
            session.outletMap[chKey] ||
            session.deviceId;
          targetTopic = `${targetDevId}/directive/powerState`;
        }

        const rawPayload =
          msg.payload !== undefined
            ? msg.payload
            : msg.state !== undefined
              ? msg.state
              : msg.isOn;
        const formattedPayload = formatSmartnestPublishPayload(
          targetTopic,
          rawPayload
        );
        const qos = msg.qos === 1 ? 1 : 0;
        const pktId = qos === 1 ? nextPacketId() : undefined;

        log(
          `[BRIDGE PUB] Client #${clientSeq} -> MQTT PUBLISH topic="${targetTopic}" payload="${formattedPayload}" qos=${qos}`
        );
        writeTcpRaw(
          encodeMqttPublish(targetTopic, formattedPayload, {
            qos,
            retain: Boolean(msg.retain),
            packetId: pktId,
          })
        );

        if (msg.commandId) {
          const parsedBool = parsePowerBoolean(formattedPayload);
          sendWsJson({
            type: 'command_ack',
            commandId: msg.commandId,
            origin: 'remote_command',
            channelNumber: msg.channelNumber,
            isOn: parsedBool,
            timestamp,
          });
        }
        return;
      }

      if (msg.type === 'command') {
        updateSessionMappingFromMsg(msg);
        // Ensure any newly discovered outlet IDs are subscribed
        subscribeJsonSessionTopics(
          buildSmartnestTopicsForDevices(
            collectConfiguredDeviceIds(session.outletMap, session.deviceId)
          )
        );

        if (msg.targetType === 'sync') {
          sendWsJson({
            type: 'command_ack',
            commandId: msg.commandId,
            origin: 'telemetry_sync',
            channelStates: { ...session.lastKnownStates },
            timestamp,
          });
          return;
        }

        const desiredOn =
          parsePowerBoolean(msg.isOn ?? msg.state) ?? Boolean(msg.targetState);
        const wirePayload = desiredOn ? 'ON' : 'OFF';

        if (msg.targetType === 'outlet' && msg.channelNumber) {
          const ch = Number(msg.channelNumber);
          const chKey = String(ch);
          const targetId =
            session.outletMap[chKey] || (ch === 1 ? session.deviceId : '');
          if (!targetId) {
            logError(
              `[BRIDGE ERR] Client #${clientSeq} unmapped Smartnest channel ${ch}`
            );
            sendWsJson({
              type: 'command_nack',
              commandId: msg.commandId,
              channelNumber: ch,
              errorMessage: `Smartnest Device ID is not configured for channel ${ch}`,
              timestamp,
            });
            return;
          }

          const topic = `${targetId}/directive/powerState`;
          log(
            `[BRIDGE PUB] Client #${clientSeq} -> MQTT PUBLISH topic="${topic}" payload="${wirePayload}" (ch=${ch})`
          );
          writeTcpRaw(encodeMqttPublish(topic, wirePayload));
          session.lastKnownStates[ch] = desiredOn;

          sendWsJson({
            type: 'command_ack',
            commandId: msg.commandId,
            origin: 'remote_command',
            channelNumber: ch,
            isOn: desiredOn,
            channelStates: { [ch]: desiredOn },
            timestamp,
          });
          return;
        }

        if (msg.targetType === 'master') {
          const targetChannels = Array.isArray(msg.channelNumbers)
            ? msg.channelNumbers
            : [1, 2, 3, 4];
          const updatedChannels = {};
          for (const rawCh of targetChannels) {
            const ch = Number(rawCh);
            const targetId =
              session.outletMap[String(ch)] ||
              (ch === 1 && targetChannels.length === 1 ? session.deviceId : '');
            if (!targetId) continue;
            const topic = `${targetId}/directive/powerState`;
            log(
              `[BRIDGE PUB] Client #${clientSeq} -> MQTT PUBLISH topic="${topic}" payload="${wirePayload}" (master ch=${ch})`
            );
            writeTcpRaw(encodeMqttPublish(topic, wirePayload));
            session.lastKnownStates[ch] = desiredOn;
            updatedChannels[ch] = desiredOn;
          }

          sendWsJson({
            type: 'command_ack',
            commandId: msg.commandId,
            origin: 'remote_command',
            isOn: desiredOn,
            channelStates: updatedChannels,
            timestamp,
          });
        }
      }
    };

    const applyCredentialsFromMsg = (msg) => {
      const extracted = extractJsonCredentials(msg);
      if (extracted.username) {
        session.username = extracted.username;
      }
      if (extracted.apiKey) {
        session.apiKey = extracted.apiKey;
      }
      if (extracted.clientId) {
        session.clientId = extracted.clientId;
      }
    };

    const handleJsonWsMessage = (msg) => {
      if (msg.type === 'auth' || msg.type === 'connect') {
        updateSessionMappingFromMsg(msg);
        applyCredentialsFromMsg(msg);

        if (!mqttConnectSent) {
          sendJsonModeConnectIfNeeded();
        } else if (mqttReady) {
          subscribeJsonSessionTopics(
            buildSmartnestTopicsForDevices(
              collectConfiguredDeviceIds(session.outletMap, session.deviceId)
            )
          );
          sendWsJson({
            type: 'device_online',
            deviceId: session.deviceId,
            returnCode: 0,
            timestamp: new Date().toISOString(),
          });
        }
        return;
      }

      if (msg.type === 'ping') {
        if (mqttReady) {
          writeTcpRaw(encodeMqttPingReq());
        }
        sendWsJson({
          type: 'pong',
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (msg.type === 'disconnect') {
        if (mqttConnectSent) {
          writeTcpRaw(encodeMqttDisconnect());
        }
        teardown('client_disconnect');
        return;
      }

      updateSessionMappingFromMsg(msg);
      applyCredentialsFromMsg(msg);
      if (!mqttConnectSent) {
        sendJsonModeConnectIfNeeded();
      }
      if (closed) return;
      if (!mqttReady) {
        pendingJsonActions.push(msg);
        return;
      }
      executeJsonActionWhenMqttReady(msg);
    };

    const resolveChannelForDeviceId = (devId) => {
      for (const ch of [1, 2, 3, 4]) {
        if (session.outletMap[String(ch)] === devId) {
          return ch;
        }
      }
      if (session.deviceId === devId) {
        return 1;
      }
      return undefined;
    };

    const handleInboundBrokerPacket = (pkt) => {
      if (pkt.type === 'CONNACK') {
        const rc = pkt.returnCode ?? 0;
        const desc = CONNACK_CODES[rc] || 'Unknown';
        const isAuthFailure = rc === 4 || rc === 5;

        if (rc === 0) {
          if (activeAuthKey) {
            authRejectionTracker.delete(activeAuthKey);
          }
          if (session.clientId) {
            registeredBrokerClientId = session.clientId;
            activeBrokerClientIds.add(session.clientId);
          }
          if (session.username && session.apiKey) {
            const hasRealOutlets = Object.values(session.outletMap).some(
              (id) => id && !isElectroNovaStripSerial(id)
            );
            if (hasRealOutlets) {
              verifiedAccountOutlets.set(
                `${session.username}\u0000${session.apiKey}`,
                { ...session.outletMap }
              );
            }
          }
          log(
            `[BRIDGE AUTH] [SMARTNEST CONN] Client #${clientSeq} <- MQTT CONNACK rc=0 (${desc}) clientId="${session.clientId}"`
          );
          startAutonomousMqttKeepAlive();
        } else {
          const serialHint = isElectroNovaStripSerial(session.clientId)
            ? ` [clientId="${session.clientId}" is an ElectroNova hardware serial, not a Smartnest Device ID]`
            : '';
          const authErrMsg = `Smartnest MQTT rejected connection (rc=${rc}: ${desc})${serialHint}`;
          let cooldownNote = '';
          if (isAuthFailure && activeAuthKey) {
            const entry = recordAuthRejection(activeAuthKey, rc, authErrMsg);
            cooldownNote = ` — applying ${Math.round(entry.cooldownMs / 1000)}s auth backoff`;
          }
          logError(
            `[BRIDGE ERR] [SMARTNEST DROP] Client #${clientSeq} <- MQTT CONNACK rejected rc=${rc} (${desc}) user="${session.username || '(none)'}" clientId="${session.clientId}"${serialHint}${cooldownNote}`
          );

          if (sessionMode === 'binary') {
            sendWsBinary(pkt.rawPacket);
            if (isAuthFailure) {
              teardown(`mqtt_connack_${rc}`, 4005);
            }
            return;
          }

          if (isAuthFailure) {
            emitJsonAuthRejectionAndClose(
              rc,
              authErrMsg,
              `mqtt_connack_${rc}`
            );
          } else {
            rejectQueuedJsonCommands(authErrMsg);
            sendWsJson({
              type: 'device_offline',
              returnCode: rc,
              errorMessage: authErrMsg,
              timestamp: new Date().toISOString(),
            });
            teardown(`mqtt_connack_${rc}`);
          }
          return;
        }

        if (sessionMode === 'binary') {
          sendWsBinary(pkt.rawPacket);
          return;
        }

        mqttReady = true;
        const autoTopics = buildSmartnestTopicsForDevices(
          collectConfiguredDeviceIds(session.outletMap, session.deviceId)
        );
        subscribeJsonSessionTopics(autoTopics);
        sendWsJson({
          type: 'device_online',
          deviceId: session.deviceId,
          returnCode: 0,
          timestamp: new Date().toISOString(),
        });
        while (pendingJsonActions.length > 0 && !closed) {
          const nextMsg = pendingJsonActions.shift();
          executeJsonActionWhenMqttReady(nextMsg);
        }
        return;
      }

      if (pkt.type === 'SUBACK') {
        log(
          `[BRIDGE SUB] Client #${clientSeq} <- MQTT SUBACK packetId=${pkt.packetId} granted=${JSON.stringify(pkt.granted)}`
        );
        if (sessionMode === 'binary') {
          sendWsBinary(pkt.rawPacket);
        } else {
          sendWsJson({
            type: 'suback',
            packetId: pkt.packetId,
            granted: pkt.granted,
            timestamp: new Date().toISOString(),
          });
        }
        return;
      }

      if (pkt.type === 'PUBLISH') {
        log(
          `[BRIDGE RX] Client #${clientSeq} <- MQTT PUBLISH topic="${pkt.topic}" payload="${pkt.payload}" qos=${pkt.qos}`
        );

        if (sessionMode === 'binary') {
          sendWsBinary(pkt.rawPacket);
          return;
        }

        if (pkt.qos === 1 && pkt.packetId !== undefined) {
          writeTcpRaw(encodeMqttPubAck(pkt.packetId));
        }

        const timestamp = new Date().toISOString();
        const snMatch = pkt.topic.match(
          /^([^/]+)\/(report|directive)\/(powerState|online|reportState)$/i
        );
        if (snMatch) {
          const devId = snMatch[1];
          const kind = snMatch[2].toLowerCase();
          const prop = snMatch[3].toLowerCase();
          const matchedCh = resolveChannelForDeviceId(devId);

          if (prop === 'online') {
            const isOnline =
              parsePowerBoolean(pkt.payload) ??
              pkt.payload.trim().toUpperCase() === 'ONLINE';
            if (isOnline) {
              sendWsJson({
                type: 'device_online',
                deviceId: devId,
                topic: pkt.topic,
                payload: pkt.payload,
                timestamp,
              });
            } else {
              // Virtual Smartnest channels (e.g., channels 2..4 when ESP32 connects with
              // a single clientId) retain `<id>/report/online = "false"` on smartnest.cz.
              // Do not emit `device_offline` while the broker TCP session is healthy.
              log(
                `[BRIDGE RX] [SMARTNEST CONN] Client #${clientSeq} ignoring non-fatal channel online="${pkt.payload}" on ${pkt.topic} while broker TCP session is active`
              );
              sendWsJson({
                type: 'channel_online_state',
                deviceId: devId,
                channelNumber: matchedCh,
                online: false,
                topic: pkt.topic,
                payload: pkt.payload,
                timestamp,
              });
            }
            return;
          }

          if (prop === 'powerstate') {
            const boolVal = parsePowerBoolean(pkt.payload);
            if (boolVal !== undefined && matchedCh !== undefined) {
              session.lastKnownStates[matchedCh] = boolVal;
              sendWsJson({
                type: 'outlet_state_changed',
                deviceId: devId,
                topic: pkt.topic,
                payload: pkt.payload,
                channelNumber: matchedCh,
                isOn: boolVal,
                state: boolVal ? 'ON' : 'OFF',
                origin:
                  kind === 'report' ? 'physical_button' : 'remote_command',
                timestamp,
              });
              return;
            }
          }
        }

        sendWsJson({
          type: 'mqtt_publish',
          topic: pkt.topic,
          payload: pkt.payload,
          qos: pkt.qos,
          timestamp,
        });
        return;
      }

      if (pkt.type === 'PUBACK') {
        log(
          `[BRIDGE PUB] Client #${clientSeq} <- MQTT PUBACK packetId=${pkt.packetId}`
        );
        if (sessionMode === 'binary') {
          sendWsBinary(pkt.rawPacket);
        }
        return;
      }

      if (pkt.type === 'PINGRESP') {
        if (sessionMode === 'binary') {
          sendWsBinary(pkt.rawPacket);
        } else {
          sendWsJson({
            type: 'pong',
            timestamp: new Date().toISOString(),
          });
        }
        return;
      }

      if (sessionMode === 'binary' && pkt.rawPacket) {
        sendWsBinary(pkt.rawPacket);
      }
    };

    ws.on('message', (data, isBinary) => {
      const classified = classifyIncomingWsFrame(data, isBinary);

      if (classified.kind === 'invalid') {
        logError(
          `[BRIDGE ERR] Client #${clientSeq} dropped invalid WS frame: ${classified.reason}`
        );
        if (sessionMode === 'json') {
          sendWsJson({
            type: 'command_nack',
            errorMessage: classified.reason,
            timestamp: new Date().toISOString(),
          });
        }
        return;
      }

      if (classified.kind === 'json') {
        if (!sessionMode) {
          sessionMode = 'json';
        }
        handleJsonWsMessage(classified.message);
        return;
      }

      if (classified.kind === 'binary_mqtt') {
        if (sessionMode === 'json') {
          logError(
            `[BRIDGE ERR] Client #${clientSeq} unexpected binary frame on JSON session`
          );
          return;
        }
        sessionMode = 'binary';
        for (const pkt of classified.packets) {
          if (pkt.type === 'CONNECT') {
            mqttConnectSent = true;
            session.clientId = pkt.clientId || '';
            session.username = pkt.username || '';
            session.apiKey = pkt.password || '';
            activeAuthKey = buildAuthKey(
              'binary',
              session.username,
              session.clientId,
              session.apiKey
            );

            const cooldownEntry = getActiveAuthCooldown(activeAuthKey);
            if (cooldownEntry) {
              cooldownEntry.suppressedCount += 1;
              const remainingSec = Math.max(
                1,
                Math.ceil((cooldownEntry.cooldownUntil - Date.now()) / 1000)
              );
              if (
                cooldownEntry.suppressedCount === 1 ||
                cooldownEntry.suppressedCount % 20 === 0
              ) {
                logError(
                  `[BRIDGE AUTH] Cooldown active (${remainingSec}s left) — suppressed repeated binary rc=${cooldownEntry.returnCode} reconnect (#${cooldownEntry.suppressedCount}) for user="${session.username || '(none)'}" clientId="${session.clientId}"`
                );
              }
              sendWsBinary(encodeMqttConnAck(cooldownEntry.returnCode));
              teardown(
                `mqtt_connack_${cooldownEntry.returnCode}_cooldown`,
                4005
              );
              return;
            }

            log(
              `[BRIDGE AUTH] Client #${clientSeq} -> MQTT CONNECT (binary) clientId="${pkt.clientId}" user="${pkt.username || '(none)'}" hasPassword=${Boolean(pkt.password)}`
            );
          } else if (pkt.type === 'SUBSCRIBE') {
            log(
              `[BRIDGE SUB] Client #${clientSeq} -> MQTT SUBSCRIBE (binary) topics=${JSON.stringify(pkt.topics.map((t) => `${t.topic} (qos=${t.qos})`))}`
            );
          } else if (pkt.type === 'UNSUBSCRIBE') {
            log(
              `[BRIDGE SUB] Client #${clientSeq} -> MQTT UNSUBSCRIBE (binary) topics=${JSON.stringify(pkt.topics)}`
            );
          } else if (pkt.type === 'PUBLISH') {
            log(
              `[BRIDGE PUB] Client #${clientSeq} -> MQTT PUBLISH (binary) topic="${pkt.topic}" payload="${pkt.payload}" qos=${pkt.qos}`
            );
          }
        }
        writeTcpRaw(classified.buffer);
      }
    });

    ws.on('error', (err) => {
      logError(
        `[BRIDGE ERR] Client #${clientSeq} WebSocket error: ${err.message}`
      );
      teardown('ws_error');
    });

    ws.on('close', (code) => {
      teardown(`ws_closed_${code}`);
    });
  });

  const close = () =>
    new Promise((resolve) => {
      for (const cleanupFn of Array.from(activeCleanupSet)) {
        cleanupFn('server_shutdown');
      }
      wss.close(() => resolve());
    });

  return {
    wss,
    close,
  };
}

function createBridgeWebSocketLike(url, protocols) {
  const rawWs = new WebSocket(url, protocols);
  const wrapper = {
    binaryType: 'arraybuffer',
    get readyState() {
      return rawWs.readyState;
    },
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send(payload) {
      if (payload instanceof Uint8Array) {
        rawWs.send(Buffer.from(payload));
      } else if (payload instanceof ArrayBuffer) {
        rawWs.send(Buffer.from(new Uint8Array(payload)));
      } else {
        rawWs.send(payload);
      }
    },
    close(code, reason) {
      rawWs.close(code, reason);
    },
  };
  rawWs.on('open', (ev) => {
    if (wrapper.onopen) wrapper.onopen(ev);
  });
  rawWs.on('message', (data, isBinary) => {
    if (!wrapper.onmessage) return;
    if (typeof data === 'string' || isBinary === false) {
      const str = Buffer.isBuffer(data) ? data.toString('utf8') : String(data);
      wrapper.onmessage({ data: str });
    } else {
      const bytes = Buffer.isBuffer(data)
        ? new Uint8Array(data)
        : new Uint8Array(data);
      wrapper.onmessage({ data: bytes });
    }
  });
  rawWs.on('error', (err) => {
    if (wrapper.onerror) wrapper.onerror(err);
  });
  rawWs.on('close', (code, reason) => {
    if (wrapper.onclose) {
      wrapper.onclose({ code, reason: String(reason ?? '') });
    }
  });
  return wrapper;
}

async function createMockMqttTcpBroker(options = {}) {
  const receivedPackets = [];
  const activeSockets = new Set();
  const authorizeConnect =
    typeof options.authorizeConnect === 'function'
      ? options.authorizeConnect
      : () => 0;
  let tcpConnectCount = 0;

  const server = net.createServer((tcpSock) => {
    tcpConnectCount += 1;
    activeSockets.add(tcpSock);
    const parser = new MqttStreamParser();
    tcpSock.on('data', (chunk) => {
      const pkts = parser.push(chunk);
      for (const pkt of pkts) {
        receivedPackets.push(pkt);
        if (pkt.type === 'CONNECT') {
          const rc = authorizeConnect(pkt);
          tcpSock.write(encodeMqttConnAck(rc));
          if (rc !== 0) {
            setTimeout(() => {
              if (!tcpSock.destroyed) tcpSock.end();
            }, 5);
          }
        } else if (pkt.type === 'SUBSCRIBE' && pkt.packetId !== undefined) {
          const grantCount = Array.isArray(pkt.topics) ? pkt.topics.length : 1;
          const subackBody = Buffer.from([
            (pkt.packetId >> 8) & 0xff,
            pkt.packetId & 0xff,
            ...new Array(grantCount).fill(0x00),
          ]);
          tcpSock.write(
            Buffer.concat([
              Buffer.from([0x90, subackBody.length]),
              subackBody,
            ])
          );
        } else if (pkt.type === 'PINGREQ') {
          tcpSock.write(Buffer.from([0xd0, 0x00]));
        }
      }
    });
    tcpSock.on('close', () => {
      activeSockets.delete(tcpSock);
    });
  });

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;

  return {
    port,
    receivedPackets,
    getTcpConnectCount() {
      return tcpConnectCount;
    },
    async sendFragmentedPublish(topic, payload) {
      const pubBuf = encodeMqttPublish(topic, payload);
      const sock = Array.from(activeSockets)[0];
      if (!sock) return;
      sock.write(pubBuf.subarray(0, 12));
      await new Promise((r) => setTimeout(r, 10));
      sock.write(pubBuf.subarray(12));
    },
    async close() {
      for (const s of Array.from(activeSockets)) {
        s.destroy();
      }
      await new Promise((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

if (require.main === module) {
  createSmartnestBridgeServer();
}

module.exports = {
  CONNACK_CODES,
  MqttStreamParser,
  classifyIncomingWsFrame,
  createBridgeWebSocketLike,
  createMockMqttTcpBroker,
  createSmartnestBridgeServer,
  encodeMqttConnAck,
  encodeMqttConnect,
  encodeMqttDisconnect,
  encodeMqttPingReq,
  encodeMqttPubAck,
  encodeMqttPublish,
  encodeMqttSubscribe,
  encodeMqttUnsubscribe,
  extractJsonCredentials,
  formatSmartnestPublishPayload,
  isElectroNovaStripSerial,
  resolveSmartnestMqttClientId,
};
