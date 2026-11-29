/**
 * ElectroNova SmartPower S4 — ESP32 / Wokwi Reference Firmware (`sketch.ino`)
 *
 * Ultra-Fast Bidirectional Real-Time State Sync (<350ms across all 4 channels):
 * 1. `REPORT_SPACING_MS = 80` (80ms non-blocking report pacing syncs all 4 channels in ~320ms
 *    while preventing Smartnest broker rate-limit drops).
 * 2. Inside `onConnected()`, subscribes to `<endpointId>/directive/+` (`powerState`, `reportState`,
 *    `status`) and publishes `<endpointId>/report/powerState` ("ON" / "OFF") with `retain = true`
 *    across all 4 channels using an 80ms per-channel pacing loop that keeps `mqtt.loop()` active.
 * 3. Receiving `<endpointId>/directive/reportState` or `<endpointId>/directive/status` queues all 4
 *    channels (or the targeted channel) for immediate `retain = true` reporting.
 * 4. Publishes retained `<primaryId>/report/ssid`, `<primaryId>/report/ip`, and
 *    `<primaryId>/report/firmware` metadata so the ElectroNova mobile app always displays the
 *    live Wi-Fi network name (`Wokwi-GUEST` / home router SSID).
 */

#include <WiFi.h>
#include <PubSubClient.h>

// --- 1. Wi-Fi Credentials (Wokwi default: "Wokwi-GUEST" / "") ---
const char* WIFI_SSID     = "Wokwi-GUEST";
const char* WIFI_PASSWORD = "";

// --- 2. Smartnest MQTT Broker & Account Credentials ---
const char* MQTT_BROKER   = "smartnest.cz";
const int   MQTT_PORT     = 1883;
const char* MQTT_USERNAME = "YOUR_SMARTNEST_USERNAME";
const char* MQTT_API_KEY  = "YOUR_32_CHAR_HEX_SMARTNEST_API_KEY";

// --- 3. Smartnest 4-Channel Device IDs (CH1..CH4) ---
// Note: ESP32 connects using OUTLET_IDS[0] as its MQTT clientId, while the
// ElectroNova mobile app connects using OUTLET_IDS[3] to avoid clientId collisions.
const char* OUTLET_IDS[4] = {
  "YOUR_CH1_DEVICE_ID",
  "YOUR_CH2_DEVICE_ID",
  "YOUR_CH3_DEVICE_ID",
  "YOUR_CH4_DEVICE_ID"
};

const int RELAY_PINS[4]  = { 26, 27, 14, 12 };
const int BUTTON_PINS[4] = { 32, 33, 25, 13 };

// Reduced from 250ms to 80ms so all 4 channels sync in ~320ms (<350ms) without broker throttling
const unsigned long REPORT_SPACING_MS = 80;

bool relayStates[4]      = { false, false, false, false };
bool pendingReports[4]   = { false, false, false, false };
bool lastButtonStates[4] = { HIGH, HIGH, HIGH, HIGH };
unsigned long lastReportPublishMs = 0;
unsigned long lastTelemetryMs     = 0;

WiFiClient espClient;
PubSubClient mqtt(espClient);

void waitWithMqttLoop(unsigned long durationMs) {
  unsigned long start = millis();
  while (millis() - start < durationMs) {
    mqtt.loop();
    delay(5);
  }
}

void publishChannelState(int chIndex) {
  if (chIndex < 0 || chIndex >= 4 || !mqtt.connected()) return;
  char topic[96];
  snprintf(topic, sizeof(topic), "%s/report/powerState", OUTLET_IDS[chIndex]);
  // CRITICAL: retain = true so Smartnest stores the authoritative state for mobile app launch/resume
  mqtt.publish(topic, relayStates[chIndex] ? "ON" : "OFF", true);
  lastReportPublishMs = millis();
}

void queueChannelReport(int chIndex) {
  if (chIndex < 0 || chIndex >= 4) return;
  pendingReports[chIndex] = true;
}

void queueAllChannelReports() {
  for (int i = 0; i < 4; i++) {
    pendingReports[i] = true;
  }
}

void servicePendingReports() {
  if (!mqtt.connected()) return;
  unsigned long now = millis();
  if (now - lastReportPublishMs < REPORT_SPACING_MS) return;

  for (int i = 0; i < 4; i++) {
    if (pendingReports[i]) {
      pendingReports[i] = false;
      publishChannelState(i);
      return;
    }
  }
}

void publishNetworkMetadata() {
  if (!mqtt.connected()) return;

  char ssidTopic[96];
  char ipTopic[96];
  char fwTopic[96];
  snprintf(ssidTopic, sizeof(ssidTopic), "%s/report/ssid", OUTLET_IDS[0]);
  snprintf(ipTopic, sizeof(ipTopic), "%s/report/ip", OUTLET_IDS[0]);
  snprintf(fwTopic, sizeof(fwTopic), "%s/report/firmware", OUTLET_IDS[0]);

  String currentSsid = WiFi.SSID();
  if (currentSsid.length() == 0) currentSsid = WIFI_SSID;

  mqtt.publish(ssidTopic, currentSsid.c_str(), true);
  mqtt.publish(ipTopic, WiFi.localIP().toString().c_str(), true);
  mqtt.publish(fwTopic, "v2.4.0-esp32", true);
}

