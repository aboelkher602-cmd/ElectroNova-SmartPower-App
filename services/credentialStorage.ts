import { Platform } from 'react-native';
import type {
  HardwareConnectionConfig,
  HardwareCredentials,
  HardwareProtocol,
  SmartnestOutletMap,
} from '../types';
import {
  getAppSmartnestClientId,
  getPrimarySmartnestDeviceId,
  hasConfiguredSmartnestOutlets,
  hydrateOrCreateSmartnestClientId,
  inspectSmartnestOutletMap,
  isElectroNovaStripSerial,
  isStaleSmartnestDeviceId,
  isValidAppMqttClientId,
  normalizeSmartnestOutletMap,
  resolveDynamicSmartnestOutletMap,
  resolveSmartnestCredentialsWithDefaults,
  resolveSmartnestOutletMapWithDefaults,
  sanitizeSmartnestOutletDeviceId,
  SMARTNEST_DEFAULT_API_KEY,
  SMARTNEST_DEFAULT_ENDPOINT,
  SMARTNEST_DEFAULT_OUTLET_IDS,
  SMARTNEST_DEFAULT_USERNAME,
  SMARTNEST_ESP32_DEFAULT_OUTLET_IDS,
  smartnestOutletMapToArray,
} from '../constants/smartnest';
import { sanitizeSecureStoreKey, secureVault } from './secureVault';
import { persistentStorage } from './storage';

export {
  getAppSmartnestClientId,
  getPrimarySmartnestDeviceId,
  hasConfiguredSmartnestOutlets,
  inspectSmartnestOutletMap,
  isStaleSmartnestDeviceId,
  isValidAppMqttClientId,
  resolveDynamicSmartnestOutletMap,
  resolveSmartnestCredentialsWithDefaults,
  resolveSmartnestOutletMapWithDefaults,
  sanitizeSmartnestOutletDeviceId,
  SMARTNEST_DEFAULT_API_KEY,
  SMARTNEST_DEFAULT_USERNAME,
  SMARTNEST_ESP32_DEFAULT_OUTLET_IDS,
  smartnestOutletMapToArray,
};

/**
 * Ensures the app's unique, per-installation MQTT `clientId` (`electronova-<installId>`)
 * is hydrated from (or generated and saved to) `persistentStorage`.
 */
export async function ensurePersistedSmartnestClientId(): Promise<string> {
  return hydrateOrCreateSmartnestClientId(persistentStorage);
}

export const DEFAULT_ANDROID_BRIDGE_URL = 'ws://10.0.2.2:8088';
export const DEFAULT_LOCAL_BRIDGE_URL = 'ws://localhost:8088';
export const INITIAL_BOOT_PROBE_TIMEOUT_MS = 2800;

export interface HiveMqCloudEnvConfig {
  url: string;
  username: string;
  password: string;
  isConfigured: boolean;
}

let hiveMqConfigOverride: Partial<HiveMqCloudEnvConfig> | null | undefined =
  undefined;

/**
 * Allows automated tests to override HiveMQ Cloud `.env` values cleanly.
 */
export function setHiveMqCloudConfigOverride(
  override: Partial<HiveMqCloudEnvConfig> | null | undefined
): void {
  hiveMqConfigOverride = override;
}

/**
 * Reads app-level EMQX Cloud (or legacy HiveMQ Cloud) MQTT over WSS credentials from `.env`
 * (`EXPO_PUBLIC_EMQX_URL`, `EXPO_PUBLIC_EMQX_USERNAME`, `EXPO_PUBLIC_EMQX_PASSWORD`,
 * with fallback to `EXPO_PUBLIC_HIVEMQ_*`).
 * These credentials are NEVER persisted or synced into `settings_snapshot`.
 */
