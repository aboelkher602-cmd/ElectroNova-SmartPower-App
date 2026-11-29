import { Linking, NativeModules, Platform } from 'react-native';
import { copyTextToClipboard } from '../utils/errorPresenter';
import { credentialStorage } from './credentialStorage';
import { deviceConnectionService } from './deviceConnectionService';
import { deviceRepository } from './deviceRepository';
import {
  getNativeMqttTcpModule,
  subscribeToNativeMqttEvents,
  type NativeNetworkStateResult,
} from './nativeMqttTcpTransport';

/**
 * Android 10+ inline Wi-Fi connectivity panel intent action
 * (`Settings.Panel.ACTION_INTERNET_CONNECTIVITY`).
 */
export const ANDROID_INTERNET_PANEL_ACTION =
  'android.settings.panel.action.INTERNET_CONNECTIVITY';

/**
 * Default timeout (15 seconds) for automatic home Wi-Fi reconnection after SoftAP `/provision`.
 */
export const HOME_WIFI_RECONNECT_TIMEOUT_MS = 15_000;

export const HOME_WIFI_RECONNECT_POLL_INTERVAL_MS = 750;

export const AUTO_RECONNECT_PROGRESS_MESSAGE_AR =
  'جارٍ إعادة الاتصال بشبكة المنزل تلقائياً...';

export interface PhoneNetworkState {
  isConnected: boolean;
  isInternetReachable: boolean;
  type?: string;
  ssid?: string | null;
}

export interface AutoReconnectHomeWifiParams {
  ssid: string;
  password?: string;
  deviceId?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  isSimulated?: boolean;
  onProgress?: (status: {
    stage:
      | 'unbinding_softap'
      | 'connecting_wifi'
      | 'polling_internet'
      | 'connecting_mqtt'
      | 'verifying_esp'
      | 'completed'
      | 'fallback_panel_required';
    elapsedMs: number;
    messageAr: string;
  }) => void;
}

export interface AutoReconnectHomeWifiOutcome {
  ok: boolean;
  internetRestored: boolean;
  mqttConnected: boolean;
  espVerifiedOnline: boolean;
  requiresManualPanelFallback: boolean;
  ssidCopied: boolean;
  ssid: string;
  elapsedMs: number;
  errorMessage?: string;
}

export interface WifiReconnectTestAdapter {
  unbindSoftAp?: () => Promise<boolean>;
  connectToSsid?: (ssid: string, password?: string) => Promise<boolean>;
  checkNetworkState?: () => Promise<PhoneNetworkState>;
  openInternetPanel?: (ssid?: string) => Promise<boolean>;
  reconnectMqttAndVerifyEsp?: (deviceId?: string) => Promise<{
    mqttConnected: boolean;
    espOnline: boolean;
  }>;
}

let testAdapterOverride: WifiReconnectTestAdapter | null = null;
let netInfoSubscribers = new Set<(state: PhoneNetworkState) => void>();

export function setWifiReconnectTestAdapter(
  adapter: WifiReconnectTestAdapter | null
): void {
  testAdapterOverride = adapter;
}

/**
 * Emits a synthetic or live phone network state transition (e.g., from `@react-native-community/netinfo`
 * or native `ConnectivityManager.NetworkCallback`) and immediately synchronizes `deviceConnectionService`.
 */
export function notifyPhoneNetworkStateChange(state: PhoneNetworkState): void {
  const isOnline = Boolean(
    state.isConnected && state.isInternetReachable !== false
  );
  deviceConnectionService.setNetworkReachability(
    isOnline,
    isOnline ? 'netinfo_internet_reachable' : 'netinfo_internet_lost'
  );
  for (const listener of netInfoSubscribers) {
    listener(state);
  }
}

export function subscribeToPhoneNetworkMonitor(
  listener?: (state: PhoneNetworkState) => void
): () => void {
  if (listener) {
    netInfoSubscribers.add(listener);
  }

  const unsubNative = subscribeToNativeMqttEvents((evt) => {
    if (evt.type === 'network_state') {
      notifyPhoneNetworkStateChange({
        isConnected: evt.isConnected,
        isInternetReachable: evt.isInternetReachable,
        type: evt.isWifi ? 'wifi' : 'unknown',
        ssid: evt.ssid ?? null,
      });
    }
  });

  // Wire optional @react-native-community/netinfo native module if present
  try {
    const rncNetInfo = (
      NativeModules as Record<string, unknown> | undefined
    )?.RNCNetInfo as
      | {
          getCurrentState?: () => Promise<{
            isConnected?: boolean;
            isInternetReachable?: boolean;
            type?: string;
            details?: { ssid?: string };
          }>;
        }
      | undefined;
    if (rncNetInfo && typeof rncNetInfo.getCurrentState === 'function') {
      void rncNetInfo
        .getCurrentState()
        .then((st) => {
          if (st) {
            notifyPhoneNetworkStateChange({
              isConnected: Boolean(st.isConnected),
              isInternetReachable: st.isInternetReachable !== false,
              type: st.type,
              ssid: st.details?.ssid ?? null,
            });
          }
        })
        .catch(() => {});
    }
  } catch {
    // ignore
  }

  return () => {
    if (listener) {
      netInfoSubscribers.delete(listener);
    }
    unsubNative();
  };
}

