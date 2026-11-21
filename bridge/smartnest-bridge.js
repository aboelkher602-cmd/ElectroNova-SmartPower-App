#!/usr/bin/env node
'use strict';

const net = require('net');
const os = require('os');
const wsLib = require('ws');

const WebSocketServer = wsLib.WebSocketServer || wsLib.Server;
const WebSocket = wsLib.WebSocket || wsLib;

const PORT = Number(process.env.PORT) || 8088;
const HOST = process.env.HOST || '0.0.0.0';
const MQTT_HOST = process.env.MQTT_HOST || 'smartnest.cz';
const MQTT_PORT = Number(process.env.MQTT_PORT) || 1883;

const CONNACK_CODES = {
  0: 'Connection Accepted',
  1: 'Unacceptable protocol version',
  2: 'Identifier rejected',
  3: 'Server unavailable',
  4: 'Bad username or password/API key',
  5: 'Not authorized',
};

function formatHexPreview(buf, maxBytes = 48) {
  const slice = buf.subarray(0, maxBytes);
  const hex = Array.from(slice, (b) => b.toString(16).padStart(2, '0')).join(
    ' '
  );
  return buf.length > maxBytes ? `${hex} ... (+${buf.length - maxBytes}B)` : hex;
}

const MQTT_TYPE_NAMES = {
  1: 'CONNECT',
  2: 'CONNACK',
  3: 'PUBLISH',
  4: 'PUBACK',
  8: 'SUBSCRIBE',
  9: 'SUBACK',
  10: 'UNSUBSCRIBE',
  12: 'PINGREQ',
  13: 'PINGRESP',
  14: 'DISCONNECT',
};