export function getHiveMqCloudConfig(): HiveMqCloudEnvConfig {
  if (hiveMqConfigOverride === null) {
    return { url: '', username: '', password: '', isConfigured: false };
  }

  // Direct member expressions required by `babel-preset-expo` inline env transform
  const rawUrl =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_EMQX_URL ??
          process.env.EXPO_PUBLIC_HIVEMQ_URL ??
          '')
      : '';
  const rawUsername =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_EMQX_USERNAME ??
          process.env.EXPO_PUBLIC_HIVEMQ_USERNAME ??
          '')
      : '';
  const rawPassword =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_EMQX_PASSWORD ??
          process.env.EXPO_PUBLIC_HIVEMQ_PASSWORD ??
          '')
      : '';

  const url = (hiveMqConfigOverride?.url ?? rawUrl).trim();
  const username = (hiveMqConfigOverride?.username ?? rawUsername).trim();
  const password = hiveMqConfigOverride?.password ?? rawPassword;
  const isConfigured =
    hiveMqConfigOverride?.isConfigured ??
    (url.length > 0 && !/your-|example\.com|placeholder/i.test(url));

  return {
    url,
    username,
    password,
    isConfigured,
  };
}

export const DEFAULT_COMMAND_TIMEOUT_MS = 12000;

/**
 * Builds a clean `'smartnest'` connection config for a paired `deviceId` and optional
 * 4-channel Smartnest outlet map, defaulting empty endpoints to `SMARTNEST_DEFAULT_ENDPOINT`.
 */
export function buildSmartnestConnectionConfig(params: {
  deviceId: string;
  smartnestOutletDeviceIds?: Partial<SmartnestOutletMap>;
  endpointUrlOverride?: string;
  useDefaultOutletIdsWhenEmpty?: boolean;
}): HardwareConnectionConfig {
  const rawInputId = params.deviceId.trim();
  const cleanFallbackInputId = sanitizeSmartnestOutletDeviceId(rawInputId);
  const explicitMapProvided = params.smartnestOutletDeviceIds !== undefined;
  const normalizedMap = normalizeSmartnestOutletMap(
    params.smartnestOutletDeviceIds
  );
  const hasAnyOutletId = Object.values(normalizedMap).some(
    (id) => id.length > 0
  );
  const candidateOutletMap: SmartnestOutletMap =
    explicitMapProvided || hasAnyOutletId || !cleanFallbackInputId
      ? normalizedMap
      : {
          ...normalizedMap,
          '1': cleanFallbackInputId,
        };
  const resolvedOutletMap: SmartnestOutletMap =
    resolveDynamicSmartnestOutletMap({
      userInput: candidateOutletMap,
      allowInitialDefaultFallback: Boolean(params.useDefaultOutletIdsWhenEmpty),
    });

  const primaryId = getPrimarySmartnestDeviceId(resolvedOutletMap);
  const resolvedDeviceId =
    primaryId ??
    (explicitMapProvided
      ? ''
      : rawInputId || 'sp-strip-s4-01');
  const topicAnchor = resolvedDeviceId || 'sp-strip-s4-01';

  return {
    protocol: 'smartnest',
    endpointUrl: (
      params.endpointUrlOverride?.trim() || SMARTNEST_DEFAULT_ENDPOINT
    ).trim(),
    deviceId: resolvedDeviceId,
    topicPrefix: `smartpower/${topicAnchor}`,
    smartnestOutletDeviceIds: resolvedOutletMap,
    connectTimeoutMs: 15000,
    commandTimeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
    autoReconnect: true,
  };
}

/**
 * Builds a clean `'electronova_cloud'` connection config for a paired `deviceId`.
 * Broker credentials remain strictly in `.env` and are not copied into persisted config.
 */
export function buildElectronovaCloudConnectionConfig(
  deviceId: string,
  endpointUrlOverride?: string
): HardwareConnectionConfig {
  const cleanId = deviceId.trim() || 'sp-strip-s4-01';
  const hiveMq = getHiveMqCloudConfig();
  return {
    protocol: 'electronova_cloud',
    endpointUrl: (endpointUrlOverride ?? hiveMq.url).trim(),
    deviceId: cleanId,
    topicPrefix: `electronova/${cleanId}`,
    smartnestOutletDeviceIds: { ...SMARTNEST_DEFAULT_OUTLET_IDS },
    connectTimeoutMs: 15000,
    commandTimeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
    autoReconnect: true,
  };
}

/**
 * Returns the default local WebSocket bridge probe URL when no custom endpoint
 * has been saved yet (Android emulator host alias `10.0.2.2:8088` on Android,
 * `localhost:8088` on web/iOS).
 */