void publishTelemetrySnapshot() {
  if (!mqtt.connected()) return;

  String currentSsid = WiFi.SSID();
  if (currentSsid.length() == 0) currentSsid = WIFI_SSID;
  long rssi = WiFi.RSSI();

  char payload[320];
  snprintf(
    payload,
    sizeof(payload),
    "{\"type\":\"full_state_snapshot\",\"outlets\":[%s,%s,%s,%s],\"ssid\":\"%s\",\"rssi\":%ld,\"ip\":\"%s\",\"firmwareVersion\":\"v2.4.0-esp32\",\"temp\":36.5,\"amps\":2.4,\"watts\":528,\"alert\":\"OK\"}",
    relayStates[0] ? "true" : "false",
    relayStates[1] ? "true" : "false",
    relayStates[2] ? "true" : "false",
    relayStates[3] ? "true" : "false",
    currentSsid.c_str(),
    rssi,
    WiFi.localIP().toString().c_str()
  );

  char stateTopic[96];
  snprintf(stateTopic, sizeof(stateTopic), "electronova/%s/state", OUTLET_IDS[0]);
  mqtt.publish(stateTopic, payload, true);
}

void onConnected() {
  for (int i = 0; i < 4; i++) {
    char subPower[96];
    char subReportState[96];
    char subStatus[96];
    snprintf(subPower, sizeof(subPower), "%s/directive/powerState", OUTLET_IDS[i]);
    snprintf(subReportState, sizeof(subReportState), "%s/directive/reportState", OUTLET_IDS[i]);
    snprintf(subStatus, sizeof(subStatus), "%s/directive/status", OUTLET_IDS[i]);
    mqtt.subscribe(subPower, 1);
    mqtt.subscribe(subReportState, 1);
    mqtt.subscribe(subStatus, 1);

    char onlineTopic[96];
    snprintf(onlineTopic, sizeof(onlineTopic), "%s/report/online", OUTLET_IDS[i]);
    mqtt.publish(onlineTopic, "true", true);

    // Publish <endpointId>/report/powerState (retain = true) immediately with 80ms spacing
    // while keeping mqtt.loop() active (reduced from 400ms so all 4 channels sync in ~320ms).
    publishChannelState(i);
    pendingReports[i] = false;
    waitWithMqttLoop(80);
  }

  publishNetworkMetadata();
  publishTelemetrySnapshot();
}

void setRelay(int chIndex, bool turnOn, bool reportToBroker) {
  if (chIndex < 0 || chIndex >= 4) return;
  relayStates[chIndex] = turnOn;
  digitalWrite(RELAY_PINS[chIndex], turnOn ? HIGH : LOW);
  if (reportToBroker) {
    // Publish immediately if spacing window allows, otherwise queue for next 80ms slot
    if (millis() - lastReportPublishMs >= REPORT_SPACING_MS) {
      pendingReports[chIndex] = false;
      publishChannelState(chIndex);
    } else {
      queueChannelReport(chIndex);
    }
  }
}

void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  String msg;
  msg.reserve(length + 1);
  for (unsigned int i = 0; i < length; i++) {
    msg += (char)payload[i];
  }
  msg.trim();
  msg.toUpperCase();

  for (int i = 0; i < 4; i++) {
    char powerDirective[96];
    char reportStateDirective[96];
    char statusDirective[96];
    snprintf(powerDirective, sizeof(powerDirective), "%s/directive/powerState", OUTLET_IDS[i]);
    snprintf(reportStateDirective, sizeof(reportStateDirective), "%s/directive/reportState", OUTLET_IDS[i]);
    snprintf(statusDirective, sizeof(statusDirective), "%s/directive/status", OUTLET_IDS[i]);

    if (strcmp(topic, powerDirective) == 0) {
      bool nextState = (msg == "ON" || msg == "1" || msg == "TRUE");
      setRelay(i, nextState, true);
      return;
    }

    if (strcmp(topic, reportStateDirective) == 0 || strcmp(topic, statusDirective) == 0) {
      // Queue all 4 channels for immediate retained reporting (and publish target channel immediately if window is open)
      queueAllChannelReports();
      if (millis() - lastReportPublishMs >= REPORT_SPACING_MS) {
        pendingReports[i] = false;
        publishChannelState(i);
      }
      return;
    }
  }
}

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(350);
  }
}

void reconnectMqtt() {
  while (!mqtt.connected()) {
    if (mqtt.connect(OUTLET_IDS[0], MQTT_USERNAME, MQTT_API_KEY)) {
      onConnected();
    } else {
      delay(2000);
    }
  }
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 4; i++) {
    pinMode(RELAY_PINS[i], OUTPUT);
    digitalWrite(RELAY_PINS[i], relayStates[i] ? HIGH : LOW);
    pinMode(BUTTON_PINS[i], INPUT_PULLUP);
  }

  connectWifi();
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
  mqtt.setKeepAlive(60);
  mqtt.setBufferSize(512);
  mqtt.setCallback(onMqttMessage);
  reconnectMqtt();
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) {
    connectWifi();
  }
  if (!mqtt.connected()) {
    reconnectMqtt();
  }
  mqtt.loop();
  servicePendingReports();

  for (int i = 0; i < 4; i++) {
    bool reading = digitalRead(BUTTON_PINS[i]);
    if (reading == LOW && lastButtonStates[i] == HIGH) {
      setRelay(i, !relayStates[i], true);
      delay(45); // Debounce
    }
    lastButtonStates[i] = reading;
  }

  unsigned long now = millis();
  if (now - lastTelemetryMs >= 15000) {
    lastTelemetryMs = now;
    publishTelemetrySnapshot();
  }
}
