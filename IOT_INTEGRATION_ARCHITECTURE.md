# SmartPower IoT Hardware Integration Architecture

## 1. Investigation of Communication Requirements

Per project guidelines, **no undocumented cloud backend, proprietary REST endpoint, hardcoded broker URL, or embedded secret is assumed**:

1. **Workspace Inspection**: No external ESP32 firmware sketch (`.ino`), Wokwi simulation diagram (`diagram.json`), or hardcoded MQTT broker specification was bundled inside `d:\power Strip`.
2. **React Native / Expo Runtime Constraints**:
   - Standard React Native / Expo managed runtimes provide native TLS **WebSockets (`wss://`)** (with binary `ArrayBuffer` / `Uint8Array` support) and TLS **HTTPS (`fetch`)**, **not** raw POSIX TCP sockets (`net` / `tls` on port `1883` or `8883`).
   - Therefore, connecting a React Native mobile client to an ESP32-based 4-channel smart power strip requires one of two technically supported secure transports:
     - **Option A — Direct MQTT 3.1.1 over Secure WebSockets (`mqtt-wss`, `wss://`)**: The MQTT broker (e.g., HiveMQ Cloud on port `8884/mqtt`, EMQX, or Mosquitto with WebSockets TLS enabled) exposes a `wss://` listener. The ESP32 connects to the broker over raw MQTT/TLS (`8883`), while the mobile app connects to the same broker over `wss://` (`8884` / `443`) using the `'mqtt'` WebSocket subprotocol.
     - **Option B — Secure Backend Bridge (`backend-bridge-wss`, `wss://` + `https://`)**: When the MQTT broker only exposes raw TCP/TLS (`8883`) or when broker credentials must remain server-side, a lightweight backend bridge terminates `wss://` connections from the mobile app and forwards commands/telemetry to the MQTT broker.

Both **Option A (`mqtt-wss`)** and **Option B (`backend-bridge-wss`)** are implemented in [`services/deviceConnectionService.ts`](./services/deviceConnectionService.ts).

---

## 2. Evaluation of Core Integration Pillars

### 2.1 Direct MQTT over Secure Transport vs. Backend Bridge
| Criterion | Direct MQTT over WSS (`mqtt-wss`) | Secure Backend Bridge (`backend-bridge-wss`) |
| :--- | :--- | :--- |
| **Transport** | RFC 6455 `wss://` with binary MQTT 3.1.1 frames (`subprotocol: 'mqtt'`) | RFC 6455 `wss://` with JSON command/telemetry frames |
| **Expo Compatibility** | Native `WebSocket` binary `ArrayBuffer` (Zero Node `net`/`tls` polyfills) | Native `WebSocket` text/JSON frames |
| **Latency** | Direct broker pub/sub (~30–120 ms) | 1 extra hop via bridge (~50–160 ms) |
| **Credential Model** | Per-user/client MQTT credentials stored in isolated `CredentialStorageService` | Session token / bearer auth transmitted in initial handshake |

### 2.2 Device State Synchronization & Physical Control Sync
- On every connection or reconnection, [`DeviceRepository`](./services/deviceRepository.ts) automatically dispatches a state snapshot request (`${topicPrefix}/state/get` or `{ type: "command", targetType: "sync" }`).
- The service subscribes to:
  - `${topicPrefix}/state` (full 4-channel state snapshots)
  - `${topicPrefix}/outlet/+/state` (per-channel state changes)
  - `${topicPrefix}/ack` (explicit command acknowledgments / rejections)
  - `${topicPrefix}/status` (Last Will and Testament `online` / `offline` availability)
- **Physical Button Synchronization**: When a user presses a physical toggle switch on the power strip, the firmware publishes an unsolicited state update (`origin: "physical_button"` or topic `${topicPrefix}/outlet/<1..4>/state`). `DeviceRepository` emits an unsolicited `HardwareStateUpdateEvent`, which [`useDeviceStore`](./store/useDeviceStore.ts) immediately applies to the corresponding channel and records as a `source: "hardware"` event in [`useActivityStore`](./store/useActivityStore.ts).