export function getDefaultBridgeUrl(platformOS: string = Platform.OS): string {
  return platformOS === 'android'
    ? DEFAULT_ANDROID_BRIDGE_URL
    : DEFAULT_LOCAL_BRIDGE_URL;
}

export interface ResolveBootHardwareOptions {
  /**
   * When false (the default across both production and Developer Mode builds),
   * boot hardware resolution NEVER probes the local laptop WebSocket bridge
   * (`ws://10.0.2.2:8088` / `ws://localhost:8088`) and instead connects directly
   * to `tcp://smartnest.cz:1883` ONLY when paired Smartnest credentials exist.
   */
  allowLocalBridgeProbe?: boolean;
}

export function isLocalLaptopBridgeUrl(url: string): boolean {
  return /^ws:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2)(:8088)?(\/.*)?$/i.test(
    url.trim()
  );
}

/**
 * Resolves the hardware connection config used during app startup probe.
 * Defaults `allowLocalBridgeProbe` to `false` so unpaired devices and Demo Mode
 * sessions never hammer `ws://10.0.2.2:8088`; upgrades directly to Smartnest TCP
 * (`tcp://smartnest.cz:1883`) when valid Smartnest credentials exist.
 */
export function resolveBootHardwareConfig(
  storedConfig: HardwareConnectionConfig,
  platformOS: string = Platform.OS,
  storedCredentials?: HardwareCredentials,
  options?: ResolveBootHardwareOptions
): HardwareConnectionConfig {
  const allowLocalBridgeProbe = options?.allowLocalBridgeProbe ?? false;
  const hasStoredCreds = Boolean(
    storedCredentials?.username?.trim() &&
      storedCredentials?.passwordOrToken?.trim()
  );
  const normalizedMap = normalizeSmartnestOutletMap(
    storedConfig.smartnestOutletDeviceIds
  );
  const hasOutletId = Object.values(normalizedMap).some((id) => id.length > 0);
  const resolvedOutletMap: SmartnestOutletMap = hasOutletId
    ? normalizedMap
    : storedConfig.deviceId.trim() &&
        !isElectroNovaStripSerial(storedConfig.deviceId)
      ? { ...normalizedMap, '1': storedConfig.deviceId.trim() }
      : normalizedMap;
  const hasResolvedSmartnestTarget = Object.values(resolvedOutletMap).some(
    (id) => id.length > 0
  );

  if (
    !allowLocalBridgeProbe &&
    storedConfig.protocol === 'backend-bridge-wss' &&
    (!storedConfig.endpointUrl.trim() ||
      isLocalLaptopBridgeUrl(storedConfig.endpointUrl))
  ) {
    return {
      ...storedConfig,
      protocol: 'smartnest',
      endpointUrl:
        hasStoredCreds && hasResolvedSmartnestTarget
          ? SMARTNEST_DEFAULT_ENDPOINT
          : '',
      smartnestOutletDeviceIds: resolvedOutletMap,
      connectTimeoutMs: Math.min(
        storedConfig.connectTimeoutMs,
        INITIAL_BOOT_PROBE_TIMEOUT_MS
      ),
    };
  }

  if (storedConfig.protocol === 'smartnest') {
    const rawTrimmed = storedConfig.endpointUrl.trim();
    const shouldUpgradeToDirectTcp =
      !rawTrimmed ||
      (!allowLocalBridgeProbe && isLocalLaptopBridgeUrl(rawTrimmed)) ||
      /^wss:\/\/(www\.)?smartnest\.cz\/mqtt\/?$/i.test(rawTrimmed);
    const resolvedEndpoint = (
      shouldUpgradeToDirectTcp
        ? hasStoredCreds
          ? SMARTNEST_DEFAULT_ENDPOINT
          : ''
        : rawTrimmed
    ).trim();

    if (
      resolvedEndpoint.length > 0 &&
      (hasStoredCreds || rawTrimmed.length > 0)
    ) {
      return {
        ...storedConfig,
        protocol: 'smartnest',
        endpointUrl: resolvedEndpoint,
        smartnestOutletDeviceIds: resolvedOutletMap,
        connectTimeoutMs: Math.min(
          storedConfig.connectTimeoutMs,
          INITIAL_BOOT_PROBE_TIMEOUT_MS
        ),
      };
    }

    if (!allowLocalBridgeProbe) {
      return {
        ...storedConfig,
        protocol: 'smartnest',
        endpointUrl: '',
        smartnestOutletDeviceIds: resolvedOutletMap,
        connectTimeoutMs: INITIAL_BOOT_PROBE_TIMEOUT_MS,
      };
    }
  }

  if (storedConfig.protocol === 'electronova_cloud') {
    const hiveMq = getHiveMqCloudConfig();
    const resolvedEndpoint = (
      storedConfig.endpointUrl.trim() || hiveMq.url
    ).trim();
    if (resolvedEndpoint.length > 0 && storedConfig.deviceId.trim().length > 0) {
      return {
        ...storedConfig,
        endpointUrl: resolvedEndpoint,
        topicPrefix: `electronova/${storedConfig.deviceId.trim()}`,
        connectTimeoutMs: Math.min(
          storedConfig.connectTimeoutMs,
          INITIAL_BOOT_PROBE_TIMEOUT_MS
        ),
      };
    }
  }

  const trimmedEndpoint = storedConfig.endpointUrl.trim();
  if (trimmedEndpoint.length > 0) {
    if (!allowLocalBridgeProbe && isLocalLaptopBridgeUrl(trimmedEndpoint)) {
      return {
        ...storedConfig,
        protocol: 'smartnest',
        endpointUrl: hasStoredCreds ? SMARTNEST_DEFAULT_ENDPOINT : '',
        smartnestOutletDeviceIds: resolvedOutletMap,
        connectTimeoutMs: INITIAL_BOOT_PROBE_TIMEOUT_MS,
      };
    }
    return {
      ...storedConfig,
      endpointUrl: trimmedEndpoint,
      connectTimeoutMs: Math.min(
        storedConfig.connectTimeoutMs,
        INITIAL_BOOT_PROBE_TIMEOUT_MS
      ),
    };
  }

  if (!allowLocalBridgeProbe) {
    return {
      ...storedConfig,
      protocol: 'smartnest',
      endpointUrl: hasStoredCreds ? SMARTNEST_DEFAULT_ENDPOINT : '',
      smartnestOutletDeviceIds: resolvedOutletMap,
      connectTimeoutMs: INITIAL_BOOT_PROBE_TIMEOUT_MS,
    };
  }

  return {
    ...storedConfig,
    protocol: 'backend-bridge-wss',
    endpointUrl: getDefaultBridgeUrl(platformOS),
    connectTimeoutMs: INITIAL_BOOT_PROBE_TIMEOUT_MS,
  };
}

