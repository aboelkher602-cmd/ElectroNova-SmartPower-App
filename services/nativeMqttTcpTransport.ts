import { DeviceEventEmitter, NativeModules, Platform } from 'react-native';

export interface NativeMqttConnectParams {
  brokerUrl: string;
  clientId: string;
  username?: string;
  password?: string;
  keepAliveSec?: number;
  connectTimeoutMs?: number;
  cleanSession?: boolean;
}

export interface NativeMqttConnectResult {
  ok: boolean;
  returnCode?: number;
  sessionId?: number;
  brokerUrl?: string;
  brokerUri?: string;
  clientId?: string;
  errorMessage?: string;
}

export interface NativeMqttOperationResult {
  ok: boolean;
  errorMessage?: string;
}

export interface NativeNetworkStateResult {
  isConnected: boolean;
  isInternetReachable: boolean;
  isWifi?: boolean;
  ssid?: string | null;
}

export type NativeMqttEventPayload =
  | {
      type: 'connected';
      sessionId?: number;
      reconnect?: boolean;
      brokerUrl?: string;
      brokerUri?: string;
      clientId?: string;
    }
  | {
      type: 'disconnected';
      sessionId?: number;
      reasonCode?: number;
      errorMessage?: string;
      reason?: string;
    }
  | {
      type: 'message';
      sessionId?: number;
      topic: string;
      payload: string;
      qos?: number;
      retained?: boolean;
    }
  | {
      type: 'network_state';
      isConnected: boolean;
      isInternetReachable: boolean;
      isWifi?: boolean;
      ssid?: string | null;
    };

export type NativeMqttTcpEvent = NativeMqttEventPayload;

export interface NativeMqttTcpModuleLike {
  connect(options: NativeMqttConnectParams): Promise<NativeMqttConnectResult>;
  subscribe(
    topics: string[],
    qos: number
  ): Promise<boolean | NativeMqttOperationResult>;
  publish(
    topic: string,
    payload: string,
    qos: number,
    retain: boolean
  ): Promise<boolean | NativeMqttOperationResult>;
  ping(): Promise<boolean | NativeMqttOperationResult>;
  isConnected?(): Promise<boolean>;
  disconnect(): Promise<boolean | NativeMqttOperationResult>;
  bindToSoftApWifi?(): Promise<boolean | NativeMqttOperationResult>;
  unbindNetwork?(): Promise<boolean | NativeMqttOperationResult>;
  unbindProcessFromSoftAp?(): Promise<boolean | NativeMqttOperationResult>;
  reconnectToHomeWifi?(
    ssid: string,
    password?: string
  ): Promise<boolean | NativeMqttOperationResult>;
  openAndroidInternetPanel?(
    ssid?: string
  ): Promise<boolean | NativeMqttOperationResult>;
  getNetworkConnectivityState?(): Promise<NativeNetworkStateResult>;
}

export type NativeMqttTcpModuleSpec = NativeMqttTcpModuleLike;

export type NativeMqttEventSubscriber = (
  listener: (event: NativeMqttEventPayload) => void
) => () => void;

const NATIVE_EVENT_NAME = 'ElectroNovaMqttEvent';

let moduleOverride: NativeMqttTcpModuleLike | null | undefined = undefined;
let subscriberOverride: NativeMqttEventSubscriber | null = null;

/**
 * Allows unit & QA suites to inject a deterministic mock Native Android TCP MQTT
 * implementation (or `null` to force WebSocket fallback) without requiring an Android JVM.
 */
export function setNativeMqttTcpModuleOverride(
  mockModule?: NativeMqttTcpModuleLike | null,
  mockSubscriber?: NativeMqttEventSubscriber | null
): void {
  moduleOverride = mockModule;
  subscriberOverride = mockSubscriber ?? null;
}

export function getNativeMqttTcpModule(): NativeMqttTcpModuleLike | null {
  if (moduleOverride !== undefined) {
    return moduleOverride;
  }
  if (Platform.OS !== 'android') {
    return null;
  }
  const candidate = (
    NativeModules as Record<string, unknown> | undefined
  )?.ElectroNovaMqttTcp as NativeMqttTcpModuleLike | undefined;
  if (
    candidate &&
    typeof candidate.connect === 'function' &&
    typeof candidate.subscribe === 'function' &&
    typeof candidate.publish === 'function' &&
    typeof candidate.disconnect === 'function'
  ) {
    return candidate;
  }
  return null;
}

/**
 * Returns true when the native Android Paho TCP MQTT module (`ElectroNovaMqttTcp`)
 * is linked and ready for direct `tcp://smartnest.cz:1883` connections.
 */
export function isNativeMqttTcpAvailable(): boolean {
  return getNativeMqttTcpModule() !== null;
}

export function subscribeToNativeMqttEvents(
  listener: (event: NativeMqttEventPayload) => void
): () => void {
  if (subscriberOverride) {
    return subscriberOverride(listener);
  }
  try {
    const sub = DeviceEventEmitter.addListener(
      NATIVE_EVENT_NAME,
      (raw: unknown) => {
        if (raw && typeof raw === 'object' && 'type' in raw) {
          listener(raw as NativeMqttEventPayload);
        }
      }
    );
    return () => {
      try {
        sub.remove();
      } catch {
        // ignore
      }
    };
  } catch {
    return () => {};
  }
}