/**
 * Step 1 after `/provision` 200 OK:
 * Immediately releases/unbinds any SoftAP network binding (`ConnectivityManager.bindProcessToNetwork(null)`)
 * and disconnects from the `ElectroNova-*` SoftAP hotspot.
 */
export async function unbindSoftApNetwork(): Promise<boolean> {
  if (testAdapterOverride?.unbindSoftAp) {
    return testAdapterOverride.unbindSoftAp();
  }

  try {
    const nativeMod = getNativeMqttTcpModule();
    if (
      nativeMod &&
      typeof nativeMod.unbindProcessFromSoftAp === 'function'
    ) {
      await nativeMod.unbindProcessFromSoftAp();
    }
  } catch {
    // ignore
  }

  try {
    const wifiReborn = (
      NativeModules as Record<string, unknown> | undefined
    )?.WifiManager as
      | {
          forceWifiUsageWithOptions?: (
            useWifi: boolean,
            options?: Record<string, unknown>
          ) => Promise<void>;
          disconnect?: () => Promise<void>;
        }
      | undefined;
    if (wifiReborn?.forceWifiUsageWithOptions) {
      await wifiReborn.forceWifiUsageWithOptions(false, { noInternet: false });
    }
  } catch {
    // ignore
  }

  return true;
}

/**
 * Step 2 after `/provision` 200 OK:
 * Programmatically triggers reconnection back to the submitted home Wi-Fi SSID & password
 * using Android `WifiNetworkSuggestion` (Android 10+) and `connectToProtectedSSID` (`react-native-wifi-reborn`)
 * where supported.
 */
export async function connectToHomeWifiProgrammatically(
  ssid: string,
  password = ''
): Promise<boolean> {
  const cleanSsid = (ssid ?? '').trim();
  if (!cleanSsid) return false;

  if (testAdapterOverride?.connectToSsid) {
    return testAdapterOverride.connectToSsid(cleanSsid, password);
  }

  let triggered = false;

  // 1. Native Android WifiNetworkSuggestion / WifiManager bridge
  try {
    const nativeMod = getNativeMqttTcpModule();
    if (nativeMod && typeof nativeMod.reconnectToHomeWifi === 'function') {
      const res = await nativeMod.reconnectToHomeWifi(cleanSsid, password);
      if (res) triggered = true;
    }
  } catch {
    // ignore and try WifiManager fallback
  }

  // 2. react-native-wifi-reborn (`NativeModules.WifiManager.connectToProtectedSSID`) if linked
  try {
    const wifiReborn = (
      NativeModules as Record<string, unknown> | undefined
    )?.WifiManager as
      | {
          connectToProtectedSSID?: (
            ssid: string,
            password: string,
            isWep: boolean,
            isHidden: boolean
          ) => Promise<void>;
        }
      | undefined;
    if (
      wifiReborn &&
      typeof wifiReborn.connectToProtectedSSID === 'function'
    ) {
      await wifiReborn.connectToProtectedSSID(
        cleanSsid,
        password ?? '',
        false,
        false
      );
      triggered = true;
    }
  } catch {
    // OS policy or user prompt may defer to saved network fallback
  }

  return triggered;
}

/**
 * Checks whether the phone has left the `ElectroNova-*` SoftAP and regained internet reachability.
 */