const LEGACY_CONFIG_STORAGE_KEY = 'smartpower-hw-connection-config-v1';
const LEGACY_PLAINTEXT_CREDENTIALS_KEY = 'smartpower-hw-credentials-vault-v1';
const DEFAULT_PROFILE_SCOPE = 'sps_profile_guest';

function buildScopedConfigKey(scope: string): string {
  return `smartpower-hw-config:${scope}`;
}

function buildScopedSecretKey(scope: string): string {
  return sanitizeSecureStoreKey(`smartpower_hw_secret_${scope}`);
}

export interface ICredentialStorage {
  getConnectionConfig(): Promise<HardwareConnectionConfig>;
  saveConnectionConfig(config: HardwareConnectionConfig): Promise<void>;
  getCredentials(): Promise<HardwareCredentials>;
  saveCredentials(
    credentials: HardwareCredentials,
    options?: { rememberOnDevice?: boolean }
  ): Promise<void>;
  clearCredentials(): Promise<void>;
  hasPersistedCredentials(): Promise<boolean>;
  hasConfiguredEndpoint(): Promise<boolean>;
}

/**
 * Reads non-secret connection defaults from public Expo environment variables
 * if provided at build/runtime. Private credentials are NEVER hardcoded in source.
 */
export function getDefaultHardwareConnectionConfig(): HardwareConnectionConfig {
  const envEndpoint =
    (typeof process !== 'undefined' &&
      process.env?.EXPO_PUBLIC_IOT_WSS_ENDPOINT) ||
    '';
  const envRestUrl =
    (typeof process !== 'undefined' &&
      process.env?.EXPO_PUBLIC_IOT_REST_BASE_URL) ||
    '';
  const envDeviceId =
    (typeof process !== 'undefined' &&
      process.env?.EXPO_PUBLIC_IOT_DEVICE_ID) ||
    'sp-strip-s4-01';
  const rawEnvProtocol =
    typeof process !== 'undefined'
      ? (process.env?.EXPO_PUBLIC_IOT_PROTOCOL ?? '').trim()
      : '';
  const envProtocol: HardwareProtocol =
    rawEnvProtocol === 'backend-bridge-wss' ||
    rawEnvProtocol === 'mqtt-wss' ||
    rawEnvProtocol === 'electronova_cloud' ||
    rawEnvProtocol === 'smartnest'
      ? rawEnvProtocol
      : 'smartnest';
  const envTopicPrefix =
    (typeof process !== 'undefined' &&
      process.env?.EXPO_PUBLIC_IOT_TOPIC_PREFIX) ||
    `smartpower/${envDeviceId}`;

  return {
    protocol: envProtocol,
    endpointUrl: envEndpoint.trim(),
    restBaseUrl: envRestUrl.trim() || undefined,
    deviceId: envDeviceId.trim(),
    topicPrefix: envTopicPrefix.trim(),
    smartnestOutletDeviceIds: { ...SMARTNEST_DEFAULT_OUTLET_IDS },
    connectTimeoutMs: 15000,
    commandTimeoutMs: DEFAULT_COMMAND_TIMEOUT_MS,
    autoReconnect: true,
  };
}

