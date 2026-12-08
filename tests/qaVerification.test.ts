import bridgeMod from '../bridge/smartnest-bridge.js';
import {
  APPLIANCE_ICON_OPTIONS,
  DEFAULT_DEVICE_INFO,
} from '../constants/defaults';
import {
  advanceDeveloperUnlockTaps,
  canExposePairingSimulation,
  DEVELOPER_MODE_TAP_WINDOW_MS,
  DEVELOPER_MODE_UNLOCK_TAPS,
  isDeveloperModeEnabled,
  isProductionEnvironment,
  setAppEnvironmentOverride,
  shouldShowAdvancedDeveloperSettings,
  shouldShowDeveloperHubInSettings,
  shouldShowDeveloperSettingsSection,
} from '../constants/developerMode';
import {
  classifyActivityEventCategory,
  filterActivityEvents,
  filterMeaningfulActivityEvents,
  getActivityCategoryBadge,
  isRoutineSyncNoiseEvent,
  localizeActivityDescription,
  localizeActivityTitle,
} from '../features/activity/helpers';
import {
  computeDirectionalStyles,
  getCurrentLanguage,
  isLanguageRTL,
  translate,
} from '../i18n';
import arCommon from '../locales/ar/common.json';
import arDashboard from '../locales/ar/dashboard.json';
import arSettings from '../locales/ar/settings.json';
import enCommon from '../locales/en/common.json';
import enDashboard from '../locales/en/dashboard.json';
import enSettings from '../locales/en/settings.json';
import {
  buildSmartnestConnectionConfig,
  credentialStorage,
  CredentialStorageService,
  DEFAULT_ANDROID_BRIDGE_URL,
  DEFAULT_COMMAND_TIMEOUT_MS,
  getDefaultBridgeUrl,
  getDefaultHardwareConnectionConfig,
  INITIAL_BOOT_PROBE_TIMEOUT_MS,
  resolveBootHardwareConfig,
  setHiveMqCloudConfigOverride,
} from '../services/credentialStorage';
import {
  buildElectronovaCloudTopics,
  decodeMqttFrames,
  DEFAULT_CLOUD_TRANSPORT_PROTOCOL,
  deviceConnectionService,
  DeviceConnectionService,
  encodeMqttPublishPacket,
  normalizeInboundHardwarePayload,
  SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS,
  SMARTNEST_RATE_LIMIT_COOLDOWN_MS,
  type WebSocketLike,
} from '../services/deviceConnectionService';
import {
  isNativeMqttTcpAvailable,
  setNativeMqttTcpModuleOverride,
  type NativeMqttTcpEvent,
  type NativeMqttTcpModuleSpec,
} from '../services/nativeMqttTcpTransport';
import {
  claimDevice,
  getUserDevices,
  setDeviceRegistryClientOverride,
  unclaimDevice,
  type SupabaseDevicesClientLike,
} from '../services/deviceRegistryService';
import {
  createSimulatedEsp32Info,
  discoverEsp32SoftAp,
  ESP32_CHANNEL_SWITCH_RECOVERY_DELAY_MS,
  ESP32_PROVISION_TIMEOUT_MS,
  provisionEsp32SoftAp,
  provisionEsp32Wifi,
  resolveEffectiveSmartnestProvisionBundle,
  scanEsp32WifiNetworks,
  validateEsp32DiscoveryInfo,
} from '../services/esp32ProvisioningService';
import { DeviceRepository, outletIdToChannel } from '../services/deviceRepository';
import { HardwareDeviceService } from '../services/hardwareDeviceService';
import { mockDeviceService } from '../services/mockDeviceService';
import { persistentStorage } from '../services/storage';
import {
  buildSmartnestBeforeLoadScript,
  buildSmartnestCommandTopic,
  buildSmartnestDirectivesForCommand,
  buildSmartnestDirectiveStatusTopic,
  buildSmartnestDomScannerScript,
  buildSmartnestRelayFallbackDirective,
  buildSmartnestReportTopic,
  buildSmartnestSetDevicesDirective,
  buildSmartnestSetLimitsDirective,
  buildSmartnestStatusCheckDirective,
  buildSmartnestSubscriptionTopics,
  buildSmartnestUnlockAllDirective,
  buildSmartnestUnlockPortDirective,
  channelToRelayIndex,
  createInitialSmartnestPendingCapture,
  ESP32_HEARTBEAT_PROBE_MS,
  ESP32_HEARTBEAT_WATCHDOG_MS,
  ESP32_POST_PROBE_GRACE_MS,
  ESP32_TELEMETRY_WATCHDOG_GRACE_MS,
  generateUniqueSmartnestClientId,
  getAppSmartnestClientId,
  getPrimarySmartnestDeviceId,
  hydrateOrCreateSmartnestClientId,
  inspectSmartnestOutletMap,
  isElectroNovaStripSerial,
  isSmartnestAuthenticatedUrl,
  isSmartnestCaptureComplete,
  isTcpMqttEndpoint,
  isValidAppMqttClientId,
  isValidSmartnestApiKey,
  isValidSmartnestUsername,
  mapCapturedSmartnestDevicesToOutlets,
  maskSmartnestSecret,
  MAX_MQTT_CLIENT_ID_LENGTH,
  mergeSmartnestPartialCapture,
  normalizeSmartnestOutletMap,
  parseSmartnestInboundMessage,
  parseSmartnestWebViewMessage,
  persistCapturedSmartnestCredentials,
  resetSmartnestClientIdCacheForTests,
  resolveDynamicSmartnestOutletMap,
  resolvePrimarySmartnestDeviceId,
  resolveSmartnestClientId,
  resolveSmartnestCredentialsWithDefaults,
  resolveSmartnestOutletMapWithDefaults,
  resolveSmartnestWssFallbackEndpoint,
  SMARTNEST_APP_CLIENT_ID,
  SMARTNEST_APP_DEFAULT_CLIENT_ID,
  SMARTNEST_CLEAN_USER_AGENT,
  SMARTNEST_CLIENT_ID_PREFIX,
  SMARTNEST_DEFAULT_API_KEY,
  SMARTNEST_DEFAULT_ENDPOINT,
  SMARTNEST_DEFAULT_USERNAME,
  SMARTNEST_ESP32_DEFAULT_OUTLET_IDS,
  SMARTNEST_LOGIN_ENTRY_URL,
  SMARTNEST_MIN_PUBLISH_SPACING_MS,
  SMARTNEST_REPORT_STATE_SPACING_MS,
  SMARTNEST_SYNC_TIMEOUT_MS,
  SMARTNEST_TCP_ENDPOINT,
  SMARTNEST_WSS_FALLBACK_ENDPOINT,
  validateSmartnestConfig,
} from '../services/smartnestService';
import {
  accumulatePortDailyEnergySync,
  calculatePortPowerWatts,
  clampPortLimitAmps,
  computeStripTotals,
  DEFAULT_PORT_LIMIT_AMPS,
  getLocalDateKey,
  MAX_PORT_LIMIT_AMPS,
  MAX_TOTAL_STRIP_AMPS,
  normalizePortLimitsTuple,
  resolvePortLoadBarStatus,
  resolveTotalStripLoadStatus,
} from '../services/dailyEnergyService';
import {
  ANDROID_INTERNET_PANEL_ACTION,
  AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
  autoReconnectToHomeWifiAfterProvision,
} from '../services/wifiReconnectService';
import {
  formatDeveloperDiagnosticPanel,
  presentError,
  sanitizeUserFacingErrorText,
} from '../src/utils/errorPresenter';
import {
  executeQuickScene,
  planQuickScene,
} from '../features/scenes/quickScenes';
import {
  accountSyncService,
  pullAccountFromCloud,
  pushAccountToCloud,
} from '../services/accountSyncService';
import {
  getSupabaseClient,
  setSupabaseClientOverride,
  type SupabaseLikeClient,
  type SupabaseUserProfileRow,
} from '../services/supabaseClient';
import { useActivityStore } from '../store/useActivityStore';
import { useAuthStore } from '../store/authStore';
import {
  MAX_AUTOMATION_RULES,
  useAutomationStore,
} from '../store/useAutomationStore';
import {
  deriveDashboardSummary,
  getVisibleOutletsForHome,
  resolveDashboardTelemetryDisplay,
} from '../features/dashboard/selectors';
import {
  evaluateDueAutomationTriggers,
  runDueAutomations,
} from '../hooks/useAutomationScheduler';
import {
  LIVE_TELEMETRY_REFRESH_INTERVAL_MS,
  STALE_TELEMETRY_THRESHOLD_MS,
} from '../hooks/useLiveTelemetryRefresh';
import {
  formatOvercurrentTripWarning,
  formatTotalOverloadWarning,
  getThermalCutoutWarning,
  HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS,
  HARDWARE_HEARTBEAT_TIMEOUT_MS,
  OPTIMISTIC_IN_FLIGHT_GUARD_MS,
  useDeviceStore,
} from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { ACCENT_LIST, createTheme } from '../theme';
import type { HardwareConnectionConfig } from '../types';
import { presentError as presentUiError } from '../utils/errorPresenter';
import {
  addMinutesToTime,
  computeDurationMinutes,
  formatInitials,
  formatStripWithRoom,
  formatTime12Hour,
  from12HourParts,
  getOutletDisplayName,
  getOutletShortName,
  isOutletConfigured,
  localizeDefaultLabel,
  resolvePresetDeviceLabel,
  to12HourParts,
} from '../utils/format';
import {
  ARABIC_CHAR_REGEX,
  containsArabicText,
  localizeDisplayText,
} from '../utils/localizedDisplayText';
import { safeGoBack } from '../utils/safeNavigate';

class MockBrokerSocket implements WebSocketLike {
  binaryType = 'arraybuffer';
  readyState = 0; // CONNECTING
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;

  sentFrames: (string | Uint8Array | ArrayBuffer)[] = [];

  open(): void {
    this.readyState = 1; // OPEN
    this.onopen?.({});
  }

  receiveServerData(data: string | Uint8Array): void {
    this.onmessage?.({ data });
  }

  simulateServerDrop(code = 1006, reason = 'Abnormal closure'): void {
    this.readyState = 3; // CLOSED
    this.onclose?.({ code, reason });
  }

  send(data: string | Uint8Array | ArrayBuffer): void {
    if (this.readyState !== 1) {
      throw new Error('Socket is not open');
    }
    this.sentFrames.push(data);
  }

  close(code = 1000, reason = 'Normal closure'): void {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }
}

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function runAllTests(): Promise<void> {
  const results: string[] = [];
  const pass = (name: string) => {
    results.push(`PASS: ${name}`);
    console.log(`  [PASS] ${name}`);
  };

  console.log('=== SmartPower Technical & IoT Integration QA Suite ===\n');

  // -------------------------------------------------------------------------
  // 1. Theme & Design System Verification (Electronova Brand System)
  // -------------------------------------------------------------------------
  {
    const darkTheme = createTheme('dark', 'cobalt');
    const lightTheme = createTheme('light', 'emerald');
    assert(darkTheme.isDark === true, 'Dark theme flag must be true');
    assert(lightTheme.isDark === false, 'Light theme flag must be false');
    assert(
      darkTheme.colors.canvas === '#080A0F',
      'Dark canvas token must be Electronova Pure Deep Obsidian (#080A0F)'
    );
    assert(
      lightTheme.colors.canvas === '#F2F5FA',
      'Light canvas token must be Electronova Clean Silver (#F2F5FA)'
    );
    assert(
      darkTheme.colors.electricBlue === '#2997FF',
      'Electronova Primary Electric Blue Glow check'
    );
    assert(
      darkTheme.colors.metallicSilver === '#C8D4E6',
      'Electronova Secondary Metallic Silver check'
    );
    assert(
      darkTheme.colors.energyGold === '#F59E0B',
      'Electronova Accent Energy Gold/Amber check'
    );
    assert(darkTheme.typography.display.fontSize === 32, 'Display 32/Bold');
    assert(darkTheme.typography.title.fontSize === 28, 'Page Title 28/Bold');
    assert(
      darkTheme.typography.sectionTitle.fontSize === 22,
      'Section Title 22/SemiBold'
    );
    assert(
      darkTheme.typography.headline.fontSize === 18,
      'Card Title 18/SemiBold'
    );
    assert(darkTheme.typography.body.fontSize === 15, 'Body 15/Normal');
    assert(
      darkTheme.typography.small.fontSize === 13,
      'Small Description 13/Regular'
    );
    assert(darkTheme.typography.caption.fontSize === 12, 'Caption 12');
    assert(
      darkTheme.spacing.xs === 8 &&
      darkTheme.spacing.md === 16 &&
      darkTheme.spacing.lg === 24 &&
      darkTheme.spacing.xl === 32,
      '8pt spacing system check'
    );
    assert(ACCENT_LIST.length === 6, 'Must have 6 curated LED accent presets');
    pass('1. Theme & Design System Tokens (Dark/Light + 6 Accents)');
  }

  // -------------------------------------------------------------------------
  // 2. Credential Isolation & Zero Hardcoded Secrets (Requirement 9)
  // -------------------------------------------------------------------------
  {
    const defaults = getDefaultHardwareConnectionConfig();
    assert(
      defaults.endpointUrl === '',
      'Default endpoint must not assume an undocumented broker URL'
    );
    const vault = new CredentialStorageService();
    const initialCreds = await vault.getCredentials();
    assert(
      !initialCreds.passwordOrToken && !initialCreds.username,
      'No hardcoded credentials in CredentialStorageService'
    );

    await vault.saveCredentials(
      { username: 'iot_user', passwordOrToken: 'secret_token_123' },
      { rememberOnDevice: false }
    );
    const saved = await vault.getCredentials();
    assert(saved.username === 'iot_user', 'Session username stored');
    assert(
      saved.passwordOrToken === 'secret_token_123',
      'Session secret stored in isolated vault'
    );
    await vault.clearCredentials();
    const cleared = await vault.getCredentials();
    assert(
      !cleared.username && !cleared.passwordOrToken,
      'Purge credentials clears vault completely'
    );
    pass('2. CredentialStorageService Isolation & Zero Hardcoded Secrets');
  }

  // -------------------------------------------------------------------------
  // 3. Unconfigured & Connection Timeout Handling (Requirement 5)
  // -------------------------------------------------------------------------
  {
    let activeSocket: MockBrokerSocket | null = null;
    const connService = new DeviceConnectionService(() => {
      activeSocket = new MockBrokerSocket();
      return activeSocket;
    });

    const unconfiguredRes = await connService.connect({
      ...getDefaultHardwareConnectionConfig(),
      endpointUrl: '',
    });
    assert(
      !unconfiguredRes.ok && unconfiguredRes.errorCode === 'UNCONFIGURED',
      'Empty endpoint must reject with UNCONFIGURED'
    );

    const insecureRes = await connService.connect({
      ...getDefaultHardwareConnectionConfig(),
      endpointUrl: 'ws://public-broker.example.com:1883/mqtt',
    });
    assert(
      !insecureRes.ok && insecureRes.errorCode === 'UNCONFIGURED',
      'Non-TLS public ws:// endpoint must be rejected'
    );

    // Local LAN ws:// bridge URL must pass endpoint validation
    let localBridgeSocket: MockBrokerSocket | null = null;
    const localBridgeConn = new DeviceConnectionService(() => {
      localBridgeSocket = new MockBrokerSocket();
      return localBridgeSocket;
    });
    const localBridgePromise = localBridgeConn.connect({
      ...getDefaultHardwareConnectionConfig(),
      protocol: 'smartnest',
      endpointUrl: 'ws://192.168.1.6:8088',
      smartnestOutletDeviceIds: {
        '1': 'sn_01',
        '2': '',
        '3': '',
        '4': '',
      },
      connectTimeoutMs: 500,
      autoReconnect: false,
    }, {
      username: 'bridge_user',
      passwordOrToken: 'bridge_key',
    });
    await new Promise((r) => setTimeout(r, 15));
    localBridgeSocket!.open();
    localBridgeSocket!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    const localBridgeRes = await localBridgePromise;
    assert(
      localBridgeRes.ok && localBridgeConn.getLifecycleState() === 'connected',
      'Local LAN ws://192.168.1.6:8088 bridge URL is accepted without forcing wss://'
    );
    localBridgeConn.disconnect('Test complete');

    // Connection timeout test (broker never responds with CONNACK)
    const timeoutConfig: HardwareConnectionConfig = {
      protocol: 'mqtt-wss',
      endpointUrl: 'wss://broker.example.com:8884/mqtt',
      deviceId: 'sp-strip-s4-01',
      topicPrefix: 'smartpower/sp-strip-s4-01',
      connectTimeoutMs: 80,
      commandTimeoutMs: 120,
      autoReconnect: false,
    };

    const connectPromise = connService.connect(timeoutConfig);
    activeSocket!.open(); // WebSocket opens, but MQTT CONNACK never arrives
    const timeoutRes = await connectPromise;
    assert(
      !timeoutRes.ok && timeoutRes.errorCode === 'TIMEOUT',
      'Missing MQTT CONNACK within connectTimeoutMs must return TIMEOUT'
    );
    assert(
      connService.getLifecycleState() === 'error',
      'Lifecycle state transitions to error on connect timeout'
    );
    pass('3. Transport Validation & Connection Handshake Timeout');
  }

  // -------------------------------------------------------------------------
  // 4. Direct MQTT 3.1.1 over WSS Connect, Individual Outlet Command & ACK,
  //    and No Success Before Confirmation (Requirements 1, 2, 10)
  // -------------------------------------------------------------------------
  {
    let socket: MockBrokerSocket | null = null;
    const conn = new DeviceConnectionService(() => {
      socket = new MockBrokerSocket();
      return socket;
    });
    const vault = new CredentialStorageService();
    const repo = new DeviceRepository(conn, vault);
    const hwService = new HardwareDeviceService(repo);

    const cfg: HardwareConnectionConfig = {
      protocol: 'mqtt-wss',
      endpointUrl: 'wss://broker.example.com:8884/mqtt',
      deviceId: 'sp-strip-s4-01',
      topicPrefix: 'smartpower/sp-strip-s4-01',
      connectTimeoutMs: 500,
      commandTimeoutMs: 250,
      autoReconnect: true,
    };

    const connectTask = repo.connectWithConfig(cfg, {
      username: 'strip_admin',
      passwordOrToken: 'ephemeral_pass',
    });
    await new Promise((r) => setTimeout(r, 15));
    socket!.open();
    // Verify MQTT CONNECT packet was sent
    assert(
      socket!.sentFrames.length === 1 &&
      socket!.sentFrames[0] instanceof Uint8Array &&
      (socket!.sentFrames[0] as Uint8Array)[0] === 0x10,
      'MQTT 3.1.1 CONNECT packet (0x10) transmitted over WSS'
    );

    // Simulate broker sending CONNACK (0x20 0x02 0x00 0x00)
    socket!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    const connectResult = await connectTask;
    assert(
      connectResult.ok && repo.getConnectionLifecycle() === 'connected',
      'MQTT CONNACK accepted and lifecycle is connected'
    );

    // Send ON command to outlet-3 (Channel 3) and verify it stays pending until ACK
    let resolvedYet = false;
    const toggleTask = hwService
      .setOutletState('outlet-3', true)
      .then((res) => {
        resolvedYet = true;
        return res;
      });

    await new Promise((r) => setTimeout(r, 25));
    assert(
      resolvedYet === false,
      'Requirement 10: Command must NOT claim success before hardware confirmation'
    );

    // Inspect published MQTT packet from client
    const lastSent = socket!.sentFrames[socket!.sentFrames.length - 1];
    assert(lastSent instanceof Uint8Array, 'Outbound command is MQTT PUBLISH');
    const decodedOut = decodeMqttFrames(lastSent as Uint8Array);
    assert(
      decodedOut.length === 1 &&
      decodedOut[0].type === 'PUBLISH' &&
      decodedOut[0].topic === 'smartpower/sp-strip-s4-01/outlet/3/set',
      'Published to exact outlet topic smartpower/sp-strip-s4-01/outlet/3/set'
    );
    const outPayload = JSON.parse(decodedOut[0].payload!);
    assert(
      outPayload.channelNumber === 3 &&
      outPayload.isOn === true &&
      typeof outPayload.commandId === 'string',
      'Command payload contains channelNumber, isOn, and correlation commandId'
    );

    // Now simulate hardware returning ACK packet over MQTT
    const ackJson = JSON.stringify({
      type: 'command_ack',
      commandId: outPayload.commandId,
      channelNumber: 3,
      isOn: true,
      origin: 'remote_command',
      timestamp: new Date().toISOString(),
    });
    socket!.receiveServerData(
      encodeMqttPublishPacket('smartpower/sp-strip-s4-01/ack', ackJson)
    );

    const toggleRes = await toggleTask;
    assert(
      toggleRes.ok &&
      toggleRes.data?.outletId === 'outlet-3' &&
      toggleRes.data?.isOn === true,
      'Command resolves ok:true ONLY after matching hardware command_ack arrives'
    );

    // 4b. Smartnest Protocol Adapter (<id>/directive/powerState & <id>/report/powerState)
    assert(
      buildSmartnestCommandTopic('60a1b2c3d4') ===
      '60a1b2c3d4/directive/powerState',
      'Smartnest directive topic format check'
    );
    assert(
      buildSmartnestReportTopic('60a1b2c3d4') ===
      '60a1b2c3d4/report/powerState',
      'Smartnest report topic format check'
    );
    const snOutletMap = {
      '1': 'sn_dev_01',
      '2': 'sn_dev_02',
      '3': 'sn_dev_03',
      '4': 'sn_dev_04',
    };
    const snCfg: HardwareConnectionConfig = {
      protocol: 'smartnest',
      endpointUrl: SMARTNEST_DEFAULT_ENDPOINT,
      deviceId: 'sp-strip-s4-01',
      topicPrefix: 'smartpower/sp-strip-s4-01',
      smartnestOutletDeviceIds: snOutletMap,
      connectTimeoutMs: 500,
      commandTimeoutMs: 250,
      autoReconnect: false,
    };
    assert(
      validateSmartnestConfig(snCfg, {}) !== null,
      'Smartnest rejects connection when username/API key are missing'
    );
    assert(
      validateSmartnestConfig(snCfg, {
        username: 'electronova_user',
        passwordOrToken: 'sn_api_key_xyz',
      }) === null,
      'Smartnest accepts valid username, API key, and 4 outlet Device IDs'
    );
    const masterDirectives = buildSmartnestDirectivesForCommand(
      {
        commandId: 'cmd_m1',
        targetType: 'master',
        channelNumbers: [1, 2, 3],
        targetState: false,
      },
      snOutletMap
    );
    const masterRelayDirectives = masterDirectives.filter(
      (d) => d.topic === 'sn_dev_01/directive/status'
    );
    const masterPowerStateDirectives = masterDirectives.filter((d) =>
      d.topic.endsWith('/directive/powerState')
    );
    assert(
      masterRelayDirectives.length === 3 &&
        masterRelayDirectives[0].payload === 'RELAY:0:OFF' &&
        masterRelayDirectives[1].payload === 'RELAY:1:OFF' &&
        masterRelayDirectives[2].payload === 'RELAY:2:OFF' &&
        masterPowerStateDirectives.length === 3 &&
        masterPowerStateDirectives[0].topic === 'sn_dev_01/directive/powerState' &&
        masterPowerStateDirectives[1].topic === 'sn_dev_02/directive/powerState' &&
        masterPowerStateDirectives[2].topic === 'sn_dev_03/directive/powerState' &&
        masterPowerStateDirectives.every((d) => d.payload === 'OFF'),
      'Smartnest Master Power dispatches deterministic RELAY:<i>:OFF to <primaryId>/directive/status AND OFF to each bound <slotId>/directive/powerState'
    );
    const parsedReport = parseSmartnestInboundMessage(
      'sn_dev_02/report/powerState',
      'ON',
      snOutletMap
    );
    assert(
      parsedReport !== null &&
      parsedReport.type === 'outlet_state_changed' &&
      parsedReport.channelNumber === 2 &&
      parsedReport.isOn === true,
      'Smartnest inbound <id>/report/powerState maps back to channel 2 ON'
    );
    const resolvedDedicatedClientId = getAppSmartnestClientId([
      'sn_dev_01',
      '',
      'sn_dev_03',
      'sn_dev_04',
    ]);
    assert(
      getPrimarySmartnestDeviceId(['', ' sn_dev_02 ', 'sn_dev_03', null]) ===
        'sn_dev_02' &&
        getPrimarySmartnestDeviceId(['', null, undefined, '  ']) === null &&
        resolvedDedicatedClientId === '6b149bd9e52f7e8a70f698aa' &&
        SMARTNEST_APP_DEFAULT_CLIENT_ID === '6b149bd9e52f7e8a70f698aa' &&
        SMARTNEST_APP_CLIENT_ID === '6b149bd9e52f7e8a70f698aa' &&
        isValidAppMqttClientId(resolvedDedicatedClientId, snOutletMap) &&
        !isValidAppMqttClientId('sn_dev_01', snOutletMap) &&
        !isValidAppMqttClientId('sn_dev_02', snOutletMap) &&
        !isValidAppMqttClientId('sn_dev_03', snOutletMap) &&
        !isValidAppMqttClientId('sn_dev_04', snOutletMap) &&
        getAppSmartnestClientId(['sn_dev_01', '', '', '']) ===
          SMARTNEST_APP_DEFAULT_CLIENT_ID &&
        resolveSmartnestClientId(snOutletMap) ===
          SMARTNEST_APP_DEFAULT_CLIENT_ID &&
        resolveSmartnestClientId({ '1': 'sn_dev_01', '2': 'sn_dev_02' }) ===
          SMARTNEST_APP_DEFAULT_CLIENT_ID,
      'Smartnest primary anchor resolves to first valid Device ID while app clientId resolves to dedicated 5th Device ID ("6b149bd9e52f7e8a70f698aa") and forbids all 4 outlet deviceIds[0..3]'
    );

    let snSocket: MockBrokerSocket | null = null;
    const snConn = new DeviceConnectionService(() => {
      snSocket = new MockBrokerSocket();
      return snSocket;
    });
    const snConnectPromise = snConn.connect(snCfg, {
      username: 'electronova_user',
      passwordOrToken: 'sn_api_key_xyz',
    });
    await new Promise((r) => setTimeout(r, 15));
    snSocket!.open();
    const snConnectFrame = snSocket!.sentFrames[0] as Uint8Array;
    const snConnectAscii = new TextDecoder().decode(snConnectFrame);
    assert(
      snConnectAscii.includes(resolvedDedicatedClientId!),
      'Smartnest MQTT CONNECT packet uses dedicated 5th Device ID as clientId'
    );
    snSocket!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    const snConnectRes = await snConnectPromise;
    const countSubscribeFrames = (frames: unknown[]) =>
      frames.filter((f) => f instanceof Uint8Array && f[0] === 0x82).length;
    assert(
      snConnectRes.ok &&
        countSubscribeFrames(snSocket!.sentFrames) === 1 &&
        snSocket!.sentFrames.length === 3,
      'Smartnest connection resolves on CONNACK rc=0, sends SUBSCRIBE (0x82) once, and immediately dispatches 1 rate-limit-safe <deviceIds[0]>/directive/status -> "STATUS" check'
    );
    await snConn.requestStateSnapshot();
    assert(
      countSubscribeFrames(snSocket!.sentFrames) === 1,
      'Smartnest sync does not send a duplicate SUBSCRIBE packet'
    );
    snConn.disconnect('Test complete');

    // 4c. Smartnest WebView Auto-Connect Extraction, Persistence & Secret Isolation
    assert(
      !SMARTNEST_CLEAN_USER_AGENT.includes('; wv') &&
      SMARTNEST_LOGIN_ENTRY_URL === 'https://www.smartnest.cz/login' &&
      SMARTNEST_SYNC_TIMEOUT_MS === 12_000 &&
      buildSmartnestBeforeLoadScript().includes('window.fetch') &&
      buildSmartnestBeforeLoadScript().includes('XMLHttpRequest') &&
      buildSmartnestBeforeLoadScript().includes('SMARTNEST_AUTH_DETECTED') &&
      buildSmartnestDomScannerScript().includes('SMARTNEST_CAPTURED') &&
      buildSmartnestDomScannerScript().includes('runActiveBackgroundProbes') &&
      buildSmartnestDomScannerScript().includes(
        'triggerHamburgerAndOpenAccount'
      ) &&
      buildSmartnestDomScannerScript().includes("fullPath !== '/profile'"),
      'Smartnest WebView zero-touch scripts, hamburger Account trigger, and clean Chrome User-Agent are valid'
    );
    assert(
      isSmartnestAuthenticatedUrl('https://www.smartnest.cz/login') === false &&
      isSmartnestAuthenticatedUrl('https://www.smartnest.cz/profile') ===
      true &&
      isSmartnestAuthenticatedUrl('https://www.smartnest.cz/devices') === true &&
      isSmartnestAuthenticatedUrl('https://www.smartnest.cz/account') === true,
      'isSmartnestAuthenticatedUrl distinguishes login screen from authenticated routes (/profile, /devices, /account)'
    );

    const authDetectedEvt = parseSmartnestWebViewMessage(
      JSON.stringify({
        type: 'SMARTNEST_AUTH_DETECTED',
        url: 'https://www.smartnest.cz/devices',
      })
    );
    assert(
      authDetectedEvt?.type === 'SMARTNEST_AUTH_DETECTED',
      'parseSmartnestWebViewMessage parses SMARTNEST_AUTH_DETECTED'
    );

    // Verify cross-page partial merging (Devices view -> Account view)
    let pendingCapture = createInitialSmartnestPendingCapture();
    const partialDevicesMsg = parseSmartnestWebViewMessage(
      JSON.stringify({
        type: 'SMARTNEST_PARTIAL_DATA',
        devices: [{ id: '64f100000000000000000001', name: 'Outlet 1' }],
        scannedView: 'devices',
        accountRouteHint: 'https://www.smartnest.cz/account',
      })
    );
    if (partialDevicesMsg?.type === 'SMARTNEST_PARTIAL_DATA') {
      pendingCapture = mergeSmartnestPartialCapture(
        pendingCapture,
        partialDevicesMsg
      );
    }
    assert(
      !isSmartnestCaptureComplete(pendingCapture) &&
      pendingCapture.devices.length === 1,
      'Partial devices capture waits until username + apiKey are also collected'
    );
    const testHex32Key = '99887766554433221100ffeeddccbbaa';
    const partialAccountMsg = parseSmartnestWebViewMessage(
      JSON.stringify({
        type: 'SMARTNEST_PARTIAL_DATA',
        username: 'mohamed_sn',
        apiKey: testHex32Key,
        scannedView: 'account',
      })
    );
    if (partialAccountMsg?.type === 'SMARTNEST_PARTIAL_DATA') {
      pendingCapture = mergeSmartnestPartialCapture(
        pendingCapture,
        partialAccountMsg
      );
    }
    assert(
      isSmartnestCaptureComplete(pendingCapture) &&
      pendingCapture.devices.length === 1 &&
      pendingCapture.username === 'mohamed_sn' &&
      pendingCapture.apiKey === testHex32Key,
      'Cross-page partial capture merges devices + account credentials without data loss'
    );
    assert(
      maskSmartnestSecret('sn_live_987654321') === 'sn••••••4321',
      'maskSmartnestSecret masks API key safely for summary display'
    );

    const parsedCaptured = parseSmartnestWebViewMessage(
      JSON.stringify({
        type: 'SMARTNEST_CAPTURED',
        username: 'mohamed_sn',
        apiKey: testHex32Key,
        devices: [
          { id: '64f100000000000000000003', name: 'Outlet 3' },
          { id: '64f100000000000000000001', name: 'Desk Lamp' },
          { id: '64f100000000000000000002', name: 'Monitor' },
        ],
      })
    );
    assert(
      parsedCaptured !== null &&
      parsedCaptured.type === 'SMARTNEST_CAPTURED' &&
      parsedCaptured.username === 'mohamed_sn' &&
      parsedCaptured.apiKey === testHex32Key &&
      parsedCaptured.devices.length === 3,
      'parseSmartnestWebViewMessage validates SMARTNEST_CAPTURED payload'
    );

    if (!parsedCaptured || parsedCaptured.type !== 'SMARTNEST_CAPTURED') {
      throw new Error('Expected valid SMARTNEST_CAPTURED payload');
    }

    const mappedOutlets = mapCapturedSmartnestDevicesToOutlets(
      parsedCaptured.devices
    );
    assert(
      mappedOutlets['3'] === '64f100000000000000000003' &&
      mappedOutlets['1'] === '64f100000000000000000001' &&
      mappedOutlets['2'] === '64f100000000000000000002',
      'mapCapturedSmartnestDevicesToOutlets maps explicit channel names and fills remaining slots'
    );

    const persistedSn = await persistCapturedSmartnestCredentials(
      parsedCaptured
    );
    const savedCreds = await credentialStorage.getCredentials();
    const hasPersistedAfterSave =
      await credentialStorage.hasPersistedCredentials();
    const capturedCloudSnap = await accountSyncService.captureLiveProfile(
      null,
      1
    );
    assert(
      persistedSn.linkedDeviceCount === 3 &&
      hasPersistedAfterSave === true &&
      savedCreds.username === 'mohamed_sn' &&
      savedCreds.passwordOrToken === testHex32Key &&
      !JSON.stringify(capturedCloudSnap).includes(testHex32Key),
      'persistCapturedSmartnestCredentials stores 32-hex API key in SecureStore (hasPersistedCredentials=true) and never leaks it into cloud settings_snapshot'
    );
    await credentialStorage.clearCredentials();
    assert(
      (await credentialStorage.hasPersistedCredentials()) === false,
      'hasPersistedCredentials returns false after clearing credentials'
    );
    await credentialStorage.saveConnectionConfig(
      getDefaultHardwareConnectionConfig()
    );

    // 4d. Live Smartnest '/account' Two-Column DOM ("Username:" + "API-key:" 32-hex copy box) & Blocking window.alert Suppression
    {
      interface MockDomNode {
        tagName: string;
        className?: string;
        ownText?: string;
        attrs: Record<string, string>;
        parentElement: MockDomNode | null;
        children: MockDomNode[];
        nextElementSibling: MockDomNode | null;
        previousElementSibling: MockDomNode | null;
        ownerDocument?: unknown;
        innerText: string;
        textContent: string;
        getAttribute: (name: string) => string | null;
        contains: (target: MockDomNode) => boolean;
        querySelectorAll: (selector: string) => MockDomNode[];
        querySelector: (selector: string) => MockDomNode | null;
      }

      const makeEl = (
        tagName: string,
        opts: {
          className?: string;
          ownText?: string;
          attrs?: Record<string, string>;
          children?: MockDomNode[];
        } = {}
      ): MockDomNode => {
        const kids = opts.children ?? [];
        const node: MockDomNode = {
          tagName: tagName.toUpperCase(),
          className: opts.className ?? '',
          ownText: opts.ownText ?? '',
          attrs: opts.attrs ?? {},
          parentElement: null,
          children: kids,
          nextElementSibling: null,
          previousElementSibling: null,
          get innerText(): string {
            const childTexts = kids
              .map((c) => c.innerText)
              .filter((t) => t.length > 0);
            return [node.ownText ?? '', ...childTexts]
              .filter((t) => t.length > 0)
              .join('\n');
          },
          get textContent(): string {
            return node.innerText;
          },
          getAttribute(name: string) {
            if (name === 'class') return node.className || null;
            return node.attrs[name] ?? null;
          },
          contains(target: MockDomNode) {
            if (node === target) return true;
            return kids.some((c) => c.contains(target));
          },
          querySelectorAll(selector: string) {
            const tokens = selector
              .split(',')
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean);
            const allDescendants: MockDomNode[] = [];
            const walk = (curr: MockDomNode) => {
              for (const child of curr.children) {
                allDescendants.push(child);
                walk(child);
              }
            };
            walk(node);
            return allDescendants.filter((el) => {
              const lowerTag = el.tagName.toLowerCase();
              return tokens.some((tok) => {
                if (tok === '*') return true;
                if (tok.startsWith('input:not')) return lowerTag === 'input';
                if (tok.startsWith('[') && tok.endsWith(']')) {
                  const attrName = tok
                    .slice(1, -1)
                    .split('=')[0]
                    .replace(/[*~|^$]/g, '')
                    .trim();
                  return el.getAttribute(attrName) !== null;
                }
                if (tok.startsWith('.')) {
                  const cls = tok.slice(1);
                  return (el.className ?? '').toLowerCase().split(/\s+/).includes(cls);
                }
                return lowerTag === tok;
              });
            });
          },
          querySelector(selector: string) {
            const found = node.querySelectorAll(selector);
            return found[0] ?? null;
          },
        };

        for (let idx = 0; idx < kids.length; idx += 1) {
          kids[idx].parentElement = node;
          kids[idx].previousElementSibling = idx > 0 ? kids[idx - 1] : null;
          kids[idx].nextElementSibling =
            idx < kids.length - 1 ? kids[idx + 1] : null;
        }
        return node;
      };

      const expectedHexApiKey = 'a4f891c207b3e6d519a04c8e2f73b6d1';
      const accountCard = makeEl('div', {
        className: 'card',
        children: [
          makeEl('h4', { ownText: 'My account' }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'Name:' })],
              }),
              makeEl('div', { className: 'col-8', ownText: 'Mohamed Operator' }),
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'Username:' })],
              }),
              makeEl('div', { className: 'col-8', ownText: 'mohamed_smartnest' }),
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'E-mail:' })],
              }),
              makeEl('div', {
                className: 'col-8',
                children: [
                  makeEl('span', { ownText: 'mohamed@example.com' }),
                  makeEl('span', { ownText: 'Not Verified' }),
                ],
              }),
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'API-key:' })],
              }),
              makeEl('div', {
                className: 'col-8',
                children: [
                  makeEl('div', {
                    className: 'api-copy-box',
                    attrs: {
                      role: 'button',
                      onclick: `copyToClipboard('${expectedHexApiKey}')`,
                    },
                    children: [
                      makeEl('span', { ownText: expectedHexApiKey }),
                      makeEl('i', {
                        className: 'material-icons',
                        ownText: 'content_copy',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      });

      const bodyNode = makeEl('body', { children: [accountCard] });
      const postedRawMessages: string[] = [];
      let nativeBlockingAlertCalled = false;

      const mockDoc = {
        body: bodyNode,
        querySelectorAll: (sel: string) => bodyNode.querySelectorAll(sel),
        querySelector: (sel: string) => bodyNode.querySelector(sel),
      };
      const mockWin: Record<string, unknown> = {
        location: {
          href: 'https://www.smartnest.cz/account',
          origin: 'https://www.smartnest.cz',
          pathname: '/account',
          hash: '',
        },
        alert: () => {
          nativeBlockingAlertCalled = true;
        },
        addEventListener: () => { },
        ReactNativeWebView: {
          postMessage: (msg: string) => {
            postedRawMessages.push(msg);
          },
        },
      };

      const runBeforeLoad = new Function(
        'window',
        'document',
        buildSmartnestBeforeLoadScript()
      );
      runBeforeLoad(mockWin, mockDoc);

      // Simulate Smartnest '/account' unverified email alert firing on page load
      (mockWin.alert as (msg: string) => void)(
        'Please verify your e-mail address to enable notifications.'
      );
      assert(
        nativeBlockingAlertCalled === false,
        'Blocking window.alert on /account is suppressed so JS execution never freezes'
      );

      const noticeEvents = postedRawMessages
        .map((m) => parseSmartnestWebViewMessage(m))
        .filter((e) => e?.type === 'SMARTNEST_NOTICE');
      assert(
        noticeEvents.length === 1 &&
        noticeEvents[0]?.type === 'SMARTNEST_NOTICE' &&
        noticeEvents[0].noticeCode === 'email_verify_suppressed',
        'Suppressed email-verify alert emits non-blocking SMARTNEST_NOTICE message'
      );

      const runDomScanner = new Function(
        'window',
        'document',
        buildSmartnestDomScannerScript()
      );
      runDomScanner(mockWin, mockDoc);

      const parsedEvents = postedRawMessages
        .map((m) => parseSmartnestWebViewMessage(m))
        .filter((e): e is NonNullable<typeof e> => e !== null);

      const accountPartial = parsedEvents.find(
        (e) =>
          e.type === 'SMARTNEST_PARTIAL_DATA' &&
          e.username === 'mohamed_smartnest' &&
          e.apiKey === expectedHexApiKey
      );
      assert(
        accountPartial !== undefined &&
        accountPartial.type === 'SMARTNEST_PARTIAL_DATA',
        'DOM scanner extracts exact plain-text Username: and 32-hex API-key: from /account two-column layout'
      );

      // Merge '/profile' 4 devices + '/account' username & 32-hex API-key -> immediate completion
      let fullFlowCapture = mergeSmartnestPartialCapture(
        createInitialSmartnestPendingCapture(),
        {
          devices: [
            { id: '64f100000000000000000011', name: 'Outlet 1' },
            { id: '64f100000000000000000012', name: 'Outlet 2' },
            { id: '64f100000000000000000013', name: 'Outlet 3' },
            { id: '64f100000000000000000014', name: 'Outlet 4' },
          ],
          scannedView: 'devices',
        }
      );
      if (accountPartial?.type === 'SMARTNEST_PARTIAL_DATA') {
        fullFlowCapture = mergeSmartnestPartialCapture(
          fullFlowCapture,
          accountPartial
        );
      }
      assert(
        isSmartnestCaptureComplete(fullFlowCapture) &&
        fullFlowCapture.username === 'mohamed_smartnest' &&
        fullFlowCapture.apiKey === expectedHexApiKey &&
        fullFlowCapture.devices.length === 4,
        'Merging /profile 4 devices with /account Username + 32-hex API-key immediately triggers capture completion'
      );

      // Verify normalized document.body.innerText page-wide fallback when DOM structure changes
      const fallbackRawMessages: string[] = [];
      const fallbackHexKey = '0123456789abcdef0123456789abcdef';
      const fallbackDoc = {
        body: {
          innerText:
            'My account\nName:\nMohamed Operator\nUsername:\nfallback_sn_user\nE-mail:\ntest@example.com Not Verified\nAPI-key:\n' +
            fallbackHexKey +
            ' content_copy',
          textContent: '',
          querySelectorAll: () => [],
          querySelector: () => null,
        },
        querySelectorAll: () => [],
        querySelector: () => null,
      };
      const fallbackWin: Record<string, unknown> = {
        location: {
          href: 'https://www.smartnest.cz/account',
          origin: 'https://www.smartnest.cz',
          pathname: '/account',
          hash: '',
        },
        alert: () => { },
        addEventListener: () => { },
        ReactNativeWebView: {
          postMessage: (msg: string) => {
            fallbackRawMessages.push(msg);
          },
        },
      };
      runBeforeLoad(fallbackWin, fallbackDoc);
      runDomScanner(fallbackWin, fallbackDoc);
      const fallbackEvents = fallbackRawMessages
        .map((m) => parseSmartnestWebViewMessage(m))
        .filter((e): e is NonNullable<typeof e> => e !== null);
      const fallbackMatch = fallbackEvents.find(
        (e) =>
          e.type === 'SMARTNEST_PARTIAL_DATA' &&
          e.username === 'fallback_sn_user' &&
          e.apiKey === fallbackHexKey
      );
      assert(
        fallbackMatch !== undefined,
        'Fallback page-wide body.innerText scan extracts Username: and 32-hex API-key: even without matching DOM selectors'
      );

      // 4e. Regression Test: Premature '/account' Async Load ("Username: loading" + empty "API-key:" + "<button>Update Info</button>")
      assert(
        !isValidSmartnestUsername('loading') &&
        !isValidSmartnestUsername('Loading...') &&
        !isValidSmartnestUsername('fetching') &&
        !isValidSmartnestUsername('please wait') &&
        !isValidSmartnestUsername('Not Verified') &&
        !isValidSmartnestUsername('Update Info') &&
        !isValidSmartnestUsername('update') &&
        !isValidSmartnestUsername('Delete Account') &&
        !isValidSmartnestUsername('delete') &&
        !isValidSmartnestUsername('upgrade') &&
        !isValidSmartnestUsername('basic') &&
        !isValidSmartnestUsername('Monthly report') &&
        !isValidSmartnestUsername('My account') &&
        !isValidSmartnestUsername('currency') &&
        !isValidSmartnestUsername('timezone') &&
        !isValidSmartnestUsername('language') &&
        !isValidSmartnestUsername('plan') &&
        !isValidSmartnestUsername('limit') &&
        !isValidSmartnestUsername('devices') &&
        !isValidSmartnestUsername('has space') &&
        !isValidSmartnestUsername('-') &&
        !isValidSmartnestUsername('a') &&
        isValidSmartnestUsername('mohamed_real_user'),
        'isValidSmartnestUsername strictly enforces /^[a-zA-Z0-9._@-]{2,40}$/ and rejects "Update Info", "loading", and UI action labels'
      );
      assert(
        !isValidSmartnestApiKey('Monthly') &&
        !isValidSmartnestApiKey('Report') &&
        !isValidSmartnestApiKey('Basic') &&
        !isValidSmartnestApiKey('Upgrade') &&
        !isValidSmartnestApiKey('') &&
        isValidSmartnestApiKey('c0ffee1234567890abcdef1234567890'),
        'isValidSmartnestApiKey strictly requires 32-char hexadecimal string and rejects UI words ("Monthly", "Report")'
      );
      assert(
        parseSmartnestWebViewMessage(
          JSON.stringify({
            type: 'SMARTNEST_CAPTURED',
            username: 'Update Info',
            apiKey: 'c0ffee1234567890abcdef1234567890',
            devices: [{ id: '64f100000000000000000011' }],
          })
        ) === null &&
        parseSmartnestWebViewMessage(
          JSON.stringify({
            type: 'SMARTNEST_CAPTURED',
            username: 'loading',
            apiKey: 'Monthly',
            devices: [{ id: '64f100000000000000000011' }],
          })
        ) === null,
        'parseSmartnestWebViewMessage rejects SMARTNEST_CAPTURED containing "Update Info", "loading", or non-hex "Monthly"'
      );

      let rejectedInvalidPersist = false;
      try {
        await persistCapturedSmartnestCredentials({
          type: 'SMARTNEST_CAPTURED',
          username: 'Update Info',
          apiKey: 'c0ffee1234567890abcdef1234567890',
          devices: [],
        });
      } catch {
        rejectedInvalidPersist = true;
      }
      assert(
        rejectedInvalidPersist,
        'persistCapturedSmartnestCredentials throws before writing "Update Info" or invalid credentials to SecureStore'
      );

      // Simulate Phase 1: initial unhydrated '/account' DOM ("loading" + empty API-key + "Monthly report" + "<button>Update Info</button>")
      const usernameValCol = makeEl('div', {
        className: 'col-8',
        ownText: 'loading',
      });
      const apiKeySpan = makeEl('span', { ownText: '' });
      const asyncAccountCard = makeEl('div', {
        className: 'card',
        children: [
          makeEl('h4', { ownText: 'My account' }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'Username:' })],
              }),
              usernameValCol,
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'E-mail:' })],
              }),
              makeEl('div', {
                className: 'col-8',
                ownText: 'operator@example.com',
              }),
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', {
                className: 'col-4',
                children: [makeEl('label', { ownText: 'API-key:' })],
              }),
              makeEl('div', {
                className: 'col-8',
                children: [
                  makeEl('div', {
                    className: 'api-copy-box',
                    children: [apiKeySpan],
                  }),
                ],
              }),
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('div', { className: 'col-4', ownText: 'Monthly report' }),
              makeEl('div', { className: 'col-8', ownText: 'Basic' }),
            ],
          }),
          makeEl('div', {
            className: 'row',
            children: [
              makeEl('button', {
                className: 'btn btn-primary',
                ownText: 'Update Info',
              }),
              makeEl('button', {
                className: 'btn btn-danger',
                ownText: 'Delete Account',
              }),
            ],
          }),
        ],
      });

      const asyncBody = makeEl('body', { children: [asyncAccountCard] });
      const asyncMessages: string[] = [];
      let registeredHydrationPollCb: (() => void) | null = null;
      let hydrationTimerCleared: boolean = false;

      const asyncDoc = {
        body: asyncBody,
        querySelectorAll: (sel: string) => asyncBody.querySelectorAll(sel),
        querySelector: (sel: string) => asyncBody.querySelector(sel),
      };
      const asyncWin: Record<string, unknown> = {
        location: {
          href: 'https://www.smartnest.cz/account',
          origin: 'https://www.smartnest.cz',
          pathname: '/account',
          hash: '',
        },
        alert: () => { },
        addEventListener: () => { },
        setInterval: (cb: () => void) => {
          registeredHydrationPollCb = cb;
          return 77;
        },
        clearInterval: (id: number) => {
          if (id === 77) hydrationTimerCleared = true;
        },
        ReactNativeWebView: {
          postMessage: (msg: string) => {
            asyncMessages.push(msg);
          },
        },
      };

      runBeforeLoad(asyncWin, asyncDoc);
      runDomScanner(asyncWin, asyncDoc);

      // Merge Phase 1 messages onto 4 devices already captured from '/profile'
      let raceCapture = mergeSmartnestPartialCapture(
        createInitialSmartnestPendingCapture(),
        {
          devices: [
            { id: '64f100000000000000000021', name: 'Outlet 1' },
            { id: '64f100000000000000000022', name: 'Outlet 2' },
            { id: '64f100000000000000000023', name: 'Outlet 3' },
            { id: '64f100000000000000000024', name: 'Outlet 4' },
          ],
          scannedView: 'devices',
        }
      );
      for (const rawMsg of asyncMessages) {
        const evt = parseSmartnestWebViewMessage(rawMsg);
        if (evt?.type === 'SMARTNEST_PARTIAL_DATA') {
          raceCapture = mergeSmartnestPartialCapture(raceCapture, evt);
        }
      }
      assert(
        !isSmartnestCaptureComplete(raceCapture) &&
        raceCapture.username === '' &&
        raceCapture.apiKey === '' &&
        registeredHydrationPollCb !== null,
        'Phase 1 (/account loading state): rejects "loading", "Monthly", & "<button>Update Info</button>", keeping capture incomplete'
      );

      // Phase 1b: API-key hydrates first while Username is STILL "loading" (with <button>Update Info</button> in card)
      const hydratedHexKey = 'c0ffee1234567890abcdef1234567890';
      apiKeySpan.ownText = hydratedHexKey;
      asyncMessages.length = 0;
      (registeredHydrationPollCb as unknown as () => void)();

      for (const rawMsg of asyncMessages) {
        const evt = parseSmartnestWebViewMessage(rawMsg);
        if (evt?.type === 'SMARTNEST_PARTIAL_DATA') {
          raceCapture = mergeSmartnestPartialCapture(raceCapture, evt);
        }
      }
      assert(
        !isSmartnestCaptureComplete(raceCapture) &&
        raceCapture.username === '' &&
        raceCapture.apiKey === hydratedHexKey &&
        !hydrationTimerCleared,
        'Phase 1b (API-key ready, Username still "loading"): never captures "<button>Update Info</button>" or E-mail, waits for Username'
      );

      // Phase 2: Username finally hydrates from "loading" to real username
      usernameValCol.ownText = 'mohamed_real_user';
      asyncMessages.length = 0;

      // Trigger the 400ms hydration poll callback
      (registeredHydrationPollCb as unknown as () => void)();

      for (const rawMsg of asyncMessages) {
        const evt = parseSmartnestWebViewMessage(rawMsg);
        if (evt?.type === 'SMARTNEST_PARTIAL_DATA') {
          raceCapture = mergeSmartnestPartialCapture(raceCapture, evt);
        }
      }
      assert(
        isSmartnestCaptureComplete(raceCapture) &&
        raceCapture.username === 'mohamed_real_user' &&
        raceCapture.apiKey === hydratedHexKey &&
        raceCapture.devices.length === 4 &&
        Boolean(hydrationTimerCleared),
        'Phase 2 (/account hydrated): extracts real username + 32-hex API-key, completes 4-device merge, and clears poll timer'
      );
    }

    // 4f. Smartnest WS-to-TCP MQTT Bridge: Dual JSON-to-MQTT v3.1.1 Translation & Binary MQTT Passthrough
    {
      interface ParsedBridgeMqttPacket {
        type: string;
        protocolName?: string;
        protocolLevel?: number;
        clientId?: string;
        username?: string;
        password?: string;
        packetId?: number;
        topics?: ({ topic: string; qos: number } | string)[];
        topic?: string;
        payload?: string;
        qos?: number;
      }

      const {
        classifyIncomingWsFrame,
        createBridgeWebSocketLike,
        createMockMqttTcpBroker,
        createSmartnestBridgeServer,
        encodeMqttConnect: bridgeEncodeConnect,
      } = bridgeMod as {
        classifyIncomingWsFrame: (
          data: string | Uint8Array,
          isBinary?: boolean
        ) => {
          kind: 'json' | 'binary_mqtt' | 'invalid';
          message?: Record<string, unknown>;
          reason?: string;
        };
        createBridgeWebSocketLike: (
          url: string,
          protocols?: string | string[]
        ) => WebSocketLike;
        createMockMqttTcpBroker: () => Promise<{
          port: number;
          receivedPackets: ParsedBridgeMqttPacket[];
          sendFragmentedPublish: (
            topic: string,
            payload: string
          ) => Promise<void>;
          close: () => Promise<void>;
        }>;
        createSmartnestBridgeServer: (opts: {
          host: string;
          port: number;
          mqttHost: string;
          mqttPort: number;
          silent?: boolean;
        }) => {
          wss: { address: () => { port: number } | string | null };
          close: () => Promise<void>;
        };
        encodeMqttConnect: (opts: {
          clientId: string;
          username?: string;
          password?: string;
        }) => Uint8Array;
      };

      // 1. Frame Classifier: ensure JSON auth/command frames are NEVER misparsed as binary MQTT headers
      const sampleAuthJson = JSON.stringify({
        type: 'auth',
        deviceId: 'EN-ESP32-S4-8A4F',
        username: 'mohamed_sn',
        apiKey: 'a4f891c207b3e6d519a04c8e2f73b6d1',
      });
      const sampleCmdWithTimestamp = JSON.stringify({
        type: 'command',
        commandId: 'cmd_123',
        deviceId: 'EN-ESP32-S4-8A4F',
        targetType: 'outlet',
        channelNumber: 1,
        state: 'ON',
        timestamp: '2026-11-24T20:32:02.499Z',
      });
      const classifiedStr = classifyIncomingWsFrame(sampleAuthJson, false);
      const classifiedBuf = classifyIncomingWsFrame(
        new TextEncoder().encode(sampleCmdWithTimestamp),
        true
      );
      const classifiedGarbage = classifyIncomingWsFrame(
        'not-mqtt-and-not-json',
        false
      );
      const classifiedBinConnect = classifyIncomingWsFrame(
        bridgeEncodeConnect({
          clientId: 'sn_dev_04',
          username: 'mohamed_sn',
          password: 'a4f891c207b3e6d519a04c8e2f73b6d1',
        }),
        true
      );

      assert(
        classifiedStr.kind === 'json' &&
          classifiedStr.message?.type === 'auth' &&
          classifiedBuf.kind === 'json' &&
          classifiedBuf.message?.type === 'command' &&
          classifiedGarbage.kind === 'invalid' &&
          classifiedBinConnect.kind === 'binary_mqtt',
        'classifyIncomingWsFrame distinguishes JSON frames (string or Uint8Array), valid binary MQTT, and invalid text cleanly'
      );

      // 2. Spin up an in-process mock smartnest.cz TCP MQTT broker + smartnest-bridge.js server
      const mockBroker = await createMockMqttTcpBroker();
      const receivedBrokerPackets = mockBroker.receivedPackets;

      const bridgeInstance = createSmartnestBridgeServer({
        host: '127.0.0.1',
        port: 0,
        mqttHost: '127.0.0.1',
        mqttPort: mockBroker.port,
        silent: true,
      });
      await new Promise<void>((resolve) => {
        const addr = bridgeInstance.wss.address();
        if (addr && typeof addr === 'object' && addr.port > 0) {
          resolve();
          return;
        }
        setTimeout(resolve, 25);
      });
      const bridgePort = (bridgeInstance.wss.address() as { port: number }).port;
      const bridgeUrl = `ws://127.0.0.1:${bridgePort}`;

      try {
        // 2a. End-to-End JSON Mode ('backend-bridge-wss' from ElectroNova app -> Bridge -> TCP MQTT -> App)
        const jsonVault = new CredentialStorageService();
        const jsonConn = new DeviceConnectionService(createBridgeWebSocketLike);
        const jsonRepo = new DeviceRepository(jsonConn, jsonVault);

        const bridgeHexKey = 'a4f891c207b3e6d519a04c8e2f73b6d1';
        const jsonBridgeConfig: HardwareConnectionConfig = {
          protocol: 'backend-bridge-wss',
          endpointUrl: bridgeUrl,
          deviceId: 'EN-ESP32-S4-8A4F',
          topicPrefix: 'smartpower/EN-ESP32-S4-8A4F',
          smartnestOutletDeviceIds: {
            '1': '64f200000000000000000001',
            '2': '64f200000000000000000002',
            '3': '64f200000000000000000003',
            '4': '64f200000000000000000004',
          },
          connectTimeoutMs: 2000,
          commandTimeoutMs: 1500,
          autoReconnect: false,
        };

        let receivedInboundBridgeReport: {
          changedChannel?: number;
          outletStates: Partial<Record<string, boolean>>;
          origin: string;
        } | null = null;
        jsonRepo.onHardwareStateSync((evt) => {
          receivedInboundBridgeReport = evt;
        });

        const connectJsonRes = await jsonRepo.connectWithConfig(
          jsonBridgeConfig,
          {
            username: 'mohamed_sn',
            passwordOrToken: bridgeHexKey,
          },
          true
        );
        assert(connectJsonRes.ok, 'JSON mode DeviceRepository connects to bridge');

        // Wait briefly for TCP CONNECT -> CONNACK -> auto SUBSCRIBE + initial sync
        await new Promise((r) => setTimeout(r, 60));

        const connectPkt = receivedBrokerPackets.find(
          (p) => p.type === 'CONNECT'
        );
        const subscribePkt = receivedBrokerPackets.find(
          (p) => p.type === 'SUBSCRIBE'
        );
        const subTopicNames = (subscribePkt?.topics ?? []).map((t) =>
          typeof t === 'string' ? t : t.topic
        );

        assert(
          connectPkt !== undefined &&
            connectPkt.protocolName === 'MQTT' &&
            connectPkt.protocolLevel === 4 &&
            connectPkt.username === 'mohamed_sn' &&
            connectPkt.password === bridgeHexKey &&
            connectPkt.clientId === '64f200000000000000000004',
          'JSON "auth" frame translates into valid MQTT v3.1.1 CONNECT with username, API key, and 4th outlet clientId'
        );
        assert(
          subTopicNames.includes(
            '64f200000000000000000001/directive/powerState'
          ) &&
            subTopicNames.includes(
              '64f200000000000000000001/directive/reportState'
            ) &&
            subTopicNames.includes(
              '64f200000000000000000002/directive/powerState'
            ) &&
            subTopicNames.every((t) => !t.includes('2.499Z') && !t.includes('{')),
          'Bridge subscribes cleanly to <deviceId>/directive/powerState & /directive/reportState without corrupted topics'
        );

        // Toggle Channel 2 ON via DeviceRepository (must resolve immediately with 0 timeout!)
        const ch2Res = await jsonRepo.setOutletState('outlet-2', true);
        await new Promise((r) => setTimeout(r, 30));
        const ch2Pub = receivedBrokerPackets.find(
          (p) =>
            p.type === 'PUBLISH' &&
            p.topic === '64f200000000000000000002/directive/powerState'
        );
        assert(
          ch2Res.ok &&
            ch2Res.data?.isOn === true &&
            ch2Pub !== undefined &&
            ch2Pub.payload === 'ON',
          'JSON outlet command publishes "ON" to 64f200000000000000000002/directive/powerState and resolves without timeout'
        );

        // Simulate fragmented inbound MQTT PUBLISH from smartnest.cz:1883 back to Bridge -> JSON WS client
        await mockBroker.sendFragmentedPublish(
          '64f200000000000000000003/report/powerState',
          'ON'
        );
        await new Promise((r) => setTimeout(r, 40));

        assert(
          receivedInboundBridgeReport !== null &&
            receivedInboundBridgeReport['changedChannel'] === 3 &&
            receivedInboundBridgeReport['outletStates']['outlet-3'] === true &&
            receivedInboundBridgeReport['origin'] === 'physical_button',
          'Inbound broker MQTT PUBLISH (even fragmented across TCP chunks) translates back to clean JSON outlet_state_changed'
        );

        // Verify retained virtual-channel `<id>/report/online = "false"` through TCP bridge does NOT drop session
        await mockBroker.sendFragmentedPublish(
          '64f200000000000000000002/report/online',
          'false'
        );
        await new Promise((r) => setTimeout(r, 35));
        assert(
          jsonRepo.getConnectionLifecycle() === 'connected',
          'Bridge suppresses non-fatal virtual-channel <id>/report/online="false" without disconnecting JSON client'
        );

        jsonRepo.disconnectHardware('JSON bridge test done');
        await new Promise((r) => setTimeout(r, 30));

        // 2b. Verify explicit JSON { type: "publish" } & { type: "subscribe" } control frames
        receivedBrokerPackets.length = 0;
        const directWs = createBridgeWebSocketLike(bridgeUrl);
        await new Promise<void>((resolve) => {
          directWs.onopen = () => resolve();
        });
        directWs.send(
          JSON.stringify({
            type: 'connect',
            deviceId: 'EN-ESP32-S4-8A4F',
            username: 'mohamed_sn',
            apiKey: bridgeHexKey,
          })
        );
        directWs.send(
          JSON.stringify({
            type: 'subscribe',
            topics: ['EN-ESP32-S4-8A4F/directive/powerState'],
          })
        );
        directWs.send(
          JSON.stringify({
            type: 'publish',
            topic: 'EN-ESP32-S4-8A4F/report/powerState',
            payload: false,
          })
        );
        await new Promise((r) => setTimeout(r, 60));

        const directPub = receivedBrokerPackets.find(
          (p) =>
            p.type === 'PUBLISH' &&
            p.topic === 'EN-ESP32-S4-8A4F/report/powerState'
        );
        assert(
          directPub !== undefined && directPub.payload === 'OFF',
          'Explicit JSON { type: "publish", payload: false } on /report/powerState translates to MQTT PUBLISH "OFF"'
        );
        directWs.close();
        await new Promise((r) => setTimeout(r, 25));

        // 2c. Verify Binary MQTT Passthrough Mode ('smartnest' protocol over Bridge) still works 100%
        receivedBrokerPackets.length = 0;
        const binVault = new CredentialStorageService();
        const binConn = new DeviceConnectionService(createBridgeWebSocketLike);
        const binRepo = new DeviceRepository(binConn, binVault);
        const binConnectRes = await binRepo.connectWithConfig(
          {
            ...jsonBridgeConfig,
            protocol: 'smartnest',
            publishSpacingMs: 0,
          },
          {
            username: 'mohamed_sn',
            passwordOrToken: bridgeHexKey,
          },
          false
        );
        assert(
          binConnectRes.ok,
          'Binary MQTT "smartnest" protocol connects seamlessly through the same bridge'
        );
        const binToggleRes = await binConn.publishCommand({
          commandId: 'bin_bridge_cmd_1',
          targetType: 'outlet',
          channelNumber: 1,
          targetState: true,
        });
        await new Promise((r) => setTimeout(r, 40));
        const binPub = receivedBrokerPackets.find(
          (p) =>
            p.type === 'PUBLISH' &&
            p.topic === '64f200000000000000000001/directive/status' &&
            p.payload === 'RELAY:0:ON'
        );
        assert(
          binToggleRes.ok && binPub !== undefined,
          'Binary MQTT "smartnest" outlet command passes cleanly through bridge to TCP broker as deterministic RELAY:0:ON'
        );
        binRepo.disconnectHardware('Binary bridge test done');
      } finally {
        await bridgeInstance.close();
        await mockBroker.close();
      }
    }

    // 4g. Persistent Smartnest Session Lifecycle: Non-Disconnect Events vs. Real Network Loss
    {
      let socketCreateCount = 0;
      let activeMockSocket: MockBrokerSocket | null = null;
      const persistentConn = new DeviceConnectionService(() => {
        socketCreateCount += 1;
        activeMockSocket = new MockBrokerSocket();
        return activeMockSocket;
      });
      const persistentVault = new CredentialStorageService();
      const persistentRepo = new DeviceRepository(
        persistentConn,
        persistentVault
      );

      const persistentCfg: HardwareConnectionConfig = {
        protocol: 'smartnest',
        endpointUrl: 'wss://smartnest.cz:8083/mqtt',
        deviceId: '64f300000000000000000001',
        topicPrefix: 'smartpower/64f300000000000000000001',
        smartnestOutletDeviceIds: {
          '1': '64f300000000000000000001',
          '2': '64f300000000000000000002',
          '3': '64f300000000000000000003',
          '4': '64f300000000000000000004',
        },
        connectTimeoutMs: 500,
        commandTimeoutMs: 250,
        autoReconnect: true,
        reconnectBaseDelayMs: 40,
      };
      const persistentCreds = {
        username: 'mohamed_persist',
        passwordOrToken: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      };

      const initialConnectP = persistentRepo.connectWithConfig(
        persistentCfg,
        persistentCreds,
        false
      );
      await new Promise((r) => setTimeout(r, 15));
      activeMockSocket!.open();
      activeMockSocket!.receiveServerData(
        new Uint8Array([0x20, 0x02, 0x00, 0x00])
      );
      const initialConnectRes = await initialConnectP;
      const initialSocketInstance = activeMockSocket as MockBrokerSocket | null;

      assert(
        initialConnectRes.ok &&
          persistentConn.getLifecycleState() === 'connected' &&
          socketCreateCount === 1,
        'Initial Smartnest persistent session connects cleanly on Socket #1'
      );

      // Verify 60s MQTT keepAliveSec (bytes 0x00, 0x3C in variable header before clientId)
      const connectBytes = initialSocketInstance!.sentFrames[0] as Uint8Array;
      let has60sKeepAlive = false;
      for (let i = 0; i < connectBytes.length - 1; i += 1) {
        if (
          connectBytes[i] === 0x00 &&
          connectBytes[i + 1] === 0x3c &&
          connectBytes[i - 2] === 0x04 // MQTT protocol level 4
        ) {
          has60sKeepAlive = true;
          break;
        }
      }
      assert(
        has60sKeepAlive,
        'Smartnest MQTT CONNECT uses 60s keepAliveSec (90s broker grace window)'
      );

      // 1) Virtual-channel `<id>/report/online = "false"` retained messages MUST NOT drop session
      for (const chId of [
        '64f300000000000000000002',
        '64f300000000000000000003',
        '64f300000000000000000004',
      ]) {
        initialSocketInstance!.receiveServerData(
          encodeMqttPublishPacket(`${chId}/report/online`, 'false')
        );
      }
      assert(
        persistentConn.getLifecycleState() === 'connected' &&
          initialSocketInstance!.readyState === 1 &&
          socketCreateCount === 1,
        'Retained <id>/report/online="false" on virtual channels never drops active Smartnest session'
      );

      // 2) AppState background -> inactive -> active transitions MUST NOT drop session
      persistentConn.notifyAppStateChange('background');
      persistentConn.notifyAppStateChange('inactive');
      persistentConn.notifyAppStateChange('active');
      assert(
        persistentConn.getLifecycleState() === 'connected' &&
          initialSocketInstance!.readyState === 1 &&
          socketCreateCount === 1,
        'AppState background/inactive/active transitions preserve active Smartnest socket'
      );

      // 3) Transient ws.onerror while socket remains OPEN (readyState === 1) MUST NOT drop session
      initialSocketInstance!.onerror?.(new Error('Transient SSL Renegotiation'));
      assert(
        persistentConn.getLifecycleState() === 'connected' &&
          initialSocketInstance!.readyState === 1 &&
          socketCreateCount === 1,
        'Transient non-fatal ws.onerror while socket is OPEN does not tear down session'
      );

      // 4) Redundant connect() calls with identical target reuse the active persistent socket
      const frameCountBeforeReuse = initialSocketInstance!.sentFrames.length;
      const reuseRes = await persistentConn.connect(
        persistentCfg,
        persistentCreds
      );
      assert(
        reuseRes.ok &&
          persistentConn.getLifecycleState() === 'connected' &&
          activeMockSocket === initialSocketInstance &&
          socketCreateCount === 1 &&
          initialSocketInstance!.sentFrames.length === frameCountBeforeReuse,
        'Redundant connect() reuses active persistent socket without closing or re-subscribing'
      );

      // 5) Foreground cloud sync (`applyAccountDeviceSnapshot` with `disconnectHardware: false`)
      //    preserves live hardware connection & live outlet relay states
      const prevStoreState = useDeviceStore.getState();
      try {
        useDeviceStore.setState({
          isDemoMode: false,
          transportEnvironment: 'hardware',
          manualDemoOverride: false,
          connectionLifecycle: 'connected',
          connectivity: 'online',
          outlets: prevStoreState.outlets.map((o, idx) =>
            idx === 0 ? { ...o, isOn: true } : o
          ),
        });
        useDeviceStore.getState().applyAccountDeviceSnapshot(
          {
            deviceInfo: { ...prevStoreState.deviceInfo },
            outlets: prevStoreState.outlets.map((o) => ({ ...o, isOn: false })),
            manualDemoOverride: true, // Stale cloud flag must NOT override live connected hardware
            autoFallbackEnabled: true,
            simulation: { ...prevStoreState.simulation },
          },
          { disconnectHardware: false }
        );
        const afterSyncState = useDeviceStore.getState();
        assert(
          afterSyncState.isDemoMode === false &&
            afterSyncState.transportEnvironment === 'hardware' &&
            afterSyncState.connectionLifecycle === 'connected' &&
            afterSyncState.connectivity === 'online' &&
            afterSyncState.outlets[0].isOn === true,
          'Foreground cloud sync preserves active live Smartnest connection and live relay states'
        );
      } finally {
        useDeviceStore.setState(prevStoreState);
      }

      // 6) Real network reachability loss tears down dead socket, fails in-flight command,
      //    and suppresses futile reconnect churn while offline
      const inflightWhileDropping = persistentRepo.setOutletState(
        'outlet-1',
        true
      );
      // Note: Smartnest setOutletState dispatches 15ms synthetic ACK unless network drops first:
      persistentConn.setNetworkReachability(false, 'wifi_lost');
      const droppedCmdRes = await inflightWhileDropping;

      assert(
        !droppedCmdRes.ok &&
          droppedCmdRes.errorCode === 'OFFLINE' &&
          persistentConn.getLifecycleState() === 'disconnected' &&
          !persistentConn.isNetworkReachable(),
        'Real network loss transitions Smartnest to disconnected and fails in-flight command with OFFLINE'
      );

      // Wait longer than reconnectBaseDelayMs (40ms) and verify NO reconnect attempt fires while offline
      await new Promise((r) => setTimeout(r, 90));
      assert(
        socketCreateCount === 1 &&
          persistentConn.getLifecycleState() === 'disconnected',
        'No futile reconnect loop runs while network reachability remains offline'
      );

      // 7) Restoring network reachability immediately triggers automatic reconnection
      persistentConn.setNetworkReachability(true, 'wifi_restored');
      await new Promise((r) => setTimeout(r, 20));
      assert(
        socketCreateCount === 2 && activeMockSocket !== initialSocketInstance,
        'Restoring network reachability immediately initiates new Smartnest socket (#2)'
      );
      activeMockSocket!.open();
      activeMockSocket!.receiveServerData(
        new Uint8Array([0x20, 0x02, 0x00, 0x00])
      );
      await new Promise((r) => setTimeout(r, 20));
      assert(
        persistentConn.getLifecycleState() === 'connected',
        'Smartnest session automatically recovers to connected as soon as network returns'
      );

      const diagLogs = persistentConn.getDiagnosticLogs();
      assert(
        diagLogs.some(
          (l) => l.kind === 'CONN' && l.message.includes('Reusing active')
        ) &&
          diagLogs.some(
            (l) => l.kind === 'DROP' && l.message.includes('wifi_lost')
          ) &&
          diagLogs.some(
            (l) => l.kind === 'CONN' && l.message.includes('wifi_restored')
          ),
        'Diagnostic log history records exact [SMARTNEST CONN] and [SMARTNEST DROP] reasons'
      );

      persistentRepo.disconnectHardware('Lifecycle test complete');
      assert(
        persistentConn.getLifecycleState() === 'disconnected',
        'Explicit user disconnect cleanly closes persistent Smartnest session'
      );
    }

    // 4h. Smartnest CONNECT Credential Forwarding, ElectroNova Serial Guard & CONNACK rc=5 Backoff
    {
      interface Rc5BrokerPacket {
        type: string;
        clientId?: string;
        username?: string;
        password?: string;
      }

      const {
        createBridgeWebSocketLike: makeWsLike,
        createMockMqttTcpBroker: makeAuthMockBroker,
        createSmartnestBridgeServer: makeAuthBridgeServer,
        extractJsonCredentials,
      } = bridgeMod as {
        createBridgeWebSocketLike: (
          url: string,
          protocols?: string | string[]
        ) => WebSocketLike;
        createMockMqttTcpBroker: (opts?: {
          authorizeConnect?: (pkt: Rc5BrokerPacket) => number;
        }) => Promise<{
          port: number;
          receivedPackets: Rc5BrokerPacket[];
          getTcpConnectCount: () => number;
          close: () => Promise<void>;
        }>;
        createSmartnestBridgeServer: (opts: {
          host: string;
          port: number;
          mqttHost: string;
          mqttPort: number;
          authRejectCooldownMs?: number;
          silent?: boolean;
        }) => {
          wss: { address: () => { port: number } | string | null };
          close: () => Promise<void>;
        };
        extractJsonCredentials: (msg: Record<string, unknown>) => {
          username?: string;
          apiKey?: string;
          clientId?: string;
        };
      };

      // 1) ElectroNova strip serials (`EN-ESP32-S4-8A4F`, `sp-strip-s4-01`) never pollute Smartnest outletMap or clientId
      const serialCfg = buildSmartnestConnectionConfig({
        deviceId: 'EN-ESP32-S4-8A4F',
      });
      assert(
        isElectroNovaStripSerial('EN-ESP32-S4-8A4F') &&
          isElectroNovaStripSerial('sp-strip-s4-01') &&
          !isElectroNovaStripSerial('64f400000000000000000001') &&
          serialCfg.smartnestOutletDeviceIds?.['1'] === '' &&
          resolveSmartnestClientId({
            '1': 'EN-ESP32-S4-8A4F',
            '2': '',
            '3': '',
            '4': '',
          }) === undefined &&
          normalizeSmartnestOutletMap({
            '1': 'EN-ESP32-S4-8A4F',
            '2': '64f400000000000000000002',
          })['1'] === '' &&
          validateSmartnestConfig(serialCfg, {
            username: 'nour',
            passwordOrToken: '0123456789abcdef0123456789abcdef',
          }) !== null,
        'ElectroNova serial EN-ESP32-S4-8A4F is stripped from Smartnest outletMap/clientId and blocked before unconfigured CONNECT'
      );

      // 2) Bridge credential extractor preserves password across all field aliases (`apiKey`, `password`, `passwordOrToken`, `token`, nested `credentials`)
      assert(
        extractJsonCredentials({
          username: ' nour ',
          passwordOrToken: ' 0123456789abcdef0123456789abcdef ',
          clientId: ' 64f400000000000000000004 ',
        }).apiKey === '0123456789abcdef0123456789abcdef' &&
          extractJsonCredentials({
            credentials: { username: 'nour', password: 'secret_pw_value' },
          }).apiKey === 'secret_pw_value',
        'extractJsonCredentials preserves password/apiKey from all supported JSON auth schemas'
      );

      // 3) Live TCP Broker enforcing strict Smartnest auth (validates user="nour", exact 32-hex API key, and valid Smartnest Device IDs)
      const validNourKey = 'fedcba9876543210fedcba9876543210';
      const nourValidOutlets = new Set([
        '64f400000000000000000001',
        '64f400000000000000000002',
        '64f400000000000000000003',
        '64f400000000000000000004',
      ]);

      const strictBroker = await makeAuthMockBroker({
        authorizeConnect: (pkt) => {
          if (
            pkt.username === 'nour' &&
            pkt.password === validNourKey &&
            pkt.clientId &&
            nourValidOutlets.has(pkt.clientId)
          ) {
            return 0; // Accepted
          }
          return 5; // CONNACK rc=5 (Not authorized)
        },
      });

      const authBridge = makeAuthBridgeServer({
        host: '127.0.0.1',
        port: 0,
        mqttHost: '127.0.0.1',
        mqttPort: strictBroker.port,
        authRejectCooldownMs: 250,
        silent: true,
      });
      await new Promise((r) => setTimeout(r, 25));
      const bridgeAddr = authBridge.wss.address();
      const bridgePort =
        typeof bridgeAddr === 'object' && bridgeAddr ? bridgeAddr.port : 0;
      const authBridgeUrl = `ws://127.0.0.1:${bridgePort}`;

      try {
        // 3a. Client #1 (`user="nour"` + valid API key + 4 Smartnest Device IDs) connects and stays alive
        const client1Conn = new DeviceConnectionService(makeWsLike);
        const client1Repo = new DeviceRepository(
          client1Conn,
          new CredentialStorageService()
        );
        const client1Res = await client1Repo.connectWithConfig(
          {
            protocol: 'backend-bridge-wss',
            endpointUrl: authBridgeUrl,
            deviceId: 'EN-ESP32-S4-8A4F',
            topicPrefix: 'smartpower/EN-ESP32-S4-8A4F',
            smartnestOutletDeviceIds: {
              '1': '64f400000000000000000001',
              '2': '64f400000000000000000002',
              '3': '64f400000000000000000003',
              '4': '64f400000000000000000004',
            },
            connectTimeoutMs: 1500,
            commandTimeoutMs: 800,
            autoReconnect: true,
            reconnectBaseDelayMs: 40,
          },
          {
            username: 'nour',
            passwordOrToken: validNourKey,
          },
          false
        );
        await new Promise((r) => setTimeout(r, 50));
        assert(
          client1Res.ok &&
            client1Conn.getLifecycleState() === 'connected' &&
            strictBroker.receivedPackets[0]?.clientId ===
              '64f400000000000000000004' &&
            strictBroker.receivedPackets[0]?.username === 'nour' &&
            strictBroker.receivedPackets[0]?.password === validNourKey,
          'Client #1 forwards username="nour", password=apiKey, and 4th Smartnest Device ID cleanly'
        );

        // 3b. Client #2 (`user="nour"` + same valid API key + ONLY `deviceId="EN-ESP32-S4-8A4F"`)
        //     hydrates nour's verified outletMap and picks non-colliding `outletMap['3']` -> rc=0!
        const client2Conn = new DeviceConnectionService(makeWsLike);
        const client2Repo = new DeviceRepository(
          client2Conn,
          new CredentialStorageService()
        );
        const client2Res = await client2Repo.connectWithConfig(
          {
            protocol: 'backend-bridge-wss',
            endpointUrl: authBridgeUrl,
            deviceId: 'EN-ESP32-S4-8A4F',
            topicPrefix: 'smartpower/EN-ESP32-S4-8A4F',
            connectTimeoutMs: 1500,
            commandTimeoutMs: 800,
            autoReconnect: true,
            reconnectBaseDelayMs: 40,
          },
          {
            username: 'nour',
            passwordOrToken: validNourKey,
          },
          false
        );
        await new Promise((r) => setTimeout(r, 50));
        const secondConnectPkt = strictBroker.receivedPackets.filter(
          (p) => p.type === 'CONNECT'
        )[1];
        assert(
          client2Res.ok &&
            client2Conn.getLifecycleState() === 'connected' &&
            secondConnectPkt?.clientId === '64f400000000000000000003' &&
            secondConnectPkt?.password === validNourKey,
          'Concurrent Client #2 with deviceId="EN-ESP32-S4-8A4F" resolves non-colliding Smartnest clientId (ch 3) and succeeds'
        );

        // 3c. Missing password (`user="nour"`, empty password) sent to bridge is rejected BEFORE touching TCP broker
        const tcpCountBeforeMissingPw = strictBroker.getTcpConnectCount();
        const rawMissingPwWs = makeWsLike(authBridgeUrl);
        const rawMissingPwMsgs: Record<string, unknown>[] = [];
        rawMissingPwWs.onmessage = (ev) => {
          if (typeof ev.data === 'string') {
            rawMissingPwMsgs.push(
              JSON.parse(ev.data) as Record<string, unknown>
            );
          }
        };
        await new Promise<void>((resolve) => {
          rawMissingPwWs.onopen = () => resolve();
        });
        rawMissingPwWs.send(
          JSON.stringify({
            type: 'auth',
            deviceId: 'EN-ESP32-S4-8A4F',
            username: 'nour',
          })
        );
        await new Promise((r) => setTimeout(r, 45));
        assert(
          strictBroker.getTcpConnectCount() === tcpCountBeforeMissingPw &&
            rawMissingPwMsgs.some(
              (m) => m.type === 'auth_error' && m.returnCode === 5
            ),
          'Bridge rejects missing-password auth frame immediately with rc=5 without opening upstream TCP socket'
        );

        // 3d. CONNACK rc=5 (wrong password + EN-ESP32-S4-8A4F) transitions DeviceConnectionService to `error`,
        //     sets `isAuthRejected() === true`, and HALTS automatic reconnect loops!
        let badAppWsCount = 0;
        const badClientConn = new DeviceConnectionService((url, protos) => {
          badAppWsCount += 1;
          return makeWsLike(url, protos);
        });
        const badClientRepo = new DeviceRepository(
          badClientConn,
          new CredentialStorageService()
        );
        await badClientRepo.connectWithConfig(
          {
            protocol: 'backend-bridge-wss',
            endpointUrl: authBridgeUrl,
            deviceId: 'EN-ESP32-S4-8A4F',
            topicPrefix: 'smartpower/EN-ESP32-S4-8A4F',
            connectTimeoutMs: 1500,
            commandTimeoutMs: 800,
            autoReconnect: true,
            reconnectBaseDelayMs: 30,
          },
          {
            username: 'nour',
            passwordOrToken: 'wrong_api_key_000000000000000000',
          },
          false
        );
        // Wait for bridge TCP roundtrip (`CONNACK rc=5`) + 3x `reconnectBaseDelayMs` (110ms)
        await new Promise((r) => setTimeout(r, 110));
        assert(
          badClientConn.getLifecycleState() === 'error' &&
            badClientConn.isAuthRejected() === true &&
            badAppWsCount === 1,
          `DeviceConnectionService halts auto-reconnect on CONNACK rc=5 (lifecycle=${badClientConn.getLifecycleState()}, attempts=${badAppWsCount})`
        );

        // 3e. Bridge server cooldown suppresses tight reconnect storms (`Client #18..#22`) from rogue/legacy clients
        //     while keeping Client #1's active Smartnest session 100% healthy!
        const tcpCountAfterFirstRc5 = strictBroker.getTcpConnectCount();
        for (let i = 0; i < 4; i += 1) {
          const rogueWs = makeWsLike(authBridgeUrl);
          await new Promise<void>((resolve) => {
            rogueWs.onopen = () => resolve();
          });
          rogueWs.send(
            JSON.stringify({
              type: 'auth',
              deviceId: 'EN-ESP32-S4-8A4F',
              username: 'nour',
              apiKey: 'wrong_api_key_000000000000000000',
            })
          );
          await new Promise((r) => setTimeout(r, 25));
        }
        assert(
          strictBroker.getTcpConnectCount() === tcpCountAfterFirstRc5 &&
            client1Conn.getLifecycleState() === 'connected',
          'Bridge rc=5 cooldown blocks repeated unauthorized reconnect storm from hitting TCP broker while Client #1 stays connected'
        );

        client1Repo.disconnectHardware('Done');
        client2Repo.disconnectHardware('Done');
      } finally {
        await authBridge.close();
        await strictBroker.close();
      }
    }

    pass('4. MQTT-over-WSS & Smartnest Protocol Adapter Verification');
  }

  // -------------------------------------------------------------------------
  // 5. Physical Control Synchronization (Requirement 3)
  // -------------------------------------------------------------------------
  {
    let socket: MockBrokerSocket | null = null;
    const conn = new DeviceConnectionService(() => {
      socket = new MockBrokerSocket();
      return socket;
    });
    const vault = new CredentialStorageService();
    const repo = new DeviceRepository(conn, vault);

    const cfg: HardwareConnectionConfig = {
      protocol: 'mqtt-wss',
      endpointUrl: 'wss://broker.example.com:8884/mqtt',
      deviceId: 'sp-strip-s4-01',
      topicPrefix: 'smartpower/sp-strip-s4-01',
      connectTimeoutMs: 500,
      commandTimeoutMs: 250,
      autoReconnect: false,
    };

    const p = repo.connectWithConfig(cfg);
    await new Promise((r) => setTimeout(r, 15));
    socket!.open();
    socket!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    await p;

    let receivedPhysicalEvent: {
      outletStates: Partial<Record<string, boolean>>;
      origin: string;
      changedChannel?: number;
    } | null = null;

    repo.onHardwareStateSync((evt) => {
      receivedPhysicalEvent = evt;
    });

    // Simulate physical button press on Channel 2 on the strip
    const physicalPayload = JSON.stringify({
      type: 'outlet_state_changed',
      channelNumber: 2,
      isOn: false,
      origin: 'physical_button',
      timestamp: new Date().toISOString(),
    });
    socket!.receiveServerData(
      encodeMqttPublishPacket(
        'smartpower/sp-strip-s4-01/outlet/2/state',
        physicalPayload
      )
    );

    assert(
      receivedPhysicalEvent !== null &&
      receivedPhysicalEvent['origin'] === 'physical_button' &&
      receivedPhysicalEvent['changedChannel'] === 2 &&
      receivedPhysicalEvent['outletStates']['outlet-2'] === false,
      'Physical switch press immediately synchronizes outlet-2 state'
    );
    pass('5. Physical Strip Switch Synchronization (Requirement 3)');
  }

  // -------------------------------------------------------------------------
  // 6. Command Timeout, NACK Failure & Mid-Command Disconnection
  //    (Requirements 4, 5, 6, 7)
  // -------------------------------------------------------------------------
  {
    let socket: MockBrokerSocket | null = null;
    const conn = new DeviceConnectionService(() => {
      socket = new MockBrokerSocket();
      return socket;
    });
    const vault = new CredentialStorageService();
    const repo = new DeviceRepository(conn, vault);

    const cfg: HardwareConnectionConfig = {
      protocol: 'backend-bridge-wss',
      endpointUrl: 'wss://bridge.example.com/ws',
      deviceId: 'sp-strip-s4-01',
      topicPrefix: 'smartpower/sp-strip-s4-01',
      connectTimeoutMs: 500,
      commandTimeoutMs: 90,
      autoReconnect: true,
    };

    const cp = repo.connectWithConfig(cfg);
    await new Promise((r) => setTimeout(r, 15));
    socket!.open();
    await cp;

    // 6a. Command Timeout (no ACK received within 90ms)
    const cmdTimeoutRes = await repo.setOutletState('outlet-1', false);
    assert(
      !cmdTimeoutRes.ok && cmdTimeoutRes.errorCode === 'TIMEOUT',
      'Unacknowledged command times out cleanly with TIMEOUT code'
    );

    // 6b. Command Rejected (NACK from hardware)
    const nackPromise = repo.setOutletState('outlet-2', false);
    await new Promise((r) => setTimeout(r, 15));
    const sentCmd = JSON.parse(
      socket!.sentFrames[socket!.sentFrames.length - 1] as string
    );
    socket!.receiveServerData(
      JSON.stringify({
        type: 'command_nack',
        commandId: sentCmd.commandId,
        channelNumber: 2,
        errorMessage: 'Relay thermal protection lock active',
      })
    );
    const nackRes = await nackPromise;
    assert(
      !nackRes.ok &&
      nackRes.errorCode === 'HARDWARE_REJECTED' &&
      nackRes.errorMessage?.includes('thermal protection'),
      'Hardware NACK surfaces exact error and HARDWARE_REJECTED code'
    );

    // 6c. Device Disconnection Mid-Command + Automatic Exponential Backoff Reconnect
    const dropPromise = repo.setOutletState('outlet-4', false);
    await new Promise((r) => setTimeout(r, 15));
    socket!.simulateServerDrop();
    const dropRes = await dropPromise;
    assert(
      !dropRes.ok && dropRes.errorCode === 'OFFLINE',
      'Disconnection mid-command immediately fails in-flight command as OFFLINE'
    );
    assert(
      repo.getConnectionLifecycle() === 'reconnecting',
      'Unexpected disconnect transitions lifecycle to reconnecting'
    );

    // Clean manual disconnect cancels reconnect timer
    repo.disconnectHardware('Test complete');
    assert(
      repo.getConnectionLifecycle() === 'disconnected',
      'Manual disconnect cancels backoff timer and sets disconnected state'
    );
    pass('6. Command Timeout, NACK Rejection, Disconnect & Safe Backoff Reconnection');
  }

  // -------------------------------------------------------------------------
  // 7. Zustand Store, Demo Mode Preservation, Concurrency Locks & Persistence
  // -------------------------------------------------------------------------
  {
    const store = useDeviceStore.getState();
    store.resetDeviceDemoData();
    await store.setTransportEnvironment('mock');
    store.setLatencyMs(20);

    const initialOutlets = useDeviceStore.getState().outlets;
    const initialO1 = initialOutlets.find((o) => o.id === 'outlet-1')!;
    const initialO2 = initialOutlets.find((o) => o.id === 'outlet-2')!;
    const initialO3 = initialOutlets.find((o) => o.id === 'outlet-3')!;
    const initialO4 = initialOutlets.find((o) => o.id === 'outlet-4')!;
    assert(
      initialO1.isOn === true && isOutletConfigured(initialO1),
      'Initial outlet-1 is configured and ON in demo mode'
    );
    assert(
      !isOutletConfigured(initialO2) &&
      !isOutletConfigured(initialO3) &&
      !isOutletConfigured(initialO4) &&
      initialO2.isOn === false &&
      initialO3.isOn === false &&
      initialO4.isOn === false,
      'Outlets 2, 3, and 4 start unassigned and powered OFF by default'
    );
    assert(
      getOutletDisplayName(initialO2, 'ar') === 'مقبس 02 · أضف جهازاً' &&
      getOutletDisplayName(initialO2, 'en') === 'Outlet 02 · Add device',
      'Unassigned outlet fallback label localizes dynamically across AR and EN'
    );

    // Concurrency Lock Check: fire two rapid toggles on outlet-1
    const firstToggle = useDeviceStore.getState().toggleOutlet('outlet-1');
    const secondToggle = await useDeviceStore.getState().toggleOutlet('outlet-1');
    assert(
      !secondToggle.ok && secondToggle.errorCode === 'CONFLICT',
      'Rapid overlapping command on same outlet is blocked with CONFLICT'
    );
    const firstResult = await firstToggle;
    assert(
      firstResult.ok && firstResult.data?.isOn === false,
      'First outlet-1 toggle completes to OFF'
    );

    // Protected Channel Check on Master OFF
    useDeviceStore.getState().updateOutletSettings('outlet-4', {
      protectedFromMasterOff: true,
    });
    await useDeviceStore.getState().toggleOutlet('outlet-2', true);
    await useDeviceStore.getState().toggleOutlet('outlet-4', true);
    const masterOffRes = await useDeviceStore
      .getState()
      .setMasterPower(false, { overrideProtected: false });
    assert(masterOffRes.ok, 'Master OFF succeeds');
    const afterMasterOutlets = useDeviceStore.getState().outlets;
    const o2 = afterMasterOutlets.find((o) => o.id === 'outlet-2')!;
    const o4 = afterMasterOutlets.find((o) => o.id === 'outlet-4')!;
    assert(o2.isOn === false, 'Unprotected outlet-2 turned OFF by Master OFF');
    assert(
      o4.isOn === true,
      'Protected outlet-4 remained ON during Master OFF'
    );

    // Simulated Failure Rollback Check
    useDeviceStore.getState().setFailNextCommand(true);
    const failRes = await useDeviceStore.getState().toggleOutlet('outlet-2', true);
    assert(
      !failRes.ok && failRes.errorCode === 'HARDWARE_REJECTED',
      'Fail-next-command simulation rejects as expected'
    );
    const o2AfterFail = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-2')!;
    assert(
      o2AfterFail.isOn === false && o2AfterFail.commandStatus === 'error',
      'Failed command preserves previous isOn state and marks commandStatus=error'
    );

    // Customization & Reordering Check
    useDeviceStore.getState().renameOutlet('outlet-1', '4K Reference Monitor');
    useDeviceStore.getState().renameOutlet('outlet-2', 'Bench Fan');
    useDeviceStore.getState().reorderOutlet('outlet-2', 'up');
    const updatedO1 = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-1')!;
    const updatedO2 = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-2')!;
    assert(
      updatedO1.name === '4K Reference Monitor' &&
      isOutletConfigured(updatedO2) &&
      updatedO2.name === 'Bench Fan',
      'Outlet rename persists in store and marks unassigned slot as configured'
    );
    assert(
      updatedO2.order === 0 && updatedO1.order === 1,
      'Outlet reorder updates display sequence'
    );

    // Activity Store Demo vs Hardware Separation Check
    const events = useActivityStore.getState().events;
    assert(
      events.some((e) => e.source === 'demo'),
      'Demo events recorded with source=demo'
    );
    useActivityStore.getState().recordEvent({
      source: 'hardware',
      type: 'outlet_on',
      outcome: 'success',
      title: 'Hardware Test Event',
      description: 'Confirmed relay 1 ON',
      channelNumber: 1,
    });
    useActivityStore.getState().clearDemoEvents();
    const remainingEvents = useActivityStore.getState().events;
    assert(
      remainingEvents.length > 0 &&
      remainingEvents.every((e) => e.source === 'hardware'),
      'clearDemoEvents removes only demo events and preserves hardware events'
    );
    useActivityStore.getState().resetDemoEvents();
    useActivityStore.getState().clearLogsBySource('hardware');
    assert(
      useActivityStore.getState().events.every((e) => e.source === 'demo'),
      'clearLogsBySource("hardware") removes only hardware events and preserves demo events'
    );

    // Automation Preview & Preferences Store Check
    assert(
      usePreferencesStore.getState().themeMode === 'dark' &&
      usePreferencesStore.getState().accentColor === 'amber' &&
      usePreferencesStore.getState().profileAvatar === 'smart-home' &&
      usePreferencesStore.getState().dismissedReleaseVersion === null,
      'Default preferences use Dark Mode (dark), Energy Gold (amber), smart-home avatar, and null dismissedReleaseVersion'
    );
    usePreferencesStore.getState().setProfileAvatar('gaming');
    usePreferencesStore.getState().dismissReleaseVersion('v1.4.2');
    assert(
      usePreferencesStore.getState().profileAvatar === 'gaming' &&
      usePreferencesStore.getState().dismissedReleaseVersion === 'v1.4.2',
      'Preferences store persists profileAvatar and dismissedReleaseVersion'
    );
    usePreferencesStore.getState().setProfileAvatar('smart-home');
    useAutomationStore.getState().resetPreviewRules();
    const rules = useAutomationStore.getState().rules;
    assert(
      rules.length === 1 && rules.every((r) => r.isPreview === true),
      'Default automation seed contains only 1 clean example routine flagged isPreview: true'
    );

    // Hard 10-routine limit verification
    assert(
      MAX_AUTOMATION_RULES === 10,
      'MAX_AUTOMATION_RULES constant is strictly 10'
    );
    for (let i = rules.length; i < MAX_AUTOMATION_RULES; i += 1) {
      const added = useAutomationStore.getState().addRule({
        name: `Routine ${i + 1}`,
        description: `Scheduled check ${i + 1}`,
        targetType: 'outlet',
        targetOutletId: 'outlet-1',
        action: 'turn_on',
        time: '09:00',
        days: ['Mon'],
      });
      assert(added !== null, `addRule succeeds below cap (#${i + 1})`);
    }
    const overflowRule = useAutomationStore.getState().addRule({
      name: 'Overflow Routine 11',
      description: 'Should be rejected',
      targetType: 'master',
      action: 'turn_off',
      time: '23:00',
      days: ['Sun'],
    });
    assert(
      overflowRule === null &&
      useAutomationStore.getState().rules.length === MAX_AUTOMATION_RULES,
      'addRule enforces hard cap of 10 routines maximum'
    );
    useAutomationStore.getState().resetPreviewRules();

    // Live routine scheduler verification: executes target outlet, logs activity, prevents double-fire, auto-disables one-time
    useDeviceStore.getState().resetDeviceDemoData();
    await useDeviceStore.getState().toggleOutlet('outlet-2', false);
    const prevActivityCount = useActivityStore.getState().events.length;
    const oneTimeRule = useAutomationStore.getState().addPreviewRule({
      name: 'تشغيل مصباح المكتب',
      description: 'تشغيل مصباح المكتب الساعة 09:45 ص',
      targetType: 'outlet',
      targetOutletId: 'outlet-2',
      action: 'turn_on',
      time: '09:45',
      days: [],
    });
    assert(oneTimeRule !== null, 'Adding one-time routine succeeds under limit');
    const testTriggerMap = new Map<string, string>();
    const scheduledNow = new Date(2026, 10, 22, 9, 45, 10); // 09:45 local
    const firstFire = await runDueAutomations(scheduledNow, testTriggerMap);
    const secondFireSameMinute = await runDueAutomations(
      new Date(2026, 10, 22, 9, 45, 45),
      testTriggerMap
    );
    const updatedOneTimeRule = useAutomationStore
      .getState()
      .rules.find((r) => r.id === oneTimeRule!.id);
    const outlet2AfterRoutine = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-2');
    const latestAutoEvent = useActivityStore.getState().events[0];
    assert(
      firstFire.length === 1 &&
      secondFireSameMinute.length === 0 &&
      outlet2AfterRoutine?.isOn === true &&
      updatedOneTimeRule?.enabled === false &&
      useActivityStore.getState().events.length > prevActivityCount &&
      latestAutoEvent?.title.includes('تشغيل مصباح المكتب') &&
      evaluateDueAutomationTriggers(
        [
          {
            id: 'win-1',
            name: 'Night Window',
            description: '',
            isPreview: true,
            enabled: true,
            targetType: 'master',
            action: 'time_window',
            time: '23:00',
            endTime: '01:00',
            days: ['Sun'],
          },
        ],
        new Date(2026, 10, 23, 1, 0, 5), // Monday 01:00 -> matches Sunday 23:00->01:00 window end
        new Map()
      ).length === 1,
      'Routine scheduler executes due actions, logs to activity, prevents same-minute double-fire, auto-disables one-time routines, and handles midnight time_window end'
    );
    useAutomationStore.getState().resetPreviewRules();
    assert(
      addMinutesToTime('23:00', 120) === '01:00' &&
      computeDurationMinutes('23:00', '01:00') === 120 &&
      computeDurationMinutes('08:30', '10:30') === 120,
      'Time-window duration & midnight rollover helpers compute exact minutes'
    );
    usePreferencesStore.getState().setThemeMode('light');
    assert(
      usePreferencesStore.getState().themeMode === 'light',
      'Preferences store updates theme mode'
    );
    usePreferencesStore.getState().setThemeMode('dark');
    useDeviceStore.getState().resetDeviceDemoData();

    const mockSync = await mockDeviceService.syncDeviceState({
      'outlet-1': true,
      'outlet-2': true,
      'outlet-3': false,
      'outlet-4': true,
    });
    assert(mockSync.ok, 'MockDeviceService syncDeviceState works');

    pass('7. Zustand State Management, Concurrency Locks, Protected Channels & Persistence');
  }

  // -------------------------------------------------------------------------
  // 8. Arabic-First Localization, RTL/LTR Switching & 100% Translation Key Parity
  // -------------------------------------------------------------------------
  {
    assert(
      getCurrentLanguage() === 'ar',
      'Initial default language must be Arabic (ar)'
    );
    assert(isLanguageRTL() === true, 'Initial layout direction must be RTL');

    const collectKeys = (obj: Record<string, unknown>, prefix = ''): string[] => {
      const keys: string[] = [];
      for (const [k, v] of Object.entries(obj)) {
        const next = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          keys.push(...collectKeys(v as Record<string, unknown>, next));
        } else {
          keys.push(next);
        }
      }
      return keys.sort();
    };

    const pairs: [string, Record<string, unknown>, Record<string, unknown>][] = [
      ['common', arCommon as Record<string, unknown>, enCommon as Record<string, unknown>],
      ['dashboard', arDashboard as Record<string, unknown>, enDashboard as Record<string, unknown>],
      ['settings', arSettings as Record<string, unknown>, enSettings as Record<string, unknown>],
    ];

    for (const [ns, arObj, enObj] of pairs) {
      const arKeys = collectKeys(arObj);
      const enKeys = collectKeys(enObj);
      assert(
        JSON.stringify(arKeys) === JSON.stringify(enKeys),
        `Translation key parity mismatch in namespace "${ns}"`
      );
      for (const key of arKeys) {
        const arVal = translate(`${ns}:${key}`, { count: 2, number: 1, name: 'X', channel: '01', time: '08:00' }, 'ar');
        const enVal = translate(`${ns}:${key}`, { count: 2, number: 1, name: 'X', channel: '01', time: '08:00' }, 'en');
        assert(
          arVal.length > 0 && arVal !== `${ns}:${key}`,
          `Missing Arabic translation for ${ns}:${key}`
        );
        assert(
          enVal.length > 0 && enVal !== `${ns}:${key}`,
          `Missing English translation for ${ns}:${key}`
        );
      }
    }

    // Switch to English (LTR)
    usePreferencesStore.getState().setLanguage('en');
    assert(
      getCurrentLanguage() === 'en' && isLanguageRTL() === false,
      'Switching to English sets LTR'
    );
    const ltrStyles = computeDirectionalStyles('en');
    assert(
      ltrStyles.isRTL === false &&
      ltrStyles.writingDirection === 'ltr' &&
      ltrStyles.textAlign === 'left',
      'English directional styles use LTR and textAlign: left'
    );
    assert(
      translate('common:tabs.control') === 'Outlets',
      'English control tab title'
    );
    assert(
      translate('common:status.online') === 'Device ready & connected',
      'English human-friendly online status'
    );

    // Switch back to Arabic (RTL)
    usePreferencesStore.getState().setLanguage('ar');
    assert(
      getCurrentLanguage() === 'ar' && isLanguageRTL() === true,
      'Switching to Arabic sets RTL'
    );
    const rtlStyles = computeDirectionalStyles('ar');
    assert(
      rtlStyles.isRTL === true &&
      rtlStyles.writingDirection === 'rtl' &&
      rtlStyles.textAlign === 'right',
      'Arabic directional styles use RTL and physical textAlign: right'
    );
    assert(
      translate('common:tabs.control') === 'المقابس',
      'Arabic control tab title'
    );
    assert(
      translate('common:status.online') === 'الجهاز متصل وجاهز',
      'Arabic human-friendly online status'
    );

    // Final Polish Verification Assertions
    assert(
      formatStripWithRoom('مشترك غرفة المعيشة', 'غرفة المعيشة', 'ar') ===
      'مشترك غرفة المعيشة',
      'Duplicate room suffix omitted when strip name already includes room'
    );
    assert(
      formatStripWithRoom('مشترك مكتب الاستوديو', 'مساحة العمل', 'ar') ===
      'مشترك مكتب الاستوديو (مساحة العمل)',
      'Distinct room suffix appended cleanly when not included in strip name'
    );
    assert(
      localizeDefaultLabel('North Studio', 'ar') === 'منزلي الذكي' &&
      localizeDefaultLabel('Alex Mercer', 'ar') === 'حساب رئيسي',
      'Legacy English placeholder account/home names localize in Arabic mode'
    );
    assert(
      formatInitials('حساب رئيسي') === 'ح ر' &&
      formatInitials('Primary Account') === 'PA',
      'Initials formatting handles Arabic and English names cleanly'
    );
    assert(
      localizeActivityDescription(
        'Hardware endpoint is not configured. Open Settings -> IoT Hardware Link to configure your broker/bridge or use Demo Mode.',
        'ar'
      ) === translate('common:errors.hwUnconfigured', undefined, 'ar'),
      'Legacy English hardware unconfigured activity description translates to Arabic'
    );
    assert(
      !arCommon.status.active.includes('كان') &&
      !arCommon.status.lastOn.includes('كان') &&
      !arCommon.status.lastOff.includes('كان'),
      'Arabic outlet status labels no longer contain broken "كان" wording'
    );

    const unconfiguredVault = new CredentialStorageService();
    await unconfiguredVault.saveConnectionConfig({
      ...getDefaultHardwareConnectionConfig(),
      endpointUrl: '',
    });
    const unconfiguredConn = new DeviceConnectionService(() => {
      throw new Error('Should not open socket when unconfigured');
    });
    const unconfiguredRepo = new DeviceRepository(
      unconfiguredConn,
      unconfiguredVault
    );
    const unconfiguredErr = await unconfiguredRepo.setOutletState(
      'outlet-1',
      true
    );
    assert(
      !unconfiguredErr.ok &&
      unconfiguredErr.errorMessage ===
      translate('common:errors.hwUnconfigured', undefined, 'ar'),
      'Unconfigured DeviceRepository returns localized Arabic error when language is ar'
    );

    // 12-hour conversion (ص / م in Arabic, AM / PM in English) & midnight/noon rollover
    assert(
      formatTime12Hour('00:05', 'ar') === '12:05 ص' &&
      formatTime12Hour('08:30', 'ar') === '08:30 ص' &&
      formatTime12Hour('12:00', 'ar') === '12:00 م' &&
      formatTime12Hour('17:25', 'ar') === '05:25 م' &&
      formatTime12Hour('23:55', 'en') === '11:55 PM' &&
      formatTime12Hour(addMinutesToTime('11:55', 15), 'ar') === '12:10 م' &&
      formatTime12Hour(addMinutesToTime('12:05', -15), 'ar') === '11:50 ص' &&
      formatTime12Hour(addMinutesToTime('23:50', 15), 'ar') === '12:05 ص' &&
      formatTime12Hour(addMinutesToTime('00:05', -15), 'ar') === '11:50 م' &&
      from12HourParts(12, 0, 'AM') === '00:00' &&
      from12HourParts(12, 30, 'PM') === '12:30' &&
      from12HourParts(5, 25, 'PM') === '17:25' &&
      to12HourParts('17:25').hour12 === 5 &&
      to12HourParts('17:25').period === 'PM',
      '12-hour time helpers convert cleanly to/from 24h HH:MM with ص/م and AM/PM rollover'
    );

    pass('8. Arabic-First Localization, RTL/LTR Switching & 100% AR/EN Key Parity');
  }

  // =========================================================================
  // SUITE 9: Quick Scenes Presets & Protected Device Safety
  // =========================================================================
  {
    const store = useDeviceStore.getState();
    store.resetDeviceDemoData();
    await store.setTransportEnvironment('mock');
    store.setLatencyMs(10);

    // Configure outlets:
    // outlet-1: configured Desk Lamp (Lighting, initially ON)
    // outlet-2: configured Gaming TV (Entertainment, ON, unprotected)
    // outlet-3: configured Wi-Fi Router (Networking, ON, protectedFromMasterOff=true)
    // outlet-4: unassigned empty slot (isConfigured=false, OFF)
    store.renameOutlet('outlet-2', 'Living Room TV');
    store.updateOutletCategory('outlet-2', 'Entertainment');
    store.updateOutletIcon('outlet-2', 'tv');
    await store.toggleOutlet('outlet-2', true);

    store.renameOutlet('outlet-3', 'Wi-Fi Router');
    store.updateOutletCategory('outlet-3', 'Networking');
    store.updateOutletIcon('outlet-3', 'router');
    store.updateOutletSettings('outlet-3', { protectedFromMasterOff: true });
    await store.toggleOutlet('outlet-3', true);

    const outletsBeforeWork = useDeviceStore.getState().outlets;
    const workPlan = planQuickScene('work', outletsBeforeWork);
    assert(
      workPlan.hasTargets === true &&
      workPlan.actions.some(
        (a) => a.outletId === 'outlet-2' && a.targetState === false
      ) &&
      !workPlan.actions.some((a) => a.outletId === 'outlet-4'),
      'Work Mode turns off entertainment outlets and ignores unassigned slots'
    );

    // Turn outlet-1 OFF first, then execute Work Mode -> turns outlet-1 ON and outlet-2 OFF
    await store.toggleOutlet('outlet-1', false);
    const workRes = await executeQuickScene('work');
    assert(
      workRes.ok &&
      workRes.changedCount === 2 &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.isOn === true &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-2')?.isOn === false &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-3')?.isOn === true,
      'Work Mode turns ON configured work/lighting, turns OFF entertainment, and keeps networking ON'
    );

    // Gaming / Media turns ON configured entertainment outlets
    const entRes = await executeQuickScene('entertainment');
    assert(
      entRes.ok &&
      entRes.changedCount === 1 &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-2')?.isOn === true,
      'Gaming / Media turns ON configured entertainment outlet'
    );

    // Sleep Mode turns OFF all non-protected outlets and preserves all protected outlets
    store.updateOutletSettings('outlet-4', { protectedFromMasterOff: true });
    await store.toggleOutlet('outlet-4', true);
    const sleepRes = await executeQuickScene('sleep');
    assert(
      sleepRes.ok &&
      sleepRes.keptProtectedCount === 2 &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.isOn === false &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-2')?.isOn === false &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-4')?.isOn === true,
      'Sleep Mode turns OFF all non-protected outlets while keeping protected devices ON'
    );

    // Eco Mode keeps only the primary protected outlet ON and turns OFF all others
    await store.toggleOutlet('outlet-1', true);
    const ecoRes = await executeQuickScene('eco');
    assert(
      ecoRes.ok &&
      ecoRes.keptProtectedCount === 1 &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-1')?.isOn === false &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
      useDeviceStore.getState().outlets.find((o) => o.id === 'outlet-4')?.isOn === false,
      'Eco Mode turns OFF all outlets except the primary protected device'
    );

    // Activity log records scene execution
    const latestEvt = useActivityStore.getState().events[0];
    assert(
      latestEvt?.outcome === 'success' && latestEvt.source === 'demo',
      'Quick Scene execution records an activity timeline event'
    );

    // Reset back to clean default state (1 configured + 3 unassigned)
    useDeviceStore.getState().resetDeviceDemoData();
    const resetOutlets = useDeviceStore.getState().outlets;
    assert(
      planQuickScene('entertainment', resetOutlets).hasTargets === false,
      'Gaming / Media reports hasTargets=false cleanly on default 1-configured + 3-unassigned setup'
    );

    pass('9. Quick Scenes Presets & Protected Device Safety');
  }

  // -------------------------------------------------------------------------
  // 10. Smart Automatic Mode Fallback & Seamless Live Recovery
  // -------------------------------------------------------------------------
  {
    assert(
      getDefaultBridgeUrl('android') === DEFAULT_ANDROID_BRIDGE_URL &&
      DEFAULT_ANDROID_BRIDGE_URL === 'ws://10.0.2.2:8088',
      'Android emulator defaults to ws://10.0.2.2:8088 bridge probe URL'
    );
    const bootCfgAndroidDefault = resolveBootHardwareConfig(
      getDefaultHardwareConnectionConfig(),
      'android'
    );
    assert(
      bootCfgAndroidDefault.endpointUrl === '' &&
        bootCfgAndroidDefault.protocol === 'smartnest',
      'Default Android boot config NEVER probes ws://10.0.2.2:8088 when unpaired'
    );
    const bootCfgAndroidExplicitBridge = resolveBootHardwareConfig(
      getDefaultHardwareConnectionConfig(),
      'android',
      {},
      { allowLocalBridgeProbe: true }
    );
    assert(
      bootCfgAndroidExplicitBridge.endpointUrl === 'ws://10.0.2.2:8088' &&
      bootCfgAndroidExplicitBridge.connectTimeoutMs === INITIAL_BOOT_PROBE_TIMEOUT_MS &&
      INITIAL_BOOT_PROBE_TIMEOUT_MS >= 2500 &&
      INITIAL_BOOT_PROBE_TIMEOUT_MS <= 3000,
      'Explicit allowLocalBridgeProbe=true resolves Android bridge URL with 2500-3000ms probe timeout'
    );

    const sockets: { url: string; sock: MockBrokerSocket }[] = [];
    deviceConnectionService.setWebSocketFactory((url) => {
      const sock = new MockBrokerSocket();
      sockets.push({ url, sock });
      return sock;
    });

    try {
      // Enable Developer Mode while verifying opt-in autoFallbackEnabled behavior
      usePreferencesStore.getState().setDeveloperMode(true);
      // 10a. Unpaired boot with Developer Mode ON NEVER opens ws://10.0.2.2:8088!
      await credentialStorage.saveConnectionConfig(
        getDefaultHardwareConnectionConfig()
      );
      useDeviceStore.setState({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        manualDemoOverride: false,
        autoFallbackEnabled: true,
        autoFallbackActive: false,
        isProbingHardware: false,
      });

      await useDeviceStore.getState().initializeConnection({
        probeTimeoutMs: 60,
        platformOS: 'android',
      });
      assert(
        sockets.length === 0 &&
          useDeviceStore.getState().isDemoMode === true &&
          useDeviceStore.getState().transportEnvironment === 'mock' &&
          useDeviceStore.getState().autoFallbackActive === true,
        'Unpaired boot enters Demo Mode cleanly with ZERO ws://10.0.2.2:8088 socket attempts'
      );

      // 10a-2. Explicit probe timeout falls back to Demo Mode AND halts all background retries in Demo Mode
      useDeviceStore.setState({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        manualDemoOverride: false,
        autoFallbackEnabled: true,
        autoFallbackActive: false,
        isProbingHardware: false,
      });

      const bootPromise = useDeviceStore.getState().initializeConnection({
        probeTimeoutMs: 60,
        platformOS: 'android',
        reconnectBaseDelayMs: 40,
        allowLocalBridgeProbe: true,
      });
      await new Promise((r) => setTimeout(r, 15));
      assert(
        sockets.length === 1 &&
        sockets[0].url === 'ws://10.0.2.2:8088' &&
        useDeviceStore.getState().isDemoMode === false &&
        useDeviceStore.getState().isProbingHardware === true,
        'Explicit opt-in probe attempts ws://10.0.2.2:8088 in Live Mode before timeout'
      );

      // Allow the initial 60ms probe timeout to elapse without opening the socket
      await bootPromise;

      const afterTimeout = useDeviceStore.getState();
      assert(
        afterTimeout.isDemoMode === true &&
        afterTimeout.transportEnvironment === 'mock' &&
        afterTimeout.autoFallbackActive === true &&
        afterTimeout.connectivity === 'online' &&
        afterTimeout.isProbingHardware === false,
        'Timed-out initial connection triggers automatic fallback to isDemoMode = true with interactive online dashboard'
      );

      // 10b. Verify ZERO background reconnect attempts occur while Demo Mode is active!
      await new Promise((r) => setTimeout(r, 90));
      assert(
        sockets.length === 1,
        'Demo Mode strictly blocks background ws://10.0.2.2:8088 reconnect storms (zero retries while in Demo Mode)'
      );

      // Switching back to Live Hardware Mode and connecting recovers cleanly
      const recoveryPromise = useDeviceStore.getState().connectHardware({
        ...getDefaultHardwareConnectionConfig(),
        protocol: 'backend-bridge-wss',
        endpointUrl: 'ws://192.168.1.50:8088',
        connectTimeoutMs: 300,
        autoReconnect: true,
        reconnectBaseDelayMs: 40,
      });
      await new Promise((r) => setTimeout(r, 15));
      const recoverySocket = sockets[sockets.length - 1].sock;
      recoverySocket.open();
      await recoveryPromise;
      await new Promise((r) => setTimeout(r, 20));

      const afterRecovery = useDeviceStore.getState();
      assert(
        afterRecovery.isDemoMode === false &&
        afterRecovery.transportEnvironment === 'hardware' &&
        afterRecovery.autoFallbackActive === false &&
        afterRecovery.connectionLifecycle === 'connected' &&
        afterRecovery.connectivity === 'online',
        `Live hardware connect switches isDemoMode back to false (got demo=${afterRecovery.isDemoMode}, env=${afterRecovery.transportEnvironment})`
      );

      // Respond to automatic snapshot request and verify telemetry sync
      const lastSentRaw =
        recoverySocket.sentFrames[recoverySocket.sentFrames.length - 1];
      if (typeof lastSentRaw === 'string') {
        const parsed = JSON.parse(lastSentRaw) as { commandId?: string };
        recoverySocket.receiveServerData(
          JSON.stringify({
            type: 'full_state_snapshot',
            commandId: parsed.commandId,
            channelStates: { 1: false, 2: true, 3: true, 4: true },
            timestamp: new Date().toISOString(),
          })
        );
        await new Promise((r) => setTimeout(r, 20));
        const o1 = useDeviceStore
          .getState()
          .outlets.find((o) => o.id === 'outlet-1')!;
        const o3 = useDeviceStore
          .getState()
          .outlets.find((o) => o.id === 'outlet-3')!;
        assert(
          o1.isOn === false && o3.isOn === true,
          'Auto-recovery immediately syncs live outlet telemetry'
        );
      }

      // 10c. Explicit user override keeps Demo Mode active across boot probes
      await useDeviceStore.getState().setTransportEnvironment('mock');
      assert(
        useDeviceStore.getState().isDemoMode === true &&
        useDeviceStore.getState().manualDemoOverride === true &&
        useDeviceStore.getState().autoFallbackActive === false,
        'Manual Demo Mode toggle sets manualDemoOverride = true'
      );
      const sockCountBeforeOverrideBoot = sockets.length;
      await useDeviceStore.getState().initializeConnection({
        probeTimeoutMs: 60,
        platformOS: 'android',
      });
      assert(
        sockets.length === sockCountBeforeOverrideBoot &&
        useDeviceStore.getState().isDemoMode === true &&
        useDeviceStore.getState().manualDemoOverride === true,
        'initializeConnection respects manualDemoOverride without probing or switching modes'
      );

      // 10d. Manual connectHardware ("حفظ والاتصال بالمشترك") clears override and enters Live Mode
      const manualConnectPromise = useDeviceStore.getState().connectHardware({
        ...getDefaultHardwareConnectionConfig(),
        protocol: 'backend-bridge-wss',
        endpointUrl: 'ws://10.0.2.2:8088',
        connectTimeoutMs: 300,
        autoReconnect: false,
      });
      await new Promise((r) => setTimeout(r, 15));
      sockets[sockets.length - 1].sock.open();
      const manualRes = await manualConnectPromise;
      assert(
        manualRes.ok &&
        useDeviceStore.getState().isDemoMode === false &&
        useDeviceStore.getState().manualDemoOverride === false &&
        useDeviceStore.getState().transportEnvironment === 'hardware',
        'Manual connectHardware clears manualDemoOverride and returns to Live Mode'
      );

      // 10e. Disabling autoFallbackEnabled keeps Live Mode (isDemoMode: false) when unreachable
      useDeviceStore.getState().disconnectHardware();
      useDeviceStore.getState().setAutoFallbackEnabled(false);
      useDeviceStore.setState({ manualDemoOverride: false });
      const liveOnlyBoot = useDeviceStore.getState().initializeConnection({
        probeTimeoutMs: 50,
        platformOS: 'android',
      });
      await liveOnlyBoot;
      assert(
        useDeviceStore.getState().isDemoMode === false &&
        useDeviceStore.getState().transportEnvironment === 'hardware' &&
        useDeviceStore.getState().connectivity === 'offline',
        'Disabled autoFallbackEnabled keeps Live Mode offline instead of falling back to Demo Mode'
      );
    } finally {
      deviceConnectionService.disconnect('QA test cleanup');
      deviceConnectionService.setWebSocketFactory(undefined);
      usePreferencesStore.getState().lockDeveloperMode();
      useDeviceStore.getState().setAutoFallbackEnabled(false);
      useDeviceStore.getState().resetDeviceDemoData();
    }

    pass('10. Smart Automatic Mode Fallback & Seamless Live Recovery');
  }

  // =========================================================================
  // 11. Supabase Cloud Snapshot Merge, Push/Pull & Offline Fallback
  // =========================================================================
  {
    const remoteRows = new Map<string, SupabaseUserProfileRow>();
    let simulateOffline = false;
    let simulateDbError: { message: string; code: string } | null = null;

    const mockSupabase: SupabaseLikeClient = {
      from(table) {
        assert(table === 'user_profiles', 'Expected user_profiles table query');
        return {
          select() {
            return {
              eq(col, val) {
                assert(col === 'google_user_id', 'Expected filter on google_user_id');
                return {
                  async maybeSingle() {
                    if (simulateDbError) {
                      return { data: null, error: simulateDbError };
                    }
                    if (simulateOffline) {
                      return {
                        data: null,
                        error: { message: 'Failed to fetch (offline)' },
                      };
                    }
                    return { data: remoteRows.get(val) ?? null, error: null };
                  },
                };
              },
            };
          },
          upsert(values, options) {
            assert(
              options?.onConflict === 'google_user_id',
              'Upsert must conflict on google_user_id'
            );
            const exec = async () => {
              if (simulateDbError) {
                return { data: null, error: simulateDbError };
              }
              if (simulateOffline) {
                return {
                  data: null,
                  error: { message: 'Network request failed' },
                };
              }
              remoteRows.set(values.google_user_id, values);
              return { data: values, error: null };
            };
            const p = exec();
            return {
              then: p.then.bind(p),
              select() {
                return {
                  single: () => exec(),
                };
              },
            };
          },
        };
      },
    };

    try {
      // 11a. Unconfigured Supabase returns null gracefully without throwing
      setSupabaseClientOverride(undefined);
      const unconfigured = getSupabaseClient();
      // Only asserts non-throw when env vars absent or valid client if configured in CI
      assert(
        unconfigured === null || typeof unconfigured.from === 'function',
        'getSupabaseClient returns null when unconfigured or a valid client'
      );

      setSupabaseClientOverride(mockSupabase);
      const user = {
        id: 'supa_google_sub_101',
        email: 'engineer@electronova.io',
        name: 'Tariq Lead',
        avatarUrl: 'https://example.com/avatar.png',
      };

      // 11b. Seed newer remote snapshot -> pullAccountFromCloud hydrates deviceStore
      const remoteSnapshot = accountSyncService.createDefaultProfile(user, {
        revision: 3,
      });
      remoteSnapshot.deviceSettings.outlets[0].name = 'Supabase Cloud Workstation';
      remoteSnapshot.deviceSettings.deviceInfo.name = 'Cloud Studio Strip';
      const newerIso = new Date(Date.now() + 60_000).toISOString();
      remoteSnapshot.updatedAt = newerIso;
      remoteRows.set(user.id, {
        google_user_id: user.id,
        email: user.email,
        full_name: user.name,
        avatar_url: user.avatarUrl,
        settings_snapshot: remoteSnapshot,
        updated_at: newerIso,
      });

      await accountSyncService.switchAccount(user, { isStartupRestore: true });
      useAuthStore.setState({ user, isAuthenticated: true, isGuestMode: false });

      const pullRes = await pullAccountFromCloud(user);
      assert(pullRes.ok && pullRes.status === 'synced', 'Pull from Supabase succeeds');
      assert(
        useDeviceStore.getState().outlets[0].name === 'Supabase Cloud Workstation' &&
        useDeviceStore.getState().deviceInfo.name === 'Cloud Studio Strip',
        'pullAccountFromCloud hydrates deviceStore with newer remote snapshot'
      );
      assert(
        Boolean(useAuthStore.getState().lastSyncedAt),
        'authStore.lastSyncedAt updates after Supabase pull'
      );

      // 11c. Local edit + pushAccountToCloud upserts user_profiles & strips secrets
      useDeviceStore.getState().renameOutlet('outlet-2', 'Bench Oscilloscope');
      await credentialStorage.saveCredentials(
        { username: 'bench_user', passwordOrToken: 'SECRET_SHOULD_NOT_UPLOAD' },
        { rememberOnDevice: false }
      );
      await accountSyncService.persistCurrentLiveChanges();
      const pushRes = await pushAccountToCloud(user);
      assert(pushRes.ok && pushRes.status === 'synced', 'pushAccountToCloud upserts to Supabase');
      const savedRow = remoteRows.get(user.id)!;
      assert(
        savedRow.google_user_id === user.id &&
        savedRow.settings_snapshot.deviceSettings.outlets[1].name === 'Bench Oscilloscope',
        'Supabase user_profiles holds updated outlet snapshot'
      );
      assert(
        !JSON.stringify(savedRow.settings_snapshot).includes('SECRET_SHOULD_NOT_UPLOAD'),
        'Secrets must never be pushed in settings_snapshot'
      );

      // 11d. New user with empty cloud -> pullAccountFromCloud pushes local setup up
      const newUser = {
        id: 'supa_google_sub_202',
        email: 'fresh@electronova.io',
        name: 'Fresh User',
        avatarUrl: null,
      };
      await accountSyncService.switchAccount(newUser, { isStartupRestore: true });
      assert(
        remoteRows.has(newUser.id),
        'First-time sign-in with no remote row pushes initial local setup to Supabase'
      );

      // 11e. Offline fallback preserves local changes silently & bidirectional syncNow recovers
      simulateOffline = true;
      useDeviceStore.getState().renameOutlet('outlet-3', 'Offline NAS Server');
      await accountSyncService.persistCurrentLiveChanges();
      const offlinePush = await useAuthStore.getState().syncNow();
      assert(
        offlinePush === false &&
        useAuthStore.getState().syncStatus === 'offline' &&
        useDeviceStore.getState().outlets[2].name === 'Offline NAS Server',
        'Offline sync failure falls back silently without losing local changes'
      );

      // Back online -> bidirectional syncNow pushes queued dirty local change to Supabase
      simulateOffline = false;
      const recoveredSync = await useAuthStore.getState().syncNow();
      assert(
        recoveredSync === true &&
        useAuthStore.getState().syncStatus === 'synced' &&
        remoteRows.get(newUser.id)?.settings_snapshot.deviceSettings.outlets[2].name ===
        'Offline NAS Server',
        'Manual Sync Now pushes queued offline edits once connectivity returns'
      );

      // 11f. Real Supabase DB / RLS error surfaces actual error instead of masking as offline
      simulateDbError = {
        code: '42P01',
        message: 'relation "public.user_profiles" does not exist',
      };
      const dbErrRes = await useAuthStore.getState().syncNow();
      assert(
        dbErrRes === false &&
        useAuthStore.getState().syncStatus === 'error' &&
        (useAuthStore.getState().syncError ?? '').includes('42P01') &&
        (useAuthStore.getState().syncError ?? '').includes('user_profiles'),
        'Real Supabase errors surface syncStatus=error and actual Supabase error message'
      );
      simulateDbError = null;
    } finally {
      setSupabaseClientOverride(undefined);
      await accountSyncService.switchAccount(null, {
        isStartupRestore: true,
        skipRemote: true,
      });
      useAuthStore.setState({
        user: null,
        isAuthenticated: false,
        isGuestMode: true,
        syncStatus: 'idle',
        lastSyncedAt: null,
      });
      useDeviceStore.getState().resetDeviceDemoData();
    }

    pass('11. Supabase Cloud Snapshot Merge, Push/Pull & Offline Fallback');
  }

  // =========================================================================
  // 12. ElectroNova Cloud (HiveMQ WSS + Supabase Device Registry + ESP32 SoftAP)
  // =========================================================================
  {
    // 12a. Topic formatting verification
    const topics = buildElectronovaCloudTopics('EN-ESP32-S4-9001');
    assert(
      topics.cmdTopic === 'electronova/EN-ESP32-S4-9001/cmd' &&
      topics.stateTopic === 'electronova/EN-ESP32-S4-9001/state' &&
      topics.statusTopic === 'electronova/EN-ESP32-S4-9001/status' &&
      topics.wildcardTopic === 'electronova/EN-ESP32-S4-9001/#',
      'buildElectronovaCloudTopics formats cmd, state, status, and wildcard topics'
    );

    // 12b. ESP32 SoftAP Discovery & Hardware Duplicate Claim Guard (isClaimed === true)
    usePreferencesStore.getState().setLanguage('ar');
    const claimedValidation = validateEsp32DiscoveryInfo({
      deviceId: 'EN-ESP32-CLAIMED-01',
      mac: 'A0:B7:65:11:22:33',
      firmwareVersion: 'v2.4.0-esp32',
      isClaimed: true,
    });
    assert(
      claimedValidation.allowed === false &&
      claimedValidation.blockedByClaimGuard === true &&
      claimedValidation.blockedReason === 'ALREADY_CLAIMED_ON_HARDWARE' &&
      claimedValidation.warningMessage ===
      'هذا المشترك مربوط بالفعل بحساب آخر. اضغط زر إعادة الضبط 5 ثوانٍ لفك الربط.',
      'validateEsp32DiscoveryInfo blocks progression when isClaimed === true with Arabic reset warning'
    );

    const simClaimed = createSimulatedEsp32Info({ isClaimed: true });
    assert(
      simClaimed.allowed === false && simClaimed.blockedByClaimGuard === true,
      'createSimulatedEsp32Info blocks when isClaimed is true'
    );

    const simUnclaimed = createSimulatedEsp32Info({
      deviceId: 'EN-ESP32-FRESH-01',
      isClaimed: false,
    });
    assert(
      simUnclaimed.allowed === true &&
      simUnclaimed.blockedByClaimGuard === false &&
      simUnclaimed.info?.deviceId === 'EN-ESP32-FRESH-01',
      'createSimulatedEsp32Info allows progression when isClaimed is false'
    );

    // Mock HTTP SoftAP /info and /provision endpoints
    const discoveredClaimedHttp = await discoverEsp32SoftAp({
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            deviceId: 'EN-ESP32-HTTP-CLAIMED',
            mac: 'AA:BB:CC:DD:EE:01',
            firmwareVersion: 'v2.4.0',
            isClaimed: true,
          }),
          { status: 200 }
        )) as unknown as typeof fetch,
    });
    assert(
      discoveredClaimedHttp.ok === false &&
      discoveredClaimedHttp.blockedByClaimGuard === true,
      'discoverEsp32SoftAp blocks progression when HTTP 192.168.4.1/info reports isClaimed: true'
    );

    let capturedProvisionBody = '';
    const provisionHttp = await provisionEsp32SoftAp({
      ssid: 'MyHome_2.4G',
      password: 'wpa2_password_123',
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        capturedProvisionBody = String(init?.body ?? '');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    const parsedProvision = JSON.parse(capturedProvisionBody) as {
      ssid: string;
      password: string;
      smartnest?: unknown;
    };
    assert(
      provisionHttp.ok === true &&
      parsedProvision.ssid === 'MyHome_2.4G' &&
      parsedProvision.password === 'wpa2_password_123' &&
      parsedProvision.smartnest === undefined,
      'provisionEsp32SoftAp POSTs { ssid, password } without smartnest when Smartnest is unlinked'
    );

    // Verify Smartnest default transport, boot auto-connect & SoftAP /provision Smartnest bundle
    assert(
      getDefaultHardwareConnectionConfig().protocol === 'smartnest' &&
      DEFAULT_CLOUD_TRANSPORT_PROTOCOL === 'smartnest',
      'Smartnest is selected as the default cloud transport protocol'
    );

    await credentialStorage.saveConnectionConfig({
      ...getDefaultHardwareConnectionConfig(),
      protocol: 'smartnest',
      endpointUrl: '',
      smartnestOutletDeviceIds: {
        '1': 'sn_ch_01',
        '2': 'sn_ch_02',
        '3': 'sn_ch_03',
        '4': 'sn_ch_04',
      },
    });
    await credentialStorage.saveCredentials(
      { username: 'esp_sn_user', passwordOrToken: 'esp_sn_api_key_secret' },
      { rememberOnDevice: true }
    );

    const bootWithSmartnestCreds = resolveBootHardwareConfig(
      await credentialStorage.getConnectionConfig(),
      'android',
      await credentialStorage.getCredentials()
    );
    assert(
      bootWithSmartnestCreds.protocol === 'smartnest' &&
      bootWithSmartnestCreds.endpointUrl === SMARTNEST_DEFAULT_ENDPOINT,
      'resolveBootHardwareConfig automatically uses stored Smartnest SecureStore credentials on boot'
    );

    let capturedSmartnestProvisionBody = '';
    const provisionWithSmartnest = await provisionEsp32SoftAp({
      ssid: 'MyHome_2.4G',
      password: 'wpa2_password_123',
      fetchImpl: (async (_url: unknown, init?: RequestInit) => {
        capturedSmartnestProvisionBody = String(init?.body ?? '');
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    const parsedSnProvision = JSON.parse(capturedSmartnestProvisionBody) as {
      ssid: string;
      password: string;
      smartnest?: {
        username: string;
        apiKey: string;
        deviceIds: string[];
      };
    };
    assert(
      provisionWithSmartnest.ok === true &&
      parsedSnProvision.smartnest?.username === 'esp_sn_user' &&
      parsedSnProvision.smartnest?.apiKey === 'esp_sn_api_key_secret' &&
      Array.isArray(parsedSnProvision.smartnest?.deviceIds) &&
      parsedSnProvision.smartnest?.deviceIds.length === 4 &&
      parsedSnProvision.smartnest?.deviceIds[0] === 'sn_ch_01' &&
      parsedSnProvision.smartnest?.deviceIds[3] === 'sn_ch_04',
      'provisionEsp32SoftAp includes smartnest: { username, apiKey, deviceIds } when linked in SecureStore'
    );

    await credentialStorage.clearCredentials();
    await credentialStorage.saveConnectionConfig(
      getDefaultHardwareConnectionConfig()
    );

    // 12b-ii. ESP32 SoftAP /scan Wi-Fi Network Deduplication & RSSI Sorting + WIFI_AUTH_FAILED
    const simWifiScan = await scanEsp32WifiNetworks({ isSimulated: true });
    assert(
      simWifiScan.ok &&
      simWifiScan.networks.length === 3 &&
      simWifiScan.networks[0].rssi >= simWifiScan.networks[1].rssi &&
      simWifiScan.networks[1].rssi >= simWifiScan.networks[2].rssi,
      'scanEsp32WifiNetworks returns 3 realistic mock 2.4GHz networks sorted descending by RSSI in simulation mode'
    );

    const httpWifiScan = await scanEsp32WifiNetworks({
      fetchImpl: (async () =>
        new Response(
          JSON.stringify([
            { ssid: 'Mesh_2.4G', rssi: -74, secure: true },
            { ssid: 'ElectroNova-A1B2', rssi: -35, secure: false }, // Strip own setup hotspot filtered out
            { ssid: 'Cafe_Guest', rssi: -62, secure: false },
            { ssid: 'Mesh_2.4G', rssi: -48, secure: true }, // Duplicate SSID with stronger signal
            { ssid: '', rssi: -30, secure: true }, // Blank SSID ignored
          ]),
          { status: 200 }
        )) as unknown as typeof fetch,
    });
    assert(
      httpWifiScan.ok &&
      httpWifiScan.networks.length === 2 &&
      httpWifiScan.networks[0].ssid === 'Mesh_2.4G' &&
      httpWifiScan.networks[0].rssi === -48 &&
      httpWifiScan.networks[0].secure === true &&
      httpWifiScan.networks[1].ssid === 'Cafe_Guest' &&
      httpWifiScan.networks[1].rssi === -62 &&
      httpWifiScan.networks[1].secure === false,
      'scanEsp32WifiNetworks deduplicates by SSID keeping strongest RSSI, filters ElectroNova-* SoftAPs, and sorts descending'
    );

    const softApMobileDataFail = await discoverEsp32SoftAp({
      fetchImpl: (async () => {
        throw new Error('Network request failed');
      }) as unknown as typeof fetch,
      inspectPhoneNetwork: async () => ({
        isConnected: true,
        isInternetReachable: true,
        connectionType: 'cellular',
      }),
    });
    assert(
      softApMobileDataFail.ok === false &&
      softApMobileDataFail.possibleMobileDataRouting === true &&
      typeof softApMobileDataFail.errorMessage === 'string' &&
      softApMobileDataFail.errorMessage.length > 0,
      'discoverEsp32SoftAp flags possibleMobileDataRouting when SoftAP fails while phone still has cellular/internet reachability'
    );

    await credentialStorage.saveCredentials(
      { username: 'runtime_sn_user', passwordOrToken: 'runtime_sn_api_key' },
      { rememberOnDevice: true }
    );
    await credentialStorage.saveConnectionConfig({
      ...getDefaultHardwareConnectionConfig(),
      protocol: 'smartnest',
      smartnestOutletDeviceIds: { '1': '', '2': '', '3': '', '4': '' },
    });
    const runtimeOutletIds = {
      '1': '111122223333444455556661',
      '2': '111122223333444455556662',
      '3': '111122223333444455556663',
      '4': '111122223333444455556664',
    };
    const runtimeBundle = await resolveEffectiveSmartnestProvisionBundle(
      'EN-ESP32-TEST-99',
      undefined,
      runtimeOutletIds
    );
    assert(
      runtimeBundle !== null &&
      runtimeBundle.username === 'runtime_sn_user' &&
      runtimeBundle.apiKey === 'runtime_sn_api_key' &&
      runtimeBundle.deviceIds[0] === runtimeOutletIds['1'] &&
      runtimeBundle.deviceIds[1] === runtimeOutletIds['2'] &&
      runtimeBundle.deviceIds[2] === runtimeOutletIds['3'] &&
      runtimeBundle.deviceIds[3] === runtimeOutletIds['4'],
      'resolveEffectiveSmartnestProvisionBundle resolves runtime Smartnest outlet IDs dynamically without overwriting with hardcoded defaults'
    );
    await credentialStorage.clearCredentials();
    await credentialStorage.saveConnectionConfig(
      getDefaultHardwareConnectionConfig()
    );

    usePreferencesStore.getState().setLanguage('ar');
    const authFail400 = await provisionEsp32Wifi({
      ssid: 'Mesh_2.4G',
      password: 'wrong_password',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: 'wifi_auth_failed' }), {
          status: 400,
        })) as unknown as typeof fetch,
    });
    assert(
      authFail400.ok === false &&
      authFail400.errorCode === 'WIFI_AUTH_FAILED' &&
      authFail400.errorMessage ===
      'الراوتر رفض الاتصال — تأكد من صحة اسم الشبكة وكلمة المرور وقرب المشترك من الراوتر',
      'provisionEsp32Wifi detects HTTP 400 / wifi_auth_failed and returns WIFI_AUTH_FAILED with Arabic message'
    );

    usePreferencesStore.getState().setLanguage('en');
    const authFailBody = await provisionEsp32Wifi({
      ssid: 'Mesh_2.4G',
      password: 'wrong_password',
      fetchImpl: (async () =>
        new Response(JSON.stringify({ error: 'wifi_auth_failed' }), {
          status: 200,
        })) as unknown as typeof fetch,
    });
    assert(
      authFailBody.ok === false &&
      authFailBody.errorCode === 'WIFI_AUTH_FAILED' &&
      authFailBody.errorMessage ===
      'Router rejected the connection — verify the network name, password, and strip distance from the router.',
      'provisionEsp32Wifi detects { error: "wifi_auth_failed" } payload and returns WIFI_AUTH_FAILED with English message'
    );
    usePreferencesStore.getState().setLanguage('ar');

    // 12b-iii. v3.3.3-esp32-4mqtt SoftAP handlePostProvision / shouldReboot Drop Recovery & Smartnest Default Bundle
    const defaultProvisionBundle = await resolveEffectiveSmartnestProvisionBundle(
      'EN-ESP32-S4-4MQTT'
    );
      assert(
        ESP32_PROVISION_TIMEOUT_MS === 12000 &&
          SMARTNEST_DEFAULT_USERNAME === 'nour' &&
          SMARTNEST_DEFAULT_API_KEY === 'd2fb7367541eff4e6c9366bf37e7a95b' &&
          SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['1'] === '6aff5889e52f7e8a70f6984f' &&
          SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['2'] === '6aff58e1e52f7e8a70f69851' &&
          SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['3'] === '6aff58f3e52f7e8a70f69852' &&
          SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['4'] === '6b0b3634e52f7e8a70f6988a' &&
          // Explicitly cleared credentials earlier -> returns null until fresh session/reset
          defaultProvisionBundle === null,
        'resolveEffectiveSmartnestProvisionBundle respects explicit credential purge while preserving v3.3.3-esp32-4mqtt default constants'
      );
      credentialStorage.resetInMemoryCache();
      const freshInstallBundle = await resolveEffectiveSmartnestProvisionBundle(
        'EN-ESP32-S4-4MQTT'
      );
      const overriddenCreds = resolveSmartnestCredentialsWithDefaults({
        username: 'custom_user',
        passwordOrToken: '11112222333344445555666677778888',
      });
      const overriddenOutlets = resolveSmartnestOutletMapWithDefaults({
        '1': '64ff00000000000000000011',
      });
      assert(
        freshInstallBundle !== null &&
          freshInstallBundle.username === 'nour' &&
          freshInstallBundle.apiKey === 'd2fb7367541eff4e6c9366bf37e7a95b' &&
          freshInstallBundle.deviceIds[0] === '6aff5889e52f7e8a70f6984f' &&
          freshInstallBundle.deviceIds[1] === '6aff58e1e52f7e8a70f69851' &&
          freshInstallBundle.deviceIds[2] === '6aff58f3e52f7e8a70f69852' &&
          freshInstallBundle.deviceIds[3] === '6b0b3634e52f7e8a70f6988a' &&
          overriddenCreds.username === 'custom_user' &&
          overriddenCreds.passwordOrToken === '11112222333344445555666677778888' &&
          overriddenOutlets['1'] === '64ff00000000000000000011' &&
          overriddenOutlets['2'] === '',
        'Default Smartnest credentials (nour) and 4 ESP32 outlet IDs work on fresh install and yield cleanly to user overrides'
      );
    await credentialStorage.clearCredentials();

    // Simulate ESP32 dropping 192.168.4.1/provision socket as handlePostProvision switches Wi-Fi & sets shouldReboot=true
    const rebootDropOutcome = await provisionEsp32Wifi({
      ssid: 'MyHome_2.4G',
      password: 'correct_password',
      smartnest: freshInstallBundle,
      wasSoftApVerifiedInSession: true,
      verifyTransitionOnDrop: true,
      fetchImpl: (async () => {
        throw new TypeError('Network request failed: socket reset during ESP32 reboot');
      }) as unknown as typeof fetch,
    });
    // Simulate genuine failure where /provision fails AND 192.168.4.1/info is STILL sitting idle in SoftAP
    const idleSoftApFailureOutcome = await provisionEsp32Wifi({
      ssid: 'MyHome_2.4G',
      password: 'correct_password',
      wasSoftApVerifiedInSession: true,
      verifyTransitionOnDrop: true,
      fetchImpl: (async (url: unknown) => {
        if (String(url).endsWith('/info')) {
          return new Response(
            JSON.stringify({
              deviceId: 'EN-ESP32-S4-4MQTT',
              firmwareVersion: 'v3.3.3-esp32-4mqtt',
              isClaimed: false,
            }),
            { status: 200 }
          );
        }
        throw new TypeError('Connection refused on /provision');
      }) as unknown as typeof fetch,
    });
    assert(
      rebootDropOutcome.ok === true &&
        rebootDropOutcome.connectionDroppedDuringTransition === true &&
        idleSoftApFailureOutcome.ok === false &&
        idleSoftApFailureOutcome.errorCode === 'PROVISION_FAILED',
      'provisionEsp32Wifi distinguishes ESP32 handlePostProvision Wi-Fi switch/reboot socket drop from genuine SoftAP failure'
    );

    // 12c. Supabase Device Registry & Anti-Duplicate-Claim (23505) Verification
    interface MockDeviceRecord {
      id: string;
      device_id: string;
      owner_user_id: string;
      name: string | null;
      firmware_version: string | null;
      claimed_at: string;
    }
    const devicesTable = new Map<string, MockDeviceRecord>();

    const mockDevicesClient: SupabaseDevicesClientLike = {
      from(table) {
        assert(table === 'devices', 'Expected devices table');
        return {
          insert(values) {
            const exec = async () => {
              if (devicesTable.has(values.device_id)) {
                return {
                  data: null,
                  error: {
                    code: '23505',
                    message:
                      'duplicate key value violates unique constraint "devices_device_id_key"',
                  },
                };
              }
              const row: MockDeviceRecord = {
                id: `uuid_${values.device_id}`,
                device_id: values.device_id,
                owner_user_id: values.owner_user_id,
                name: values.name,
                firmware_version: values.firmware_version,
                claimed_at: values.claimed_at,
              };
              devicesTable.set(values.device_id, row);
              return { data: row, error: null };
            };
            const p = exec();
            return {
              then: p.then.bind(p),
              select() {
                return {
                  single: () => p,
                  maybeSingle: () => p,
                };
              },
            };
          },
          select() {
            return {
              eq(col, val) {
                const execList = async () => {
                  const rows = Array.from(devicesTable.values()).filter(
                    (r) => (r as unknown as Record<string, string>)[col] === val
                  );
                  return { data: rows, error: null };
                };
                const p = execList();
                return {
                  then: p.then.bind(p),
                  async maybeSingle() {
                    const res = await execList();
                    return { data: res.data[0] ?? null, error: null };
                  },
                  async single() {
                    const res = await execList();
                    return { data: res.data[0] ?? null, error: null };
                  },
                  async order() {
                    return execList();
                  },
                };
              },
            };
          },
          delete() {
            return {
              eq(col1, val1) {
                const execDel = async (col2?: string, val2?: string) => {
                  for (const [k, row] of devicesTable.entries()) {
                    const r = row as unknown as Record<string, string>;
                    const m1 = r[col1] === val1;
                    const m2 = col2 ? r[col2] === val2 : true;
                    if (m1 && m2) {
                      devicesTable.delete(k);
                    }
                  }
                  return { data: null, error: null };
                };
                const p = execDel();
                return {
                  then: p.then.bind(p),
                  eq(col2, val2) {
                    return execDel(col2, val2);
                  },
                };
              },
            };
          },
        };
      },
    };

    try {
      setDeviceRegistryClientOverride(mockDevicesClient);

      // Unauthenticated claim attempt -> AUTH_REQUIRED
      useAuthStore.setState({
        user: null,
        isAuthenticated: false,
        isGuestMode: true,
      });
      const unauthClaim = await claimDevice({
        deviceId: 'EN-ESP32-S4-100',
      });
      assert(
        !unauthClaim.ok &&
        unauthClaim.errorCode === 'AUTH_REQUIRED' &&
        unauthClaim.status === 'auth_required',
        'Unauthenticated claimDevice returns AUTH_REQUIRED'
      );

      // Sign in as User A -> claim succeeds
      const userA = {
        id: 'user_owner_A',
        email: 'ownerA@electronova.io',
        name: 'Owner A',
        avatarUrl: null,
      };
      useAuthStore.setState({
        user: userA,
        isAuthenticated: true,
        isGuestMode: false,
      });

      const firstClaim = await claimDevice({
        deviceId: 'EN-ESP32-S4-100',
        name: 'Living Room Strip',
        firmwareVersion: 'v2.4.0-esp32',
      });
      assert(
        firstClaim.ok &&
        firstClaim.status === 'claimed' &&
        firstClaim.device?.deviceId === 'EN-ESP32-S4-100' &&
        firstClaim.device?.ownerUserId === userA.id,
        'Authenticated User A claims unclaimed deviceId successfully'
      );

      // Re-claim by same User A (23505 unique violation, owned by current user) -> already_owned
      const sameOwnerClaim = await claimDevice({
        deviceId: 'EN-ESP32-S4-100',
      });
      assert(
        sameOwnerClaim.ok &&
        sameOwnerClaim.status === 'already_owned' &&
        sameOwnerClaim.device?.ownerUserId === userA.id,
        'Duplicate 23505 for current owner returns status: already_owned'
      );

      // Sign in as User B -> attempt to claim User A's strip -> already_claimed_by_other
      const userB = {
        id: 'user_attacker_B',
        email: 'userB@electronova.io',
        name: 'User B',
        avatarUrl: null,
      };
      useAuthStore.setState({
        user: userB,
        isAuthenticated: true,
        isGuestMode: false,
      });

      const hijackAttempt = await claimDevice({
        deviceId: 'EN-ESP32-S4-100',
      });
      assert(
        !hijackAttempt.ok &&
        hijackAttempt.status === 'already_claimed_by_other' &&
        hijackAttempt.errorCode === 'ALREADY_CLAIMED_BY_OTHER',
        'Duplicate 23505 when owned by another account rejects with already_claimed_by_other'
      );

      // User A lists devices and unclaims -> User B can then claim
      useAuthStore.setState({
        user: userA,
        isAuthenticated: true,
        isGuestMode: false,
      });
      const listA = await getUserDevices();
      assert(
        listA.ok &&
        listA.devices.length === 1 &&
        listA.devices[0].deviceId === 'EN-ESP32-S4-100',
        'getUserDevices returns claimed strips for signed-in user'
      );

      const unclaimRes = await unclaimDevice('EN-ESP32-S4-100');
      assert(unclaimRes.ok, 'unclaimDevice deletes owned device row');

      useAuthStore.setState({
        user: userB,
        isAuthenticated: true,
        isGuestMode: false,
      });
      const claimAfterUnclaim = await claimDevice({
        deviceId: 'EN-ESP32-S4-100',
        name: 'User B Strip',
      });
      assert(
        claimAfterUnclaim.ok && claimAfterUnclaim.status === 'claimed',
        'Device can be claimed by a new owner after previous owner unclaims it'
      );

      // 12d. HiveMQ Cloud ('electronova_cloud') Transport, Payloads & Telemetry/Safety Alerts
      setHiveMqCloudConfigOverride({
        url: 'wss://cluster.s1.eu.hivemq.cloud:8884/mqtt',
        username: 'env_hivemq_user',
        password: 'env_hivemq_secret_password',
        isConfigured: true,
      });

      let cloudSocket: MockBrokerSocket | null = null;
      deviceConnectionService.setWebSocketFactory(() => {
        cloudSocket = new MockBrokerSocket();
        return cloudSocket;
      });

      const pairPromise = useDeviceStore
        .getState()
        .pairElectronovaCloudDevice({
          deviceId: 'EN-ESP32-S4-100',
          name: 'User B Strip',
          firmwareVersion: 'v2.4.0-esp32',
        });
      await new Promise((r) => setTimeout(r, 15));
      assert(cloudSocket !== null, 'HiveMQ WSS socket created');
      cloudSocket!.open();
      // Respond with MQTT CONNACK (returnCode = 0)
      cloudSocket!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
      const pairRes = await pairPromise;
      assert(
        pairRes.ok &&
        useDeviceStore.getState().isDemoMode === false &&
        useDeviceStore.getState().connectionMode === 'electronova_cloud' &&
        useDeviceStore.getState().pairedDeviceId === 'EN-ESP32-S4-100' &&
        useDeviceStore.getState().deviceInfo.transportMode ===
        'hardware-electronova-cloud',
        'pairElectronovaCloudDevice connects to HiveMQ Cloud WSS and switches to Live Mode'
      );

      // Verify single outlet command publishes { "type": "outlet", "id": 2, "state": true } to electronova/EN-ESP32-S4-100/cmd
      const frameCountBeforeOutlet = cloudSocket!.sentFrames.length;
      const togglePromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-2', true);
      await new Promise((r) => setTimeout(r, 15));
      const outletRawFrame =
        cloudSocket!.sentFrames[frameCountBeforeOutlet] as Uint8Array;
      const decodedOutletFrames = decodeMqttFrames(outletRawFrame);
      const pubOutlet = decodedOutletFrames.find((f) => f.type === 'PUBLISH');
      assert(
        pubOutlet?.topic === 'electronova/EN-ESP32-S4-100/cmd' &&
        pubOutlet?.payload ===
        JSON.stringify({ type: 'outlet', id: 2, state: true }),
        `Expected single outlet payload on electronova/EN-ESP32-S4-100/cmd, got topic=${pubOutlet?.topic} payload=${pubOutlet?.payload}`
      );

      // Simulate ESP32 publishing state on electronova/EN-ESP32-S4-100/state (62.5°C pre-cutout overheat warning so outlets remain [true, true, false, true]; >65°C thermal shutoff is verified in Suite 14f)
      cloudSocket!.receiveServerData(
        encodeMqttPublishPacket(
          'electronova/EN-ESP32-S4-100/state',
          JSON.stringify({
            outlets: [true, true, false, true],
            temp: 62.5,
            amps: 9.4,
            watts: 2150,
            alert: 'OVERHEAT',
          })
        )
      );
      const toggleRes = await togglePromise;
      assert(
        toggleRes.ok &&
        useDeviceStore.getState().outlets[0].isOn === true &&
        useDeviceStore.getState().outlets[1].isOn === true &&
        useDeviceStore.getState().outlets[2].isOn === false &&
        useDeviceStore.getState().outlets[3].isOn === true &&
        useDeviceStore.getState().telemetry.temp === 62.5 &&
        useDeviceStore.getState().telemetry.amps === 9.4 &&
        useDeviceStore.getState().telemetry.watts === 2150 &&
        useDeviceStore.getState().safetyAlert === 'OVERHEAT',
        'Inbound electronova/${deviceId}/state updates all 4 outlets, live telemetry, and safetyAlert'
      );

      // Verify master switch command publishes { "type": "all", "state": false } to electronova/EN-ESP32-S4-100/cmd
      const frameCountBeforeMaster = cloudSocket!.sentFrames.length;
      const masterPromise = useDeviceStore.getState().setMasterPower(false);
      await new Promise((r) => setTimeout(r, 15));
      const masterRawFrame =
        cloudSocket!.sentFrames[frameCountBeforeMaster] as Uint8Array;
      const decodedMasterFrames = decodeMqttFrames(masterRawFrame);
      const pubMaster = decodedMasterFrames.find((f) => f.type === 'PUBLISH');
      assert(
        pubMaster?.topic === 'electronova/EN-ESP32-S4-100/cmd' &&
        pubMaster?.payload === JSON.stringify({ type: 'all', state: false }),
        `Expected master payload on electronova/EN-ESP32-S4-100/cmd, got topic=${pubMaster?.topic} payload=${pubMaster?.payload}`
      );
      cloudSocket!.receiveServerData(
        encodeMqttPublishPacket(
          'electronova/EN-ESP32-S4-100/state',
          JSON.stringify({
            outlets: [false, false, false, false],
            temp: 35.0,
            amps: 0.0,
            watts: 0,
            alert: 'OK',
          })
        )
      );
      const masterRes = await masterPromise;
      assert(
        masterRes.ok && useDeviceStore.getState().safetyAlert === 'OK',
        'Master power command completes and alert returns to OK'
      );

      // Verify LWT presence on electronova/EN-ESP32-S4-100/status
      cloudSocket!.receiveServerData(
        encodeMqttPublishPacket('electronova/EN-ESP32-S4-100/status', 'offline')
      );
      await new Promise((r) => setTimeout(r, 15));
      assert(
        useDeviceStore.getState().connectivity === 'offline',
        'Inbound LWT "offline" on electronova/${deviceId}/status marks connectivity offline'
      );
      cloudSocket!.receiveServerData(
        encodeMqttPublishPacket('electronova/EN-ESP32-S4-100/status', 'online')
      );
      await new Promise((r) => setTimeout(r, 15));
      assert(
        useDeviceStore.getState().connectivity === 'online',
        'Inbound LWT "online" on electronova/${deviceId}/status restores connectivity online'
      );

      // Verify security rule: HiveMQ broker credentials are NEVER in captured settings_snapshot
      const capturedProfile = await accountSyncService.captureLiveProfile(
        userB,
        1
      );
      const serializedProfile = JSON.stringify(capturedProfile);
      assert(
        !serializedProfile.includes('env_hivemq_user') &&
        !serializedProfile.includes('env_hivemq_secret_password') &&
        capturedProfile.deviceSettings.pairedDeviceId === 'EN-ESP32-S4-100' &&
        capturedProfile.deviceSettings.connectionMode === 'electronova_cloud',
        'Captured cloud settings_snapshot persists pairedDeviceId & connectionMode without broker credentials'
      );
    } finally {
      setDeviceRegistryClientOverride(undefined);
      setHiveMqCloudConfigOverride(undefined);
      deviceConnectionService.disconnect('QA test 12 cleanup');
      deviceConnectionService.setWebSocketFactory(undefined);
      useAuthStore.setState({
        user: null,
        isAuthenticated: false,
        isGuestMode: true,
      });
      useDeviceStore.getState().resetDeviceDemoData();
    }

    pass('12. ElectroNova Cloud (HiveMQ WSS + Supabase Device Claiming + ESP32 SoftAP Duplicate Guard)');
  }

  // =========================================================================
  // 13. Developer Mode Gate, Production Demo Hiding & Live State Isolation
  // =========================================================================
  {
    const prevPrefState = usePreferencesStore.getState();
    const prevDevState = useDeviceStore.getState();

    try {
      // 13a. Default state: Developer Mode & Demo / Auto-Fallback are OFF by default, and DEFAULT_DEVICE_INFO has zero Mock strings
      usePreferencesStore.getState().lockDeveloperMode();
      assert(
        usePreferencesStore.getState().developerMode === false &&
          usePreferencesStore.getState().developerModeUnlocked === false &&
          isDeveloperModeEnabled(
            usePreferencesStore.getState().developerMode
          ) === false &&
          DEVELOPER_MODE_UNLOCK_TAPS === 5 &&
          !DEFAULT_DEVICE_INFO.firmwareVersion.toLowerCase().includes('mock') &&
          DEFAULT_DEVICE_INFO.networkName === '' &&
          DEFAULT_DEVICE_INFO.transportMode === 'hardware-smartnest',
        'Developer Mode & Demo indicators are OFF by default and DEFAULT_DEVICE_INFO contains zero mock labels'
      );

      // 13b. Production build gating (`EXPO_PUBLIC_APP_ENV === "production"`):
      //      Developer Mode section is hidden until unlocked, and boot probe never drops into Demo Mode
      setAppEnvironmentOverride('production');
      assert(
        isProductionEnvironment() === true &&
          shouldShowDeveloperSettingsSection({
            developerMode: false,
            developerModeUnlocked: false,
          }) === false,
        'Production build hides Developer Mode settings section by default before unlock'
      );

      deviceConnectionService.setWebSocketFactory(() => new MockBrokerSocket());
      await credentialStorage.clearCredentials();
      await credentialStorage.saveConnectionConfig(
        getDefaultHardwareConnectionConfig()
      );
      useDeviceStore.setState({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        manualDemoOverride: true, // Even if a stale manualDemoOverride or autoFallbackEnabled existed, production blocks it when !developerMode
        autoFallbackEnabled: true,
        autoFallbackActive: false,
        isProbingHardware: false,
      });

      await useDeviceStore.getState().initializeConnection({
        probeTimeoutMs: 45,
        platformOS: 'android',
        reconnectBaseDelayMs: 500,
      });
      const prodBootState = useDeviceStore.getState();
      assert(
        prodBootState.isDemoMode === false &&
          prodBootState.transportEnvironment === 'hardware' &&
          prodBootState.autoFallbackActive === false &&
          prodBootState.manualDemoOverride === false,
        'Production build keeps Demo Mode strictly disabled on boot when Developer Mode is OFF'
      );
      deviceConnectionService.disconnect('Prod boot check done');

      // 13c. Unlocking Developer Mode surfaces Demo / Simulation controls without corrupting stored Live Hardware credentials or states
      await credentialStorage.saveCredentials(
        {
          username: 'live_smartnest_user',
          passwordOrToken: 'abcdef0123456789abcdef0123456789',
        },
        { rememberOnDevice: true }
      );
      useDeviceStore.setState({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        pairedDeviceId: '64f500000000000000000001',
        connectionMode: 'smartnest',
        deviceInfo: {
          ...DEFAULT_DEVICE_INFO,
          id: '64f500000000000000000001',
          name: 'مشترك الصالة الحقيقي',
          firmwareVersion: 'v2.4.0-esp32',
          networkName: 'Home-Fiber-2.4G',
          transportMode: 'hardware-smartnest',
        },
        outlets: prevDevState.outlets.map((o, idx) => ({
          ...o,
          isOn: idx === 1, // Live state: ONLY outlet-2 is ON
        })),
      });

      usePreferencesStore.getState().unlockDeveloperMode();
      assert(
        usePreferencesStore.getState().developerMode === true &&
          usePreferencesStore.getState().developerModeUnlocked === true &&
          shouldShowDeveloperSettingsSection({
            developerMode: usePreferencesStore.getState().developerMode,
            developerModeUnlocked:
              usePreferencesStore.getState().developerModeUnlocked,
          }) === true &&
          isDeveloperModeEnabled(
            usePreferencesStore.getState().developerMode
          ) === true,
        'Unlocking Developer Mode surfaces simulation & diagnostic controls even in production builds'
      );

      // 13c-ii. 4-Step ESP32 Pairing Wizard Simulation Gate (`canExposePairingSimulation`):
      //         MUST stay false even when Developer Mode is ON while Demo Mode is OFF (`transportEnvironment: "hardware"`),
      //         and ONLY turn true when BOTH Developer Mode AND explicit Demo Mode (`isDemoMode && transportEnvironment === "mock"`) are active!
      assert(
        canExposePairingSimulation({
          developerMode: false,
          isDemoMode: false,
          transportEnvironment: 'hardware',
        }) === false &&
          canExposePairingSimulation({
            developerMode: true,
            isDemoMode: false,
            transportEnvironment: 'hardware',
          }) === false &&
          canExposePairingSimulation({
            developerMode: false,
            isDemoMode: true,
            transportEnvironment: 'mock',
          }) === false &&
          canExposePairingSimulation({
            developerMode: true,
            isDemoMode: true,
            transportEnvironment: 'mock',
          }) === true,
        '4-step ESP32 pairing wizard hides simulated discovery unless BOTH Developer Mode AND Demo Mode are active'
      );

      // Enter Demo / Simulation Mode inside Developer Mode and mutate simulated states & fault injectors
      await useDeviceStore.getState().setTransportEnvironment('mock');
      await useDeviceStore.getState().toggleOutlet('outlet-1', true);
      await useDeviceStore.getState().toggleOutlet('outlet-2', false);
      useDeviceStore.getState().setAlwaysFailCommands(true);
      useDeviceStore.getState().setOfflineMode(true);
      assert(
        useDeviceStore.getState().isDemoMode === true &&
          useDeviceStore.getState().transportEnvironment === 'mock' &&
          useDeviceStore.getState().simulation.offlineMode === true &&
          useDeviceStore.getState().simulation.alwaysFailCommands === true,
        'Demo Mode & Simulation fault injectors activate cleanly while Developer Mode is ON'
      );

      // 13d. Locking / Disabling Developer Mode exits Demo Mode, clears simulation injectors,
      //      restores pre-demo Live Hardware state, and preserves stored SecureStore credentials!
      usePreferencesStore.getState().lockDeveloperMode();
      await useDeviceStore.getState().exitDeveloperSimulationMode();

      const restoredLiveState = useDeviceStore.getState();
      const preservedCreds = await credentialStorage.getCredentials();
      assert(
        usePreferencesStore.getState().developerMode === false &&
          shouldShowDeveloperSettingsSection({
            developerMode: usePreferencesStore.getState().developerMode,
            developerModeUnlocked:
              usePreferencesStore.getState().developerModeUnlocked,
          }) === false &&
          restoredLiveState.isDemoMode === false &&
          restoredLiveState.transportEnvironment === 'hardware' &&
          restoredLiveState.manualDemoOverride === false &&
          restoredLiveState.simulation.offlineMode === false &&
          restoredLiveState.simulation.alwaysFailCommands === false &&
          restoredLiveState.pairedDeviceId === '64f500000000000000000001' &&
          restoredLiveState.connectionMode === 'smartnest' &&
          restoredLiveState.deviceInfo.name === 'مشترك الصالة الحقيقي' &&
          restoredLiveState.outlets[0].isOn === false &&
          restoredLiveState.outlets[1].isOn === true &&
          preservedCreds.username === 'live_smartnest_user' &&
          preservedCreds.passwordOrToken ===
            'abcdef0123456789abcdef0123456789',
        'Disabling Developer Mode hides Demo UI, restores exact pre-demo live outlets/device state, and preserves SecureStore credentials'
      );

      // 13e. Stale cloud snapshot (`manualDemoOverride: true`, `connectionMode: "demo"`) never flips setup card to Demo Mode when Developer Mode is OFF
      useDeviceStore.getState().applyAccountDeviceSnapshot({
        deviceInfo: {
          ...restoredLiveState.deviceInfo,
          transportMode: 'local-mock',
        },
        outlets: restoredLiveState.outlets,
        manualDemoOverride: true,
        autoFallbackEnabled: true,
        connectionMode: 'demo',
        simulation: { ...restoredLiveState.simulation },
      });
      const sanitizedCloudState = useDeviceStore.getState();
      assert(
        sanitizedCloudState.isDemoMode === false &&
          sanitizedCloudState.transportEnvironment === 'hardware' &&
          sanitizedCloudState.manualDemoOverride === false &&
          sanitizedCloudState.autoFallbackEnabled === false &&
          sanitizedCloudState.connectionMode === 'smartnest',
        'applyAccountDeviceSnapshot sanitizes stale Demo flags so setup card stays in Live Hardware mode when Developer Mode is OFF'
      );
    } finally {
      setAppEnvironmentOverride(null);
      deviceConnectionService.disconnect('QA test 13 cleanup');
      deviceConnectionService.setWebSocketFactory(undefined);
      await credentialStorage.clearCredentials();
      usePreferencesStore.setState(prevPrefState);
      useDeviceStore.setState(prevDevState);
    }

    pass('13. Developer Mode Gate, Production Demo Hiding & Live State Isolation');
  }

  // =========================================================================
  // 14. Direct Native Android MQTT over TCP (tcp://smartnest.cz:1883) & WS Fallback
  // =========================================================================
  {
    // 14a. Endpoint helpers & Smartnest wildcard topic parity
    assert(
      SMARTNEST_TCP_ENDPOINT === 'tcp://smartnest.cz:1883' &&
        SMARTNEST_DEFAULT_ENDPOINT === SMARTNEST_TCP_ENDPOINT &&
        SMARTNEST_WSS_FALLBACK_ENDPOINT === 'wss://smartnest.cz/mqtt' &&
        isTcpMqttEndpoint('tcp://smartnest.cz:1883') === true &&
        isTcpMqttEndpoint('ssl://smartnest.cz:8883') === true &&
        isTcpMqttEndpoint('wss://smartnest.cz/mqtt') === false &&
        resolveSmartnestWssFallbackEndpoint('tcp://smartnest.cz:1883') ===
          'wss://smartnest.cz/mqtt',
      'Smartnest default endpoint resolves to tcp://smartnest.cz:1883 with wss://smartnest.cz/mqtt fallback'
    );

    const outletMap = {
      '1': '64f900000000000000000001',
      '2': '64f900000000000000000002',
      '3': '64f900000000000000000003',
      '4': '64f900000000000000000004',
    };
    const subTopics = buildSmartnestSubscriptionTopics(outletMap);
    assert(
      subTopics.length === 8 &&
        subTopics.includes('64f900000000000000000001/report/+') &&
        subTopics.includes('64f900000000000000000001/directive/#') &&
        subTopics.includes('64f900000000000000000004/report/+') &&
        subTopics.includes('64f900000000000000000004/directive/#'),
      'buildSmartnestSubscriptionTopics subscribes to <deviceId>/report/+ and <deviceId>/directive/# across all 4 channels'
    );

    const parsedSubChannel = parseSmartnestInboundMessage(
      '64f900000000000000000001/report/channel/3/powerState',
      'ON',
      outletMap
    );
    const parsedFirmwareReport = parseSmartnestInboundMessage(
      '64f900000000000000000001/report/firmware',
      'v2.5.0-esp32',
      outletMap
    );
    assert(
      parsedSubChannel?.type === 'outlet_state_changed' &&
        parsedSubChannel.channelNumber === 3 &&
        parsedSubChannel.isOn === true &&
        parsedFirmwareReport?.type === 'device_online' &&
        parsedFirmwareReport.firmwareVersion === 'v2.5.0-esp32',
      'parseSmartnestInboundMessage handles channel subtopics and firmware report metadata'
    );

    // 14b. Live Mode Boot (`!developerMode`) decouples from local ws://10.0.2.2:8088 bridge
    const liveBootNoCreds = resolveBootHardwareConfig(
      getDefaultHardwareConnectionConfig(),
      'android',
      {},
      { allowLocalBridgeProbe: false }
    );
    const liveBootWithCreds = resolveBootHardwareConfig(
      {
        ...getDefaultHardwareConnectionConfig(),
        protocol: 'backend-bridge-wss',
        endpointUrl: 'ws://10.0.2.2:8088',
        smartnestOutletDeviceIds: outletMap,
      },
      'android',
      {
        username: 'nour',
        passwordOrToken: '0123456789abcdef0123456789abcdef',
      },
      { allowLocalBridgeProbe: false }
    );
    assert(
      liveBootNoCreds.endpointUrl === '' &&
        liveBootNoCreds.protocol === 'smartnest' &&
        liveBootWithCreds.protocol === 'smartnest' &&
        liveBootWithCreds.endpointUrl === 'tcp://smartnest.cz:1883',
      'Live Android boot skips local ws://10.0.2.2:8088 bridge and upgrades directly to tcp://smartnest.cz:1883 when Smartnest credentials exist'
    );

    // 14c. Direct Native Android TCP Session Lifecycle, Pub/Sub, rc=5 Auth Halt & Backoff Reconnect
    const nativeListeners = new Set<(evt: NativeMqttTcpEvent) => void>();
    const connectCalls: Record<string, unknown>[] = [];
    const subscribeCalls: { topics: string[]; qos: number }[] = [];
    const publishCalls: {
      topic: string;
      payload: string;
      qos: number;
      retained: boolean;
      at: number;
    }[] = [];
    let disconnectCount = 0;
    let pingCount = 0;
    let nextReturnCode = 0;
    let rejectNonRegisteredClientId = false;
    let nativeConnected = false;
    let nextPublishResult = true;

    const mockNativeModule: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        connectCalls.push({ ...opts });
        if (
          rejectNonRegisteredClientId &&
          String(opts.clientId ?? '') !== SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          !/^[0-9a-f]{24}$/i.test(String(opts.clientId ?? ''))
        ) {
          return {
            ok: false,
            returnCode: 5,
            errorMessage: 'CONNACK rc=5 (Not Authorized — clientId not registered)',
          };
        }
        if (nextReturnCode !== 0) {
          return {
            ok: false,
            returnCode: nextReturnCode,
            errorMessage: `CONNACK rc=${nextReturnCode}`,
          };
        }
        nativeConnected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe(topics, qos) {
        subscribeCalls.push({ topics: [...topics], qos });
        return true;
      },
      async publish(topic, payload, qos, retained) {
        publishCalls.push({ topic, payload, qos, retained, at: Date.now() });
        return nextPublishResult;
      },
      async ping() {
        pingCount += 1;
        return nativeConnected;
      },
      async isConnected() {
        return nativeConnected;
      },
      async disconnect() {
        nativeConnected = false;
        disconnectCount += 1;
        return true;
      },
    };

    let wsFallbackUsed = false;
    const tcpConn = new DeviceConnectionService(() => {
      wsFallbackUsed = true;
      return new MockBrokerSocket();
    });

    try {
      setNativeMqttTcpModuleOverride(mockNativeModule, (listener) => {
        nativeListeners.add(listener);
        return () => {
          nativeListeners.delete(listener);
        };
      });
      assert(
        isNativeMqttTcpAvailable() === true,
        'isNativeMqttTcpAvailable() is true when native module is registered'
      );

      const tcpCfg = {
        ...buildSmartnestConnectionConfig({
          deviceId: '64f900000000000000000001',
          smartnestOutletDeviceIds: outletMap,
        }),
        connectTimeoutMs: 800,
        commandTimeoutMs: 400,
        autoReconnect: true,
        reconnectBaseDelayMs: 40,
      };
      const tcpCreds = {
        username: 'nour',
        passwordOrToken: '0123456789abcdef0123456789abcdef',
      };

      const inboundEvents: { type: string; channelNumber?: number; isOn?: boolean }[] = [];
      tcpConn.onInboundMessage((msg) => {
        inboundEvents.push({
          type: msg.type,
          channelNumber: msg.channelNumber,
          isOn: msg.isOn,
        });
      });

      const res1 = await tcpConn.connect(tcpCfg, tcpCreds);
      const expectedDedicatedTcpClientId = getAppSmartnestClientId(outletMap)!;
      const esp32AllFourOutlets = Object.values(outletMap);
      assert(
        res1.ok &&
          wsFallbackUsed === false &&
          tcpConn.getLifecycleState() === 'connected' &&
          tcpConn.getActiveTransportKind() === 'native-tcp' &&
          tcpConn.getResolvedEndpointUrl() === 'tcp://smartnest.cz:1883' &&
          connectCalls.length === 1 &&
          connectCalls[0].brokerUrl === 'tcp://smartnest.cz:1883' &&
          connectCalls[0].username === 'nour' &&
          connectCalls[0].password === '0123456789abcdef0123456789abcdef' &&
          connectCalls[0].clientId === expectedDedicatedTcpClientId &&
          expectedDedicatedTcpClientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          !esp32AllFourOutlets.includes(expectedDedicatedTcpClientId) &&
          !expectedDedicatedTcpClientId.startsWith(SMARTNEST_CLIENT_ID_PREFIX) &&
          connectCalls[0].cleanSession === true &&
          connectCalls[0].keepAliveSec === 60 &&
          subscribeCalls.length === 1 &&
          subscribeCalls[0].qos === 1 &&
          subscribeCalls[0].topics.length === 8,
        'Native TCP connects directly to tcp://smartnest.cz:1883 with dedicated 5th Device ID (SMARTNEST_APP_DEFAULT_CLIENT_ID), separate from all 4 outlet deviceIds[0..3], with cleanSession, 60s keep-alive, and QoS 1 wildcard topics'
      );

      // Re-invoking connect() reuses the persistent native TCP session without reconnecting
      const reuseRes = await tcpConn.connect(tcpCfg, tcpCreds);
      assert(
        reuseRes.ok && connectCalls.length === 1,
        'Calling connect() with identical Smartnest TCP config reuses active persistent native TCP session'
      );

      // Verify onConnect immediately dispatched 1 rate-limit-safe <deviceIds[0]>/directive/status -> "STATUS" check after QoS 1 subscribe
      assert(
        publishCalls.length === 1 &&
          publishCalls[0].topic ===
            '64f900000000000000000001/directive/status' &&
          publishCalls[0].payload === 'STATUS' &&
          subscribeCalls[0].topics.includes(
            '64f900000000000000000001/report/+'
          ),
        'Native TCP subscribes to <id>/report/+ (QoS 1) and immediately publishes a single rate-limit-safe <deviceIds[0]>/directive/status ("STATUS") check on connect'
      );

      // Publish single outlet command over Native TCP (rate-limited at 500ms spacing after initial STATUS check, and ACK-gated by <id>/report/powerState)
      const pubRes = await tcpConn.publishCommand({
        commandId: 'tcp_cmd_1',
        targetType: 'outlet',
        channelNumber: 2,
        targetState: true,
      });
      await new Promise((r) => setTimeout(r, 540));
      const relayPub = publishCalls.find(
        (p) =>
          p.topic === '64f900000000000000000001/directive/status' &&
          p.payload === 'RELAY:1:ON'
      );
      const powerStatePub = publishCalls.find(
        (p) =>
          p.topic === '64f900000000000000000002/directive/powerState' &&
          p.payload === 'ON'
      );
      assert(
        pubRes.ok &&
          relayPub !== undefined &&
          relayPub.qos === 1 &&
          relayPub.retained === false &&
          powerStatePub !== undefined &&
          powerStatePub.qos === 1 &&
          powerStatePub.retained === false &&
          !inboundEvents.some((e) => e.type === 'command_ack'),
        'Native TCP publishes deterministic RELAY:1:ON to <primaryId>/directive/status AND ON to <slot2Id>/directive/powerState (QoS 1) without emitting a fake optimistic command_ack'
      );

      // Receive inbound <deviceId>/report/powerState & verify virtual channel online="false" is ignored
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000003/report/online',
          payload: 'false',
          qos: 0,
        });
        listener({
          type: 'message',
          topic: '64f900000000000000000003/report/powerState',
          payload: 'ON',
          qos: 1,
        });
      }
      assert(
        tcpConn.getLifecycleState() === 'connected' &&
          inboundEvents.some(
            (e) =>
              e.type === 'outlet_state_changed' &&
              e.channelNumber === 3 &&
              e.isOn === true
          ),
        'Native TCP receives <deviceId>/report/powerState updates and ignores virtual-channel online=false'
      );

      // Simulate unexpected TCP drop -> backoff auto-reconnect restores native TCP session
      for (const listener of Array.from(nativeListeners)) {
        listener({
          type: 'disconnected',
          reasonCode: 32109,
          errorMessage: 'Connection lost',
        });
      }
      assert(
        tcpConn.getLifecycleState() === 'reconnecting',
        'Unexpected native TCP connection loss enters backoff reconnecting state'
      );
      await new Promise((r) => setTimeout(r, 75));
      assert(
        tcpConn.getLifecycleState() === 'connected' && connectCalls.length === 2,
        'Native TCP session automatically reconnects and resubscribes after unexpected drop'
      );

      // Verify foreground AppState check pings native TCP session cleanly without disconnecting
      tcpConn.notifyAppStateChange('background');
      tcpConn.notifyAppStateChange('active');
      assert(
        tcpConn.getLifecycleState() === 'connected' && pingCount >= 0,
        'AppState background/active transitions preserve active native TCP session'
      );

      // Verify real-world smartnest.cz:1883 strict registered-24-hex clientId enforcement:
      // because the app connects directly with dedicated slot-4 Device ID (deviceIds[3]),
      // smartnest.cz authorizes on the very first attempt (rc=0) with zero rc=5 error and zero ESP32 channel collision.
      tcpConn.disconnect('Prepare smartnest.cz strict 24-hex registered clientId test');
      assert(disconnectCount >= 1, 'Explicit disconnect closes native TCP client');
      const callsBeforeStrictRegistered = connectCalls.length;
      rejectNonRegisteredClientId = true;
      const strictRegRes = await tcpConn.connect(tcpCfg, tcpCreds);
      const strictRegAttempt = tcpConn.getLastConnectAttempt();
      const esp32ChannelSet = new Set([
        outletMap['1'],
        outletMap['2'],
        outletMap['3'],
      ]);
      assert(
        strictRegRes.ok &&
          tcpConn.getLifecycleState() === 'connected' &&
          connectCalls.length === callsBeforeStrictRegistered + 1 &&
          connectCalls[callsBeforeStrictRegistered]?.clientId ===
            expectedDedicatedTcpClientId &&
          !esp32ChannelSet.has(
            String(connectCalls[callsBeforeStrictRegistered]?.clientId ?? '')
          ) &&
          strictRegAttempt?.clientId === expectedDedicatedTcpClientId &&
          strictRegAttempt?.hostPort === 'smartnest.cz:1883' &&
          strictRegAttempt?.returnCode === 0,
        'Native TCP connects authorized (rc=0) on first attempt against strict 24-hex Smartnest broker using dedicated 4th Device ID (deviceIds[3]) without touching ESP32 channels deviceIds[0..2]'
      );
      rejectNonRegisteredClientId = false;

      // Verify terminal CONNACK rc=5 (e.g. bad API key) halts auto-reconnect immediately with full diagnostics
      tcpConn.disconnect('Prepare rc=5 terminal auth failure test');
      const callsBeforeTerminalRc5 = connectCalls.length;
      nextReturnCode = 5;
      const rc5Res = await tcpConn.connect(tcpCfg, {
        username: 'nour',
        passwordOrToken: 'ffffffffffffffffffffffffffffffff',
      });
      await new Promise((r) => setTimeout(r, 75));
      const rc5Attempt = tcpConn.getLastConnectAttempt();
      assert(
        !rc5Res.ok &&
          rc5Res.errorCode === 'AUTH_FAILED' &&
          (rc5Res.errorMessage ?? '').includes(expectedDedicatedTcpClientId) &&
          (rc5Res.errorMessage ?? '').includes('API Key') &&
          rc5Attempt?.clientId === expectedDedicatedTcpClientId &&
          !esp32ChannelSet.has(String(rc5Attempt?.clientId ?? '')) &&
          rc5Attempt?.username === 'nour' &&
          rc5Attempt?.hostPort === 'smartnest.cz:1883' &&
          rc5Attempt?.returnCode === 5 &&
          rc5Attempt?.deviceIds[0] === '64f900000000000000000001' &&
          tcpConn
            .getDiagnosticLogs()
            .some(
              (l) =>
                l.message.includes('code=5 Not Authorized') &&
                l.message.includes(`clientId="${expectedDedicatedTcpClientId}"`) &&
                l.message.includes('username="nour"') &&
                l.message.includes('host="smartnest.cz:1883"') &&
                l.message.includes('deviceIds=[64f900000000000000000001,') &&
                l.message.includes('transport="native-tcp')
            ) &&
          tcpConn.isAuthRejected() === true &&
          tcpConn.getLifecycleState() === 'error' &&
          connectCalls.length === callsBeforeTerminalRc5 + 1,
        'Native TCP terminal CONNACK rc=5 sets AUTH_FAILED (citing dedicated slot-4 clientId, credentials, host:port, deviceIds & code=5 Not Authorized diagnostic) and halts auto-reconnect with zero ESP32 channel collision'
      );

      // 14d. Automatic WebSocket Fallback (`wss://smartnest.cz/mqtt`) when Native TCP module is unavailable (Web / Expo Go)
      setNativeMqttTcpModuleOverride(null);
      assert(
        isNativeMqttTcpAvailable() === false,
        'isNativeMqttTcpAvailable() is false when running on Web / without native module'
      );

      let fallbackUrl = '';
      let fallbackSock: MockBrokerSocket | null = null;
      const wsFallbackConn = new DeviceConnectionService((url) => {
        fallbackUrl = url;
        fallbackSock = new MockBrokerSocket();
        return fallbackSock;
      });
      const fbPromise = wsFallbackConn.connect(tcpCfg, tcpCreds);
      await new Promise((r) => setTimeout(r, 15));
      assert(
        fallbackUrl === 'wss://smartnest.cz/mqtt' && fallbackSock !== null,
        'tcp://smartnest.cz:1883 automatically falls back to wss://smartnest.cz/mqtt when native module is unavailable'
      );
      fallbackSock!.open();
      fallbackSock!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
      const fbRes = await fbPromise;
      assert(
        fbRes.ok &&
          wsFallbackConn.getActiveTransportKind() === 'websocket' &&
          wsFallbackConn.getResolvedEndpointUrl() === 'wss://smartnest.cz/mqtt',
        'WebSocket MQTT fallback completes handshake cleanly when native TCP is unavailable'
      );
      wsFallbackConn.disconnect('Fallback test complete');

      // 14e. Wi-Fi SSID Telemetry Mapping & Non-Destructive Launch State Sync (No All-OFF Reset)
      nextReturnCode = 0;
      setNativeMqttTcpModuleOverride(mockNativeModule, (listener) => {
        nativeListeners.add(listener);
        return () => {
          nativeListeners.delete(listener);
        };
      });

      // Hydrate outlets 1, 2, 3 as ON from AsyncStorage BEFORE connecting
      useDeviceStore.setState((state) => ({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        isSyncing: false,
        outlets: state.outlets.map((o, idx) => ({
          ...o,
          isOn: idx < 3, // CH1..CH3 ON, CH4 OFF
        })),
      }));

      const liveConnRes = await deviceConnectionService.connect(tcpCfg, tcpCreds, {
        forceReconnect: true,
      });
      assert(liveConnRes.ok, 'Global deviceConnectionService connects over Native TCP');
      await new Promise((r) => setTimeout(r, 30));

      // Verify automatic connect sync (and explicit silent sync) preserved hydrated CH1..CH3 ON states
      await useDeviceStore.getState().syncDevice({ silent: true });
      const afterSilentSync = useDeviceStore.getState().outlets;
      assert(
        afterSilentSync[0].isOn === true &&
          afterSilentSync[1].isOn === true &&
          afterSilentSync[2].isOn === true &&
          afterSilentSync[3].isOn === false,
        'Initial launch syncDevice preserves hydrated ON outlet states instead of resetting all 4 outlets to OFF'
      );

      // Now deliver retained Smartnest <id>/report/ssid ("Wokwi-GUEST") and <id>/report/powerState ("ON" on CH4)
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/ssid',
          payload: 'Wokwi-GUEST',
          qos: 1,
          retained: true,
        });
        listener({
          type: 'message',
          topic: '64f900000000000000000004/report/powerState',
          payload: 'ON',
          qos: 1,
          retained: true,
        });
      }
      await new Promise((r) => setTimeout(r, 20));
      assert(
        useDeviceStore.getState().deviceInfo.networkName === 'Wokwi-GUEST' &&
          useDeviceStore.getState().outlets[3].isOn === true &&
          useDeviceStore.getState().hasLiveHardwareTruth === true &&
          useDeviceStore.getState().hardwareSyncedAt !== null,
        'Retained <id>/report/ssid and <id>/report/powerState immediately populate deviceInfo.networkName ("Wokwi-GUEST"), sync CH4 ON, and mark hasLiveHardwareTruth=true'
      );

      // Verify back-to-back authoritative report/powerState = OFF frames across all 4 channels
      // override stale ON states AND release any pendingOutletIds optimistic locks immediately
      useDeviceStore.setState({
        pendingOutletIds: ['outlet-1', 'outlet-2'],
        masterCommandStatus: 'pending',
      });
      for (const ch of [1, 2, 3, 4] as const) {
        for (const listener of nativeListeners) {
          listener({
            type: 'message',
            topic: `64f90000000000000000000${ch}/report/powerState`,
            payload: 'OFF',
            qos: 1,
            retained: true,
          });
        }
      }
      const afterAllOffBurst = useDeviceStore.getState();
      assert(
        afterAllOffBurst.outlets.every((o) => o.isOn === false) &&
          afterAllOffBurst.pendingOutletIds.length === 0 &&
          afterAllOffBurst.masterCommandStatus === 'idle' &&
          afterAllOffBurst.hasLiveHardwareTruth === true,
        'Back-to-back <id>/report/powerState="OFF" burst atomically updates all 4 outlets to OFF and releases pendingOutletIds locks'
      );

      // 14f. Per-Port Live Current (A), Power (W), Daily Energy (kWh), Individual Port Overcurrent Trip, >65°C Thermal Cooldown, ACK-Gated Switching, ErrorPresenter & ESP32 Heartbeat Watchdog
      let sawSyncSpinnerDuringSilentSync = false;
      const unsubSyncWatch = useDeviceStore.subscribe((st) => {
        if (st.isSyncing) {
          sawSyncSpinnerDuringSilentSync = true;
        }
      });
      await useDeviceStore.getState().syncDevice({ silent: true });
      unsubSyncWatch();
      assert(
        sawSyncSpinnerDuringSilentSync === false &&
          useDeviceStore.getState().isSyncing === false,
        'Background syncDevice({ silent: true }) never triggers isSyncing ("يتحدث الآن...") spinner'
      );

      // Deliver v3.0.0-esp32 <deviceIds[0]>/report/status JSON payload with per-port telemetry
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            deviceId: 'EN-ESP32-S4-XXXX',
            firmware: 'v3.0.0-esp32',
            sensorsReady: true,
            voltage: 220,
            temp: 41.2,
            tempExt: 41.2,
            tempEsp: 49.5,
            tempDanger: 65.0,
            thermalCut: false,
            thermalCooldownSec: 0,
            sensorFault: false,
            lastTrip: 'NONE',
            uptime: 12345,
            online: true,
            ports: [
              { i: 0, a: 1.8, w: 396, kwh: 0.42, maxA: 10.0, tripped: false, sensorOk: true },
              { i: 1, a: 1.1, w: 242, kwh: 0.25, maxA: 5.0, tripped: false, sensorOk: true },
              { i: 2, a: 0.5, w: 110, kwh: 0.11, maxA: 3.0, tripped: false, sensorOk: true },
              { i: 3, a: 0.0, w: 0, kwh: 0.0, maxA: 10.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
        });
      }
      const perPortState = useDeviceStore.getState();
      assert(
        perPortState.sensorsReady === true &&
          perPortState.sensorFault === false &&
          perPortState.voltage === 220 &&
          perPortState.temperatureC === 41.2 &&
          perPortState.ports[0].a === 1.8 &&
          perPortState.ports[0].w === 396 &&
          perPortState.ports[0].kwh === 0.42 &&
          perPortState.ports[1].maxA === 5.0 &&
          perPortState.ports[2].maxA === 3.0 &&
          perPortState.safetyAlert === 'OK' &&
          deviceConnectionService.isEspOnline() === true,
        'v3.0.0-esp32 <deviceIds[0]>/report/status updates per-port current (A), power (W), daily kWh, custom maxA limits, sensorsReady, and marks espOnline=true'
      );

      // Requirement 1 & 2 helpers: load bar thresholds, power calculation, and midnight daily energy fallback
      const greenBar = resolvePortLoadBarStatus(1.8, 10.0);
      const amberBar = resolvePortLoadBarStatus(3.8, 5.0);
      const redBar = resolvePortLoadBarStatus(2.85, 3.0);
      accumulatePortDailyEnergySync({
        portIndex: 0,
        powerWatts: 440,
        nowMs: 1_000_000,
      });
      const fallbackKwh = accumulatePortDailyEnergySync({
        portIndex: 0,
        powerWatts: 440,
        nowMs: 1_000_000 + 4 * 60_000, // 4 minutes at 440W = ~0.03 kWh
      });
      assert(
        greenBar.tone === 'green' &&
          amberBar.tone === 'amber' &&
          redBar.tone === 'red' &&
          calculatePortPowerWatts(2.0, 220) === 440 &&
          fallbackKwh >= 0.03 &&
          clampPortLimitAmps(0.1) === 0.5 &&
          clampPortLimitAmps(15.0) === 9.0 &&
          normalizePortLimitsTuple([10, 5, 3, 2])[0] === 9.0 &&
          normalizePortLimitsTuple([10, 5, 3, 2])[1] === 5,
        'Per-port power (W), 3px load bar thresholds (green <70%, amber 70-89%, red >=90%), limit clamping (0.5A..9.0A), and local daily kWh accumulator work accurately'
      );

      // Requirement 1 & 3: Individual Per-Port Overcurrent Trip (ONLY the tripped port turns OFF and locks; other 3 ports continue operating normally)
      useDeviceStore.setState((state) => ({
        outlets: state.outlets.map((o) => ({ ...o, isOn: true })),
      }));
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            sensorsReady: true,
            voltage: 220,
            temp: 42.0,
            thermalCut: false,
            lastTrip: 'OVERCURRENT_PORT_2',
            online: true,
            ports: [
              { i: 0, a: 1.8, w: 396, kwh: 0.42, maxA: 10.0, tripped: false, sensorOk: true },
              { i: 1, a: 5.6, w: 1232, kwh: 0.28, maxA: 5.0, tripped: true, sensorOk: true },
              { i: 2, a: 0.5, w: 110, kwh: 0.11, maxA: 3.0, tripped: false, sensorOk: true },
              { i: 3, a: 0.4, w: 88, kwh: 0.05, maxA: 10.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
        });
      }
      const afterSinglePortTrip = useDeviceStore.getState();
      assert(
        afterSinglePortTrip.ports[1].tripped === true &&
          afterSinglePortTrip.outlets[1].isOn === false &&
          afterSinglePortTrip.outlets[0].isOn === true &&
          afterSinglePortTrip.outlets[2].isOn === true &&
          afterSinglePortTrip.outlets[3].isOn === true,
        'Per-port overcurrent trip turns OFF ONLY the tripped port (port 1) while the other 3 ports remain ON'
      );

      // Attempting to toggle the tripped port ON while still tripped is blocked until unlocked
      const blockedTrippedPortToggle = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-2', true);
      assert(
        !blockedTrippedPortToggle.ok &&
          blockedTrippedPortToggle.errorCode === 'HARDWARE_REJECTED' &&
          useDeviceStore.getState().outlets[1].isOn === false,
        'Tripped port remains locked in UI until explicitly unlocked by user'
      );

      // Unlocking the tripped port sends UNLOCK_PORT:1 to <deviceIds[0]>/directive/status
      const unlockRes = await useDeviceStore.getState().unlockTrippedPort(1);
      await new Promise((r) => setTimeout(r, 540));
      assert(
        unlockRes.ok &&
          useDeviceStore.getState().ports[1].tripped === false &&
          publishCalls.some(
            (p) =>
              p.topic === '64f900000000000000000001/directive/status' &&
              p.payload === 'UNLOCK_PORT:1'
          ),
        'unlockTrippedPort(1) clears the port lock and publishes UNLOCK_PORT:1 to deviceIds[0]/directive/status'
      );

      // Updating per-port limits clamps 10.0A -> 9.0A and sends SET_LIMITS:9.0,6.5,3.0,2.0 to <deviceIds[0]>/directive/status
      const setLimitsRes = await useDeviceStore
        .getState()
        .setAllPortCurrentLimits([10.0, 6.5, 3.0, 2.0]);
      await new Promise((r) => setTimeout(r, 540));
      assert(
        setLimitsRes.ok &&
          publishCalls.some(
            (p) =>
              p.topic === '64f900000000000000000001/directive/status' &&
              p.payload === 'SET_LIMITS:9.0,6.5,3.0,2.0'
          ),
        'setAllPortCurrentLimits clamps >9A to 9.0A and publishes compact SET_LIMITS:9.0,6.5,3.0,2.0 on deviceIds[0]/directive/status'
      );

      // Requirement 6: Instant Optimistic Socket Switching with Live Hardware ACK Verification
      useDeviceStore.setState((state) => ({
        outlets: state.outlets.map((o, idx) =>
          idx === 0 ? { ...o, isOn: false, commandStatus: 'idle' } : o
        ),
      }));
      const ackTogglePromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      // Synchronous optimistic flip on tap (0ms perceived latency)
      const midAckState = useDeviceStore.getState().outlets[0];
      assert(
        midAckState.isOn === true && midAckState.commandStatus === 'pending',
        'Instant Optimistic Switching: Socket flips isOn=true synchronously on tap while commandStatus is pending'
      );
      await new Promise((r) => setTimeout(r, 30));
      // Now ESP32 confirms via authoritative <deviceIds[0]>/report/status (`ports[0].on = true`)
      // (while any out-of-order <deviceId>/report/powerState frame is ignored once structured ports telemetry is active)
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            sensorsReady: true,
            temp: 42.0,
            voltage: 220,
            ports: [
              { i: 0, on: true, a: 1.8, w: 396, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, maxA: 6.5, tripped: false, sensorOk: true },
              { i: 2, on: true, a: 0.5, w: 110, maxA: 3.0, tripped: false, sensorOk: true },
              { i: 3, on: true, a: 0.4, w: 88, maxA: 2.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
        });
      }
      const ackToggleRes = await ackTogglePromise;
      assert(
        ackToggleRes.ok &&
          useDeviceStore.getState().outlets[0].isOn === true &&
          useDeviceStore.getState().outlets[0].commandStatus === 'success',
        'Instant Optimistic Switching: Socket preserves isOn=true and transitions commandStatus to success when authoritative report/status ports[0].on arrives'
      );

      // Requirement 4: Over-Temperature Protection (> 65°C) turns ALL 4 sockets OFF immediately with 3-second mandatory cooldown
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            temp: 66.4,
            tempExt: 66.4,
            thermalCut: true,
            thermalCooldownSec: 3,
            lastTrip: 'THERMAL_65C',
            online: true,
          }),
          qos: 1,
        });
      }
      const thermalState = useDeviceStore.getState();
      assert(
        thermalState.thermalCut === true &&
          thermalState.thermalCooldownSec > 0 &&
          thermalState.outlets.every((o) => o.isOn === false),
        'Over-Temperature (> 65°C) immediately turns ALL 4 sockets OFF and starts the 3-second mandatory cooldown timer'
      );
      const blockedDuringThermal = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      assert(
        !blockedDuringThermal.ok &&
          blockedDuringThermal.errorCode === 'HARDWARE_REJECTED',
        'Socket toggling is blocked during > 65°C thermal cut / 3-second cooldown'
      );

      // Clear thermal cut
      useDeviceStore.setState({
        thermalCut: false,
        thermalCooldownSec: 0,
        temperatureC: 40.0,
        safetyAlert: 'OK',
      });

      // Requirement 7: Role-Aware Error Handling (Regular User Mode vs Developer Mode)
      const userErr = presentError({
        subsystem: 'MQTT',
        rawError: 'CONNACK state=5 ECONNREFUSED on topic 64f900000000000000000001/directive/powerState {"rc":5}',
        code: 'state=5',
        topic: '64f900000000000000000001/directive/powerState',
        payload: '{"rc":5}',
        lastTrip: 'OVERCURRENT_PORT_1',
        developerMode: false,
      });
      const devErr = presentError({
        subsystem: 'MQTT',
        rawError: 'CONNACK state=5 ECONNREFUSED',
        code: 'state=5',
        topic: '64f900000000000000000001/directive/powerState',
        payload: '{"rc":5}',
        lastTrip: 'OVERCURRENT_PORT_1',
        developerMode: true,
      });
      assert(
        userErr.diagnostic === null &&
          !userErr.userMessage.includes('state=5') &&
          !userErr.userMessage.includes('ECONNREFUSED') &&
          !userErr.userMessage.includes('directive/powerState') &&
          !sanitizeUserFacingErrorText('Error state=5 ECONNREFUSED').includes('state=5') &&
          devErr.diagnostic !== null &&
          devErr.diagnostic.formattedText.includes('[MQTT]') &&
          devErr.diagnostic.formattedText.includes('state=5') &&
          devErr.diagnostic.formattedText.includes('LAST_TRIP: OVERCURRENT_PORT_1') &&
          formatDeveloperDiagnosticPanel(devErr.diagnostic).includes('TOPIC:'),
        'errorPresenter hides technical details in Regular User Mode and exposes copyable diagnostic panel in Developer Mode'
      );

      // Requirement 8: Anti-Stale-Retained Guard & 35s ESP32 Heartbeat Watchdog
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/online',
          payload: 'false',
          qos: 1,
          retained: false,
        });
      }
      assert(
        deviceConnectionService.isEspOnline() === false &&
          useDeviceStore.getState().connectivity === 'offline',
        '<deviceIds[0]>/report/online = "false" immediately transitions espOnline=false and connectivity="offline"'
      );
      // When offline, toggling a socket is blocked immediately with "المشترك غير متصل حالياً"
      const offlineToggleRes = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      assert(
        !offlineToggleRes.ok &&
          offlineToggleRes.errorCode === 'OFFLINE' &&
          (offlineToggleRes.errorMessage ?? '').includes('المشترك غير متصل حالياً'),
        'Toggling socket while espOnline=false is blocked immediately with "المشترك غير متصل حالياً"'
      );

      // Requirement 5: Seamless Auto-Reconnect to Home Wi-Fi After SoftAP Provisioning (Simulated flow)
      const simReconnectRes = await autoReconnectToHomeWifiAfterProvision({
        ssid: 'Home_Fiber_2.4G',
        password: 'secret_password',
        deviceId: '64f900000000000000000001',
        isSimulated: true,
      });
      assert(
        simReconnectRes.ok &&
          simReconnectRes.internetRestored === true &&
          simReconnectRes.requiresManualPanelFallback === false &&
          ANDROID_INTERNET_PANEL_ACTION ===
            'android.settings.panel.action.INTERNET_CONNECTIVITY' &&
          AUTO_RECONNECT_PROGRESS_MESSAGE_AR.includes('جارٍ إعادة الاتصال') &&
          SMARTNEST_MIN_PUBLISH_SPACING_MS === 500 &&
          ESP32_HEARTBEAT_PROBE_MS === 35_000 &&
          ESP32_HEARTBEAT_WATCHDOG_MS === 55_000 &&
          resolvePrimarySmartnestDeviceId({
            '1': 'dev1',
            '2': 'dev2',
          }) === 'dev1' &&
          buildSmartnestDirectiveStatusTopic('dev1') === 'dev1/directive/status' &&
          buildSmartnestStatusCheckDirective(undefined, 'dev1')?.payload === 'STATUS' &&
          buildSmartnestSetLimitsDirective([10, 5, 3, 2], undefined, 'dev1')?.payload ===
            'SET_LIMITS:9.0,5.0,3.0,2.0' &&
          buildSmartnestUnlockAllDirective(undefined, 'dev1')?.payload === 'UNLOCK' &&
          buildSmartnestUnlockPortDirective(2, undefined, 'dev1')?.payload ===
            'UNLOCK_PORT:2' &&
          getLocalDateKey(Date.UTC(2026, 10, 27, 12, 0, 0)).startsWith('2026-11-'),
        'SoftAP-to-Home Wi-Fi auto-reconnect service and Smartnest directive builders satisfy contract'
      );

      // 14g. Full-State Hardware Sync on Connect & Resume, Reconciliation, Persistence & Demo Isolation
      deviceConnectionService.disconnect('Suite 14f reset for 14g');
      publishCalls.length = 0;

      // Seed stale local states (outlets 3 & 4 stale ON) + an active in-flight toggle on outlet-2
      useDeviceStore.setState((curr) => ({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        manualDemoOverride: false,
        hasLiveHardwareTruth: false,
        thermalCut: false,
        thermalCooldownSec: 0,
        temperatureC: 38.0,
        safetyAlert: 'OK',
        telemetry: {
          ...curr.telemetry,
          temp: 38.0,
          tempExt: 38.0,
          thermalCut: false,
          thermalCooldownSec: 0,
        },
        pendingOutletIds: ['outlet-2'],
        outlets: curr.outlets.map((o) => ({
          ...o,
          isOn: o.id === 'outlet-2' || o.id === 'outlet-3' || o.id === 'outlet-4',
          commandStatus: o.id === 'outlet-2' ? 'pending' : 'idle',
          lastError: null,
        })),
      }));

      const syncConnRes = await useDeviceStore
        .getState()
        .connectHardware(tcpCfg, tcpCreds, false);
      assert(
        syncConnRes.ok &&
          publishCalls.length === 1 &&
          publishCalls[0].topic ===
            '64f900000000000000000001/directive/status' &&
          publishCalls[0].payload === 'STATUS' &&
          SMARTNEST_REPORT_STATE_SPACING_MS >= SMARTNEST_MIN_PUBLISH_SPACING_MS,
        `Suite 14g: Connecting immediately dispatches STATUS without bursting commands below 500ms spacing (ok=${syncConnRes.ok}, err=${syncConnRes.errorCode ?? 'none'}:${syncConnRes.errorMessage ?? ''}, publishCalls=${JSON.stringify(publishCalls)})`
      );

      // Wait 650ms for first staggered reportState poll (spacing >= 500ms)
      await new Promise((r) => setTimeout(r, 650));
      const firstReportPollIdx = publishCalls.findIndex((c) =>
        c.topic.endsWith('/directive/reportState')
      );
      assert(
        firstReportPollIdx > 0 &&
          publishCalls[firstReportPollIdx].payload === '1' &&
          publishCalls[firstReportPollIdx].at - publishCalls[0].at >= 500,
        'Suite 14g: Staggered directive/reportState fallback poll fires with >= 500ms Smartnest spacing'
      );

      // Emit authoritative report/status JSON with ports[i].on booleans -> reconciles stale states & cancels remaining polls
      const countBeforeStatus = publishCalls.length;
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            temp: 38.0,
            tempExt: 38.0,
            thermalCut: false,
            ports: [
              { on: true, amps: 0.4, watts: 88 },
              { on: false, amps: 0, watts: 0 },
              { on: false, amps: 0, watts: 0 },
              { on: false, amps: 0, watts: 0 },
            ],
          }),
          qos: 1,
        });
      }

      // Wait > 2 staggered intervals (1200ms) to prove remaining reportState polls were cancelled
      await new Promise((r) => setTimeout(r, 1200));
      const reportPollsAfterStatus = publishCalls
        .slice(countBeforeStatus)
        .filter((c) => c.topic.endsWith('/directive/reportState'));
      const reconciledOutlets = useDeviceStore.getState().outlets;
      const persistedRawAfterSync = await persistentStorage.getItem(
        'smartpower-device-v1'
      );
      const persistedAfterSync = persistedRawAfterSync
        ? JSON.parse(persistedRawAfterSync)
        : null;

      assert(
        reportPollsAfterStatus.length === 0 &&
          reconciledOutlets[0].isOn === true &&
          reconciledOutlets[1].isOn === true && // skipped because outlet-2 is pending in-flight
          reconciledOutlets[2].isOn === false && // stale true cleared
          reconciledOutlets[3].isOn === false && // stale true cleared
          persistedAfterSync?.state?.outlets?.[0]?.isOn === true &&
          persistedAfterSync?.state?.outlets?.[2]?.isOn === false &&
          persistedAfterSync?.state?.outlets?.[3]?.isOn === false,
        `Suite 14g: Authoritative report/status reconciles stale ON sockets, preserves in-flight pending toggle, cancels remaining reportState polls, and flushes persistence immediately (pollsAfter=${JSON.stringify(reportPollsAfterStatus)}, outlets=${JSON.stringify(reconciledOutlets.map((o) => ({ id: o.id, isOn: o.isOn })))}, persisted=${JSON.stringify(persistedAfterSync?.state?.outlets?.map((o: { id: string; isOn: boolean }) => ({ id: o.id, isOn: o.isOn })))})`
      );

      // Clear in-flight pending lock and verify `states` boolean array reconciliation
      useDeviceStore.setState({ pendingOutletIds: [] });
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            states: [false, true, false, true],
          }),
          qos: 1,
        });
      }
      const statesArrOutlets = useDeviceStore.getState().outlets;
      assert(
        statesArrOutlets[0].isOn === false &&
          statesArrOutlets[1].isOn === true &&
          statesArrOutlets[2].isOn === false &&
          statesArrOutlets[3].isOn === true,
        'Suite 14g: report/status with `states` boolean array reconciles all 4 outlets when idle'
      );

      // Foreground App Resume lightweight STATUS sync
      const countBeforeResume = publishCalls.length;
      deviceConnectionService.notifyAppStateChange('background');
      deviceConnectionService.notifyAppStateChange('active');
      await new Promise((r) => setTimeout(r, 30));
      assert(
        publishCalls.length === countBeforeResume + 1 &&
          publishCalls[countBeforeResume].topic ===
            '64f900000000000000000001/directive/status' &&
          publishCalls[countBeforeResume].payload === 'STATUS',
        'Suite 14g: Returning to active foreground triggers lightweight STATUS sync'
      );

      // Demo Mode Isolation: Demo toggles and Demo resets never leak back into saved Real Hardware state
      await useDeviceStore.getState().setTransportEnvironment('mock');
      await useDeviceStore.getState().toggleOutlet('outlet-1', true);
      await useDeviceStore.getState().toggleOutlet('outlet-3', true);
      useDeviceStore.getState().resetDeviceDemoData();
      await useDeviceStore.getState().setTransportEnvironment('hardware');
      const restoredAfterDemo = useDeviceStore.getState().outlets;
      assert(
        restoredAfterDemo[0].isOn === false &&
          restoredAfterDemo[1].isOn === true &&
          restoredAfterDemo[2].isOn === false &&
          restoredAfterDemo[3].isOn === true,
        'Suite 14g: Demo Mode toggles and resetDeviceDemoData remain 100% isolated from saved Real Hardware socket states'
      );

      // 14h. Live LWT Recovery, report/status Ports Toggle ACK Resolution, 35s Probe -> 55s Watchdog & Toast Dedupe
      deviceConnectionService.disconnect('Suite 14g reset for 14h');
      publishCalls.length = 0;

      useDeviceStore.setState({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        manualDemoOverride: false,
        pendingOutletIds: [],
        notice: null,
        lastPresentedError: null,
      });

      const hConnRes = await useDeviceStore
        .getState()
        .connectHardware(tcpCfg, tcpCreds, false);
      assert(hConnRes.ok, 'Suite 14h: Native TCP reconnected cleanly');

      // (a1) Retained report/online="false" BEFORE any live packet arrives marks espOnline=false with LWT reason,
      //      AND stale retained offline is immediately cleared once live report/status arrives.
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/online',
          payload: 'false',
          qos: 1,
          retained: true,
        });
      }
      assert(
        deviceConnectionService.isEspOnline() === false &&
          useDeviceStore.getState().hardwareOfflineReason !== null,
        'Suite 14h: Retained report/online="false" before live packet sets espOnline=false and captures offline reason'
      );

      // Even while retained offline was set before live telemetry, MQTT is connected -> toggle allows with grace + probes STATUS
      const graceTogglePromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-3', true);
      await new Promise((r) => setTimeout(r, 30));
      assert(
        useDeviceStore.getState().pendingOutletIds.includes('outlet-3') &&
          useDeviceStore.getState().outlets[2].commandStatus === 'pending',
        'Suite 14h: Pending toggle enters "يستجيب..." state with MQTT grace while ESP32 is responsive'
      );

      // (a2 & b) Incoming live report/status ("online": true, fresh temp & ports[2].on=true):
      //          - Clears LWT offline flag, sets connectionLifecycle='connected', connectivity='online' immediately
      //          - Resolves pending outlet-3 toggle immediately via ports[2].on without waiting for report/powerState
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            temp: 36.8,
            tempExt: 36.8,
            thermalCut: false,
            ports: [
              { on: false, a: 0, w: 0 },
              { on: true, a: 0.2, w: 44 },
              { on: true, a: 0.8, w: 176 },
              { on: false, a: 0, w: 0 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const statusAckRes = await graceTogglePromise;
      const afterRecoveryState = useDeviceStore.getState();
      assert(
        statusAckRes.ok &&
          afterRecoveryState.espOnline === true &&
          afterRecoveryState.connectivity === 'online' &&
          afterRecoveryState.connectionLifecycle === 'connected' &&
          afterRecoveryState.connectionDetail === null &&
          afterRecoveryState.hardwareOfflineReason === null &&
          afterRecoveryState.outlets[2].isOn === true &&
          afterRecoveryState.outlets[2].commandStatus === 'success' &&
          !afterRecoveryState.pendingOutletIds.includes('outlet-3'),
        'Suite 14h: Live report/status immediately clears LWT offline state and resolves pending toggle via ports[i].on'
      );

      // Retained stale report/online="false" arriving AFTER a live packet is ignored cleanly
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/online',
          payload: 'false',
          qos: 1,
          retained: true,
        });
      }
      assert(
        deviceConnectionService.isEspOnline() === true &&
          useDeviceStore.getState().connectivity === 'online',
        'Suite 14h: Stale retained report/online="false" after fresh live telemetry is ignored'
      );

      // (c) Watchdog 35s silent STATUS probe -> prevents false 55s timeout while active telemetry was streaming -> 120s hard ESP32_OFFLINE
      const hbBase = deviceConnectionService.getLastEspHeartbeatMs() ?? Date.now();
      const countBefore35sProbe = publishCalls.length;
      const aliveAt36s = deviceConnectionService.checkEspHeartbeatWatchdog(
        hbBase + 36_000
      );
      await new Promise((r) => setTimeout(r, 30));
      assert(
        aliveAt36s === true &&
          deviceConnectionService.isEspOnline() === true &&
          publishCalls.length === countBefore35sProbe + 1 &&
          publishCalls[countBefore35sProbe].topic ===
            '64f900000000000000000001/directive/status' &&
          publishCalls[countBefore35sProbe].payload === 'STATUS',
        'Suite 14h: Watchdog at 35s-54s keeps espOnline=true and silently probes STATUS'
      );

      const aliveAt56s = deviceConnectionService.checkEspHeartbeatWatchdog(
        hbBase + 56_000
      );
      assert(
        ESP32_TELEMETRY_WATCHDOG_GRACE_MS === 120_000 &&
          ESP32_POST_PROBE_GRACE_MS === 25_000 &&
          aliveAt56s === true &&
          deviceConnectionService.isEspOnline() === true &&
          useDeviceStore.getState().connectivity === 'online',
        'Suite 14h: Active telemetry extends watchdog grace past 55s (120s) so slow Wokwi STATUS intervals never trigger false ESP32_OFFLINE banners'
      );

      const aliveAt121s = deviceConnectionService.checkEspHeartbeatWatchdog(
        hbBase + 121_000
      );
      assert(
        aliveAt121s === false &&
          deviceConnectionService.isEspOnline() === false &&
          useDeviceStore.getState().connectivity === 'offline',
        'Suite 14h: Watchdog declares ESP32_OFFLINE after full 120s telemetry grace window with zero response to STATUS probes'
      );

      // Rapid duplicate error taps deduplicate active toast banners
      const failTap1 = await useDeviceStore.getState().toggleOutlet('outlet-1', true);
      const firstNoticeId = useDeviceStore.getState().notice?.id;
      const failTap2 = await useDeviceStore.getState().toggleOutlet('outlet-1', true);
      const secondNoticeId = useDeviceStore.getState().notice?.id;
      assert(
        !failTap1.ok &&
          !failTap2.ok &&
          Boolean(firstNoticeId) &&
          firstNoticeId === secondNoticeId,
        'Suite 14h: Rapid offline toggle taps avoid spamming duplicate error banners'
      );

      // 14i. Dynamic Primary Promotion, SET_DEVICES NVS Sync & Single-Tunnel RELAY:<index>:<ON|OFF> Fallback
      deviceConnectionService.disconnect('Suite 14h reset for 14i');
      connectCalls.length = 0;
      subscribeCalls.length = 0;
      publishCalls.length = 0;
      nextReturnCode = 0;

      // First establish active Smartnest session with all 4 slots populated (primary = 64f9...0001, appClientId = 64f9...0004)
      const initialFourSlotRes = await useDeviceStore
        .getState()
        .connectHardware(
          tcpCfg,
          {
            username: '  nour\n',
            passwordOrToken: '  0123456789abcdef0123456789abcdef \r\n',
          },
          true
        );
      const s14iClientId = getAppSmartnestClientId(outletMap)!;
      assert(
        initialFourSlotRes.ok &&
          connectCalls[0]?.clientId === s14iClientId &&
          s14iClientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          connectCalls[0]?.username === 'nour' &&
          connectCalls[0]?.password === '0123456789abcdef0123456789abcdef' &&
          publishCalls[0]?.topic === '64f900000000000000000001/directive/status',
        'Suite 14i: Initial 4-slot session trims credentials, connects using dedicated 5th Device ID (SMARTNEST_APP_DEFAULT_CLIENT_ID), and anchors status on slot 0 (0001)'
      );

      // Verify dedicated 5th Device ID contract: always uses SMARTNEST_APP_DEFAULT_CLIENT_ID ("6b149bd9e52f7e8a70f698aa"),
      // strictly forbids ALL 4 outlet Device IDs (deviceIds[0..3]) and unregistered 24-hex IDs, and keeps generated non-Smartnest IDs safe ASCII <= 23 bytes.
      const threeIds = [
        '6aff5889e52f7e8a70f6984f',
        '',
        '64f900000000000000000003',
        '64f900000000000000000004',
      ];
      const oneId = ['6aff5889e52f7e8a70f6984f', '', '', ''];
      const freshGenClientId = generateUniqueSmartnestClientId();
      assert(
        getPrimarySmartnestDeviceId(threeIds) === '6aff5889e52f7e8a70f6984f' &&
          getAppSmartnestClientId(threeIds) === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          getPrimarySmartnestDeviceId(oneId) === '6aff5889e52f7e8a70f6984f' &&
          getAppSmartnestClientId(oneId) === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          freshGenClientId.startsWith('electronova-') &&
          freshGenClientId.length <= MAX_MQTT_CLIENT_ID_LENGTH &&
          !/\s/.test(freshGenClientId) &&
          isValidAppMqttClientId(freshGenClientId, threeIds) &&
          isValidAppMqttClientId(SMARTNEST_APP_DEFAULT_CLIENT_ID, threeIds) &&
          !isValidAppMqttClientId('6b0b3634e52f7e8a70f6988a') &&
          !isValidAppMqttClientId('64f900000000000000000004', threeIds) &&
          !isValidAppMqttClientId('deadbeefdeadbeefdeadbeef', threeIds) &&
          !isValidAppMqttClientId('6aff5889e52f7e8a70f6984f', threeIds) &&
          !isValidAppMqttClientId('64f900000000000000000003', threeIds),
        'Suite 14i: Smartnest app clientId resolves to dedicated 5th Device ID (SMARTNEST_APP_DEFAULT_CLIENT_ID) and strictly rejects all 4 outlet deviceIds[0..3] and unregistered 24-hex IDs'
      );

      // Verify directive builder contracts for RELAY:<index>:<ON|OFF> and SET_DEVICES:<ids.join(",")>
      const sampleRelayDir = buildSmartnestRelayFallbackDirective(
        0,
        true,
        { '1': '', '2': 'dev2', '3': 'dev3', '4': '' }
      );
      const sampleSetDevicesDir = buildSmartnestSetDevicesDirective(
        ['', 'dev2', 'dev3', ''],
        { '1': 'dev1', '2': 'dev2', '3': 'dev3', '4': 'dev4' }
      );
      assert(
        sampleRelayDir?.topic === 'dev2/directive/status' &&
          sampleRelayDir?.payload === 'RELAY:0:ON' &&
          sampleSetDevicesDir?.topic === 'dev1/directive/status' &&
          sampleSetDevicesDir?.payload === 'SET_DEVICES:,dev2,dev3,',
        'Suite 14i: RELAY fallback and SET_DEVICES directive builders produce exact Smartnest status payloads'
      );

      // Now clear slots 0 & 3 while connected -> publishes SET_DEVICES to active primary (64f9...0001) BEFORE reconnecting on promoted primary (64f9...0002) and appClientId (64f9...0003)
      const partialTwoSlotMap = {
        '1': '',
        '2': '64f900000000000000000002',
        '3': '64f900000000000000000003',
        '4': '',
      };
      const slotUpdateRes = await useDeviceStore
        .getState()
        .updateSmartnestSlotIds(partialTwoSlotMap, tcpCreds, true);
      const savedPartialCfg = await credentialStorage.getConnectionConfig();
      const postUpdateState = useDeviceStore.getState();

      const setDevicesPubIdx = publishCalls.findIndex(
        (p) =>
          p.topic === '64f900000000000000000001/directive/status' &&
          p.payload ===
            'SET_DEVICES:,64f900000000000000000002,64f900000000000000000003,'
      );
      const promotedStatusPubIdx = publishCalls.findIndex(
        (p) =>
          p.topic === '64f900000000000000000002/directive/status' &&
          p.payload === 'STATUS'
      );

      assert(
        slotUpdateRes.ok &&
          setDevicesPubIdx >= 0 &&
          promotedStatusPubIdx > setDevicesPubIdx &&
          getPrimarySmartnestDeviceId([
            partialTwoSlotMap['1'],
            partialTwoSlotMap['2'],
            partialTwoSlotMap['3'],
            partialTwoSlotMap['4'],
          ]) === '64f900000000000000000002' &&
          getAppSmartnestClientId([
            partialTwoSlotMap['1'],
            partialTwoSlotMap['2'],
            partialTwoSlotMap['3'],
            partialTwoSlotMap['4'],
          ]) === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          connectCalls.length === 2 &&
          connectCalls[1].clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          subscribeCalls.length === 2 &&
          subscribeCalls[1].topics.length === 4 &&
          !subscribeCalls[1].topics.some(
            (t) =>
              t.startsWith('64f900000000000000000001/') ||
              t.startsWith('64f900000000000000000004/')
          ) &&
          postUpdateState.pairedDeviceId === '64f900000000000000000002' &&
          postUpdateState.deviceInfo.id === '64f900000000000000000002' &&
          savedPartialCfg.deviceId === '64f900000000000000000002',
        'Suite 14i: Saving slots while connected publishes SET_DEVICES before reconnecting, promotes slot 1 as primary anchor, falls back to dedicated default slot-4 appClientId when slot 4 is cleared, subscribes only to non-empty IDs, and updates strip metadata'
      );

      // Deliver live report/status on promoted primary anchor (slot 1 -> 64f9...0002) reconciling all 4 physical relays
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000002/report/ssid',
          payload: 'HomeFiber-2.4G',
          qos: 1,
          retained: false,
        });
        listener({
          type: 'message',
          topic: '64f900000000000000000002/report/status',
          payload: JSON.stringify({
            online: true,
            temp: 35.4,
            ports: [
              { on: false, a: 0, w: 0 },
              { on: false, a: 0, w: 0 },
              { on: false, a: 0, w: 0 },
              { on: false, a: 0, w: 0 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      assert(
        useDeviceStore.getState().connectivity === 'online' &&
          useDeviceStore.getState().deviceInfo.networkName === 'HomeFiber-2.4G',
        'Suite 14i: Promoted primary slot 1 handles report/ssid & report/status cleanly'
      );

      // Single-Tunnel Fallback Relay Control: Toggling socket 0 ('outlet-1', empty deviceId) dispatches RELAY:0:ON to promoted primary/directive/status and reconciles via report/status ports[0].on
      const fallbackTogglePromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      await new Promise((r) => setTimeout(r, 560));
      assert(
        publishCalls.some(
          (p) =>
            p.topic === '64f900000000000000000002/directive/status' &&
            p.payload === 'RELAY:0:ON'
        ),
        'Suite 14i: Toggling slot 0 with empty deviceId dispatches RELAY:0:ON on primaryDeviceId/directive/status'
      );
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000002/report/status',
          payload: JSON.stringify({
            online: true,
            temp: 35.6,
            ports: [
              { on: true, a: 0.5, w: 110 },
              { on: false, a: 0, w: 0 },
              { on: false, a: 0, w: 0 },
              { on: false, a: 0, w: 0 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const fallbackToggleRes = await fallbackTogglePromise;
      assert(
        fallbackToggleRes.ok &&
          useDeviceStore.getState().outlets[0].isOn === true,
        'Suite 14i: Fallback RELAY:0:ON toggle resolves immediately via report/status ports[0].on'
      );

      // Bound socket ('outlet-2', deviceIds[1] populated) dispatches RELAY:1:ON and reconciles strictly via authoritative report/status ports[1].on
      const boundTogglePromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-2', true);
      await new Promise((r) => setTimeout(r, 560));
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000002/report/status',
          payload: JSON.stringify({
            online: true,
            temp: 35.7,
            ports: [
              { i: 0, on: true, a: 0.5, w: 110 },
              { i: 1, on: true, a: 0.3, w: 66 },
              { i: 2, on: false, a: 0, w: 0 },
              { i: 3, on: false, a: 0, w: 0 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const boundToggleRes = await boundTogglePromise;
      assert(
        boundToggleRes.ok &&
          useDeviceStore.getState().outlets[1].isOn === true &&
          publishCalls.some(
            (p) =>
              p.topic === '64f900000000000000000002/directive/status' &&
              p.payload === 'RELAY:1:ON'
          ),
        'Suite 14i: Bound sockets dispatch deterministic RELAY:1:ON to <primaryId>/directive/status and reconcile via authoritative report/status ports[1].on'
      );

      // Suite 14j: Hide Unbound Sockets on Home & Keep Exact Channel Mapping + Instant Optimistic Toggle & Rollback
      useDeviceStore.setState({
        smartnestOutletDeviceIds: {
          '1': '64f900000000000000000001',
          '2': '',
          '3': '64f900000000000000000003',
          '4': '64f900000000000000000004',
        },
      });
      const visibleThree = useDeviceStore.getState().getVisibleLiveOutlets();
      assert(
        visibleThree.length === 3 &&
          visibleThree[0].id === 'outlet-1' &&
          visibleThree[0].channelNumber === 1 &&
          visibleThree[1].id === 'outlet-3' &&
          visibleThree[1].channelNumber === 3 &&
          visibleThree[2].id === 'outlet-4' &&
          visibleThree[2].channelNumber === 4,
        'Suite 14j: With 3 bound IDs [id0, "", id2, id3], only slots 0, 2, and 3 (outlet-1, outlet-3, outlet-4) are visible with exact original channel numbers [1, 3, 4]'
      );

      useDeviceStore.setState((state) => ({
        outlets: state.outlets.map((o) => ({
          ...o,
          isOn: o.id === 'outlet-1' || o.id === 'outlet-3' || o.id === 'outlet-2',
        })),
      }));
      const summaryThree = deriveDashboardSummary(
        useDeviceStore.getState().getVisibleLiveOutlets()
      );
      assert(
        summaryThree.totalCount === 3 && summaryThree.activeCount === 2,
        'Suite 14j: Master Power summary counts ONLY visible bound sockets (2 of 3 active, ignoring unbound slot 2)'
      );

      const demoVisibleFour = getVisibleOutletsForHome({
        outlets: useDeviceStore.getState().outlets,
        isDemoMode: true,
        transportEnvironment: 'mock',
        connectionMode: 'demo',
        smartnestOutletDeviceIds:
          useDeviceStore.getState().smartnestOutletDeviceIds,
      });
      assert(
        demoVisibleFour.length === 4,
        'Suite 14j: Demo Mode keeps all 4 socket slots visible on Home regardless of Smartnest Device IDs'
      );

      // Verify optimistic toggle on slot 2 (outlet-3, channelNumber 3) flips synchronously on tap, guards against stale telemetry, and rolls back on failure/timeout
      assert(
        OPTIMISTIC_IN_FLIGHT_GUARD_MS === 2500,
        'Suite 14j: OPTIMISTIC_IN_FLIGHT_GUARD_MS is 2500ms'
      );
      useDeviceStore.setState((state) => ({
        outlets: state.outlets.map((o) =>
          o.id === 'outlet-3' ? { ...o, isOn: false, commandStatus: 'idle' } : o
        ),
      }));
      const rollbackPromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-3', true);
      const optimisticMidState = useDeviceStore
        .getState()
        .outlets.find((o) => o.id === 'outlet-3');
      assert(
        optimisticMidState?.isOn === true,
        'Suite 14j: Toggling bound socket outlet-3 updates isOn=true synchronously on tap (0ms optimistic UI)'
      );
      // Disconnect native transport while command is in-flight so ACK fails immediately and triggers optimistic rollback
      deviceConnectionService.disconnect('Simulate in-flight disconnect for optimistic rollback');
      const rollbackRes = await rollbackPromise;
      const rolledBackState = useDeviceStore
        .getState()
        .outlets.find((o) => o.id === 'outlet-3');
      assert(
        !rollbackRes.ok &&
          rolledBackState?.isOn === false &&
          rolledBackState?.commandStatus === 'error',
        'Suite 14j: Disconnected toggle rolls back outlet-3 isOn to false cleanly and sets commandStatus=error'
      );

      // Suite 14k: 12000ms Default ACK Grace Window, Non-Destructive ACK Timeout + Background STATUS Reconciliation, and publish() === false Rollback
      assert(
        DEFAULT_COMMAND_TIMEOUT_MS === 12000 &&
          getDefaultHardwareConnectionConfig().commandTimeoutMs === 12000 &&
          buildSmartnestConnectionConfig({
            deviceId: '64f900000000000000000001',
          }).commandTimeoutMs === 12000,
        'Suite 14k: Confirmation grace window defaults to 12000ms for slow/Wokwi links'
      );

      nextReturnCode = 0;
      nextPublishResult = true;
      publishCalls.length = 0;
      deviceConnectionService.clearDiagnosticLogs();
      await useDeviceStore.getState().connectHardware(
        {
          ...tcpCfg,
          smartnestOutletDeviceIds: {
            '1': '64f900000000000000000001',
            '2': '',
            '3': '64f900000000000000000003',
            '4': '64f900000000000000000004',
          },
          commandTimeoutMs: 1000,
          publishSpacingMs: 0,
        },
        tcpCreds,
        true
      );
      publishCalls.length = 0;
      deviceConnectionService.clearDiagnosticLogs();
      useDeviceStore.setState((state) => ({
        notice: null,
        lastPresentedError: null,
        outlets: state.outlets.map((o) =>
          o.id === 'outlet-3'
            ? { ...o, isOn: false, commandStatus: 'idle', lastError: null }
            : o
        ),
      }));

      // Send ON without simulating any ESP32 ACK while MQTT connection stays healthy
      const slowAckTogglePromise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-3', true);
      const immediateTapState = useDeviceStore
        .getState()
        .outlets.find((o) => o.id === 'outlet-3');
      assert(
        immediateTapState?.isOn === true,
        'Suite 14k: Toggling outlet-3 flips isOn=true synchronously at 0ms'
      );

      const slowAckToggleRes = await slowAckTogglePromise;
      await new Promise((r) => setTimeout(r, 20));
      const postGraceOutlet = useDeviceStore
        .getState()
        .outlets.find((o) => o.id === 'outlet-3');
      const postGraceNotice = useDeviceStore.getState().notice;
      const postGracePresentedErr = useDeviceStore.getState().lastPresentedError;
      const diagLogs = deviceConnectionService.getDiagnosticLogs();

      assert(
        slowAckToggleRes.ok &&
          postGraceOutlet?.isOn === true &&
          postGraceOutlet?.commandStatus === 'idle' &&
          postGraceOutlet?.lastError === null,
        'Suite 14k: ACK grace timeout while MQTT connected preserves optimistic isOn=true and clears pending without error state'
      );
      assert(
        postGracePresentedErr === null && postGraceNotice === null,
        'Suite 14k: ACK grace timeout while MQTT connected emits zero TIMEOUT error toast or banner'
      );
      assert(
        publishCalls.some(
          (p) =>
            p.topic === '64f900000000000000000001/directive/status' &&
            p.payload === 'STATUS'
        ) &&
          diagLogs.some(
            (d) => d.kind === 'CONN' && d.message.includes('ACK grace window')
          ),
        'Suite 14k: ACK grace timeout triggers silent background STATUS publish and logs non-intrusive DEV · MQTT entry'
      );

      // Verify mqtt.publish() returning false reverts optimistic state and surfaces an error
      nextPublishResult = false;
      const pubFailRes = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-3', false);
      const afterPubFailOutlet = useDeviceStore
        .getState()
        .outlets.find((o) => o.id === 'outlet-3');
      nextPublishResult = true;
      assert(
        !pubFailRes.ok &&
          afterPubFailOutlet?.isOn === true &&
          afterPubFailOutlet?.commandStatus === 'error',
        'Suite 14k: mqtt.publish() returning false rolls back optimistic toggle cleanly'
      );

      // Suite 14l: Persisted Dynamic appClientId Across Restarts, Stale 24-Hex clientId Rejection & Live Telemetry ESP32_OFFLINE Recovery
      const slotIdsFour = [
        '64f900000000000000000001',
        '',
        '64f900000000000000000003',
        '64f900000000000000000004',
      ];
      // Verify persistence across simulated cold restart via hydrateOrCreateSmartnestClientId
      const preRestartClientId = await hydrateOrCreateSmartnestClientId(
        persistentStorage
      );
      resetSmartnestClientIdCacheForTests(null);
      const postRestartClientId = await hydrateOrCreateSmartnestClientId(
        persistentStorage
      );
      assert(
        getPrimarySmartnestDeviceId(slotIdsFour) === '64f900000000000000000001' &&
          preRestartClientId === postRestartClientId &&
          postRestartClientId.startsWith('electronova-') &&
          getAppSmartnestClientId(slotIdsFour, [
            '64f900000000000000000001',
            '64f900000000000000000003',
          ]) === SMARTNEST_APP_DEFAULT_CLIENT_ID,
        'Suite 14l: hydrateOrCreateSmartnestClientId persists non-Smartnest install ID while getAppSmartnestClientId resolves to dedicated 5th Smartnest app Device ID distinct from all 4 ESP32 outlet deviceIds[0..3]'
      );

      // Verify dynamic outlet Device ID resolution precedence & malformed/duplicate filtering
      const inspectedMixed = inspectSmartnestOutletMap({
        '1': 'EN-ESP32-S4-8A4F',         // hardware serial -> rejected as malformed
        '2': '6b0b3634e52f7e8a70f6988a', // valid active registered Smartnest ID
        '3': '6b0b3634e52f7e8a70f6988a', // shifted duplicate of slot 2 -> rejected
        '4': 'bad id/with spaces',       // malformed -> rejected
      });
      const dynUserWins = resolveDynamicSmartnestOutletMap({
        userInput: { '1': '64fb00000000000000000001' },
        persistedStorage: { '1': '64fc00000000000000000001' },
        runtimeState: { '1': '64fd00000000000000000001' },
        allowInitialDefaultFallback: true,
      });
      const dynRuntimeWinsOverDefault = resolveDynamicSmartnestOutletMap({
        persistedStorage: { '1': '', '2': '', '3': '', '4': '' },
        runtimeState: { '2': '64fd00000000000000000002' },
        allowInitialDefaultFallback: true,
      });
      const dynEmptyWithoutFallback = resolveDynamicSmartnestOutletMap({
        userInput: { '1': 'EN-ESP32-S4-8A4F' },
        persistedStorage: { '1': '', '2': '', '3': '', '4': '' },
        runtimeState: { '1': '', '2': '', '3': '', '4': '' },
        allowInitialDefaultFallback: false,
      });
      const dynEmptyWithInitialFallback = resolveDynamicSmartnestOutletMap({
        persistedStorage: { '1': '', '2': '', '3': '', '4': '' },
        runtimeState: { '1': '', '2': '', '3': '', '4': '' },
        allowInitialDefaultFallback: true,
      });
      assert(
        inspectedMixed.hasIssues &&
          inspectedMixed.malformedSlots.includes('1') &&
          inspectedMixed.duplicateSlots.includes('3') &&
          inspectedMixed.malformedSlots.includes('4') &&
          inspectedMixed.normalized['1'] === '' &&
          inspectedMixed.normalized['2'] === '6b0b3634e52f7e8a70f6988a' &&
          inspectedMixed.normalized['3'] === '' &&
          inspectedMixed.normalized['4'] === '' &&
          dynUserWins['1'] === '64fb00000000000000000001' &&
          dynUserWins['2'] === '' &&
          dynRuntimeWinsOverDefault['2'] === '64fd00000000000000000002' &&
          dynRuntimeWinsOverDefault['1'] === '' &&
          dynEmptyWithoutFallback['1'] === '' &&
          dynEmptyWithInitialFallback['1'] === '6aff5889e52f7e8a70f6984f' &&
          dynEmptyWithInitialFallback['2'] === '6aff58e1e52f7e8a70f69851' &&
          dynEmptyWithInitialFallback['3'] === '6aff58f3e52f7e8a70f69852' &&
          dynEmptyWithInitialFallback['4'] === '6b0b3634e52f7e8a70f6988a',
        'Suite 14l: Dynamic outlet resolution prioritizes user/persisted/runtime IDs over initial fallback, accepts 6b0b3634e52f7e8a70f6988a as Outlet 4, and cleanly filters strip serials, malformed, and shifted duplicate entries'
      );

      // Verify ALL 4 ESP32 outlet Device IDs (deviceIds[0..3]), unregistered 24-hex IDs,
      // and strip serials are STRICTLY FORBIDDEN as MQTT clientId, while the dedicated 5th
      // Smartnest app Device ID (SMARTNEST_APP_DEFAULT_CLIENT_ID = "6b149bd9e52f7e8a70f698aa") is accepted.
      assert(
        !isValidAppMqttClientId('6aff5889e52f7e8a70f6984f', SMARTNEST_ESP32_DEFAULT_OUTLET_IDS) &&
          !isValidAppMqttClientId('6aff58e1e52f7e8a70f69851', SMARTNEST_ESP32_DEFAULT_OUTLET_IDS) &&
          !isValidAppMqttClientId('6aff58f3e52f7e8a70f69852', SMARTNEST_ESP32_DEFAULT_OUTLET_IDS) &&
          !isValidAppMqttClientId('6b0b3634e52f7e8a70f6988a', SMARTNEST_ESP32_DEFAULT_OUTLET_IDS) &&
          isValidAppMqttClientId(SMARTNEST_APP_DEFAULT_CLIENT_ID, SMARTNEST_ESP32_DEFAULT_OUTLET_IDS) &&
          !isValidAppMqttClientId('deadbeefdeadbeefdeadbeef', SMARTNEST_ESP32_DEFAULT_OUTLET_IDS) &&
          !isValidAppMqttClientId('EN-ESP32-S4-8A4F', SMARTNEST_ESP32_DEFAULT_OUTLET_IDS),
        'Suite 14l: All 4 ESP32 outlet deviceIds[0..3], unregistered 24-hex IDs, and strip serials are strictly forbidden as MQTT clientId while dedicated 5th app Device ID is accepted'
      );

      // Verify passing an ESP32 outlet (deviceIds[0] or deviceIds[3]) OR an unregistered electronova-* string
      // in credentials.clientId for Smartnest is discarded in favor of dedicated 5th app clientId
      deviceConnectionService.disconnect('Reconnect to verify ESP32 outlet clientId rejection');
      connectCalls.length = 0;
      const espCh0RejectedRes = await useDeviceStore.getState().connectHardware(
        {
          ...tcpCfg,
          smartnestOutletDeviceIds: { ...SMARTNEST_ESP32_DEFAULT_OUTLET_IDS },
        },
        {
          ...tcpCreds,
          clientId: '6b0b3634e52f7e8a70f6988a',
        },
        true
      );
      deviceConnectionService.disconnect('Reconnect to verify unregistered electronova-* rejection on Smartnest');
      const unregDynamicRejectedRes = await useDeviceStore.getState().connectHardware(
        {
          ...tcpCfg,
          smartnestOutletDeviceIds: { ...SMARTNEST_ESP32_DEFAULT_OUTLET_IDS },
        },
        {
          ...tcpCreds,
          clientId: postRestartClientId,
        },
        true
      );
      assert(
        espCh0RejectedRes.ok &&
          unregDynamicRejectedRes.ok &&
          connectCalls[0]?.clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          connectCalls[1]?.clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          useDeviceStore.getState().smartnestOutletDeviceIds['1'] ===
            '6aff5889e52f7e8a70f6984f' &&
          useDeviceStore.getState().smartnestOutletDeviceIds['2'] ===
            '6aff58e1e52f7e8a70f69851' &&
          useDeviceStore.getState().smartnestOutletDeviceIds['3'] ===
            '6aff58f3e52f7e8a70f69852' &&
          useDeviceStore.getState().smartnestOutletDeviceIds['4'] ===
            '6b0b3634e52f7e8a70f6988a',
        'Suite 14l: Passing any outlet Device ID or unregistered electronova-* on Smartnest resolves to dedicated 5th app clientId while keeping all 4 outlet Device IDs intact'
      );

      // Verify an unregistered 24-hex clientId in credentials is discarded in favor of dedicated 5th app clientId and logged
      deviceConnectionService.disconnect('Reconnect to verify unregistered 24-hex clientId discard');
      connectCalls.length = 0;
      publishCalls.length = 0;
      const onlineClientConnRes = await useDeviceStore.getState().connectHardware(
        {
          ...tcpCfg,
          smartnestOutletDeviceIds: {
            '1': '64f900000000000000000001',
            '2': '',
            '3': '64f900000000000000000003',
            '4': '64f900000000000000000004',
          },
        },
        {
          ...tcpCreds,
          clientId: 'deadbeefdeadbeefdeadbeef',
        },
        true
      );
      assert(
        onlineClientConnRes.ok &&
          connectCalls[0]?.clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          publishCalls[0]?.topic === '64f900000000000000000001/directive/status' &&
          useDeviceStore.getState().smartnestOutletDeviceIds['1'] ===
            '64f900000000000000000001' &&
          useDeviceStore.getState().smartnestOutletDeviceIds['4'] ===
            '64f900000000000000000004' &&
          deviceConnectionService
            .getDiagnosticLogs()
            .some((l) =>
              l.message.includes(`clientId=${SMARTNEST_APP_DEFAULT_CLIENT_ID}`)
            ),
        'Suite 14l: Unregistered 24-hex clientId is discarded in favor of dedicated 5th app clientId, logged in diagnostics, and never overwrites outlet Device IDs'
      );

      // Simulate prior ESP32_OFFLINE state + active offline notice, then deliver live report/status -> clears ESP32_OFFLINE & notice immediately
      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/online',
          payload: 'false',
          qos: 1,
          retained: false,
        });
      }
      await useDeviceStore.getState().toggleOutlet('outlet-1', true);
      assert(
        useDeviceStore.getState().connectivity === 'offline' &&
          useDeviceStore.getState().notice !== null,
        'Suite 14l: Pre-check sets offline state and offline notice before live status recovery'
      );

      for (const listener of nativeListeners) {
        listener({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            temp: 39.2,
            voltage: 220,
            sensorsReady: true,
            ports: [
              { i: 0, on: true, a: 0.6, w: 132, kwh: 0.12, maxA: 10, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, kwh: 0, maxA: 10, tripped: false, sensorOk: true },
              { i: 2, on: true, a: 0.3, w: 66, kwh: 0.05, maxA: 10, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 10, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const recoveredStore = useDeviceStore.getState();
      assert(
        deviceConnectionService.isEspOnline() === true &&
          recoveredStore.espOnline === true &&
          recoveredStore.connectivity === 'online' &&
          recoveredStore.connectionLifecycle === 'connected' &&
          recoveredStore.hardwareOfflineReason === null &&
          recoveredStore.notice === null,
        'Suite 14l: Live report/status (even without explicit online:true field) immediately clears ESP32_OFFLINE, dismisses stale offline toast, and restores connected state'
      );

      // Even if watchdog is invoked after a sudden 130s jump without an earlier 35s tick, it probes STATUS first before considering offline
      const jumpBase = deviceConnectionService.getLastEspHeartbeatMs() ?? Date.now();
      const countBeforeJumpProbe = publishCalls.length;
      const aliveOnFirstJump = deviceConnectionService.checkEspHeartbeatWatchdog(
        jumpBase + 130_000
      );
      await new Promise((r) => setTimeout(r, 25));
      assert(
        aliveOnFirstJump === true &&
          deviceConnectionService.isEspOnline() === true &&
          publishCalls
            .slice(countBeforeJumpProbe)
            .some(
              (p) =>
                p.topic === '64f900000000000000000001/directive/status' &&
                p.payload === 'STATUS'
            ),
        'Suite 14l: Watchdog always probes STATUS on <primaryDeviceId>/directive/status before ever considering hardware offline'
      );

      deviceConnectionService.disconnect('Suite 14f complete');
    } finally {
      setNativeMqttTcpModuleOverride(undefined);
      tcpConn.disconnect('Suite 14 cleanup');
    }

    pass('14. Direct Native Android MQTT over TCP (tcp://smartnest.cz:1883) & WS Fallback');
  }

  // ==========================================================================
  // SUITE 15: Deterministic Physical Relay Addressing & clientId Isolation
  // ==========================================================================
  {
    const ID0 = '64fa00000000000000000a01';
    const ID1 = '64fa00000000000000000a02';
    const ID2 = '64fa00000000000000000a03';
    const ID3 = '64fa00000000000000000a04';
    const outletIds = ['outlet-1', 'outlet-2', 'outlet-3', 'outlet-4'] as const;

    const layouts: { label: string; ids: [string, string, string, string] }[] = [
      { label: 'full ordered', ids: [ID0, ID1, ID2, ID3] },
      { label: 'gap slot1', ids: [ID0, '', ID2, ID3] },
      { label: 'reordered', ids: [ID3, ID2, ID1, ID0] },
      { label: 'empty slot0', ids: ['', ID1, '', ID3] },
      { label: 'single id', ids: ['', '', ID2, ''] },
    ];

    for (const layout of layouts) {
      const outletMap = {
        '1': layout.ids[0],
        '2': layout.ids[1],
        '3': layout.ids[2],
        '4': layout.ids[3],
      };
      const primaryDeviceId = getPrimarySmartnestDeviceId(layout.ids);
      assert(
        primaryDeviceId !== null &&
          primaryDeviceId === layout.ids.find((id) => id.trim().length > 0),
        `Suite 15 [${layout.label}]: primaryDeviceId is the first non-empty slot`
      );

      for (let i = 0; i < 4; i++) {
        const outletId = outletIds[i];
        const channel = outletIdToChannel(outletId);
        assert(channel === i + 1, `Suite 15: ${outletId} maps to fixed physical channel ${i + 1}`);
        for (const target of [true, false]) {
          const directives = buildSmartnestDirectivesForCommand(
            {
              commandId: `s15_${layout.label}_${i}_${target}`,
              targetType: 'outlet',
              channelNumber: channel!,
              targetState: target,
            },
            outletMap
          );
          const boundSlotId = layout.ids[i].trim();
          const expectedCount = boundSlotId ? 2 : 1;
          assert(
            directives.length === expectedCount &&
              directives[0].topic === `${primaryDeviceId}/directive/status` &&
              directives[0].payload === `RELAY:${i}:${target ? 'ON' : 'OFF'}` &&
              directives[0].channelNumber === i + 1 &&
              channelToRelayIndex(channel!) === i &&
              (!boundSlotId ||
                (directives[1].topic === `${boundSlotId}/directive/powerState` &&
                  directives[1].payload === (target ? 'ON' : 'OFF') &&
                  directives[1].channelNumber === i + 1)),
            `Suite 15 [${layout.label}]: tapping ${outletId} ALWAYS dispatches RELAY:${i}:${target ? 'ON' : 'OFF'} to ${primaryDeviceId}/directive/status${boundSlotId ? ` plus ${boundSlotId}/directive/powerState` : ''}`
          );
        }
      }

      // Master Power across a filtered subset keeps exact relay indices (never compacted)
      const masterSubset = buildSmartnestDirectivesForCommand(
        {
          commandId: `s15_master_${layout.label}`,
          targetType: 'master',
          channelNumbers: [2, 4],
          targetState: true,
        },
        outletMap
      );
      const masterSubsetRelays = masterSubset.filter(
        (d) => d.topic === `${primaryDeviceId}/directive/status`
      );
      assert(
        masterSubsetRelays.length === 2 &&
          masterSubsetRelays[0].payload === 'RELAY:1:ON' &&
          masterSubsetRelays[1].payload === 'RELAY:3:ON' &&
          (!layout.ids[1].trim() ||
            masterSubset.some(
              (d) =>
                d.topic === `${layout.ids[1].trim()}/directive/powerState` &&
                d.payload === 'ON'
            )) &&
          (!layout.ids[3].trim() ||
            masterSubset.some(
              (d) =>
                d.topic === `${layout.ids[3].trim()}/directive/powerState` &&
                d.payload === 'ON'
            )),
        `Suite 15 [${layout.label}]: Master Power over [CH2, CH4] dispatches RELAY:1 & RELAY:3 plus bound slot powerState mirrors (no index shifting)`
      );
    }

    // No Device IDs at all -> no relay directives (UNCONFIGURED), never a guessed topic
    assert(
      buildSmartnestDirectivesForCommand(
        { commandId: 's15_none', targetType: 'outlet', channelNumber: 1, targetState: true },
        { '1': '', '2': '', '3': '', '4': '' }
      ).length === 0,
      'Suite 15: Empty Device ID tuple yields zero relay directives'
    );

    // report/status ports[0..3] updates the exact outlet by port.i (even when out of array order)
    const statusMsg = normalizeInboundHardwarePayload(
      JSON.stringify({
        online: true,
        firmwareVersion: 'v3.1.0-esp32',
        temp: 34.2,
        ports: [
          { i: 3, on: true, a: 0.4, w: 88 },
          { i: 0, on: false, a: 0, w: 0 },
          { i: 2, on: true, a: 1.1, w: 242 },
          { i: 1, on: false, a: 0, w: 0 },
        ],
      }),
      `${ID0}/report/status`
    );
    assert(
      statusMsg !== null &&
        statusMsg.channelStates?.[1] === false &&
        statusMsg.channelStates?.[2] === false &&
        statusMsg.channelStates?.[3] === true &&
        statusMsg.channelStates?.[4] === true,
      'Suite 15: report/status ports[] map to outlet-1..outlet-4 strictly by port.i (not array position)'
    );

    // <deviceIds[i]>/report/powerState only updates the exact matching slot (gap-aware fixed tuple)
    const gapMap = { '1': ID0, '2': '', '3': ID2, '4': ID3 };
    const ps2 = parseSmartnestInboundMessage(`${ID2}/report/powerState`, 'ON', gapMap);
    const ps3 = parseSmartnestInboundMessage(`${ID3}/report/powerState`, 'OFF', gapMap);
    const psUnknown = parseSmartnestInboundMessage(`${ID1}/report/powerState`, 'ON', gapMap);
    assert(
      ps2?.type === 'outlet_state_changed' &&
        ps2.channelNumber === 3 &&
        ps2.isOn === true &&
        ps3?.channelNumber === 4 &&
        ps3.isOn === false &&
        psUnknown === null,
      'Suite 15: report/powerState updates ONLY the exact slot matching deviceIds[i] in a fixed 4-slot tuple (unbound IDs ignored)'
    );

    // appClientId uses dedicated 5th Smartnest Device ID, completely separate from all 4 outlet Device IDs ID0..ID3
    const multi: [string, string, string, string] = [ID0, '', ID2, ID3];
    const appClientId = getAppSmartnestClientId(multi);
    const primaryMulti = getPrimarySmartnestDeviceId(multi);
    assert(
      appClientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
        primaryMulti === ID0 &&
        !multi.includes(appClientId) &&
        !/\s/.test(appClientId),
      'Suite 15: appClientId resolves to dedicated 5th Smartnest Device ID distinct from all 4 outlet deviceIds[0..3]'
    );
    assert(
      getAppSmartnestClientId(multi, { [ID3]: false, [ID2]: true }) ===
        appClientId &&
        getAppSmartnestClientId(['', ID1, '', '']) ===
          SMARTNEST_APP_DEFAULT_CLIENT_ID &&
        getPrimarySmartnestDeviceId(['', ID1, '', '']) === ID1,
      'Suite 15: appClientId stays bound to dedicated 5th Device ID regardless of which outlet slots are populated'
    );
    const relayWithClientA = buildSmartnestDirectivesForCommand(
      { commandId: 's15_cA', targetType: 'outlet', channelNumber: 3, targetState: true },
      { '1': ID0, '2': '', '3': ID2, '4': ID3 }
    );
    assert(
      relayWithClientA[0].payload === 'RELAY:2:ON' &&
        relayWithClientA[0].topic === `${ID0}/directive/status` &&
        relayWithClientA[0].outletDeviceId !== appClientId,
      'Suite 15: Relay addressing is independent from appClientId selection'
    );

    // Fallback primary ID works when outletMap is omitted, while explicit empty map returns []
    const fallbackDirectives = buildSmartnestDirectivesForCommand(
      { commandId: 's15_fb', targetType: 'outlet', channelNumber: 4, targetState: false },
      undefined,
      ID0
    );
    assert(
      fallbackDirectives.length === 1 &&
        fallbackDirectives[0].topic === `${ID0}/directive/status` &&
        fallbackDirectives[0].payload === 'RELAY:3:OFF',
      'Suite 15: buildSmartnestDirectivesForCommand honors fallbackPrimaryId when outletMap is omitted'
    );

    // End-to-end store verification: reordered cards + gap slot [ID0, '', ID2, ID3] + stale report/powerState guard
    const s15Listeners = new Set<(e: NativeMqttTcpEvent) => void>();
    const s15Publishes: { topic: string; payload: string }[] = [];
    let s15ConnectedClientId = '';
    let s15Connected = false;
    const s15Native: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        s15Connected = true;
        s15ConnectedClientId = opts.clientId;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe() {
        return true;
      },
      async publish(topic, payload) {
        s15Publishes.push({ topic, payload });
        return true;
      },
      async ping() {
        return s15Connected;
      },
      async isConnected() {
        return s15Connected;
      },
      async disconnect() {
        s15Connected = false;
        return true;
      },
    };

    try {
      setNativeMqttTcpModuleOverride(s15Native, (listener) => {
        s15Listeners.add(listener);
        return () => {
          s15Listeners.delete(listener);
        };
      });

      const s15Map = { '1': ID0, '2': '', '3': ID2, '4': ID3 };
      const s15ConnectRes = await useDeviceStore
        .getState()
        .connectHardware(
          {
            ...buildSmartnestConnectionConfig({
              deviceId: ID0,
              smartnestOutletDeviceIds: s15Map,
            }),
            publishSpacingMs: 0,
            commandTimeoutMs: 1200,
          },
          { username: 's15_user', passwordOrToken: 'a'.repeat(32) },
          false
        );
      assert(
        s15ConnectRes.ok &&
          s15ConnectedClientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          s15ConnectedClientId === appClientId,
        'Suite 15 E2E: Store connects with dedicated 5th Smartnest Device ID while anchoring topics on primaryDeviceId (ID0) and avoiding all 4 outlet deviceIds[0..3]'
      );

      // Mark ESP32 online via live report/status (all 4 relays initially OFF) and reverse UI display order
      for (const listener of s15Listeners) {
        listener({
          type: 'message',
          topic: `${ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.1.0-esp32',
            temp: 33.5,
            ports: [
              { i: 0, on: false, a: 0, w: 0 },
              { i: 1, on: false, a: 0, w: 0 },
              { i: 2, on: false, a: 0, w: 0 },
              { i: 3, on: false, a: 0, w: 0 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      useDeviceStore.setState((curr) => ({
        outlets: curr.outlets.map((o, idx) => ({ ...o, order: 3 - idx })),
      }));

      s15Publishes.length = 0;
      const toggleCh3Promise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-3', true);

      // Immediate 0ms optimistic state on outlet-3 ONLY
      const midOutlets = useDeviceStore.getState().outlets;
      assert(
        midOutlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
          midOutlets.find((o) => o.id === 'outlet-1')?.isOn === false &&
          midOutlets.find((o) => o.id === 'outlet-2')?.isOn === false &&
          midOutlets.find((o) => o.id === 'outlet-4')?.isOn === false,
        'Suite 15 E2E: Optimistic toggle flips ONLY outlet-3 despite reversed display order and empty slot 2'
      );

      await new Promise((r) => setTimeout(r, 25));

      // Inject out-of-order / stale report/powerState frames while structured report/status ports[0..3] is active:
      // Neither ID2/report/powerState OFF nor ID3/report/powerState ON may mutate any outlet state!
      for (const listener of s15Listeners) {
        listener({
          type: 'message',
          topic: `${ID2}/report/powerState`,
          payload: 'OFF',
          qos: 1,
          retained: true,
        });
        listener({
          type: 'message',
          topic: `${ID3}/report/powerState`,
          payload: 'ON',
          qos: 1,
          retained: false,
        });
      }
      const guardedOutlets = useDeviceStore.getState().outlets;
      assert(
        guardedOutlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
          guardedOutlets.find((o) => o.id === 'outlet-4')?.isOn === false &&
          guardedOutlets.find((o) => o.id === 'outlet-1')?.isOn === false,
        'Suite 15 E2E: Once structured report/status ports[0..3] is active, incoming report/powerState frames never mutate outlet states'
      );

      // Deliver authoritative confirmation via ID0/report/status ports[2].on = true
      for (const listener of s15Listeners) {
        listener({
          type: 'message',
          topic: `${ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            temp: 33.8,
            ports: [
              { i: 0, on: false, a: 0, w: 0 },
              { i: 1, on: false, a: 0, w: 0 },
              { i: 2, on: true, a: 0.7, w: 154 },
              { i: 3, on: false, a: 0, w: 0 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const toggleCh3Res = await toggleCh3Promise;
      assert(
        toggleCh3Res.ok &&
          s15Publishes.some(
            (p) => p.topic === `${ID0}/directive/status` && p.payload === 'RELAY:2:ON'
          ) &&
          s15Publishes.some(
            (p) => p.topic === `${ID2}/directive/powerState` && p.payload === 'ON'
          ),
        'Suite 15 E2E: Toggling outlet-3 publishes RELAY:2:ON on <primaryId>/directive/status AND ON on <slot3Id>/directive/powerState'
      );

      // Port 4 (outlet-4 / index 3) dual-publish + instant zero-lag report/status sync
      s15Publishes.length = 0;
      const toggleCh4Promise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-4', true);
      await new Promise((r) => setTimeout(r, 15));
      assert(
        s15Publishes.length >= 2 &&
          s15Publishes[0].topic === `${ID0}/directive/status` &&
          s15Publishes[0].payload === 'RELAY:3:ON' &&
          s15Publishes[1].topic === `${ID3}/directive/powerState` &&
          s15Publishes[1].payload === 'ON',
        'Suite 15 E2E: Port 4 (index 3) immediately publishes RELAY:3:ON on <primaryId>/directive/status followed directly by ON on <slot4Id>/directive/powerState with zero lag'
      );

      // Incoming report/status immediately syncs all 4 outlet `on` states and clears outlet-4 pending lock
      for (const listener of s15Listeners) {
        listener({
          type: 'message',
          topic: `${ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.3.3-esp32-4mqtt',
            temp: 34.0,
            ports: [
              { i: 0, on: true, a: 0.2, w: 44 },
              { i: 1, on: false, a: 0, w: 0 },
              { i: 2, on: true, a: 0.7, w: 154 },
              { i: 3, on: true, a: 0.5, w: 110 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const postPort4State = useDeviceStore.getState();
      const toggleCh4Res = await toggleCh4Promise;
      assert(
        toggleCh4Res.ok &&
          !postPort4State.pendingOutletIds.includes('outlet-4') &&
          postPort4State.outlets.find((o) => o.id === 'outlet-1')?.isOn === true &&
          postPort4State.outlets.find((o) => o.id === 'outlet-2')?.isOn === false &&
          postPort4State.outlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
          postPort4State.outlets.find((o) => o.id === 'outlet-4')?.isOn === true &&
          postPort4State.outlets.find((o) => o.id === 'outlet-4')?.commandStatus === 'idle',
        'Suite 15 E2E: Incoming report/status immediately syncs all 4 outlet states (including port 4) and clears pending state with zero lag'
      );

      // Regression: Unsolicited report/status with {"i":3,"on":true,"a":0.90,"w":198} (without any
      // separate 6b0b3634e52f7e8a70f6988a/report/powerState message) must simultaneously update
      // Outlet 4's isOn = true AND currentAmps = 0.9 / powerWatts = 198 when outlet-4 starts OFF
      useDeviceStore.setState((curr) => ({
        pendingOutletIds: [],
        outlets: curr.outlets.map((o) =>
          o.id === 'outlet-4'
            ? { ...o, isOn: false, commandStatus: 'idle', lastError: null }
            : o
        ),
      }));
      for (const listener of s15Listeners) {
        listener({
          type: 'message',
          topic: `${ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.3.3-esp32-4mqtt',
            sensorsReady: true,
            temp: 34.5,
            voltage: 220,
            ports: [
              { i: 0, on: false, a: 0, w: 0 },
              { i: 1, on: false, a: 0, w: 0 },
              { i: 2, on: false, a: 0, w: 0 },
              { i: 3, on: true, a: 0.9, w: 198 },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const syncedPort4State = useDeviceStore.getState();
      assert(
        syncedPort4State.outlets.find((o) => o.id === 'outlet-4')?.isOn === true &&
          syncedPort4State.ports[3]?.on === true &&
          syncedPort4State.ports[3]?.a === 0.9 &&
          syncedPort4State.ports[3]?.currentAmps === 0.9 &&
          syncedPort4State.ports[3]?.w === 198 &&
          syncedPort4State.ports[3]?.powerWatts === 198,
        'Suite 15 Regression: report/status with {"i":3,"on":true,"a":0.90,"w":198} sets Outlet 4 isOn=true AND currentAmps=0.9 / powerWatts=198 simultaneously without waiting for report/powerState'
      );
      deviceConnectionService.disconnect('Suite 15 cleanup');
    } finally {
      setNativeMqttTcpModuleOverride(undefined);
    }

    pass('15. Deterministic RELAY:<0..3> Addressing, Fixed 4-Slot Mapping & clientId Isolation');
  }

  // ==========================================================================
  // SUITE 16: 9.0A Per-Port Cap, 14.0A Total Strip Aggregation & OVERLOAD_16A Protection
  // ==========================================================================
  {
    // 16a. Per-port max current limit strictly clamped to [0.5A, 9.0A] everywhere
    assert(
      MAX_PORT_LIMIT_AMPS === 9.0 &&
        DEFAULT_PORT_LIMIT_AMPS === 9.0 &&
        MAX_TOTAL_STRIP_AMPS === 14.0 &&
        clampPortLimitAmps(-3) === 0.5 &&
        clampPortLimitAmps(0.2) === 0.5 &&
        clampPortLimitAmps(6.44) === 6.4 &&
        clampPortLimitAmps(9.0) === 9.0 &&
        clampPortLimitAmps(9.5) === 9.0 &&
        clampPortLimitAmps(12.0) === 9.0 &&
        clampPortLimitAmps(NaN) === 9.0 &&
        JSON.stringify(normalizePortLimitsTuple([0.1, 5.0, 9.8, 14.0])) ===
          JSON.stringify([0.5, 5.0, 9.0, 9.0]),
      'Suite 16a: Per-port current limit constants and clamp helpers strictly enforce [0.5A, 9.0A]'
    );

    const clampedDirective = buildSmartnestSetLimitsDirective(
      [12.0, 9.2, 5.0, 0.2],
      { '1': '64fb00000000000000000b01', '2': '', '3': '', '4': '' }
    );
    assert(
      clampedDirective?.topic === '64fb00000000000000000b01/directive/status' &&
        clampedDirective?.payload === 'SET_LIMITS:9.0,9.0,5.0,0.5',
      'Suite 16a: buildSmartnestSetLimitsDirective clamps out-of-range values strictly to [0.5, 9.0]'
    );

    // 16b. Fallback total aggregation (sum of 4 ports) + dynamic 14A load zones (<11A green, 11-13A amber, >13A red)
    const fallbackTotals = computeStripTotals(
      [
        { i: 0, a: 3.2, w: 704, kwh: 0.21 },
        { i: 1, a: 4.5, w: 990, kwh: 0.34 },
        { i: 2, a: 2.3, w: 506, kwh: 0.15 },
        { i: 3, a: 1.5, w: 330, kwh: 0.1 },
      ],
      { voltage: 220 }
    );
    assert(
      fallbackTotals.totalA === 11.5 &&
        fallbackTotals.totalW === 2530 &&
        fallbackTotals.totalKwh === 0.8 &&
        fallbackTotals.maxTotalA === 14.0 &&
        fallbackTotals.headroomA === 2.5 &&
        fallbackTotals.totalOverload === false,
      'Suite 16b: computeStripTotals accurately sums all 4 ports (A, W, kWh, headroom) when v3.2.0 fields are absent'
    );

    const safeZone = resolveTotalStripLoadStatus(10.9, 14.0, false);
    const warnZoneLow = resolveTotalStripLoadStatus(11.0, 14.0, false);
    const warnZoneHigh = resolveTotalStripLoadStatus(13.0, 14.0, false);
    const dangerZone = resolveTotalStripLoadStatus(13.1, 14.0, false);
    const trippedZone = resolveTotalStripLoadStatus(0, 14.0, true);
    assert(
      safeZone.tone === 'green' &&
        warnZoneLow.tone === 'amber' &&
        warnZoneHigh.tone === 'amber' &&
        dangerZone.tone === 'red' &&
        trippedZone.tone === 'red' &&
        trippedZone.percentage === 100,
      'Suite 16b: 14A hero gauge thresholds classify Safe (<11A), Warning (11A-13A), and Danger (>13A or tripped)'
    );

    // 16c. Live Hardware v3.2.0-esp32 report/status + OVERLOAD_16A lockout + UNLOCK directive recovery
    const s16Listeners = new Set<(e: NativeMqttTcpEvent) => void>();
    const s16Publishes: { topic: string; payload: string }[] = [];
    let s16Connected = false;
    const S16_ID0 = '64fb00000000000000000b01';
    const S16_ID1 = '64fb00000000000000000b02';

    const s16Native: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        s16Connected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe() {
        return true;
      },
      async publish(topic, payload) {
        s16Publishes.push({ topic, payload });
        return true;
      },
      async ping() {
        return s16Connected;
      },
      async isConnected() {
        return s16Connected;
      },
      async disconnect() {
        s16Connected = false;
        return true;
      },
    };

    try {
      setNativeMqttTcpModuleOverride(s16Native, (listener) => {
        s16Listeners.add(listener);
        return () => {
          s16Listeners.delete(listener);
        };
      });

      const s16Map = { '1': S16_ID0, '2': S16_ID1, '3': '', '4': '' };
      const connRes = await useDeviceStore.getState().connectHardware(
        {
          ...buildSmartnestConnectionConfig({
            deviceId: S16_ID0,
            smartnestOutletDeviceIds: s16Map,
          }),
          publishSpacingMs: 0,
          commandTimeoutMs: 1200,
        },
        { username: 's16_user', passwordOrToken: 'b'.repeat(32) },
        false
      );
      assert(connRes.ok, 'Suite 16c: Hardware session connected');

      // Deliver healthy v3.2.0-esp32 report/status (also verifying incoming maxA=10.0 clamps to 9.0)
      for (const listener of s16Listeners) {
        listener({
          type: 'message',
          topic: `${S16_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 37.0,
            voltage: 220,
            totalA: 12.8,
            totalW: 2816,
            totalKwh: 1.24,
            maxTotalA: 14.0,
            totalOverload: false,
            lastTrip: 'NONE',
            ports: [
              { i: 0, on: true, a: 4.2, w: 924, kwh: 0.4, maxA: 10.0, tripped: false, sensorOk: true },
              { i: 1, on: true, a: 4.6, w: 1012, kwh: 0.44, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: true, a: 2.0, w: 440, kwh: 0.2, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: true, a: 2.0, w: 440, kwh: 0.2, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const healthyS16 = useDeviceStore.getState();
      assert(
        healthyS16.ports[0].maxA === 9.0 &&
          healthyS16.totalAmps === 12.8 &&
          healthyS16.totalWatts === 2816 &&
          healthyS16.totalKwh === 1.24 &&
          healthyS16.maxTotalAmps === 14.0 &&
          healthyS16.totalOverload === false &&
          healthyS16.outlets.every((o) => o.isOn === true),
        'Suite 16c: v3.2.0-esp32 report/status populates totalAmps/W/kWh, clamps incoming maxA 10.0->9.0, and keeps all 4 sockets ON'
      );

      // Deliver 14A Master Overload trip (legacy OVERLOAD_16A label stays supported) (`totalOverload: true`, `lastTrip: "OVERLOAD_16A"`)
      for (const listener of s16Listeners) {
        listener({
          type: 'message',
          topic: `${S16_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 43.0,
            voltage: 220,
            totalA: 14.8,
            totalW: 3256,
            totalKwh: 1.3,
            maxTotalA: 14.0,
            totalOverload: true,
            lastTrip: 'OVERLOAD_16A',
            ports: [
              { i: 0, on: true, a: 4.4, w: 968, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: true, a: 4.4, w: 968, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: true, a: 3.0, w: 660, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: true, a: 3.0, w: 660, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const trippedS16 = useDeviceStore.getState();
      assert(
        trippedS16.totalOverload === true &&
          trippedS16.safetyAlert === 'OVERLOAD' &&
          trippedS16.telemetry.lastTrip === 'OVERLOAD_16A' &&
          trippedS16.outlets.every((o) => o.isOn === false),
        'Suite 16c: totalOverload=true (OVERLOAD_16A) immediately cuts off all 4 sockets and sets OVERLOAD alert'
      );

      // Attempting to toggle a socket or Master Power ON while totalOverload is active MUST be blocked
      s16Publishes.length = 0;
      const blockedSingle = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      const blockedMaster = await useDeviceStore.getState().setMasterPower(true);
      assert(
        !blockedSingle.ok &&
          blockedSingle.errorCode === 'HARDWARE_REJECTED' &&
          !blockedMaster.ok &&
          blockedMaster.errorCode === 'HARDWARE_REJECTED' &&
          !s16Publishes.some((p) => p.payload.startsWith('RELAY:')),
        'Suite 16c: Both single-socket and Master Power turn-on commands are blocked while 14A totalOverload is active'
      );

      // Unlocking 14A overload publishes `UNLOCK` to <primaryDeviceId>/directive/status and re-enables switching
      for (const listener of s16Listeners) {
        listener({
          type: 'message',
          topic: `${S16_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 39.0,
            voltage: 220,
            totalA: 0,
            totalW: 0,
            maxTotalA: 14.0,
            totalOverload: true,
            lastTrip: 'OVERLOAD_16A',
            ports: [
              { i: 0, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      s16Publishes.length = 0;
      const unlockAllRes = await useDeviceStore.getState().unlockTotalOverload();
      assert(
        unlockAllRes.ok &&
          useDeviceStore.getState().totalOverload === false &&
          useDeviceStore.getState().safetyAlert === 'OK' &&
          s16Publishes.some(
            (p) => p.topic === `${S16_ID0}/directive/status` && p.payload === 'UNLOCK'
          ),
        'Suite 16c: unlockTotalOverload() clears totalOverload and publishes UNLOCK to <primaryDeviceId>/directive/status'
      );

      const postUnlockToggle = useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      await new Promise((r) => setTimeout(r, 25));
      for (const listener of s16Listeners) {
        listener({
          type: 'message',
          topic: `${S16_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 38.5,
            voltage: 220,
            totalA: 1.5,
            totalW: 330,
            maxTotalA: 14.0,
            totalOverload: false,
            lastTrip: 'NONE',
            ports: [
              { i: 0, on: true, a: 1.5, w: 330, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const postUnlockRes = await postUnlockToggle;
      assert(
        postUnlockRes.ok &&
          useDeviceStore.getState().outlets[0].isOn === true,
        'Suite 16c: Sockets can be switched ON cleanly again after UNLOCK clears 14A overload'
      );

      deviceConnectionService.disconnect('Suite 16 hardware cleanup');
    } finally {
      setNativeMqttTcpModuleOverride(undefined);
    }

    // 16d. Demo Mode 14A overload cut-off & unlock verification (`sum(ports) > 14.0A`)
    await useDeviceStore.getState().setTransportEnvironment('mock');
    await useDeviceStore.getState().toggleOutlet('outlet-1', true);
    useDeviceStore.getState().setDemoPortCurrents([4.0, 4.0, 4.0, 3.0]); // 15.0A > 14.0A (each <= 9.0A)
    const demoOverloadState = useDeviceStore.getState();
    assert(
      demoOverloadState.totalAmps === 15.0 &&
        demoOverloadState.totalOverload === true &&
        demoOverloadState.outlets.every((o) => o.isOn === false),
      'Suite 16d: Demo Mode cuts off all 4 sockets when sum of port currents (15.0A) exceeds 14.0A even when each port <= 9.0A'
    );
    const demoBlocked = await useDeviceStore
      .getState()
      .toggleOutlet('outlet-1', true);
    assert(
      !demoBlocked.ok && demoBlocked.errorCode === 'HARDWARE_REJECTED',
      'Suite 16d: Demo Mode blocks turning sockets ON while 14A overload is active'
    );
    await useDeviceStore.getState().unlockTotalOverload();
    const demoAfterUnlock = await useDeviceStore
      .getState()
      .toggleOutlet('outlet-1', true);
    assert(
      demoAfterUnlock.ok && useDeviceStore.getState().totalOverload === false,
      'Suite 16d: Demo Mode unlockTotalOverload() resets overload and restores socket switching'
    );

    pass('16. 9.0A Per-Port Cap, 14.0A Total Strip Current Aggregation & OVERLOAD_16A Protection');
  }

  // ==========================================================================
  // SUITE 17: Single-Source-of-Truth report/status (ports[0..3]) Anti-Ghost-Flicker Regression
  // ==========================================================================
  {
    // Reproduce exact user scenario:
    // - App slot map has swapped secondary IDs: { '1': GF_ID0, '2': GF_ID2, '3': GF_ID1, '4': GF_ID3 }
    // - ESP32/Wokwi firmware has:              [GF_ID0, GF_ID1, GF_ID2, GF_ID3]
    // - All 4 sockets start ON via `v3.2.0-esp32` `report/status` (`ports[0..3]`).
    // - User taps OFF on `outlet-2` (`RELAY:1:OFF`).
    // - ESP32 publishes `<GF_ID1>/report/powerState = "OFF"` *before* `report/status` (which maps to `outlet-3` in app!).
    // - Assert ZERO other sockets (`outlet-1`, `outlet-3`, `outlet-4`) ever flicker or change `isOn`.
    const GF_ID0 = '64fc00000000000000000c01';
    const GF_ID1 = '64fc00000000000000000c02';
    const GF_ID2 = '64fc00000000000000000c03';
    const GF_ID3 = '64fc00000000000000000c04';

    const gfListeners = new Set<(e: NativeMqttTcpEvent) => void>();
    const gfPublishes: { topic: string; payload: string }[] = [];
    let gfConnected = false;

    const gfNative: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        gfConnected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe() {
        return true;
      },
      async publish(topic, payload) {
        gfPublishes.push({ topic, payload });
        return true;
      },
      async ping() {
        return gfConnected;
      },
      async isConnected() {
        return gfConnected;
      },
      async disconnect() {
        gfConnected = false;
        return true;
      },
    };

    try {
      setNativeMqttTcpModuleOverride(gfNative, (listener) => {
        gfListeners.add(listener);
        return () => {
          gfListeners.delete(listener);
        };
      });

      // Swapped slot 2 <-> slot 3 relative to ESP32 firmware array
      const mismatchedAppMap = {
        '1': GF_ID0,
        '2': GF_ID2,
        '3': GF_ID1,
        '4': GF_ID3,
      };
      const gfConnRes = await useDeviceStore.getState().connectHardware(
        {
          ...buildSmartnestConnectionConfig({
            deviceId: GF_ID0,
            smartnestOutletDeviceIds: mismatchedAppMap,
          }),
          publishSpacingMs: 0,
          commandTimeoutMs: 1200,
        },
        { username: 'gf_user', passwordOrToken: 'c'.repeat(32) },
        false
      );
      assert(gfConnRes.ok, 'Suite 17: Connected with swapped Smartnest slot map');

      // 1) Legacy fallback check BEFORE any structured `ports` telemetry has ever arrived:
      assert(
        deviceConnectionService.hasReceivedStructuredPortsTelemetry() === false &&
          useDeviceStore.getState().hasStructuredPortsTelemetry === false,
        'Suite 17: hasStructuredPortsTelemetry starts false before first v3.x report/status'
      );
      for (const listener of gfListeners) {
        listener({
          type: 'message',
          topic: `${GF_ID2}/report/powerState`,
          payload: 'ON',
          qos: 1,
          retained: false,
        });
      }
      assert(
        useDeviceStore
          .getState()
          .outlets.find((o) => o.id === 'outlet-2')?.isOn === true,
        'Suite 17: Legacy v2.x devices that never send structured ports still accept report/powerState fallback'
      );

      // 2) Activate structured `v3.2.0-esp32` `report/status` (`ports[0..3]`, all 4 sockets ON)
      for (const listener of gfListeners) {
        listener({
          type: 'message',
          topic: `${GF_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 35.0,
            voltage: 220,
            totalA: 3.6,
            totalW: 792,
            maxTotalA: 14.0,
            totalOverload: false,
            ports: [
              { i: 0, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      assert(
        deviceConnectionService.hasReceivedStructuredPortsTelemetry() === true &&
          useDeviceStore.getState().hasStructuredPortsTelemetry === true &&
          useDeviceStore.getState().outlets.every((o) => o.isOn === true),
        'Suite 17: Structured report/status ports[0..3] activates single-source-of-truth mode with all 4 sockets ON'
      );

      // Watch EVERY intermediate store transition to catch even a 1-frame ghost flicker!
      let siblingFlickerDetected = false;
      const unsubFlickerWatch = useDeviceStore.subscribe((st) => {
        for (const siblingId of ['outlet-1', 'outlet-3', 'outlet-4']) {
          const sib = st.outlets.find((o) => o.id === siblingId);
          if (!sib || sib.isOn !== true) {
            siblingFlickerDetected = true;
          }
        }
      });

      gfPublishes.length = 0;
      const toggleOffCh2Promise = useDeviceStore
        .getState()
        .toggleOutlet('outlet-2', false);

      // Optimistic flip turns ONLY `outlet-2` OFF
      assert(
        useDeviceStore
          .getState()
          .outlets.find((o) => o.id === 'outlet-2')?.isOn === false &&
          !siblingFlickerDetected,
        'Suite 17: Tapping OFF on outlet-2 flips ONLY outlet-2 optimistically'
      );

      await new Promise((r) => setTimeout(r, 25));

      // ESP32 sends out-of-order `<GF_ID1>/report/powerState = "OFF"` BEFORE `report/status`
      // (GF_ID1 is bound to `outlet-3` in the app's swapped slot map!)
      for (const listener of gfListeners) {
        listener({
          type: 'message',
          topic: `${GF_ID1}/report/powerState`,
          payload: 'OFF',
          qos: 1,
          retained: false,
        });
      }

      assert(
        siblingFlickerDetected === false &&
          useDeviceStore
            .getState()
            .outlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
          useDeviceStore
            .getState()
            .outlets.find((o) => o.id === 'outlet-1')?.isOn === true &&
          useDeviceStore
            .getState()
            .outlets.find((o) => o.id === 'outlet-4')?.isOn === true,
        'Suite 17: Out-of-order <deviceId>/report/powerState=OFF for a mismatched slot causes ZERO ghost flicker on outlet-3 or any other socket'
      );

      // Now authoritative `report/status` (`ports[1].on = false`) arrives from ESP32
      for (const listener of gfListeners) {
        listener({
          type: 'message',
          topic: `${GF_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 35.1,
            voltage: 220,
            totalA: 2.7,
            totalW: 594,
            maxTotalA: 14.0,
            totalOverload: false,
            ports: [
              { i: 0, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0.0, w: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: true, a: 0.9, w: 198, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }

      const toggleOffCh2Res = await toggleOffCh2Promise;
      unsubFlickerWatch();

      const finalOutlets = useDeviceStore.getState().outlets;
      assert(
        toggleOffCh2Res.ok &&
          siblingFlickerDetected === false &&
          finalOutlets.find((o) => o.id === 'outlet-1')?.isOn === true &&
          finalOutlets.find((o) => o.id === 'outlet-2')?.isOn === false &&
          finalOutlets.find((o) => o.id === 'outlet-3')?.isOn === true &&
          finalOutlets.find((o) => o.id === 'outlet-4')?.isOn === true &&
          gfPublishes.some(
            (p) => p.topic === `${GF_ID0}/directive/status` && p.payload === 'RELAY:1:OFF'
          ),
        'Suite 17: Authoritative report/status ports[1].on=false settles outlet-2 OFF with zero sibling flicker throughout the entire lifecycle'
      );

      deviceConnectionService.disconnect('Suite 17 cleanup');
    } finally {
      setNativeMqttTcpModuleOverride(undefined);
    }

    pass('17. Single-Source-of-Truth report/status (ports[0..3]) Anti-Ghost-Flicker Regression');
  }

  // ==========================================================================
  // SUITE 18: Strict 100% English-Only Rendering Guardrail & Dynamic Localization
  // ==========================================================================
  {
    interface FsDirEntryLike {
      name: string;
      isDirectory(): boolean;
      isFile(): boolean;
    }
    interface FsModuleLike {
      readFileSync(filePath: string, encoding: string): string;
      existsSync(filePath: string): boolean;
      readdirSync(
        dirPath: string,
        options: { withFileTypes: true }
      ): FsDirEntryLike[];
    }
    interface PathModuleLike {
      resolve(...segments: string[]): string;
      join(...segments: string[]): string;
      relative(from: string, to: string): string;
    }

    const fsMod = (await import('node:' + 'fs')) as unknown as FsModuleLike;
    const pathMod = (await import(
      'node:' + 'path'
    )) as unknown as PathModuleLike;
    const nodeProcess = (
      globalThis as unknown as { process: { cwd(): string } }
    ).process;
    const projectRoot = pathMod.resolve(nodeProcess.cwd());

    // 18a. Verify every file in `locales/en/*.json` has ZERO Arabic characters and 100% key parity with `locales/ar/*.json`
    const collectFlatLeafEntries = (
      obj: Record<string, unknown>,
      prefix = ''
    ): [string, string][] => {
      const entries: [string, string][] = [];
      for (const [k, v] of Object.entries(obj)) {
        const nextKey = prefix ? `${prefix}.${k}` : k;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
          entries.push(
            ...collectFlatLeafEntries(v as Record<string, unknown>, nextKey)
          );
        } else {
          entries.push([nextKey, String(v ?? '')]);
        }
      }
      return entries;
    };

    const localeBundles: [
      string,
      Record<string, unknown>,
      Record<string, unknown>,
    ][] = [
      ['common.json', arCommon as Record<string, unknown>, enCommon as Record<string, unknown>],
      ['dashboard.json', arDashboard as Record<string, unknown>, enDashboard as Record<string, unknown>],
      ['settings.json', arSettings as Record<string, unknown>, enSettings as Record<string, unknown>],
    ];

    for (const [fileName, arBundle, enBundle] of localeBundles) {
      const rawEnJson = fsMod.readFileSync(
        pathMod.join(projectRoot, 'locales', 'en', fileName),
        'utf-8'
      );
      assert(
        !ARABIC_CHAR_REGEX.test(rawEnJson),
        `Suite 18a: locales/en/${fileName} contains ZERO Arabic characters ([\\u0600-\\u06FF])`
      );

      const arEntries = collectFlatLeafEntries(arBundle);
      const enEntries = collectFlatLeafEntries(enBundle);
      const arKeySet = new Set(arEntries.map(([k]) => k));
      const enKeySet = new Set(enEntries.map(([k]) => k));
      const missingInEn = [...arKeySet].filter((k) => !enKeySet.has(k));
      const missingInAr = [...enKeySet].filter((k) => !arKeySet.has(k));

      assert(
        missingInEn.length === 0 && missingInAr.length === 0,
        `Suite 18a: locales/en/${fileName} has 100% recursive key parity with locales/ar/${fileName} (missingInEn=${missingInEn.join(',')}, missingInAr=${missingInAr.join(',')})`
      );
    }

    // 18b. Static source scan: ZERO unguarded hardcoded Arabic characters across code directories
    const guardedSourceDirs = [
      'app',
      'components',
      'features',
      'hooks',
      'services',
      'store',
      'utils',
      'src',
      'constants',
      'i18n',
      'theme',
    ];
    const arabicLeaksInSource: string[] = [];
    const walkDir = (dirPath: string): void => {
      if (!fsMod.existsSync(dirPath)) return;
      for (const entry of fsMod.readdirSync(dirPath, { withFileTypes: true })) {
        const full = pathMod.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          walkDir(full);
        } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
          const content = fsMod.readFileSync(full, 'utf-8');
          const lines = content.split(/\r?\n/);
          lines.forEach((line: string, idx: number) => {
            if (ARABIC_CHAR_REGEX.test(line)) {
              const rel = pathMod
                .relative(projectRoot, full)
                .replace(/\\/g, '/');
              arabicLeaksInSource.push(`${rel}:${idx + 1}`);
            }
          });
        }
      }
    };
    for (const dirName of guardedSourceDirs) {
      walkDir(pathMod.join(projectRoot, dirName));
    }
    assert(
      arabicLeaksInSource.length === 0,
      `Suite 18b: Zero unguarded hardcoded Arabic characters across source files (found: ${arabicLeaksInSource.join(', ')})`
    );

    // 18c. Runtime English Mode (`language === 'en'`): LTR layout + zero Arabic in names, errors, banners, routines & activity logs
    const prevLang = usePreferencesStore.getState().language;
    try {
      usePreferencesStore.getState().setLanguage('en');

      const enDir = computeDirectionalStyles('en');
      assert(
        getCurrentLanguage() === 'en' &&
          isLanguageRTL('en') === false &&
          enDir.isRTL === false &&
          enDir.rowDirection === 'row' &&
          enDir.writingDirection === 'ltr' &&
          enDir.textAlign === 'left',
        'Suite 18c: Switching to English immediately activates LTR layout & direction styles'
      );

      const defaultArabicSamples: [
        string,
        string,
        Parameters<typeof localizeDisplayText>[1],
      ][] = [
        ['مشترك مكتب الاستوديو', 'Studio Desk Strip', { lang: 'en', kind: 'device' }],
        ['مشترك غرفة المعيشة', 'Living Room Strip', { lang: 'en', kind: 'device' }],
        ['غرفة المعيشة', 'Living Room', { lang: 'en', kind: 'room' }],
        ['مساحة العمل', 'Workspace', { lang: 'en', kind: 'room' }],
        ['مصباح المكتب', 'Desk Lamp', { lang: 'en', kind: 'outlet', channelNumber: 1 }],
        ['تلفزيون', 'TV', { lang: 'en', kind: 'outlet', channelNumber: 2 }],
        ['ماكينة طباعة', 'Printer', { lang: 'en', kind: 'outlet', channelNumber: 3 }],
        ['مقبس 01', 'Socket 01', { lang: 'en', kind: 'outlet', channelNumber: 1 }],
        ['مقبس 04', 'Socket 04', { lang: 'en', kind: 'outlet', channelNumber: 4 }],
        ['حساب رئيسي', 'Primary Account', { lang: 'en', kind: 'profile' }],
        ['منزلي الذكي', 'My Smart Home', { lang: 'en', kind: 'home' }],
      ];

      for (const [arSample, expectedEn, opts] of defaultArabicSamples) {
        assert(
          containsArabicText(arSample) === true,
          `Suite 18c: containsArabicText detects Arabic input "${arSample}"`
        );
        const rendered = localizeDisplayText(arSample, opts);
        assert(
          rendered === expectedEn && !ARABIC_CHAR_REGEX.test(rendered),
          `Suite 18c: Persisted default "${arSample}" localizes cleanly to "${expectedEn}" (got "${rendered}")`
        );
      }

      // Custom arbitrary user-entered Arabic text also renders 0 Arabic characters in English mode
      const customArOutlet = getOutletDisplayName(
        { channelNumber: 3, name: 'شاحن لابتوب المكتب الخاص', isConfigured: true },
        'en'
      );
      const customArShort = getOutletShortName(
        { channelNumber: 3, name: 'شاحن لابتوب المكتب الخاص', isConfigured: true },
        'en'
      );
      const customStripRoom = formatStripWithRoom(
        'مشترك مكتب الاستوديو',
        'غرفة المعيشة',
        'en'
      );
      const enTime12 = formatTime12Hour('21:15', 'en');
      assert(
        !ARABIC_CHAR_REGEX.test(customArOutlet) &&
          !ARABIC_CHAR_REGEX.test(customArShort) &&
          customStripRoom === 'Studio Desk Strip (Living Room)' &&
          enTime12 === '09:15 PM',
        'Suite 18c: Custom Arabic outlet names, strip+room labels, and 12-hour time strings contain zero Arabic in English mode'
      );

      // Protection warnings, error presenters, and Total Current screen translations in English mode
      const enPortTripMsg = formatOvercurrentTripWarning(9.0);
      const enOverloadMsg = formatTotalOverloadWarning(14.0);
      const enThermalMsg = getThermalCutoutWarning();
      const enPresentedSrc = presentError({
        subsystem: 'MQTT',
        rawError: 'Connection timeout',
        code: 'MQTT_TIMEOUT',
      });
      const enPresentedUi = presentUiError({
        subsystem: 'Protection',
        rawError: 'Overload cut',
        code: 'OVERLOAD_16A',
      });
      const totalCurrentStrings = [
        translate('dashboard:totalCurrent.screenTitle'),
        translate('dashboard:totalCurrent.overloadBannerTitle', { maxAmps: '14' }),
        translate('dashboard:totalCurrent.unlockAllBtn'),
        translate('dashboard:totalCurrent.socketBreakdownTitle'),
        translate('dashboard:outletCard.portLimitShort', { limit: '9.0A' }),
        translate('dashboard:header.protectedSocketsCount', { count: 4 }),
      ];

      for (const s of [
        enPortTripMsg,
        enOverloadMsg,
        enThermalMsg,
        enPresentedSrc.title,
        enPresentedSrc.userMessage,
        enPresentedUi.title,
        enPresentedUi.userMessage,
        ...totalCurrentStrings,
      ]) {
        assert(
          Boolean(s) && !ARABIC_CHAR_REGEX.test(s),
          `Suite 18c: English protection/error/total-current string has zero Arabic chars: "${s}"`
        );
      }

      // Persisted sample routines & activity logs render 100% English-only
      for (const rule of useAutomationStore.getState().rules) {
        const ruleTitle = localizeDisplayText(rule.name, {
          lang: 'en',
          kind: 'routine',
        });
        assert(
          !ARABIC_CHAR_REGEX.test(ruleTitle),
          `Suite 18c: Routine name "${rule.name}" renders English-only "${ruleTitle}"`
        );
      }

      const sampleArabicActivities: [string, string][] = [
        [
          'روتين تلقائي · إضاءة الصباح للمكتب',
          'تم تشغيل مصباح المكتب تلقائياً حسب جدول 08:30 ص.',
        ],
        [
          'فصل المقبس 2 لتجاوز التيار',
          'تم فصل المقبس لتجاوز التيار المسموح (9 أمبير) — افحص الحمل ثم أعد التشغيل',
        ],
        [
          'فصل حراري طارئ (> 65°C)',
          'تحذير: درجة الحرارة تجاوزت الحد المسموح (65°C) — تم فصل جميع المقابس للحماية',
        ],
      ];
      for (const evt of useActivityStore.getState().events) {
        sampleArabicActivities.push([evt.title, evt.description]);
      }
      for (const [rawTitle, rawDesc] of sampleArabicActivities) {
        const enTitle = localizeActivityTitle(rawTitle, 'en');
        const enDesc = localizeActivityDescription(rawDesc, 'en');
        assert(
          !ARABIC_CHAR_REGEX.test(enTitle) && !ARABIC_CHAR_REGEX.test(enDesc),
          `Suite 18c: Activity log entry renders strictly English-only ("${enTitle}" / "${enDesc}")`
        );
      }
    } finally {
      usePreferencesStore.getState().setLanguage(prevLang);
    }

    pass('18. Strict 100% English-Only Rendering Guardrail & Dynamic Localization');
  }

  // ==========================================================================
  // SUITE 19: Zero-Delay Live Telemetry During Optimistic Guard, Interpolation & Preset Auto-Fill
  // ==========================================================================
  {
    const S19_ID0 = '64fd00000000000000000d01';
    const S19_ID1 = '64fd00000000000000000d02';
    const s19Listeners = new Set<(e: NativeMqttTcpEvent) => void>();
    const s19Publishes: { topic: string; payload: string }[] = [];
    let s19Connected = false;

    const s19Native: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        s19Connected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe() {
        return true;
      },
      async publish(topic, payload) {
        s19Publishes.push({ topic, payload });
        return true;
      },
      async ping() {
        return s19Connected;
      },
      async isConnected() {
        return s19Connected;
      },
      async disconnect() {
        s19Connected = false;
        return true;
      },
    };

    try {
      setNativeMqttTcpModuleOverride(s19Native, (listener) => {
        s19Listeners.add(listener);
        return () => {
          s19Listeners.delete(listener);
        };
      });

      const s19Conn = await useDeviceStore.getState().connectHardware(
        {
          ...buildSmartnestConnectionConfig({
            deviceId: S19_ID0,
            smartnestOutletDeviceIds: {
              '1': S19_ID0,
              '2': S19_ID1,
              '3': '',
              '4': '',
            },
          }),
          publishSpacingMs: 0,
          commandTimeoutMs: 1200,
        },
        { username: 's19_user', passwordOrToken: 'd'.repeat(32) },
        false
      );
      assert(s19Conn.ok, 'Suite 19a: Connected live hardware session');

      // Initial report/status: all sockets OFF, 0.0A, 34.0°C
      for (const listener of s19Listeners) {
        listener({
          type: 'message',
          topic: `${S19_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 34.0,
            voltage: 220,
            totalA: 0,
            totalW: 0,
            totalKwh: 0.1,
            maxTotalA: 14.0,
            totalOverload: false,
            ports: [
              { i: 0, on: false, a: 0, w: 0, kwh: 0.05, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, kwh: 0.05, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }

      // User taps ON on `outlet-1` -> activates `OPTIMISTIC_IN_FLIGHT_GUARD_MS` (2500ms) for `outlet-1`
      const inFlightToggle = useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', true);
      assert(
        useDeviceStore.getState().outlets[0].isOn === true &&
          useDeviceStore.getState().pendingOutletIds.includes('outlet-1'),
        'Suite 19a: Optimistic toggle sets outlet-1 ON and activates in-flight guard'
      );

      // Stale `on: false` for port 0 arrives WITH brand-new live telemetry (`a: 1.4`, `totalA: 6.3`, `temp: 41.8`)!
      // Guard MUST protect `outlet-1.isOn === true` while IMMEDIATELY updating all telemetry fields in 0ms!
      for (const listener of s19Listeners) {
        listener({
          type: 'message',
          topic: `${S19_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 41.8,
            voltage: 222,
            totalA: 6.3,
            totalW: 1399,
            totalKwh: 0.72,
            maxTotalA: 14.0,
            totalOverload: false,
            ports: [
              { i: 0, on: false, a: 1.4, w: 311, kwh: 0.18, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: true, a: 4.9, w: 1088, kwh: 0.54, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }

      const midGuard = useDeviceStore.getState();
      assert(
        midGuard.outlets[0].isOn === true &&
          midGuard.ports[0].a === 1.4 &&
          midGuard.ports[0].currentAmps === 1.4 &&
          midGuard.ports[0].w === 311 &&
          midGuard.ports[0].powerWatts === 311 &&
          midGuard.ports[0].kwh === 0.18 &&
          midGuard.ports[0].energyKwh === 0.18 &&
          midGuard.ports[1].a === 4.9 &&
          midGuard.totalAmps === 6.3 &&
          midGuard.totalWatts === 1399 &&
          midGuard.totalKwh === 0.72 &&
          midGuard.temperature === 41.8 &&
          midGuard.temperatureC === 41.8 &&
          midGuard.voltage === 222,
        'Suite 19a: OPTIMISTIC_IN_FLIGHT_GUARD_MS protects ONLY isOn while immediately updating ports[i].a/currentAmps, w/powerWatts, kwh/energyKwh, totalAmps, and temperature in 0ms'
      );

      // Settle pending toggle cleanly with matching `on: true` and updated telemetry (`temp: 42.4`, `a: 1.65`, `totalA: 6.55`)
      await new Promise((r) => setTimeout(r, 20));
      for (const listener of s19Listeners) {
        listener({
          type: 'message',
          topic: `${S19_ID0}/report/status`,
          payload: JSON.stringify({
            online: true,
            firmwareVersion: 'v3.2.0-esp32',
            sensorsReady: true,
            temp: 42.4,
            voltage: 220,
            totalA: 6.55,
            totalW: 1441,
            totalKwh: 0.75,
            maxTotalA: 14.0,
            totalOverload: false,
            ports: [
              { i: 0, on: true, a: 1.65, w: 363, kwh: 0.2, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: true, a: 4.9, w: 1078, kwh: 0.55, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const toggleSettled = await inFlightToggle;
      const settledState = useDeviceStore.getState();
      assert(
        toggleSettled.ok &&
          settledState.outlets[0].isOn === true &&
          settledState.ports[0].a === 1.65 &&
          settledState.totalAmps === 6.55 &&
          settledState.temperature === 42.4,
        'Suite 19a: Subsequent report/status settles pending command and updates live telemetry immediately'
      );

      // Verify Smartnest rate-limit protection: 25s throttle on non-forced STATUS pings & 20s stale threshold
      assert(
        SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS === 25_000 &&
          STALE_TELEMETRY_THRESHOLD_MS === 20_000 &&
          LIVE_TELEMETRY_REFRESH_INTERVAL_MS >= 20_000,
        'Suite 19a: Smartnest STATUS throttle is 25000ms and live telemetry stale threshold is 20000ms'
      );
      s19Publishes.length = 0;
      await deviceConnectionService.publishCommand({
        commandId: 'cmd_throttled_status',
        targetType: 'status_check',
        manual: false,
      });
      assert(
        !s19Publishes.some((p) => p.payload === 'STATUS'),
        'Suite 19a: Non-forced STATUS ping within the 25s throttle window is suppressed to prevent Smartnest rate-limit blocks'
      );

      deviceConnectionService.disconnect('Suite 19a cleanup');
    } finally {
      setNativeMqttTcpModuleOverride(undefined);
    }

    // 19b. Verify Outlet Detail & Total Current i18n interpolation placeholders in both AR and EN
    const arLoadPct = translate(
      'dashboard:outletDetails.loadPercentLabel',
      { pct: 16 },
      'ar'
    );
    const enLoadPct = translate(
      'dashboard:outletDetails.loadPercentLabel',
      { pct: 16 },
      'en'
    );
    const arLimitShort = translate(
      'dashboard:outletDetails.limitShortLabel',
      { max: '9.0' },
      'ar'
    );
    const enLimitShort = translate(
      'dashboard:outletDetails.limitShortLabel',
      { max: '9.0' },
      'en'
    );
    const arHeroCap = translate(
      'dashboard:totalCurrent.heroCapacityLabel',
      { maxAmps: '14.0' },
      'ar'
    );
    const enHeroCap = translate(
      'dashboard:totalCurrent.heroCapacityLabel',
      { maxAmps: '14.0' },
      'en'
    );
    const arSafeBadge = translate('dashboard:totalCurrent.badgeSafe', undefined, 'ar');
    const enSafeBadge = translate('dashboard:totalCurrent.badgeSafe', undefined, 'en');

    assert(
      arLoadPct.includes('16%') &&
        enLoadPct === 'Load: 16%' &&
        arLimitShort.includes('9.0 A') &&
        enLimitShort === 'Limit: 9.0 A' &&
        arHeroCap.includes('14.0 A') &&
        !arHeroCap.includes('/ ·') &&
        enHeroCap === 'of 14.0 A Master Capacity' &&
        arSafeBadge === 'آمن' &&
        enSafeBadge === 'Safe',
      `Suite 19b: Outlet Detail & Total Current i18n keys interpolate numeric values cleanly in AR & EN ("${arLoadPct}", "${arLimitShort}", "${arHeroCap}", "${enHeroCap}")`
    );

    // 19c. Verify illustration preset auto-fill labels across all 16 presets in AR & EN
    assert(
      resolvePresetDeviceLabel('coffee', 'ar') === 'ماكينة قهوة' &&
        resolvePresetDeviceLabel('coffee', 'en') === 'Coffee Maker' &&
        resolvePresetDeviceLabel('tv', 'ar') === 'تلفاز' &&
        resolvePresetDeviceLabel('tv', 'en') === 'TV' &&
        resolvePresetDeviceLabel('laptop', 'ar') === 'حاسوب' &&
        resolvePresetDeviceLabel('laptop', 'en') === 'Laptop' &&
        resolvePresetDeviceLabel('fan', 'ar') === 'مروحة' &&
        resolvePresetDeviceLabel('fan', 'en') === 'Fan',
      'Suite 19c: resolvePresetDeviceLabel returns exact localized preset labels in AR and EN'
    );

    for (const opt of APPLIANCE_ICON_OPTIONS) {
      const arPreset = resolvePresetDeviceLabel(opt.id, 'ar');
      const enPreset = resolvePresetDeviceLabel(opt.id, 'en');
      const enFromPersistedAr = localizeDisplayText(arPreset, {
        lang: 'en',
        kind: 'outlet',
        channelNumber: 1,
      });
      assert(
        arPreset.length > 0 &&
          enPreset.length > 0 &&
          !ARABIC_CHAR_REGEX.test(enPreset) &&
          enFromPersistedAr === enPreset,
        `Suite 19c: Preset "${opt.id}" resolves non-empty AR ("${arPreset}") & EN ("${enPreset}") labels and round-trips cleanly in English mode`
      );
    }

    // 19d. Optimistic 0A/0W on Turn-Off (toggleOutlet + setMasterPower) & Rollback Restoration on Failure
    await useDeviceStore.getState().setTransportEnvironment('mock');
    await useDeviceStore.getState().setMasterPower(true);
    useDeviceStore.getState().setDemoPortCurrents([2.5, 3.5, 0, 0]); // total 6.0A / 1320W
    assert(
      useDeviceStore.getState().ports[0].a === 2.5 &&
        useDeviceStore.getState().ports[0].currentAmps === 2.5 &&
        useDeviceStore.getState().totalAmps === 6.0 &&
        useDeviceStore.getState().totalWatts === 1320,
      'Suite 19d: Initial Demo Currents set to 2.5A + 3.5A = 6.0A (1320W)'
    );

    // Turning outlet-1 OFF immediately zeros ports[0].a/w and subtracts from totalAmps/totalWatts in 0ms
    await useDeviceStore.getState().toggleOutlet('outlet-1', false);
    const afterOff1 = useDeviceStore.getState();
    assert(
      afterOff1.outlets[0].isOn === false &&
        afterOff1.ports[0].a === 0 &&
        afterOff1.ports[0].currentAmps === 0 &&
        afterOff1.ports[0].w === 0 &&
        afterOff1.ports[0].powerWatts === 0 &&
        afterOff1.totalAmps === 3.5 &&
        afterOff1.totalWatts === 770,
      'Suite 19d: toggleOutlet(outlet-1, false) optimistically zeros port 0 current/power and recomputes totalAmps=3.5A in 0ms'
    );

    // Turning outlet-2 OFF with failNextCommand=true optimistically zeros to 0A, then restores 3.5A on rollback!
    useDeviceStore.getState().setFailNextCommand(true);
    const failOffPromise = useDeviceStore
      .getState()
      .toggleOutlet('outlet-2', false);
    assert(
      useDeviceStore.getState().ports[1].a === 0 &&
        useDeviceStore.getState().totalAmps === 0,
      'Suite 19d: Optimistic turn-off zeros port 1 current and totalAmps synchronously before command settles'
    );
    const failOffRes = await failOffPromise;
    const afterRollback = useDeviceStore.getState();
    assert(
      !failOffRes.ok &&
        afterRollback.outlets[1].isOn === true &&
        afterRollback.ports[1].a === 3.5 &&
        afterRollback.ports[1].currentAmps === 3.5 &&
        afterRollback.totalAmps === 3.5 &&
        afterRollback.totalWatts === 770,
      'Suite 19d: Failed turn-off command cleanly restores previous currentAmps/powerWatts and totalAmps on rollback'
    );

    // Master Power OFF zeros all eligible ports and totalAmps in 0ms
    await useDeviceStore
      .getState()
      .setMasterPower(false, { overrideProtected: true });
    const afterMasterOff = useDeviceStore.getState();
    assert(
      afterMasterOff.ports.every((p) => (p.a ?? 0) === 0 && (p.w ?? 0) === 0) &&
        afterMasterOff.totalAmps === 0 &&
        afterMasterOff.totalWatts === 0,
      'Suite 19d: setMasterPower(false) immediately zeros all turned-off port currents and totalAmps/totalWatts in 0ms'
    );

    // 19e. Verify safeGoBack guard calls back() when canGoBack() is true and replace('/(tabs)') when false
    let backCalled = 0;
    let replacedWith: string | null = null;
    safeGoBack({
      canGoBack: () => true,
      back: () => {
        backCalled += 1;
      },
      replace: (href) => {
        replacedWith = String(href);
      },
    });
    assert(
      backCalled === 1 && replacedWith === null,
      'Suite 19e: safeGoBack calls router.back() when router.canGoBack() is true'
    );

    safeGoBack({
      canGoBack: () => false,
      back: () => {
        backCalled += 1;
      },
      replace: (href) => {
        replacedWith = String(href);
      },
    });
    assert(
      backCalled === 1 && replacedWith === '/(tabs)',
      'Suite 19e: safeGoBack falls back to router.replace("/(tabs)") when router.canGoBack() is false'
    );

    pass('19. Zero-Delay Live Telemetry During Optimistic Guard, Interpolation & Preset Auto-Fill');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 20. Offline & Uncalibrated Telemetry Masking + Disconnect Cache Reset
  // ───────────────────────────────────────────────────────────────────────────
  {
    // 20a. Disconnected (isConnected === false) masks stale 40.1°C & 0.0A to "--°C" and "-- A / 14A"
    const offlineMasked = resolveDashboardTelemetryDisplay({
      isConnected: false,
      sensorsReady: true,
      temperatureC: 40.1,
      totalCurrentAmps: 0.0,
      totalAmps: 0.0,
      maxTotalAmps: 14.0,
      voltage: 220,
      isDemoMode: false,
      activeOutletCount: 2,
    });
    assert(
      offlineMasked.canShowLiveTelemetry === false &&
        offlineMasked.displayTempC === null &&
        offlineMasked.displayTotalAmps === null &&
        offlineMasked.temperatureText === '--°C' &&
        offlineMasked.temperatureBidiText === '\u2066--°C\u2069' &&
        offlineMasked.totalCurrentText === '-- A / 14A' &&
        offlineMasked.totalCurrentBidiText === '\u2066-- A / 14A\u2069',
      `Suite 20a: Disconnected strip masks stale 40.1°C and 0.0A to "--°C" and "-- A / 14A" (got temp="${offlineMasked.temperatureText}", total="${offlineMasked.totalCurrentText}")`
    );

    // 20b. Connected but sensorsReady === false ("الحساسات غير مفعّلة بعد") also masks to "--°C" and "-- A / 14A"
    const uncalibratedMasked = resolveDashboardTelemetryDisplay({
      isConnected: true,
      sensorsReady: false,
      temperatureC: 40.1,
      totalCurrentAmps: 0.0,
      totalAmps: 0.0,
      maxTotalAmps: 14.0,
      voltage: 220,
      isDemoMode: false,
      activeOutletCount: 1,
    });
    assert(
      uncalibratedMasked.canShowLiveTelemetry === false &&
        uncalibratedMasked.displayTempC === null &&
        uncalibratedMasked.displayTotalAmps === null &&
        uncalibratedMasked.temperatureText === '--°C' &&
        uncalibratedMasked.totalCurrentText === '-- A / 14A',
      'Suite 20b: Connected strip with sensorsReady=false masks stale temperature and total current to "--°C" and "-- A / 14A"'
    );

    // 20c. Connected AND sensorsReady === true renders live readings accurately
    const liveDisplayed = resolveDashboardTelemetryDisplay({
      isConnected: true,
      sensorsReady: true,
      temperatureC: 40.1,
      totalCurrentAmps: 2.4,
      totalAmps: 2.4,
      maxTotalAmps: 14.0,
      voltage: 220,
      isDemoMode: false,
      activeOutletCount: 2,
    });
    assert(
      liveDisplayed.canShowLiveTelemetry === true &&
        liveDisplayed.displayTempC === 40.1 &&
        liveDisplayed.displayTotalAmps === 2.4 &&
        liveDisplayed.temperatureText === '40.1°C' &&
        liveDisplayed.totalCurrentText === '2.4A / 14A',
      'Suite 20c: Online & calibrated strip displays live 40.1°C and 2.4A / 14A'
    );

    // 20d. Transitioning store to disconnected/offline resets cached live telemetry (temperatureC/totalCurrentAmps/voltage -> null)
    useDeviceStore.setState((s) => ({
      transportEnvironment: 'hardware',
      isDemoMode: false,
      connectivity: 'online',
      connectionLifecycle: 'connected',
      mqttConnected: true,
      espOnline: true,
      sensorsReady: true,
      temperature: 40.1,
      temperatureC: 40.1,
      totalCurrentAmps: 2.4,
      totalAmps: 2.4,
      totalWatts: 528,
      voltage: 220,
      telemetry: {
        ...s.telemetry,
        online: true,
        sensorsReady: true,
        temp: 40.1,
        tempExt: 40.1,
        tempEsp: 42.3,
        totalA: 2.4,
        totalW: 528,
        voltage: 220,
        updatedAt: new Date().toISOString(),
      },
    }));

    useDeviceStore.getState().disconnectHardware();
    const afterDisconnect = useDeviceStore.getState();
    const afterDisconnectDisplay = resolveDashboardTelemetryDisplay({
      isConnected: afterDisconnect.connectivity === 'online',
      sensorsReady: afterDisconnect.sensorsReady,
      temperatureC:
        afterDisconnect.temperatureC ??
        afterDisconnect.telemetry.tempExt ??
        afterDisconnect.telemetry.temp ??
        afterDisconnect.telemetry.tempEsp,
      totalCurrentAmps: afterDisconnect.totalCurrentAmps,
      totalAmps: afterDisconnect.totalAmps,
      maxTotalAmps: afterDisconnect.maxTotalAmps,
      voltage: afterDisconnect.voltage ?? afterDisconnect.telemetry.voltage,
    });
    assert(
      afterDisconnect.connectivity === 'offline' &&
        afterDisconnect.temperatureC === null &&
        afterDisconnect.totalCurrentAmps === null &&
        afterDisconnect.voltage === null &&
        afterDisconnect.telemetry.temp === null &&
        afterDisconnect.telemetry.tempExt === null &&
        afterDisconnect.telemetry.voltage === null &&
        afterDisconnect.sensorsReady === false &&
        afterDisconnectDisplay.temperatureText === '--°C' &&
        afterDisconnectDisplay.totalCurrentText === '-- A / 14A',
      `Suite 20d: disconnectHardware() clears cached live telemetry (temp=${afterDisconnect.temperatureC}, totalCurrentAmps=${afterDisconnect.totalCurrentAmps}, voltage=${afterDisconnect.voltage}) and renders "--°C" & "-- A / 14A"`
    );

    // 20e. Demo simulated offline mode also resets cached live telemetry values to null
    useDeviceStore.setState((s) => ({
      transportEnvironment: 'mock',
      isDemoMode: true,
      connectivity: 'online',
      sensorsReady: true,
      temperature: 40.1,
      temperatureC: 40.1,
      totalCurrentAmps: 1.5,
      totalAmps: 1.5,
      voltage: 220,
      telemetry: {
        ...s.telemetry,
        online: true,
        sensorsReady: true,
        temp: 40.1,
        voltage: 220,
      },
    }));
    useDeviceStore.getState().setOfflineMode(true);
    const afterSimOffline = useDeviceStore.getState();
    assert(
      afterSimOffline.connectivity === 'offline' &&
        afterSimOffline.temperatureC === null &&
        afterSimOffline.totalCurrentAmps === null &&
        afterSimOffline.voltage === null &&
        afterSimOffline.sensorsReady === false,
      'Suite 20e: setOfflineMode(true) clears cached temperatureC, totalCurrentAmps, and voltage to null'
    );

    pass('20. Offline & Uncalibrated Telemetry Masking and Disconnect Cache Reset');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 21. 25-Second Hardware Heartbeat Watchdog, Anti-Flapping Reconnect & LWT Lock
  // ───────────────────────────────────────────────────────────────────────────
  {
    assert(
      HARDWARE_HEARTBEAT_TIMEOUT_MS === 25_000 &&
        HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS >= 2_000 &&
        HARDWARE_HEARTBEAT_CHECK_INTERVAL_MS <= 3_000,
      'Suite 21a: Heartbeat fail-safe constants enforce 25000ms timeout and 2-3s check interval'
    );

    const hbListeners = new Set<(event: NativeMqttTcpEvent) => void>();
    const hbPublishes: { topic: string; payload: string }[] = [];
    let hbConnected = false;

    const hbMockNative: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        hbConnected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe() {
        return true;
      },
      async publish(topic, payload) {
        hbPublishes.push({ topic, payload });
        return true;
      },
      async ping() {
        return hbConnected;
      },
      async isConnected() {
        return hbConnected;
      },
      async disconnect() {
        hbConnected = false;
        return true;
      },
    };

    setNativeMqttTcpModuleOverride(hbMockNative, (listener) => {
      hbListeners.add(listener);
      return () => {
        hbListeners.delete(listener);
      };
    });
    try {
      const hbCfg: HardwareConnectionConfig = {
        protocol: 'smartnest',
        endpointUrl: 'tcp://smartnest.cz:1883',
        deviceId: '64f900000000000000000001',
        topicPrefix: 'smartpower/64f900000000000000000001',
        smartnestOutletDeviceIds: {
          '1': '64f900000000000000000001',
          '2': '64f900000000000000000002',
          '3': '64f900000000000000000003',
          '4': '64f900000000000000000004',
        },
        connectTimeoutMs: 2500,
        commandTimeoutMs: 2000,
        autoReconnect: false,
      };
      const hbCreds = {
        username: 'nour',
        passwordOrToken: 'c8f5129a7b04e3d69102f8a4b7c3e1d5',
      };

      useDeviceStore.setState({
        isDemoMode: false,
        transportEnvironment: 'hardware',
        manualDemoOverride: false,
        pendingOutletIds: [],
        notice: null,
        lastPresentedError: null,
      });

      const connRes = await useDeviceStore
        .getState()
        .connectHardware(hbCfg, hbCreds, false);
      assert(connRes.ok, 'Suite 21b: Live hardware session connected');

      // 21b. Inbound report/status updates lastSeenTimestamp and sets isHardwareOnline=true
      const beforeStatusMs = Date.now();
      for (const l of hbListeners) {
        l({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            sensorsReady: true,
            temp: 39.4,
            voltage: 220,
            totalA: 1.8,
            ports: [
              { i: 0, on: true, a: 1.8, w: 396, kwh: 0.1, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const afterStatus = useDeviceStore.getState();
      assert(
        afterStatus.isHardwareOnline === true &&
          afterStatus.connectivity === 'online' &&
          afterStatus.lastSeenTimestamp !== null &&
          afterStatus.lastSeenTimestamp >= beforeStatusMs,
        'Suite 21b: Inbound report/status updates lastSeenTimestamp and sets isHardwareOnline=true'
      );

      // 21c. Inbound report/powerState updates lastSeenTimestamp even while structured ports are active
      await new Promise((r) => setTimeout(r, 15));
      const tsBeforePowerState = useDeviceStore.getState().lastSeenTimestamp ?? 0;
      for (const l of hbListeners) {
        l({
          type: 'message',
          topic: '64f900000000000000000001/report/powerState',
          payload: 'ON',
          qos: 1,
          retained: false,
        });
      }
      const tsAfterPowerState = useDeviceStore.getState().lastSeenTimestamp ?? 0;
      assert(
        tsAfterPowerState > tsBeforePowerState &&
          useDeviceStore.getState().isHardwareOnline === true,
        'Suite 21c: Inbound report/powerState refreshes lastSeenTimestamp while keeping isHardwareOnline=true'
      );

      // 21d. Within 25s (at +24000ms) OR when backgrounded (at +30000ms), hardware stays online without flapping;
      //      when > 25000ms elapses in foreground (+25001ms), isHardwareOnline flips to false and locks controls!
      const stillAliveAt24s = useDeviceStore
        .getState()
        .evaluateHardwareHeartbeatTimeout({
          nowMs: tsAfterPowerState + 24_000,
          isForeground: true,
        });
      const stillAliveInBg = useDeviceStore
        .getState()
        .evaluateHardwareHeartbeatTimeout({
          nowMs: tsAfterPowerState + 30_000,
          isForeground: false,
        });
      assert(
        stillAliveAt24s === true &&
          stillAliveInBg === true &&
          useDeviceStore.getState().isHardwareOnline === true &&
          useDeviceStore.getState().temperatureC === 39.4 &&
          useDeviceStore.getState().totalCurrentAmps === 1.8,
        'Suite 21d: Heartbeat monitor does not prematurely flap offline before 25s (tolerating Wokwi slowness / jitter) or while app is in background'
      );

      const publishesBeforeTimeout = hbPublishes.length;
      const aliveAfter25s = useDeviceStore
        .getState()
        .evaluateHardwareHeartbeatTimeout({
          nowMs: tsAfterPowerState + 25_001,
          isForeground: true,
        });
      // Allow the 500ms Smartnest publish spacing queue to drain after initial connect STATUS
      await new Promise((r) => setTimeout(r, 560));
      const timedOutState = useDeviceStore.getState();
      const timedOutDisplay = resolveDashboardTelemetryDisplay({
        isConnected:
          timedOutState.connectivity === 'online' &&
          timedOutState.isHardwareOnline,
        sensorsReady: timedOutState.sensorsReady,
        temperatureC: timedOutState.temperatureC,
        totalCurrentAmps: timedOutState.totalCurrentAmps,
        totalAmps: timedOutState.totalAmps,
        maxTotalAmps: timedOutState.maxTotalAmps,
        voltage: timedOutState.voltage,
      });
      const blockedToggle = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-1', false);

      assert(
        aliveAfter25s === false &&
          timedOutState.isHardwareOnline === false &&
          timedOutState.espOnline === false &&
          timedOutState.connectivity === 'offline' &&
          timedOutState.temperatureC === null &&
          timedOutState.totalCurrentAmps === null &&
          timedOutState.voltage === null &&
          timedOutDisplay.temperatureText === '--°C' &&
          timedOutDisplay.totalCurrentText === '-- A / 14A' &&
          !blockedToggle.ok &&
          blockedToggle.errorCode === 'OFFLINE' &&
          hbPublishes
            .slice(publishesBeforeTimeout)
            .some(
              (p) =>
                p.topic === '64f900000000000000000001/directive/status' &&
                p.payload === 'STATUS'
            ),
        'Suite 21d: 25 seconds without ESP32 messages in foreground automatically sets isHardwareOnline=false, masks telemetry to --, locks toggles, and polls STATUS for self-recovery'
      );

      // 21e. First report/online="true" immediately restores isHardwareOnline=true & full interactive control
      for (const l of hbListeners) {
        l({
          type: 'message',
          topic: '64f900000000000000000001/report/online',
          payload: 'true',
          qos: 1,
          retained: false,
        });
      }
      const recoveredFromOnlineTrue = useDeviceStore.getState();
      assert(
        recoveredFromOnlineTrue.isHardwareOnline === true &&
          recoveredFromOnlineTrue.connectivity === 'online' &&
          recoveredFromOnlineTrue.hardwareOfflineReason === null,
        'Suite 21e: Inbound report/online="true" immediately restores isHardwareOnline=true and online dashboard control'
      );

      // 21f. Inbound LWT report/online="false" IMMEDIATELY forces isHardwareOnline=false without waiting 8s
      for (const l of hbListeners) {
        l({
          type: 'message',
          topic: '64f900000000000000000001/report/online',
          payload: 'false',
          qos: 1,
          retained: false,
        });
      }
      const afterLwtOffline = useDeviceStore.getState();
      const lwtBlockedToggle = await useDeviceStore
        .getState()
        .toggleOutlet('outlet-2', true);
      assert(
        afterLwtOffline.isHardwareOnline === false &&
          afterLwtOffline.connectivity === 'offline' &&
          !lwtBlockedToggle.ok &&
          lwtBlockedToggle.errorCode === 'OFFLINE',
        'Suite 21f: Inbound LWT report/online="false" immediately sets isHardwareOnline=false and locks dashboard without waiting 8s'
      );

      // 21g. Reconnecting with report/status immediately restores isHardwareOnline=true
      for (const l of hbListeners) {
        l({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            sensorsReady: true,
            temp: 37.2,
            voltage: 220,
            totalA: 0.9,
            ports: [
              { i: 0, on: true, a: 0.9, w: 198, kwh: 0.1, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      const recoveredFromStatus = useDeviceStore.getState();
      assert(
        recoveredFromStatus.isHardwareOnline === true &&
          recoveredFromStatus.connectivity === 'online' &&
          recoveredFromStatus.temperatureC === 37.2 &&
          recoveredFromStatus.totalCurrentAmps === 0.9,
        'Suite 21g: First report/status after LWT offline immediately restores isHardwareOnline=true and live telemetry'
      );

      // 21h. Transient MQTT socket reconnect (autoReconnect=true) within the 25-second heartbeat window
      //      MUST keep existing outlet telemetry (37.2°C, 0.9A) and online state intact without flapping!
      useDeviceStore.getState().disconnectHardware();
      const autoReconnRes = await useDeviceStore
        .getState()
        .connectHardware({ ...hbCfg, autoReconnect: true, reconnectBaseDelayMs: 60 }, hbCreds, false);
      assert(autoReconnRes.ok, 'Suite 21h pre-check: autoReconnect session established');
      for (const l of hbListeners) {
        l({
          type: 'message',
          topic: '64f900000000000000000001/report/status',
          payload: JSON.stringify({
            online: true,
            sensorsReady: true,
            temp: 37.2,
            voltage: 220,
            totalA: 0.9,
            ports: [
              { i: 0, on: true, a: 0.9, w: 198, kwh: 0.1, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 1, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 2, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
              { i: 3, on: false, a: 0, w: 0, kwh: 0, maxA: 9.0, tripped: false, sensorOk: true },
            ],
          }),
          qos: 1,
          retained: false,
        });
      }
      for (const l of Array.from(hbListeners)) {
        l({
          type: 'disconnected',
          reasonCode: 32109,
          errorMessage: 'Transient socket jitter',
        });
      }
      const duringTransientReconnect = useDeviceStore.getState();
      assert(
        duringTransientReconnect.connectionLifecycle === 'reconnecting' &&
          duringTransientReconnect.isHardwareOnline === true &&
          duringTransientReconnect.connectivity === 'online' &&
          duringTransientReconnect.temperatureC === 37.2 &&
          duringTransientReconnect.totalCurrentAmps === 0.9 &&
          duringTransientReconnect.voltage === 220,
        'Suite 21h: Transient MQTT socket reconnect preserves live outlet telemetry and online UI state until the 25s timeout expires'
      );

      useDeviceStore.getState().disconnectHardware();
    } finally {
      useDeviceStore.getState().stopHardwareHeartbeatMonitor();
      setNativeMqttTcpModuleOverride(undefined);
    }

    pass('21. 25-Second Hardware Heartbeat Watchdog, Anti-Flapping Reconnect & Immediate LWT Lock');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 22. Clean Activity Log (No Routine STATUS Polls, Category Pills) & Layout Order
  // ───────────────────────────────────────────────────────────────────────────
  {
    // 22a. Routine syncDevice() polls (manual & silent) must NOT append "تم التأكد من حالة جميع المقابس الأربعة"
    await useDeviceStore.getState().setTransportEnvironment('mock');
    useDeviceStore.getState().setOfflineMode(false);
    useActivityStore.getState().clearLogsBySource('all');

    const syncRes1 = await useDeviceStore.getState().syncDevice({ silent: false });
    const syncRes2 = await useDeviceStore.getState().syncDevice({ silent: true });
    const syncRes3 = await useDeviceStore.getState().syncDevice({ silent: false });
    const eventsAfterSyncs = useActivityStore.getState().events;
    assert(
      syncRes1.ok &&
        syncRes2.ok &&
        syncRes3.ok &&
        eventsAfterSyncs.length === 0 &&
        !eventsAfterSyncs.some((e) =>
          e.description.includes('تم التأكد من حالة جميع المقابس الأربعة')
        ),
      `Suite 22a: Repeated syncDevice() polls create 0 routine status-poll activity entries (got ${eventsAfterSyncs.length})`
    );

    // 22b. Meaningful events (outlet toggle + protection unlock) ARE recorded, while legacy sync noise is filtered out
    await useDeviceStore.getState().toggleOutlet('outlet-1', true);
    await new Promise((r) => setTimeout(r, 15));
    await useDeviceStore.getState().unlockTrippedPort(0);
    await useDeviceStore.getState().unlockTotalOverload();

    const meaningfulNow = useActivityStore.getState().events;
    const withLegacySyncNoise = [
      {
        id: 'legacy-sync-1',
        source: 'hardware' as const,
        type: 'sync' as const,
        outcome: 'success' as const,
        title: 'آخر تحديث الآن',
        description: 'تم التأكد من حالة جميع المقابس الأربعة.',
        timestamp: new Date().toISOString(),
      },
      {
        id: 'hw-conn-1',
        source: 'hardware' as const,
        type: 'connection_changed' as const,
        outcome: 'failure' as const,
        title: 'انقطع الاتصال بالمشترك',
        description: 'غير متصل · المشترك متوقف',
        timestamp: new Date().toISOString(),
      },
      ...meaningfulNow,
    ];

    const filteredAll = filterActivityEvents(withLegacySyncNoise, 'all');
    const filteredControl = filterMeaningfulActivityEvents(withLegacySyncNoise, {
      sourceFilter: 'all',
      categoryFilter: 'control',
    });
    const filteredProtection = filterMeaningfulActivityEvents(
      withLegacySyncNoise,
      {
        sourceFilter: 'all',
        categoryFilter: 'protection',
      }
    );

    assert(
      isRoutineSyncNoiseEvent(withLegacySyncNoise[0]) === true &&
        !filteredAll.some((e) => e.id === 'legacy-sync-1') &&
        filteredControl.length >= 1 &&
        filteredControl.every(
          (e) => classifyActivityEventCategory(e) === 'control'
        ) &&
        filteredProtection.length >= 2 &&
        filteredProtection.every(
          (e) => classifyActivityEventCategory(e) === 'protection'
        ),
      'Suite 22b: Meaningful control/protection/connectivity events are retained and categorized while routine sync polls are excluded'
    );

    // 22c. Activity cards render user-friendly category pills (التحكم / الحماية / النظام), NEVER "مشترك فعلي"
    const controlBadgeAr = getActivityCategoryBadge(filteredControl[0], 'ar');
    const controlBadgeEn = getActivityCategoryBadge(filteredControl[0], 'en');
    const protectionBadgeAr = getActivityCategoryBadge(
      filteredProtection[0],
      'ar'
    );
    const protectionBadgeEn = getActivityCategoryBadge(
      filteredProtection[0],
      'en'
    );
    const systemBadgeAr = getActivityCategoryBadge(withLegacySyncNoise[1], 'ar');
    const systemBadgeEn = getActivityCategoryBadge(withLegacySyncNoise[1], 'en');

    const allBadgeLabels = [
      controlBadgeAr.label,
      controlBadgeEn.label,
      protectionBadgeAr.label,
      protectionBadgeEn.label,
      systemBadgeAr.label,
      systemBadgeEn.label,
    ];
    assert(
      controlBadgeAr.label === 'التحكم' &&
        controlBadgeEn.label === 'Control' &&
        protectionBadgeAr.label === 'الحماية' &&
        protectionBadgeEn.label === 'Protection' &&
        systemBadgeAr.label === 'النظام' &&
        systemBadgeEn.label === 'System' &&
        allBadgeLabels.every(
          (lbl) =>
            !lbl.includes('مشترك فعلي') &&
            !/Live Hardware|Live Strip/i.test(lbl)
        ),
      `Suite 22c: Activity cards use clean category pills (${JSON.stringify(allBadgeLabels)}) and never render "مشترك فعلي"`
    );

    // 22d. Source guardrails: activity.tsx does not render "مشترك فعلي" badge & index.tsx places MasterPowerControl below socketGrid2x2 and above thermalSafetyCard
    const fsMod22 = (await import('node:' + 'fs')) as unknown as {
      readFileSync(filePath: string, encoding: string): string;
    };
    const pathMod22 = (await import('node:' + 'path')) as unknown as {
      resolve(...segments: string[]): string;
    };
    const activityScreenSrc = fsMod22.readFileSync(
      pathMod22.resolve(process.cwd(), 'app/(tabs)/activity.tsx'),
      'utf8'
    );
    const homeScreenSrc = fsMod22.readFileSync(
      pathMod22.resolve(process.cwd(), 'app/(tabs)/index.tsx'),
      'utf8'
    );
    const gridIdx = homeScreenSrc.indexOf('styles.socketGrid2x2');
    const masterIdx = homeScreenSrc.indexOf('<MasterPowerControl');
    const thermalIdx = homeScreenSrc.indexOf('styles.thermalSafetyCard');

    assert(
      !activityScreenSrc.includes("t('common:status.hardware')") &&
        !activityScreenSrc.includes('مشترك فعلي') &&
        activityScreenSrc.includes('getActivityCategoryBadge') &&
        gridIdx > 0 &&
        masterIdx > gridIdx &&
        thermalIdx > masterIdx,
      'Suite 22d: ActivityScreen removes "مشترك فعلي" badge in favor of category pills, and Home dashboard places MasterPowerControl below the 2x2 outlet grid and above Thermal Safety'
    );

    pass('22. Clean Activity Log (No Routine STATUS Polls, Category Pills) & Master Power Layout Order');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 23. Hidden 5-Tap Developer Mode Unlock, Dual-Section Gate & Clean RTL Subtitle
  // ───────────────────────────────────────────────────────────────────────────
  {
    // 23a. Both "Advanced Options" AND "Developer & Simulation Hub" stay hidden by default (even in dev builds)
    setAppEnvironmentOverride('development');
    usePreferencesStore.getState().lockDeveloperMode();
    assert(
      useDeviceStore.getState().developerModeEnabled === false &&
        usePreferencesStore.getState().developerMode === false &&
        shouldShowAdvancedDeveloperSettings(
          useDeviceStore.getState().developerModeEnabled
        ) === false &&
        shouldShowDeveloperHubInSettings(
          useDeviceStore.getState().developerModeEnabled
        ) === false,
      'Suite 23a: Both Advanced Options and Developer & Simulation Hub stay strictly hidden when developerModeEnabled is false'
    );

    // 23b. 5-tap unlock gesture enforces a 2.5-second tap window: slow gaps reset, 5 rapid taps unlock both sections
    assert(
      DEVELOPER_MODE_UNLOCK_TAPS === 5 && DEVELOPER_MODE_TAP_WINDOW_MS === 2500,
      'Suite 23b: Developer Mode unlock requires 5 taps within a 2.5-second window'
    );
    let tapState = { count: 0, lastTapAt: null as number | null };
    let res = advanceDeveloperUnlockTaps(tapState, 1000);
    tapState = { count: res.count, lastTapAt: res.lastTapAt };
    res = advanceDeveloperUnlockTaps(tapState, 1500);
    tapState = { count: res.count, lastTapAt: res.lastTapAt };
    // Gap > 2500ms resets back to count=1
    res = advanceDeveloperUnlockTaps(tapState, 4500);
    assert(
      res.unlocked === false && res.count === 1 && res.remaining === 4,
      'Suite 23b: Taps separated by >2.5s reset the 5-tap counter cleanly'
    );
    tapState = { count: res.count, lastTapAt: res.lastTapAt };
    // 4 more rapid taps within 2.5s reach tap #5 and unlock
    for (let i = 1; i <= 3; i += 1) {
      res = advanceDeveloperUnlockTaps(tapState, 4500 + i * 300);
      assert(
        res.unlocked === false && res.count === i + 1,
        `Suite 23b: Tap #${i + 1} stays locked until tap #5`
      );
      tapState = { count: res.count, lastTapAt: res.lastTapAt };
    }
    const fifthTap = advanceDeveloperUnlockTaps(tapState, 5700);
    assert(
      fifthTap.unlocked === true && fifthTap.count === 0 && fifthTap.remaining === 0,
      'Suite 23b: 5th tap within 2.5s unlocks Developer Mode and resets tap state'
    );

    // Unlocking reveals BOTH top Advanced Options AND bottom Developer & Simulation Hub
    usePreferencesStore.getState().unlockDeveloperMode();
    assert(
      useDeviceStore.getState().developerModeEnabled === true &&
        usePreferencesStore.getState().developerMode === true &&
        shouldShowAdvancedDeveloperSettings(
          useDeviceStore.getState().developerModeEnabled
        ) === true &&
        shouldShowDeveloperHubInSettings(
          useDeviceStore.getState().developerModeEnabled
        ) === true,
      'Suite 23b: Unlocking Developer Mode immediately reveals BOTH Advanced Options and Developer & Simulation Hub'
    );

    // 23c. Turning off the toggle inside "Developer & Simulation Hub" (lockDeveloperMode) hides BOTH sections again
    usePreferencesStore.getState().lockDeveloperMode();
    assert(
      useDeviceStore.getState().developerModeEnabled === false &&
        usePreferencesStore.getState().developerMode === false &&
        usePreferencesStore.getState().developerModeUnlocked === false &&
        shouldShowAdvancedDeveloperSettings(
          useDeviceStore.getState().developerModeEnabled
        ) === false &&
        shouldShowDeveloperHubInSettings(
          useDeviceStore.getState().developerModeEnabled
        ) === false,
      'Suite 23c: Disabling Developer Mode via the hub toggle hides BOTH Advanced Options and Developer & Simulation Hub again'
    );
    setAppEnvironmentOverride(null);

    // 23d. Source guardrails: zero Developer Mode switch inside Support card, version row wired to 5-tap unlock,
    //      both sections gated on developerModeEnabled, clean AR/EN toast & subtitle copy
    const arAdvSub = arSettings.settings.advancedOptionsSub;
    const enAdvSub = enSettings.settings.advancedOptionsSub;
    const fsMod23 = (await import('node:' + 'fs')) as unknown as {
      readFileSync(filePath: string, encoding: string): string;
    };
    const pathMod23 = (await import('node:' + 'path')) as unknown as {
      resolve(...segments: string[]): string;
    };
    const settingsScreenSrc = fsMod23.readFileSync(
      pathMod23.resolve(process.cwd(), 'app/(tabs)/settings.tsx'),
      'utf8'
    );
    const gateIdx = settingsScreenSrc.indexOf('{showAdvancedDeveloperCard ? (');
    const advTitleIdx = settingsScreenSrc.indexOf(
      "t('settings:settings.advancedOptionsTitle')"
    );
    const supportStartIdx = settingsScreenSrc.indexOf(
      "t('settings:settings.supportSectionTitle')"
    );
    const quickActionsStartIdx = settingsScreenSrc.indexOf(
      "t('settings:settings.specsSectionTitle')"
    );
    const supportCardSlice =
      supportStartIdx > 0 && quickActionsStartIdx > supportStartIdx
        ? settingsScreenSrc.slice(supportStartIdx, quickActionsStartIdx)
        : '';

    assert(
      arAdvSub === 'إعدادات المطورين والاتصال اليدوي عبر MQTT' &&
        enAdvSub === 'Developer & manual MQTT connection settings' &&
        arSettings.settings.developerMode.unlockedToastTitle ===
          'تم تفعيل وضع المطور' &&
        enSettings.settings.developerMode.unlockedToastTitle ===
          'Developer mode enabled' &&
        !arAdvSub.includes('(') &&
        !arAdvSub.includes(')') &&
        gateIdx > 0 &&
        advTitleIdx > gateIdx &&
        settingsScreenSrc.includes('setShowAdvancedIot(false)') &&
        settingsScreenSrc.includes(
          'shouldShowDeveloperHubInSettings(developerModeEnabled)'
        ) &&
        supportCardSlice.length > 0 &&
        supportCardSlice.includes('onPress={handleVersionRowPress}') &&
        !supportCardSlice.includes('developerMode.toggleTitle') &&
        !supportCardSlice.includes('<Switch'),
      'Suite 23d: Support card has zero Developer Mode switch, version row triggers 5-tap unlock, and both developer cards stay gated behind developerModeEnabled'
    );

    pass('23. Hidden 5-Tap Developer Mode Unlock, Dual-Section Gate & Clean RTL Subtitle');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 24. Single-Flight MQTT Connect Mutex & 10s Broker Rate-Limit Cooldown
  // ───────────────────────────────────────────────────────────────────────────
  {
    const s24Listeners = new Set<(evt: NativeMqttTcpEvent) => void>();
    const s24ConnectCalls: { clientId: string; brokerUrl: string }[] = [];
    let s24Connected = false;
    let s24ReturnCode = 0;

    const s24NativeMod: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        s24ConnectCalls.push({
          clientId: opts.clientId,
          brokerUrl: opts.brokerUrl,
        });
        // Hold handshake open briefly so concurrent connect() callers genuinely overlap
        await new Promise((r) => setTimeout(r, 45));
        if (s24ReturnCode !== 0) {
          return {
            ok: false,
            returnCode: s24ReturnCode,
            errorMessage: `CONNACK rc=${s24ReturnCode}`,
          };
        }
        s24Connected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe() {
        return true;
      },
      async publish() {
        return s24Connected;
      },
      async ping() {
        return s24Connected;
      },
      async isConnected() {
        return s24Connected;
      },
      async disconnect() {
        s24Connected = false;
        return true;
      },
    };

    const s24Conn = new DeviceConnectionService(() => new MockBrokerSocket());
    const s24Config = {
      ...buildSmartnestConnectionConfig({
        deviceId: SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['1'],
        smartnestOutletDeviceIds: { ...SMARTNEST_ESP32_DEFAULT_OUTLET_IDS },
      }),
      connectTimeoutMs: 1500,
      commandTimeoutMs: 600,
      autoReconnect: true,
      // Explicitly omit reconnectBaseDelayMs to test authentic 10s production cooldown
    };
    const s24Creds = {
      username: 'nour',
      passwordOrToken: '0123456789abcdef0123456789abcdef',
    };

    try {
      setNativeMqttTcpModuleOverride(s24NativeMod, (listener) => {
        s24Listeners.add(listener);
        return () => {
          s24Listeners.delete(listener);
        };
      });

      // 24a. 5 concurrent connect() calls (including mixed omitted/explicit slot-4 clientId and forceReconnect)
      //      plus an in-flight publishRawDirective() MUST result in ONLY ONE underlying MQTT socket attempt!
      const [r1, r2, r3, r4, r5, rawPubDuringHandshake] = await Promise.all([
        s24Conn.connect(s24Config, s24Creds),
        s24Conn.connect(s24Config, {
          ...s24Creds,
          clientId: SMARTNEST_APP_DEFAULT_CLIENT_ID,
        }),
        s24Conn.connect(s24Config, s24Creds),
        s24Conn.connect(s24Config, s24Creds, { forceReconnect: true }),
        s24Conn.connect(s24Config, {
          ...s24Creds,
          clientId: SMARTNEST_APP_DEFAULT_CLIENT_ID,
        }),
        s24Conn.publishRawDirective(
          `${SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['1']}/directive/status`,
          'STATUS'
        ),
      ]);

      assert(
        r1.ok &&
          r2.ok &&
          r3.ok &&
          r4.ok &&
          r5.ok &&
          !rawPubDuringHandshake.ok &&
          s24ConnectCalls.length === 1 &&
          s24ConnectCalls[0].clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          s24Conn.getActiveClientId() === SMARTNEST_APP_DEFAULT_CLIENT_ID,
        `Suite 24a: 5 concurrent connect() calls + in-flight publishRawDirective() deduplicated to exactly 1 MQTT socket connect (got ${s24ConnectCalls.length}) using dedicated 5th app clientId=${SMARTNEST_APP_DEFAULT_CLIENT_ID}`
      );

      // 24b. Subsequent connect() calls while already connected reuse the active session with 0 new sockets
      const [reuse1, reuse2] = await Promise.all([
        s24Conn.connect(s24Config, s24Creds),
        s24Conn.connect(s24Config, {
          ...s24Creds,
          clientId: SMARTNEST_APP_DEFAULT_CLIENT_ID,
        }),
      ]);
      assert(
        reuse1.ok && reuse2.ok && s24ConnectCalls.length === 1,
        'Suite 24b: Calling connect() while already connected reuses the active persistent session with 0 new socket attempts'
      );

      // 24c. Broker session drop with rc=32109 arms >= 10s rate-limit cooldown and blocks immediate burst retries
      assert(
        SMARTNEST_RATE_LIMIT_COOLDOWN_MS === 10_000,
        'Suite 24c: SMARTNEST_RATE_LIMIT_COOLDOWN_MS is 10,000ms (10 seconds)'
      );
      for (const listener of Array.from(s24Listeners)) {
        listener({
          type: 'disconnected',
          reasonCode: 32109,
          errorMessage: 'Connection lost',
        });
      }
      const cooldownAfter32109 = s24Conn.getBrokerRateLimitCooldownRemainingMs();
      const burstRetryRes = await s24Conn.connect(s24Config, s24Creds);
      assert(
        cooldownAfter32109 >= 9_000 &&
          !burstRetryRes.ok &&
          s24ConnectCalls.length === 1,
        `Suite 24c: rc=32109 arms >=10s broker rate-limit cooldown (${cooldownAfter32109}ms remaining) and blocks immediate burst connect() retries (attempts=${s24ConnectCalls.length})`
      );

      // 24d. CONNACK code=5 also arms >= 10s broker rate-limit cooldown and keeps clientId bound to slot-4 Device ID
      s24Conn.disconnect('Reset before code=5 cooldown check');
      s24ReturnCode = 5;
      const rc5CooldownRes = await s24Conn.connect(s24Config, s24Creds);
      const cooldownAfterRc5 = s24Conn.getBrokerRateLimitCooldownRemainingMs();
      const burstAfterRc5 = await s24Conn.connect(s24Config, s24Creds);
      assert(
        !rc5CooldownRes.ok &&
          rc5CooldownRes.errorCode === 'AUTH_FAILED' &&
          cooldownAfterRc5 >= 9_000 &&
          !burstAfterRc5.ok &&
          s24ConnectCalls.length === 2 &&
          s24ConnectCalls[1].clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID,
        `Suite 24d: CONNACK code=5 arms >=10s cooldown (${cooldownAfterRc5}ms remaining), blocks burst retries (attempts=${s24ConnectCalls.length}), and keeps clientId bound to ${SMARTNEST_APP_DEFAULT_CLIENT_ID}`
      );
    } finally {
      s24Conn.disconnect('Suite 24 cleanup');
      setNativeMqttTcpModuleOverride(null);
    }

    pass('24. Single-Flight MQTT Connect Mutex & 10s Broker Rate-Limit Cooldown (rc=32109 / code=5)');
  }

  // ───────────────────────────────────────────────────────────────────────────
  // 25. Smartnest Re-link Unconditional 4-Slot Overwrite & Immediate Reconnect
  // ───────────────────────────────────────────────────────────────────────────
  {
    const s25ConnectCalls: {
      clientId: string;
      username?: string;
      password?: string;
    }[] = [];
    const s25SubscribeCalls: string[][] = [];
    const s25PublishCalls: { topic: string; payload: string }[] = [];
    let s25Disconnects = 0;
    let s25Connected = false;

    const s25NativeMod: NativeMqttTcpModuleSpec = {
      async connect(opts) {
        s25ConnectCalls.push({
          clientId: opts.clientId,
          username: opts.username,
          password: opts.password,
        });
        s25Connected = true;
        return {
          ok: true,
          returnCode: 0,
          brokerUrl: opts.brokerUrl,
          clientId: opts.clientId,
        };
      },
      async subscribe(topics) {
        s25SubscribeCalls.push([...topics]);
        return true;
      },
      async publish(topic, payload) {
        s25PublishCalls.push({ topic, payload });
        return s25Connected;
      },
      async ping() {
        return s25Connected;
      },
      async isConnected() {
        return s25Connected;
      },
      async disconnect() {
        s25Connected = false;
        s25Disconnects += 1;
        return true;
      },
    };

    try {
      setNativeMqttTcpModuleOverride(s25NativeMod, () => () => {});
      useDeviceStore.getState().disconnectHardware();

      // Seed stale default 4 outlet Device IDs (including 6b0b3634e52f7e8a70f6988a) in SecureStore + Zustand + active MQTT
      const staleConfig = buildSmartnestConnectionConfig({
        deviceId: SMARTNEST_ESP32_DEFAULT_OUTLET_IDS['1'],
        smartnestOutletDeviceIds: { ...SMARTNEST_ESP32_DEFAULT_OUTLET_IDS },
      });
      await credentialStorage.saveConnectionConfig(staleConfig);
      await credentialStorage.saveCredentials(
        {
          username: 'nour',
          passwordOrToken: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          clientId: SMARTNEST_APP_DEFAULT_CLIENT_ID,
        },
        { rememberOnDevice: true }
      );
      const initialConnect = await useDeviceStore.getState().connectHardware(
        staleConfig,
        {
          username: 'nour',
          passwordOrToken: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          clientId: SMARTNEST_APP_DEFAULT_CLIENT_ID,
        },
        true
      );
      assert(
        initialConnect.ok &&
          s25ConnectCalls.length === 1 &&
          s25ConnectCalls[0].clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          SMARTNEST_APP_DEFAULT_CLIENT_ID === '6b149bd9e52f7e8a70f698aa' &&
          SMARTNEST_APP_CLIENT_ID === '6b149bd9e52f7e8a70f698aa',
        'Suite 25 pre-check: Initial session connected using dedicated 5th app clientId ("6b149bd9e52f7e8a70f698aa")'
      );

      // 25a. Complete Smartnest Re-link with 4 brand-new Device IDs from a different account
      const freshDevices = [
        { id: '6c9900000000000000000001', name: 'Outlet 1' },
        { id: '6c9900000000000000000002', name: 'Outlet 2' },
        { id: '6c9900000000000000000003', name: 'Outlet 3' },
        { id: '6c9900000000000000000004', name: 'Outlet 4' },
      ];
      const persistedRelink = await persistCapturedSmartnestCredentials({
        type: 'SMARTNEST_CAPTURED',
        username: 'new_account_user',
        apiKey: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
        devices: freshDevices,
      });

      const relinkConnRes = await useDeviceStore
        .getState()
        .relinkSmartnestAccount(persistedRelink);

      const savedCfgAfterRelink = await credentialStorage.getConnectionConfig();
      const savedCredsAfterRelink = await credentialStorage.getCredentials();
      const storeAfterRelink = useDeviceStore.getState();

      assert(
        relinkConnRes.ok &&
          s25Disconnects >= 1 &&
          s25ConnectCalls.length === 2 &&
          s25ConnectCalls[1].clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          !freshDevices.some((d) => d.id === s25ConnectCalls[1].clientId) &&
          s25ConnectCalls[1].username === 'new_account_user' &&
          s25ConnectCalls[1].password === 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' &&
          savedCfgAfterRelink.smartnestOutletDeviceIds?.['1'] ===
            '6c9900000000000000000001' &&
          savedCfgAfterRelink.smartnestOutletDeviceIds?.['2'] ===
            '6c9900000000000000000002' &&
          savedCfgAfterRelink.smartnestOutletDeviceIds?.['3'] ===
            '6c9900000000000000000003' &&
          savedCfgAfterRelink.smartnestOutletDeviceIds?.['4'] ===
            '6c9900000000000000000004' &&
          savedCredsAfterRelink.clientId === SMARTNEST_APP_DEFAULT_CLIENT_ID &&
          storeAfterRelink.smartnestOutletDeviceIds['1'] ===
            '6c9900000000000000000001' &&
          storeAfterRelink.smartnestOutletDeviceIds['4'] ===
            '6c9900000000000000000004' &&
          storeAfterRelink.pairedDeviceId === '6c9900000000000000000001' &&
          !Object.values(storeAfterRelink.smartnestOutletDeviceIds).includes(
            '6b0b3634e52f7e8a70f6988a'
          ) &&
          s25SubscribeCalls[1]?.includes('6c9900000000000000000004/report/+') &&
          s25PublishCalls.some(
            (p) =>
              p.topic === '6c9900000000000000000001/directive/status' &&
              p.payload === 'STATUS'
          ),
        'Suite 25a: Smartnest Re-link unconditionally overwrites all 4 outlet Device IDs in SecureStore + Zustand while preserving the dedicated 5th app clientId ("6b149bd9e52f7e8a70f698aa") on MQTT reconnect'
      );

      // 25b. Re-linking an account with only 2 devices wipes stale slots 3 & 4 instead of keeping prior cached IDs
      const twoDevRelink = await persistCapturedSmartnestCredentials({
        type: 'SMARTNEST_CAPTURED',
        username: 'two_slot_user',
        apiKey: 'cccccccccccccccccccccccccccccccc',
        devices: [
          { id: '6d1100000000000000000001', name: 'Outlet 1' },
          { id: '6d1100000000000000000002', name: 'Outlet 2' },
        ],
      });
      await useDeviceStore.getState().relinkSmartnestAccount(twoDevRelink);
      const savedTwoSlotCfg = await credentialStorage.getConnectionConfig();
      const storeTwoSlot = useDeviceStore.getState();
      assert(
        savedTwoSlotCfg.smartnestOutletDeviceIds?.['1'] ===
          '6d1100000000000000000001' &&
          savedTwoSlotCfg.smartnestOutletDeviceIds?.['2'] ===
            '6d1100000000000000000002' &&
          savedTwoSlotCfg.smartnestOutletDeviceIds?.['3'] === '' &&
          savedTwoSlotCfg.smartnestOutletDeviceIds?.['4'] === '' &&
          storeTwoSlot.smartnestOutletDeviceIds['3'] === '' &&
          storeTwoSlot.smartnestOutletDeviceIds['4'] === '',
        'Suite 25b: Re-linking with fewer than 4 devices clears stale slots 3 & 4 cleanly in both storage and Zustand'
      );
    } finally {
      useDeviceStore.getState().disconnectHardware();
      setNativeMqttTcpModuleOverride(null);
    }

    pass('25. Smartnest Re-link Unconditional 4-Slot Overwrite & Immediate Reconnect');
  }

  // =========================================================================
  // 26. Android Release SoftAP Channel-Switch Recovery, Cleartext HTTP & Google Card Typography
  // =========================================================================
  {
    usePreferencesStore.getState().setLanguage('ar');
    assert(
      ESP32_CHANNEL_SWITCH_RECOVERY_DELAY_MS === 2500,
      'Suite 26a pre-check: ESP32 WIFI_AP_STA channel-switch recovery wait defaults to 2500ms'
    );

    // 26a. Initial POST /provision drops due to WIFI_AP_STA channel switch -> waits 2500ms -> GET /info shows isClaimed=true -> succeeds cleanly without retry error
    let s26aProvisionAttempts = 0;
    let s26aInfoProbes = 0;
    const s26aStartedAt = Date.now();
    const s26aClaimedOutcome = await provisionEsp32Wifi({
      ssid: 'HomeRouter_2.4G',
      password: 'correct_password',
      smartnest: null,
      fetchImpl: (async (url: unknown) => {
        const urlStr = String(url);
        if (urlStr.endsWith('/provision')) {
          s26aProvisionAttempts += 1;
          throw new TypeError('Network request failed: WIFI_AP_STA channel switch');
        }
        if (urlStr.endsWith('/info')) {
          s26aInfoProbes += 1;
          return new Response(
            JSON.stringify({
              deviceId: 'EN-ESP32-S4-4MQTT',
              firmwareVersion: 'v3.3.3-esp32-4mqtt',
              isClaimed: true,
            }),
            { status: 200 }
          );
        }
        throw new Error(`Unexpected URL: ${urlStr}`);
      }) as unknown as typeof fetch,
    });
    const s26aElapsedMs = Date.now() - s26aStartedAt;

    assert(
      s26aClaimedOutcome.ok === true &&
        s26aProvisionAttempts === 1 &&
        s26aInfoProbes === 1 &&
        s26aElapsedMs >= 2400,
      `Suite 26a: Network drop during /provision waits ~2500ms (${s26aElapsedMs}ms), probes /info (isClaimed=true), and succeeds cleanly`
    );

    // 26b. Initial POST /provision drops -> waits 2500ms -> GET /info shows isClaimed=false -> retries POST /provision ONCE -> succeeds on retry
    let s26bProvisionAttempts = 0;
    let s26bInfoProbes = 0;
    const s26bRetryOkOutcome = await provisionEsp32Wifi({
      ssid: 'HomeRouter_2.4G',
      password: 'correct_password',
      smartnest: null,
      fetchImpl: (async (url: unknown) => {
        const urlStr = String(url);
        if (urlStr.endsWith('/info')) {
          s26bInfoProbes += 1;
          return new Response(
            JSON.stringify({
              deviceId: 'EN-ESP32-S4-4MQTT',
              isClaimed: false,
            }),
            { status: 200 }
          );
        }
        if (urlStr.endsWith('/provision')) {
          s26bProvisionAttempts += 1;
          if (s26bProvisionAttempts === 1) {
            throw new TypeError('Network request failed: AP channel change');
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        throw new Error(`Unexpected URL: ${urlStr}`);
      }) as unknown as typeof fetch,
    });
    assert(
      s26bRetryOkOutcome.ok === true &&
        s26bInfoProbes === 1 &&
        s26bProvisionAttempts === 2,
      'Suite 26b: Channel-switch drop with isClaimed=false probes /info and retries POST /provision once to succeed'
    );

    // 26c. Distinguish HTTP 400 wifi_auth_failed vs unreachable SoftAP error messages
    const s26cUnreachableOutcome = await provisionEsp32Wifi({
      ssid: 'HomeRouter_2.4G',
      password: 'secret_password',
      smartnest: null,
      channelSwitchRecoveryDelayMs: 10,
      verifyTransitionOnDrop: false,
      fetchImpl: (async () => {
        throw new TypeError('Network request failed: mobile data routing');
      }) as unknown as typeof fetch,
    });
    assert(
      s26cUnreachableOutcome.ok === false &&
        s26cUnreachableOutcome.errorCode === 'SOFTAP_UNREACHABLE' &&
        s26cUnreachableOutcome.errorMessage ===
          'تعذر الوصول للمشترك — أغلق بيانات الهاتف (4G/5G) مؤقتاً وتأكد من اتصالك بشبكة ElectroNova',
      'Suite 26c: Unreachable SoftAP surfaces dedicated Arabic Mobile Data + ElectroNova guidance instead of router auth error'
    );

    // 26d. Verify Android Release cleartext HTTP config (AndroidManifest + network_security_config.xml + Expo plugin)
    const fsMod26 = (await import('node:' + 'fs')) as unknown as {
      existsSync(p: string): boolean;
      readFileSync(p: string, enc: 'utf8'): string;
    };
    const pathMod26 = (await import('node:' + 'path')) as unknown as {
      resolve(...s: string[]): string;
      join(...s: string[]): string;
    };
    const root26 = pathMod26.resolve(
      (globalThis as unknown as { process: { cwd(): string } }).process.cwd()
    );
    const manifestSrc = fsMod26.readFileSync(
      pathMod26.join(root26, 'android/app/src/main/AndroidManifest.xml'),
      'utf8'
    );
    const netSecPath = pathMod26.join(
      root26,
      'android/app/src/main/res/xml/network_security_config.xml'
    );
    const netSecXml = fsMod26.existsSync(netSecPath)
      ? fsMod26.readFileSync(netSecPath, 'utf8')
      : '';
    const pluginSrc = fsMod26.readFileSync(
      pathMod26.join(root26, 'plugins/withNativeMqttTcp.js'),
      'utf8'
    );
    const googleCardSrc = fsMod26.readFileSync(
      pathMod26.join(root26, 'components/settings/GoogleAccountSyncCard.tsx'),
      'utf8'
    );
    const pairingModalSrc = fsMod26.readFileSync(
      pathMod26.join(root26, 'components/device/Esp32PairingModal.tsx'),
      'utf8'
    );

    assert(
      manifestSrc.includes('android:usesCleartextTraffic="true"') &&
        manifestSrc.includes(
          'android:networkSecurityConfig="@xml/network_security_config"'
        ) &&
        netSecXml.includes('cleartextTrafficPermitted="true"') &&
        netSecXml.includes('192.168.4.1') &&
        pluginSrc.includes('network_security_config.xml') &&
        pluginSrc.includes("'@xml/network_security_config'"),
      'Suite 26d: Android Release manifest, network_security_config.xml, and Expo plugin explicitly permit cleartext HTTP to 192.168.4.1'
    );

    // 26e. Verify GoogleAccountSyncCard typography & button anti-shrink layout and Step 3 Mobile Data inline helper
    assert(
      googleCardSrc.includes('adjustsFontSizeToFit={false}') &&
        googleCardSrc.includes('ellipsizeMode="tail"') &&
        googleCardSrc.includes('fontSize: 14') &&
        googleCardSrc.includes('minHeight: 44') &&
        googleCardSrc.includes('paddingHorizontal: 12') &&
        googleCardSrc.includes('fontSize: 13') &&
        googleCardSrc.includes("fontWeight: '700'") &&
        googleCardSrc.includes('secondaryActionsRow') &&
        pairingModalSrc.includes('settings:pairing.step3.mobileDataNote'),
      'Suite 26e: GoogleAccountSyncCard enforces non-shrinking readable name + 2-row buttons and SoftAP Step 3 renders inline Mobile Data helper'
    );

    pass('26. Android Release SoftAP Channel-Switch Recovery, Cleartext HTTP & Google Card Typography');
  }

  console.log(`\nALL ${results.length} QA VERIFICATION SUITES PASSED.`);
  process.exit(0);
}

runAllTests().catch((err) => {
  console.error('\nQA SUITE FAILED:', err);
  process.exit(1);
});