export async function checkPhoneInternetReachability(): Promise<PhoneNetworkState> {
  if (testAdapterOverride?.checkNetworkState) {
    return testAdapterOverride.checkNetworkState();
  }

  try {
    const nativeMod = getNativeMqttTcpModule();
    if (
      nativeMod &&
      typeof nativeMod.getNetworkConnectivityState === 'function'
    ) {
      const state: NativeNetworkStateResult =
        await nativeMod.getNetworkConnectivityState();
      const onSoftAp =
        typeof state.ssid === 'string' &&
        /^"?ElectroNova-/i.test(state.ssid.trim());
      if (onSoftAp) {
        return {
          isConnected: false,
          isInternetReachable: false,
          type: 'wifi',
          ssid: state.ssid,
        };
      }
      return {
        isConnected: Boolean(state.isConnected),
        isInternetReachable: Boolean(state.isInternetReachable),
        type: state.isWifi ? 'wifi' : 'cellular',
        ssid: state.ssid ?? null,
      };
    }
  } catch {
    // Fall through
  }

  try {
    const rncNetInfo = (
      NativeModules as Record<string, unknown> | undefined
    )?.RNCNetInfo as
      | {
          getCurrentState?: () => Promise<{
            isConnected?: boolean;
            isInternetReachable?: boolean;
            type?: string;
            details?: { ssid?: string };
          }>;
        }
      | undefined;
    if (rncNetInfo && typeof rncNetInfo.getCurrentState === 'function') {
      const st = await rncNetInfo.getCurrentState();
      const ssid = st?.details?.ssid ?? null;
      const onSoftAp =
        typeof ssid === 'string' && /^"?ElectroNova-/i.test(ssid.trim());
      if (onSoftAp) {
        return {
          isConnected: false,
          isInternetReachable: false,
          type: 'wifi',
          ssid,
        };
      }
      return {
        isConnected: Boolean(st?.isConnected),
        isInternetReachable: st?.isInternetReachable !== false,
        type: st?.type,
        ssid,
      };
    }
  } catch {
    // Fall through
  }

  const reachable = deviceConnectionService.isNetworkReachable();
  return {
    isConnected: reachable,
    isInternetReachable: reachable,
    type: 'unknown',
    ssid: null,
  };
}

/**
 * Step 4 Fallback:
 * Copies the target home Wi-Fi SSID to the clipboard and opens Android's inline
 * Wi-Fi panel (`Settings.Panel.ACTION_INTERNET_CONNECTIVITY`).
 */
export async function openAndroidInternetConnectivityPanel(
  ssid?: string
): Promise<{ opened: boolean; ssidCopied: boolean }> {
  const cleanSsid = (ssid ?? '').trim();
  const ssidCopied = cleanSsid ? await copyTextToClipboard(cleanSsid) : false;

  if (testAdapterOverride?.openInternetPanel) {
    const opened = await testAdapterOverride.openInternetPanel(cleanSsid);
    return { opened, ssidCopied };
  }

  try {
    const nativeMod = getNativeMqttTcpModule();
    if (
      nativeMod &&
      typeof nativeMod.openAndroidInternetPanel === 'function'
    ) {
      await nativeMod.openAndroidInternetPanel(cleanSsid);
      return { opened: true, ssidCopied };
    }
  } catch {
    // Fall through to Linking.sendIntent
  }

  if (Platform.OS === 'android') {
    try {
      const linkingWithIntent = Linking as unknown as {
        sendIntent?: (action: string) => Promise<void>;
      };
      if (typeof linkingWithIntent.sendIntent === 'function') {
        await linkingWithIntent.sendIntent(ANDROID_INTERNET_PANEL_ACTION);
        return { opened: true, ssidCopied };
      }
    } catch {
      // Fall through
    }
  }

  try {
    await Linking.openSettings();
    return { opened: true, ssidCopied };
  } catch {
    return { opened: false, ssidCopied };
  }
}

/**
 * Complete Requirement 5 orchestrator after `/provision` returns HTTP 200 OK:
 * 1. Immediately releases/unbinds any SoftAP network binding (`ConnectivityManager.bindProcessToNetwork(null)`).
 * 2. Programmatically triggers reconnection to the submitted home Wi-Fi SSID & password.
 * 3. Polls NetInfo + internet reachability (up to 15 seconds) while reporting `"جارٍ إعادة الاتصال بشبكة المنزل تلقائياً..."`.
 * 4. If timeout expires without internet, returns `requiresManualPanelFallback: true` with SSID copied.
 * 5. Once internet is restored, automatically initializes/reconnects MQTT to Smartnest and confirms ESP32 online status.
 */