/**
 * Isolated credential and connection configuration storage.
 *
 * Security invariants:
 * 1. Zero hardcoded broker passwords, tokens, or private keys in source code.
 * 2. Credentials default to volatile in-memory session storage unless the user
 *    explicitly opts into persisting them on the local device.
 * 3. Redacted summaries mask secrets before displaying in Settings UI.
 */
export class CredentialStorageService implements ICredentialStorage {
  private activeScope = DEFAULT_PROFILE_SCOPE;
  private memoryConfig: HardwareConnectionConfig | null = null;
  private memoryCredentials: HardwareCredentials = {};
  private hydratedConfig = false;
  private hydratedCredentials = false;
  private explicitlyClearedCredentials = false;
  private configListeners = new Set<() => void>();

  getActiveScope(): string {
    return this.activeScope;
  }

  wasCredentialsExplicitlyCleared(): boolean {
    return this.explicitlyClearedCredentials;
  }

  /**
   * Atomically switches the active account namespace (`sps_profile_<userId>` or
   * `sps_profile_guest`) and clears in-memory caches so credentials/configs from
   * one account can never bleed into another.
   */
  setActiveScope(profileKey: string): void {
    const nextScope = profileKey.trim() || DEFAULT_PROFILE_SCOPE;
    if (nextScope === this.activeScope) return;
    this.activeScope = nextScope;
    this.memoryConfig = null;
    this.memoryCredentials = {};
    this.hydratedConfig = false;
    this.hydratedCredentials = false;
    this.explicitlyClearedCredentials = false;
  }

  resetInMemoryCache(): void {
    this.memoryConfig = null;
    this.memoryCredentials = {};
    this.hydratedConfig = false;
    this.hydratedCredentials = false;
    this.explicitlyClearedCredentials = false;
  }

  onConfigChanged(listener: () => void): () => void {
    this.configListeners.add(listener);
    return () => {
      this.configListeners.delete(listener);
    };
  }

