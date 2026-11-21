import { localizeActivityDescription } from '../features/activity/helpers';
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
  credentialStorage,
  CredentialStorageService,
  DEFAULT_ANDROID_BRIDGE_URL,
  getDefaultBridgeUrl,
  getDefaultHardwareConnectionConfig,
  INITIAL_BOOT_PROBE_TIMEOUT_MS,
  resolveBootHardwareConfig,
} from '../services/credentialStorage';
import {
  decodeMqttFrames,
  deviceConnectionService,
  DeviceConnectionService,
  encodeMqttPublishPacket,
  type WebSocketLike,
} from '../services/deviceConnectionService';
import { DeviceRepository } from '../services/deviceRepository';
import { HardwareDeviceService } from '../services/hardwareDeviceService';
import { mockDeviceService } from '../services/mockDeviceService';
import {
  buildSmartnestCommandTopic,
  buildSmartnestDirectivesForCommand,
  buildSmartnestReportTopic,
  parseSmartnestInboundMessage,
  resolveSmartnestClientId,
  SMARTNEST_DEFAULT_ENDPOINT,
  validateSmartnestConfig,
} from '../services/smartnestService';
import {
  buildLiveVoiceQuickCommands,
  normalizeVoiceText,
  parseVoiceCommand,
} from '../services/voiceCommandService';
import {
  buildMicTapPrompt,
  buildTimeAwareVoiceGreeting,
  buildVoiceResponseText,
  resolveBestVoice,
} from '../services/voiceFeedbackService';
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
import { useAutomationStore } from '../store/useAutomationStore';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { ACCENT_LIST, createTheme } from '../theme';
import type { HardwareConnectionConfig } from '../types';
import {
  addMinutesToTime,
  computeDurationMinutes,
  formatInitials,
  formatStripWithRoom,
  localizeDefaultLabel,
} from '../utils/format';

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
      darkTheme.colors.canvas === '#06070A',
      'Dark canvas token must be Electronova High-Contrast Obsidian (#06070A)'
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
    assert(
      masterDirectives.length === 3 &&
        masterDirectives[0].topic === 'sn_dev_01/directive/powerState' &&
        masterDirectives[0].payload === 'OFF' &&
        masterDirectives[2].topic === 'sn_dev_03/directive/powerState',
      'Smartnest Master Power dispatches <id>/directive/powerState across non-protected channels'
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
    assert(
      resolveSmartnestClientId(snOutletMap) === 'sn_dev_04' &&
        resolveSmartnestClientId({ '1': 'sn_dev_01', '2': 'sn_dev_02' }) ===
          'sn_dev_02',
      'Smartnest clientId resolves to 4th Device ID with fallback to last non-empty ID'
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
      snConnectAscii.includes('sn_dev_04'),
      'Smartnest MQTT CONNECT packet uses 4th Device ID (sn_dev_04) as clientId'
    );
    snSocket!.receiveServerData(new Uint8Array([0x20, 0x02, 0x00, 0x00]));
    const snConnectRes = await snConnectPromise;
    assert(
      snConnectRes.ok && snSocket!.sentFrames.length === 2,
      'Smartnest connection resolves on CONNACK rc=0 and sends SUBSCRIBE exactly once'
    );
    await snConn.requestStateSnapshot();
    assert(
      snSocket!.sentFrames.length === 2,
      'Smartnest sync does not send a duplicate SUBSCRIBE packet'
    );
    snConn.disconnect('Test complete');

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
    let socketCreationCount = 0;
    const conn = new DeviceConnectionService(() => {
      socketCreationCount += 1;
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

    const initialO1 = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-1')!;
    assert(initialO1.isOn === true, 'Initial outlet-1 is ON in demo mode');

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

    // Protected Channel Check on Master OFF (outlet-4 is protected by default)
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
      'Protected outlet-4 (Network Switch) remained ON during Master OFF'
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
    useDeviceStore.getState().reorderOutlet('outlet-2', 'up');
    const updatedO1 = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-1')!;
    const updatedO2 = useDeviceStore
      .getState()
      .outlets.find((o) => o.id === 'outlet-2')!;
    assert(
      updatedO1.name === '4K Reference Monitor',
      'Outlet rename persists in store'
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
    const rules = useAutomationStore.getState().rules;
    assert(
      rules.every((r) => r.isPreview === true),
      'All automation rules are explicitly flagged isPreview: true'
    );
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

    pass('8. Arabic-First Localization, RTL/LTR Switching & 100% AR/EN Key Parity');
  }

  // =========================================================================
  // SUITE 9: Bilingual Voice Command Parsing & Spoken Feedback Service
  // =========================================================================
  {
    const baseOutlets = useDeviceStore.getState().outlets;
    const customOutlets = baseOutlets.map((o, idx) => {
      if (idx === 0) return { ...o, name: 'شاشة الاستوديو', isOn: false };
      if (idx === 1) return { ...o, name: 'Coffee Machine', isOn: true };
      if (idx === 2)
        return {
          ...o,
          name: 'Wi-Fi Router',
          isOn: true,
          settings: { ...o.settings, protectedFromMasterOff: true },
        };
      return { ...o, name: 'Living Room Sound System', isOn: false };
    });

    assert(
      normalizeVoiceText('شَغِّلْ أَضْوَاءُ الصَّالَةٍ ى') === 'شغل اضواء الصاله ي',
      'Arabic text normalization removes diacritics and normalizes alef/ta-marbuta/alef-maksura'
    );

    const arCustomOn = parseVoiceCommand('شغل شاشه الاستوديو', customOutlets, 'ar');
    assert(
      arCustomOn.ok &&
        arCustomOn.kind === 'outlet' &&
        arCustomOn.action === true &&
        arCustomOn.outlet.id === customOutlets[0].id &&
        arCustomOn.matchedBy === 'name',
      'Arabic command matches normalized live custom outlet name ("شاشة الاستوديو")'
    );

    const enCustomOff = parseVoiceCommand(
      'Turn off coffee machine',
      customOutlets,
      'en'
    );
    assert(
      enCustomOff.ok &&
        enCustomOff.kind === 'outlet' &&
        enCustomOff.action === false &&
        enCustomOff.outlet.id === customOutlets[1].id &&
        enCustomOff.matchedBy === 'name',
      'English command matches live custom outlet name ("Coffee Machine")'
    );

    const fuzzyMatch = parseVoiceCommand('open sound system', customOutlets, 'en');
    assert(
      fuzzyMatch.ok &&
        fuzzyMatch.kind === 'outlet' &&
        fuzzyMatch.action === true &&
        fuzzyMatch.outlet.id === customOutlets[3].id &&
        fuzzyMatch.matchedBy === 'name',
      'Partial/token fuzzy match resolves "sound system" to "Living Room Sound System"'
    );

    const indexFallback = parseVoiceCommand('اطفي المقبس الرابع', customOutlets, 'ar');
    assert(
      indexFallback.ok &&
        indexFallback.kind === 'outlet' &&
        indexFallback.action === false &&
        indexFallback.outlet.channelNumber === 4 &&
        indexFallback.matchedBy === 'index',
      'Ordinal index fallback resolves Arabic ordinal ("المقبس الرابع") to channel 4'
    );

    const masterOffCmd = parseVoiceCommand('اقفل كل الاجهزه', customOutlets, 'ar');
    assert(
      masterOffCmd.ok &&
        masterOffCmd.kind === 'master' &&
        masterOffCmd.action === false,
      'Master OFF Arabic command resolves with master priority'
    );

    const masterOnCmd = parseVoiceCommand('turn on everything', customOutlets, 'en');
    assert(
      masterOnCmd.ok &&
        masterOnCmd.kind === 'master' &&
        masterOnCmd.action === true,
      'Master ON English command resolves cleanly'
    );

    const unknownOutlet = parseVoiceCommand('شغل المكيف', customOutlets, 'ar');
    assert(
      !unknownOutlet.ok && unknownOutlet.reason === 'no_target',
      'Unrecognized outlet name returns no_target failure reason'
    );

    const arFeedbackProtected = buildVoiceResponseText(
      { type: 'master_off', protectedNames: ['Wi-Fi Router'] },
      'ar'
    );
    assert(
      arFeedbackProtected.includes('Wi-Fi Router') &&
        normalizeVoiceText(arFeedbackProtected).includes('غير المحميه') &&
        arFeedbackProtected.includes('،'),
      'Arabic master_off voice response includes protected names, natural pause comma, and diacritics'
    );

    const arFeedbackOn = buildVoiceResponseText(
      { type: 'outlet_on', outletName: 'شاشة الاستوديو' },
      'ar'
    );
    const arFeedbackDismiss = buildVoiceResponseText({ type: 'dismiss' }, 'ar');
    assert(
      arFeedbackOn === 'تَمَّ تَشغيل شاشة الاستوديو' &&
        arFeedbackDismiss === 'تَحتَ أَمرَك، يَومُكَ سَعيد!',
      'Arabic outlet_on and dismiss responses use natural phrasing with light diacritics'
    );

    // Explicit best-voice selection prefers ar-EG Enhanced/network over compact or other locales
    const bestArVoice = await resolveBestVoice('ar', [
      {
        identifier: 'ar-sa-compact',
        name: 'ar-sa-compact',
        language: 'ar-SA',
        quality: 'Default' as never,
      },
      {
        identifier: 'ar-eg-x-abb-local',
        name: 'ar-eg-local',
        language: 'ar-EG',
        quality: 'Default' as never,
      },
      {
        identifier: 'ar-eg-x-ebd-network',
        name: 'ar-eg-network',
        language: 'ar-EG',
        quality: 'Enhanced' as never,
      },
    ]);
    assert(
      bestArVoice.voiceIdentifier === 'ar-eg-x-ebd-network' &&
        bestArVoice.language === 'ar-EG',
      'resolveBestVoice ranks ar-EG Enhanced/network voice highest for Arabic'
    );

    const fallbackSaVoice = await resolveBestVoice('ar', [
      {
        identifier: 'en-us-voice',
        name: 'en-us-voice',
        language: 'en-US',
        quality: 'Enhanced' as never,
      },
      {
        identifier: 'ar-sa-x-saa-network',
        name: 'ar-sa-network',
        language: 'ar_SA',
        quality: 'Default' as never,
      },
    ]);
    assert(
      fallbackSaVoice.voiceIdentifier === 'ar-sa-x-saa-network',
      'resolveBestVoice falls back to Gulf Arabic (ar-SA) when no ar-EG voice exists'
    );

    const emptyVoiceFallback = await resolveBestVoice('ar', []);
    assert(
      emptyVoiceFallback.language === 'ar-EG' &&
        emptyVoiceFallback.voiceIdentifier === undefined,
      'resolveBestVoice falls back cleanly to ar-EG when device voice list is empty'
    );

    // Conversational Voice Dismiss intent tests (AR & EN) without hijacking OFF commands
    for (const phrase of ['خلاص', 'شكراً', 'تمام كده', 'اقفل المايك', 'اقفل', 'مع السلامه', 'بس كده']) {
      const res = parseVoiceCommand(phrase, customOutlets, 'ar');
      assert(
        res.ok && res.kind === 'dismiss',
        `Arabic dismiss phrase "${phrase}" parses as dismiss intent`
      );
    }
    for (const phrase of ['done', "that's all", 'thank you', 'thanks', 'close', 'stop listening', 'bye', 'exit']) {
      const res = parseVoiceCommand(phrase, customOutlets, 'en');
      assert(
        res.ok && res.kind === 'dismiss',
        `English dismiss phrase "${phrase}" parses as dismiss intent`
      );
    }
    const closeOutletStillOff = parseVoiceCommand('اقفل شاشة الاستوديو', customOutlets, 'ar');
    assert(
      closeOutletStillOff.ok &&
        closeOutletStillOff.kind === 'outlet' &&
        closeOutletStillOff.action === false,
      '"اقفل <outlet>" still controls the target outlet rather than dismissing'
    );

    const enFeedbackAlready = buildVoiceResponseText(
      { type: 'already_in_state', outletName: 'Coffee Machine', isOn: true },
      'en'
    );
    assert(
      enFeedbackAlready === 'Coffee Machine is already on',
      'English already_in_state voice response formats cleanly'
    );

    const liveChips = buildLiveVoiceQuickCommands(customOutlets, 'ar');
    assert(
      liveChips.some((c) => c.includes('شاشة الاستوديو')) &&
        liveChips.includes('شغل الكل'),
      'Live quick command chips use current custom outlet names'
    );

    assert(
      usePreferencesStore.getState().voiceFeedbackEnabled === true,
      'voiceFeedbackEnabled defaults to true'
    );
    usePreferencesStore.getState().setVoiceFeedbackEnabled(false);
    assert(
      usePreferencesStore.getState().voiceFeedbackEnabled === false,
      'setVoiceFeedbackEnabled updates voiceFeedbackEnabled state'
    );
    usePreferencesStore.getState().setVoiceFeedbackEnabled(true);

    // Time-aware non-repeating greetings across all 4 time bands (AR & EN)
    const morningAr = buildTimeAwareVoiceGreeting('ar', new Date(2026, 10, 20, 8, 30));
    const afternoonAr = buildTimeAwareVoiceGreeting('ar', new Date(2026, 10, 20, 14, 15));
    const eveningAr = buildTimeAwareVoiceGreeting('ar', new Date(2026, 10, 20, 19, 0));
    const nightAr = buildTimeAwareVoiceGreeting('ar', new Date(2026, 10, 20, 23, 30));
    assert(
      (normalizeVoiceText(morningAr).includes('صباح') ||
        normalizeVoiceText(morningAr).includes('يوم جديد')) &&
        afternoonAr.length > 0 &&
        normalizeVoiceText(eveningAr).includes('مساء') &&
        nightAr.length > 0,
      'Arabic time-aware greetings match morning, afternoon, evening, and late-night periods'
    );

    const morningEn = buildTimeAwareVoiceGreeting('en', new Date(2026, 10, 20, 7, 0));
    const afternoonEn = buildTimeAwareVoiceGreeting('en', new Date(2026, 10, 20, 13, 0));
    const eveningEn = buildTimeAwareVoiceGreeting('en', new Date(2026, 10, 20, 18, 30));
    const nightEn = buildTimeAwareVoiceGreeting('en', new Date(2026, 10, 20, 2, 0));
    assert(
      morningEn.toLowerCase().includes('morning') &&
        afternoonEn.length > 0 &&
        eveningEn.toLowerCase().includes('evening') &&
        nightEn.length > 0,
      'English time-aware greetings match all 4 periods including post-midnight night hours'
    );

    // Consecutive calls to buildTimeAwareVoiceGreeting do not repeat back-to-back
    const morningEn2 = buildTimeAwareVoiceGreeting('en', new Date(2026, 10, 20, 7, 5));
    assert(
      morningEn !== morningEn2,
      'Consecutive time-aware greetings never repeat the exact same phrase'
    );

    // Mic-tap prompts cycle cleanly through all 5 distinct AR and EN phrases
    const arMicPrompts = Array.from({ length: 5 }, () => buildMicTapPrompt('ar'));
    const enMicPrompts = Array.from({ length: 5 }, () => buildMicTapPrompt('en'));
    assert(
      new Set(arMicPrompts).size === 5 && new Set(enMicPrompts).size === 5,
      'buildMicTapPrompt cycles through 5 unique non-repeating phrases in AR and EN'
    );
    const nextArMicPrompt = buildMicTapPrompt('ar');
    assert(
      nextArMicPrompt !== arMicPrompts[arMicPrompts.length - 1],
      'buildMicTapPrompt avoids consecutive repetition even after cycling all phrases'
    );

    pass('9. Bilingual Voice Command Parsing & Spoken Feedback Service');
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
    const bootCfgAndroid = resolveBootHardwareConfig(
      getDefaultHardwareConnectionConfig(),
      'android'
    );
    assert(
      bootCfgAndroid.endpointUrl === 'ws://10.0.2.2:8088' &&
        bootCfgAndroid.connectTimeoutMs === INITIAL_BOOT_PROBE_TIMEOUT_MS &&
        INITIAL_BOOT_PROBE_TIMEOUT_MS >= 2500 &&
        INITIAL_BOOT_PROBE_TIMEOUT_MS <= 3000,
      'Boot hardware probe resolves Android default bridge URL with 2500-3000ms probe timeout'
    );

    const sockets: { url: string; sock: MockBrokerSocket }[] = [];
    deviceConnectionService.setWebSocketFactory((url) => {
      const sock = new MockBrokerSocket();
      sockets.push({ url, sock });
      return sock;
    });

    try {
      // Reset store to fresh app-launch state (Live Mode first, no manual Demo override)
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

      // 10a. App boots attempting Live Mode first; timeout/failure falls back to Demo Mode
      const initialState = useDeviceStore.getState();
      assert(
        initialState.isDemoMode === false &&
          initialState.transportEnvironment === 'hardware',
        'App initializes in Live Hardware Mode (isDemoMode: false) before fallback'
      );

      const bootPromise = useDeviceStore.getState().initializeConnection({
        probeTimeoutMs: 60,
        platformOS: 'android',
        reconnectBaseDelayMs: 40,
      });
      await new Promise((r) => setTimeout(r, 15));
      assert(
        sockets.length === 1 &&
          sockets[0].url === 'ws://10.0.2.2:8088' &&
          useDeviceStore.getState().isDemoMode === false &&
          useDeviceStore.getState().isProbingHardware === true,
        'Initial boot probe attempts ws://10.0.2.2:8088 in Live Mode before timeout'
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

      // 10b. Background autoReconnect probe succeeds -> seamlessly switches back to Live Mode
      await new Promise((r) => setTimeout(r, 70));
      assert(
        sockets.length >= 2,
        'Background autoReconnect probe runs while in automatic Demo Mode fallback'
      );
      const recoverySocket = sockets[sockets.length - 1].sock;
      recoverySocket.open();
      await new Promise((r) => setTimeout(r, 20));

      const afterRecovery = useDeviceStore.getState();
      assert(
        afterRecovery.isDemoMode === false &&
          afterRecovery.transportEnvironment === 'hardware' &&
          afterRecovery.autoFallbackActive === false &&
          afterRecovery.connectionLifecycle === 'connected' &&
          afterRecovery.connectivity === 'online',
        `Successful background probe automatically switches isDemoMode back to false (got demo=${afterRecovery.isDemoMode}, env=${afterRecovery.transportEnvironment}, fallback=${afterRecovery.autoFallbackActive}, lifecycle=${afterRecovery.connectionLifecycle}, conn=${afterRecovery.connectivity}, detail=${afterRecovery.connectionDetail}, sockets=${sockets.length})`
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
      useDeviceStore.getState().setAutoFallbackEnabled(true);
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

  console.log(`\nALL ${results.length} QA VERIFICATION SUITES PASSED.`);
  process.exit(0);
}

runAllTests().catch((err) => {
  console.error('\nQA SUITE FAILED:', err);
  process.exit(1);
});