### 2.3 Strict Command Acknowledgment (Never Optimistic)
- Every outbound command carries a unique correlation `commandId` (e.g., `cmd_ch_...` or `cmd_master_...`).
- Toggling an outlet sets `commandStatus: 'pending'` while **preserving the previous `isOn` state**.
- The outlet state transitions to the target `isOn` value **only after** `DeviceRepository` receives a matching `command_ack` or confirmed hardware state update for that channel within `commandTimeoutMs` (default `5000 ms`).
- If the device replies with `command_nack`, disconnects mid-flight, or times out, `DeviceRepository` resolves with `{ ok: false, errorCode: 'HARDWARE_REJECTED' | 'OFFLINE' | 'TIMEOUT' }`, rolls back the pending spinner, preserves the last confirmed state, and surfaces an inline retry rail.

### 2.4 Connection Recovery & Safe Reconnection
- `DeviceConnectionService` sends periodic keep-alive frames (`MQTT PINGREQ` `0xC0 0x00` or bridge `ping`) every `20s`.
- If the socket drops unexpectedly and `autoReconnect` is enabled, `DeviceConnectionService` transitions to `'reconnecting'` and schedules exponential backoff retries (`1s -> 2s -> 4s -> 8s -> 16s -> max 30s`) while preventing overlapping sockets.
- If the broker rejects authentication (`CONNACK` return codes `0x04` or `0x05`), automatic reconnection is halted immediately (`AUTH_FAILED`) to prevent credential lockout loops.

### 2.5 Credential Storage
- Implemented in [`services/credentialStorage.ts`](./services/credentialStorage.ts).
- **Zero credentials in source code**: Non-secret endpoint defaults can be supplied via `EXPO_PUBLIC_IOT_*` environment variables, while sensitive runtime credentials (`username`, `passwordOrToken`, `clientId`) are held in volatile session memory by default, with explicit user opt-in for local device persistence and a one-tap **Purge Stored Credentials** action in Settings.

---

## 3. Required Firmware / Broker Topic & Payload Contract

To integrate an ESP32 smart power strip directly via `mqtt-wss`, configure the firmware and broker as follows:

1. **Broker**: Enable TLS WebSockets (`wss://`) on the MQTT broker (e.g., port `8884` path `/mqtt`).
2. **Outbound Command Topics (Mobile App -> ESP32)**:
   - Single Outlet: `${topicPrefix}/outlet/<1..4>/set`
     ```json
     {
       "commandId": "cmd_ch_m4x9_8a2f",
       "deviceId": "sp-strip-s4-01",
       "targetType": "outlet",
       "channelNumber": 1,
       "state": "ON",
       "isOn": true,
       "timestamp": "2026-11-20T00:00:00.000Z"
     }
     ```
   - Master Bus: `${topicPrefix}/master/set`
   - State Sync Query: `${topicPrefix}/state/get`
3. **Inbound Telemetry & ACK Topics (ESP32 -> Mobile App)**:
   - Command Acknowledgment (`${topicPrefix}/ack` or `${topicPrefix}/outlet/<1..4>/state`):
     ```json
     {
       "type": "command_ack",
       "commandId": "cmd_ch_m4x9_8a2f",
       "channelNumber": 1,
       "isOn": true,
       "origin": "remote_command",
       "timestamp": "2026-11-20T00:00:00.120Z"
     }
     ```
   - Physical Switch Press (`${topicPrefix}/outlet/<1..4>/state`):
     ```json
     {
       "type": "outlet_state_changed",
       "channelNumber": 2,
       "isOn": false,
       "origin": "physical_button",
       "timestamp": "2026-11-20T00:01:00.000Z"
     }
     ```
   - Full 4-Channel Snapshot (`${topicPrefix}/state`):
     ```json
     {
       "type": "full_state_snapshot",
       "commandId": "cmd_sync_...",
       "channelStates": { "1": true, "2": true, "3": false, "4": true },
       "firmwareVersion": "v1.4.2-esp32",
       "ipAddress": "192.168.1.42",
       "networkName": "Studio-5G",
       "signalStrength": "Excellent"
     }
     ```
   - Availability / LWT (`${topicPrefix}/status`): `"online"` or `"offline"` (or JSON `{ "status": "online" }`).