  private sanitizeConfig(
    config: Partial<HardwareConnectionConfig>
  ): HardwareConnectionConfig {
    const defaults = getDefaultHardwareConnectionConfig();
    const protocol = config.protocol ?? defaults.protocol;
    const normalizedOutletMap = normalizeSmartnestOutletMap(
      config.smartnestOutletDeviceIds
    );
    const dynamicPrimary = getPrimarySmartnestDeviceId(normalizedOutletMap);
    const rawCandidateId = (config.deviceId ?? defaults.deviceId).trim();

    let deviceId: string;
    if (protocol === 'smartnest') {
      if (dynamicPrimary) {
        deviceId = dynamicPrimary;
      } else if (config.smartnestOutletDeviceIds !== undefined) {
        // Explicit Smartnest slot map with all 4 slots empty: never retain a deleted Smartnest ID
        deviceId = isElectroNovaStripSerial(rawCandidateId)
          ? rawCandidateId
          : '';
      } else {
        deviceId = rawCandidateId || 'sp-strip-s4-01';
      }
    } else {
      deviceId = rawCandidateId || 'sp-strip-s4-01';
    }

    const topicAnchor = deviceId || 'sp-strip-s4-01';
    const resolvedTopicPrefix =
      protocol === 'smartnest' && dynamicPrimary
        ? `smartpower/${dynamicPrimary}`
        : (config.topicPrefix ?? defaults.topicPrefix).trim() ||
          `smartpower/${topicAnchor}`;

    return {
      protocol,
      endpointUrl: (config.endpointUrl ?? defaults.endpointUrl).trim(),
      restBaseUrl: config.restBaseUrl?.trim() || undefined,
      deviceId,
      topicPrefix: resolvedTopicPrefix,
      smartnestOutletDeviceIds: normalizedOutletMap,
      connectTimeoutMs: Math.max(
        1000,
        Math.min(30000, config.connectTimeoutMs ?? defaults.connectTimeoutMs)
      ),
      commandTimeoutMs: Math.max(
        1000,
        Math.min(30000, config.commandTimeoutMs ?? defaults.commandTimeoutMs)
      ),
      autoReconnect:
        config.autoReconnect !== undefined
          ? Boolean(config.autoReconnect)
          : defaults.autoReconnect,
      reconnectBaseDelayMs: config.reconnectBaseDelayMs,
    };
  }

  async applyScopedConnectionConfig(
    profileKey: string,
    config: Partial<HardwareConnectionConfig>
  ): Promise<void> {
    this.setActiveScope(profileKey);
    const sanitized = this.sanitizeConfig(config);
    this.memoryConfig = sanitized;
    this.hydratedConfig = true;
    await persistentStorage.setItem(
      buildScopedConfigKey(this.activeScope),
      JSON.stringify(sanitized)
    );
  }

  async getConnectionConfig(): Promise<HardwareConnectionConfig> {
    if (this.memoryConfig && this.hydratedConfig) {
      return { ...this.memoryConfig };
    }

    const defaults = getDefaultHardwareConnectionConfig();
    try {
      const scopedKey = buildScopedConfigKey(this.activeScope);
      let raw = await persistentStorage.getItem(scopedKey);
      if (!raw && this.activeScope === DEFAULT_PROFILE_SCOPE) {
        // Migrate legacy guest config once without losing existing user data
        raw = await persistentStorage.getItem(LEGACY_CONFIG_STORAGE_KEY);
        if (raw) {
          await persistentStorage.setItem(scopedKey, raw);
        }
      }
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<HardwareConnectionConfig>;
        this.memoryConfig = {
          ...this.sanitizeConfig(parsed),
          connectTimeoutMs: Math.max(
            15000,
            parsed.connectTimeoutMs ?? defaults.connectTimeoutMs
          ),
          commandTimeoutMs: Math.max(
            DEFAULT_COMMAND_TIMEOUT_MS,
            parsed.commandTimeoutMs ?? defaults.commandTimeoutMs
          ),
        };
      } else {
        this.memoryConfig = defaults;
      }
    } catch {
      this.memoryConfig = defaults;
    }