export async function autoReconnectToHomeWifiAfterProvision(
  params: AutoReconnectHomeWifiParams
): Promise<AutoReconnectHomeWifiOutcome> {
  const startMs = Date.now();
  const cleanSsid = (params.ssid ?? '').trim();
  const timeoutMs = params.timeoutMs ?? HOME_WIFI_RECONNECT_TIMEOUT_MS;
  const pollIntervalMs =
    params.pollIntervalMs ?? HOME_WIFI_RECONNECT_POLL_INTERVAL_MS;

  params.onProgress?.({
    stage: 'unbinding_softap',
    elapsedMs: 0,
    messageAr: AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
  });

  // 1. Immediately unbind SoftAP network
  await unbindSoftApNetwork();

  // 2. Programmatically trigger reconnection to home Wi-Fi SSID & password
  params.onProgress?.({
    stage: 'connecting_wifi',
    elapsedMs: Date.now() - startMs,
    messageAr: AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
  });
  await connectToHomeWifiProgrammatically(cleanSsid, params.password ?? '');

  if (params.isSimulated) {
    await new Promise((r) => setTimeout(r, 80));
    notifyPhoneNetworkStateChange({
      isConnected: true,
      isInternetReachable: true,
      type: 'wifi',
      ssid: cleanSsid,
    });
    params.onProgress?.({
      stage: 'completed',
      elapsedMs: Date.now() - startMs,
      messageAr: AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
    });
    return {
      ok: true,
      internetRestored: true,
      mqttConnected: true,
      espVerifiedOnline: true,
      requiresManualPanelFallback: false,
      ssidCopied: false,
      ssid: cleanSsid,
      elapsedMs: Date.now() - startMs,
    };
  }

  // 3. Poll NetInfo + internet reachability up to timeoutMs (15 seconds)
  let internetRestored = false;
  while (Date.now() - startMs < timeoutMs) {
    params.onProgress?.({
      stage: 'polling_internet',
      elapsedMs: Date.now() - startMs,
      messageAr: AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
    });

    const netState = await checkPhoneInternetReachability();
    if (netState.isConnected && netState.isInternetReachable) {
      internetRestored = true;
      notifyPhoneNetworkStateChange(netState);
      break;
    }

    await new Promise((r) => setTimeout(r, pollIntervalMs));
  }

  // 4. Graceful Android OS Fallback if internet was not restored within timeoutMs
  if (!internetRestored) {
    const ssidCopied = cleanSsid ? await copyTextToClipboard(cleanSsid) : false;
    params.onProgress?.({
      stage: 'fallback_panel_required',
      elapsedMs: Date.now() - startMs,
      messageAr:
        'تعذر التبديل التلقائي لشبكة المنزل بسبب سياسة النظام — اضغط لفتح لوحة الواي فاي السريعة.',
    });
    return {
      ok: false,
      internetRestored: false,
      mqttConnected: false,
      espVerifiedOnline: false,
      requiresManualPanelFallback: true,
      ssidCopied,
      ssid: cleanSsid,
      elapsedMs: Date.now() - startMs,
      errorMessage:
        'لم يستعد الهاتف الاتصال بالإنترنت تلقائياً خلال 15 ثانية. اضغط لفتح لوحة الواي فاي.',
    };
  }

  // 5. Once internet is restored, automatically initialize/reconnect MQTT to Smartnest and confirm ESP32 is online
  params.onProgress?.({
    stage: 'connecting_mqtt',
    elapsedMs: Date.now() - startMs,
    messageAr: 'تمت استعادة الإنترنت — جارٍ الاتصال بسحابة Smartnest والتحقق من المشترك...',
  });

  if (testAdapterOverride?.reconnectMqttAndVerifyEsp) {
    const mqttRes = await testAdapterOverride.reconnectMqttAndVerifyEsp(
      params.deviceId
    );
    params.onProgress?.({
      stage: 'completed',
      elapsedMs: Date.now() - startMs,
      messageAr: AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
    });
    return {
      ok: mqttRes.mqttConnected,
      internetRestored: true,
      mqttConnected: mqttRes.mqttConnected,
      espVerifiedOnline: mqttRes.espOnline,
      requiresManualPanelFallback: false,
      ssidCopied: false,
      ssid: cleanSsid,
      elapsedMs: Date.now() - startMs,
    };
  }

  let mqttConnected = false;
  let espVerifiedOnline = false;
  try {
    const hasEndpoint = await credentialStorage.hasConfiguredEndpoint();
    if (hasEndpoint) {
      const connRes = await deviceRepository.connectWithStoredConfig();
      mqttConnected = connRes.ok && deviceRepository.isMqttConnected();
      if (mqttConnected) {
        params.onProgress?.({
          stage: 'verifying_esp',
          elapsedMs: Date.now() - startMs,
          messageAr: 'جارٍ التحقق من اتصال المشترك عبر Smartnest...',
        });
        await deviceRepository.publishStatusCheck();
        // Wait up to 3.5s for ESP32 heartbeat after rebooting into STA mode
        const verifyStart = Date.now();
        while (Date.now() - verifyStart < 3500) {
          if (deviceRepository.isEspOnline()) {
            espVerifiedOnline = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }
  } catch {
    // Non-fatal if Smartnest account is not linked yet (user can link in Step 4)
  }

  params.onProgress?.({
    stage: 'completed',
    elapsedMs: Date.now() - startMs,
    messageAr: AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
  });

  return {
    ok: true,
    internetRestored: true,
    mqttConnected,
    espVerifiedOnline,
    requiresManualPanelFallback: false,
    ssidCopied: false,
    ssid: cleanSsid,
    elapsedMs: Date.now() - startMs,
  };
}