function logMqttOutboundPackets(clientId, buf) {
  let offset = 0;
  while (offset < buf.length) {
    const header = buf[offset];
    const pktType = (header & 0xf0) >> 4;
    const flags = header & 0x0f;
    offset += 1;

    let multiplier = 1;
    let remLen = 0;
    let byteCount = 0;
    while (offset < buf.length) {
      const b = buf[offset++];
      remLen += (b & 0x7f) * multiplier;
      multiplier *= 128;
      byteCount++;
      if ((b & 0x80) === 0 || byteCount >= 4) break;
    }

    const body = buf.subarray(offset, offset + remLen);
    offset += remLen;
    const name = MQTT_TYPE_NAMES[pktType] || `TYPE_${pktType}`;

    if (pktType === 8 && body.length >= 2) {
      // SUBSCRIBE: 2-byte packetId + [2-byte len + topic + 1-byte qos]...
      const topics = [];
      let p = 2;
      while (p + 2 <= body.length) {
        const tLen = (body[p] << 8) | body[p + 1];
        p += 2;
        if (p + tLen > body.length) break;
        const topic = body.subarray(p, p + tLen).toString('utf8');
        p += tLen;
        const qos = p < body.length ? body[p++] : '?';
        topics.push(`${topic} (qos=${qos})`);
      }
      console.log(
        `[Client #${clientId}] WS -> TCP ${name} topics=${JSON.stringify(topics)}`
      );
    } else if (pktType === 3 && body.length >= 2) {
      // PUBLISH: 2-byte topic len + topic + optional 2-byte packetId + payload
      const qos = (flags >> 1) & 0x03;
      const tLen = (body[0] << 8) | body[1];
      let p = 2;
      const topic = body.subarray(p, p + tLen).toString('utf8');
      p += tLen;
      if (qos > 0 && p + 2 <= body.length) p += 2;
      const payload = body.subarray(p).toString('utf8');
      console.log(
        `[Client #${clientId}] WS -> TCP ${name} topic="${topic}" payload="${payload}"`
      );
    } else {
      console.log(
        `[Client #${clientId}] WS -> TCP ${name} (${remLen}B body)`
      );
    }
  }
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

const wss = new WebSocketServer({ host: HOST, port: PORT });

wss.on('listening', () => {
  console.log('==========================================================');
  console.log(' Electronova SmartPower — WebSocket-to-TCP MQTT Bridge');
  console.log('==========================================================');
  console.log(` Target Broker : tcp://${MQTT_HOST}:${MQTT_PORT}`);
  console.log(` Listening On  : ws://${HOST}:${PORT}`);
  const lans = getLanAddresses();
  if (lans.length > 0) {
    console.log(' Local LAN URLs (paste into Smartnest WSS Endpoint):');
    for (const { name, address } of lans) {
      console.log(`   - [${name}] ws://${address}:${PORT}`);
    }
  }
  console.log(`   - [Emulator] ws://10.0.2.2:${PORT}`);
  console.log('==========================================================');
});

wss.on('error', (err) => {
  console.error('[Bridge] WebSocketServer error:', err.message);
});

let nextClientId = 1;

wss.on('connection', (ws, req) => {
  const clientId = nextClientId++;
  const remoteAddr = req.socket?.remoteAddress || 'unknown';
  console.log(
    `[Client #${clientId}] WebSocket connected from ${remoteAddr} (${req.url || '/'})`
  );

  let tcpConnected = false;
  let closed = false;
  let loggedFirstOutbound = false;
  let loggedFirstInbound = false;
  const pendingBuffers = [];

  const tcpSocket = net.createConnection({ host: MQTT_HOST, port: MQTT_PORT });
  tcpSocket.setNoDelay(true);

  const forwardWsToTcp = (buf) => {
    if (!loggedFirstOutbound) {
      loggedFirstOutbound = true;
      const pktType = buf.length > 0 ? (buf[0] & 0xf0) >> 4 : -1;
      console.log(
        `[Client #${clientId}] WS -> TCP first packet (${buf.length}B, type=0x${pktType.toString(16)}): ${formatHexPreview(buf)}`
      );
    } else {
      logMqttOutboundPackets(clientId, buf);
    }
    if (!tcpSocket.destroyed) {
      tcpSocket.write(buf);
    }
  };

  const teardown = (reason) => {
    if (closed) return;
    closed = true;
    console.log(`[Client #${clientId}] Closing bridge (${reason})`);

    if (!tcpSocket.destroyed) {
      tcpSocket.destroy();
    }
    if (
      ws.readyState === WebSocket.OPEN ||
      ws.readyState === WebSocket.CONNECTING
    ) {
      try {
        ws.close(1000, reason);
      } catch {
        ws.terminate();
      }
    }
  };

  tcpSocket.on('connect', () => {
    tcpConnected = true;
    console.log(
      `[Client #${clientId}] Connected to tcp://${MQTT_HOST}:${MQTT_PORT}`
    );
    if (pendingBuffers.length > 0) {
      console.log(
        `[Client #${clientId}] Flushing ${pendingBuffers.length} buffered WS packet(s) to TCP`
      );
    }
    while (pendingBuffers.length > 0 && !tcpSocket.destroyed) {
      const chunk = pendingBuffers.shift();
      forwardWsToTcp(chunk);
    }
  });

  tcpSocket.on('data', (chunk) => {
    if (!loggedFirstInbound) {
      loggedFirstInbound = true;
      let connackNote = '';
      if (chunk.length >= 4 && chunk[0] === 0x20 && chunk[1] === 0x02) {
        const rc = chunk[3];
        connackNote = ` [CONNACK rc=${rc}: ${CONNACK_CODES[rc] || 'Unknown'}]`;
      }
      console.log(
        `[Client #${clientId}] TCP -> WS first response (${chunk.length}B)${connackNote}: ${formatHexPreview(chunk)}`
      );
    }
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(chunk, { binary: true });
    }
  });

  tcpSocket.on('error', (err) => {
    console.error(`[Client #${clientId}] TCP error:`, err.message);
    teardown('tcp_error');
  });

  tcpSocket.on('close', (hadError) => {
    if (!loggedFirstInbound) {
      console.log(
        `[Client #${clientId}] TCP closed before any broker response (hadError=${hadError}, outboundSent=${loggedFirstOutbound})`
      );
    }
    teardown(hadError ? 'tcp_closed_with_error' : 'tcp_closed');
  });

  ws.on('message', (data) => {
    const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (!tcpConnected) {
      console.log(
        `[Client #${clientId}] Queued early WS frame (${buf.length}B) while TCP connects`
      );
      pendingBuffers.push(buf);
      return;
    }
    forwardWsToTcp(buf);
  });

  ws.on('error', (err) => {
    console.error(`[Client #${clientId}] WebSocket error:`, err.message);
    teardown('ws_error');
  });

  ws.on('close', (code) => {
    teardown(`ws_closed_${code}`);
  });
});