    this.hydratedConfig = true;
    return { ...this.memoryConfig };
  }

  async saveConnectionConfig(config: HardwareConnectionConfig): Promise<void> {
    const sanitized = this.sanitizeConfig(config);

    this.memoryConfig = sanitized;
    this.hydratedConfig = true;
    await persistentStorage.setItem(
      buildScopedConfigKey(this.activeScope),
      JSON.stringify(sanitized)
    );
    for (const listener of this.configListeners) {
      listener();
    }
  }

  async getCredentials(): Promise<HardwareCredentials> {
    if (this.hydratedCredentials) {
      return { ...this.memoryCredentials };
    }

    try {
      const vaultKey = buildScopedSecretKey(this.activeScope);
      let raw = await secureVault.getItem(vaultKey);
      if (!raw && this.activeScope === DEFAULT_PROFILE_SCOPE) {
        // Migrate any legacy guest credentials out of plaintext storage into SecureVault
        const legacyRaw = await persistentStorage.getItem(
          LEGACY_PLAINTEXT_CREDENTIALS_KEY
        );
        if (legacyRaw) {
          raw = legacyRaw;
          await secureVault.setItem(vaultKey, legacyRaw);
          await persistentStorage.removeItem(LEGACY_PLAINTEXT_CREDENTIALS_KEY);
        }
      }
      if (raw) {
        const parsed = JSON.parse(raw) as HardwareCredentials;
        const rawClientId = parsed.clientId?.trim();
        const activeOutletMap = this.memoryConfig?.smartnestOutletDeviceIds;
        const safeClientId =
          rawClientId && isValidAppMqttClientId(rawClientId, activeOutletMap)
            ? rawClientId
            : undefined;
        this.memoryCredentials = {
          username: parsed.username?.trim() || undefined,
          passwordOrToken: parsed.passwordOrToken?.trim() || undefined,
          clientId: safeClientId,
        };
        if (rawClientId && !safeClientId) {
          // Purge stale/device clientId from SecureStore so it never resurfaces
          void secureVault
            .setItem(vaultKey, JSON.stringify(this.memoryCredentials))
            .catch(() => {});
        }
      }
    } catch {
      this.memoryCredentials = {};
    }

    this.hydratedCredentials = true;
    return { ...this.memoryCredentials };
  }

  async saveCredentials(
    credentials: HardwareCredentials,
    options?: { rememberOnDevice?: boolean }
  ): Promise<void> {
    const activeOutletMap = this.memoryConfig?.smartnestOutletDeviceIds;
    const safeClientId =
      credentials.clientId &&
      isValidAppMqttClientId(credentials.clientId, activeOutletMap)
        ? credentials.clientId.trim()
        : undefined;
    const cleaned: HardwareCredentials = {
      username: credentials.username?.trim() || undefined,
      passwordOrToken: credentials.passwordOrToken?.trim() || undefined,
      clientId: safeClientId,
    };

    this.memoryCredentials = cleaned;
    this.hydratedCredentials = true;
    this.explicitlyClearedCredentials = false;

    const vaultKey = buildScopedSecretKey(this.activeScope);
    // Ensure legacy plaintext vault is always purged
    await persistentStorage.removeItem(LEGACY_PLAINTEXT_CREDENTIALS_KEY);

    if (options?.rememberOnDevice) {
      await secureVault.setItem(vaultKey, JSON.stringify(cleaned));
    } else {
      await secureVault.deleteItem(vaultKey);
    }
  }

  async clearCredentials(): Promise<void> {
    this.memoryCredentials = {};
    this.hydratedCredentials = true;
    this.explicitlyClearedCredentials = true;
    await secureVault.deleteItem(buildScopedSecretKey(this.activeScope));
    await persistentStorage.removeItem(LEGACY_PLAINTEXT_CREDENTIALS_KEY);
  }

  async hasPersistedCredentials(): Promise<boolean> {
    try {
      const raw = await secureVault.getItem(
        buildScopedSecretKey(this.activeScope)
      );
      if (!raw) return false;
      const parsed = JSON.parse(raw) as HardwareCredentials;
      const activeOutletMap = this.memoryConfig?.smartnestOutletDeviceIds;
      return Boolean(
        parsed.username?.trim() ||
          parsed.passwordOrToken?.trim() ||
          (parsed.clientId?.trim() &&
            isValidAppMqttClientId(parsed.clientId, activeOutletMap))
      );
    } catch {
      return false;
    }
  }

  async hasConfiguredEndpoint(): Promise<boolean> {
    const cfg = await this.getConnectionConfig();
    if (cfg.protocol === 'smartnest') {
      if (cfg.endpointUrl.trim().length > 0) {
        return true;
      }
      const creds = await this.getCredentials();
      return Boolean(
        creds.username?.trim() && creds.passwordOrToken?.trim()
      );
    }
    if (cfg.protocol === 'electronova_cloud') {
      const hiveMq = getHiveMqCloudConfig();
      return (
        cfg.deviceId.trim().length > 0 &&
        (cfg.endpointUrl.trim().length > 0 || hiveMq.url.length > 0)
      );
    }
    return cfg.endpointUrl.length > 0;
  }
}

export const credentialStorage = new CredentialStorageService();
