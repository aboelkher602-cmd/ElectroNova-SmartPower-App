import { Platform } from 'react-native';
import type { HardwareConnectionConfig, HardwareCredentials } from '../types';
import { sanitizeSecureStoreKey, secureVault } from './secureVault';
import {
  normalizeSmartnestOutletMap,
  SMARTNEST_DEFAULT_OUTLET_IDS,
} from './smartnestService';
import { persistentStorage } from './storage';

export const DEFAULT_ANDROID_BRIDGE_URL = 'ws://10.0.2.2:8088';
export const DEFAULT_LOCAL_BRIDGE_URL = 'ws://localhost:8088';
export const INITIAL_BOOT_PROBE_TIMEOUT_MS = 2800;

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

/**
 * Resolves the hardware connection config used during app startup probe.
 * Uses the saved/env URL if configured; otherwise falls back to the platform
 * local bridge URL with a short initial probe timeout (2800ms) without
 * mutating persisted configuration.
 */
export function resolveBootHardwareConfig(
  storedConfig: HardwareConnectionConfig,
  platformOS: string = Platform.OS
): HardwareConnectionConfig {
  const trimmedEndpoint = storedConfig.endpointUrl.trim();
  if (trimmedEndpoint.length > 0) {
    return {
      ...storedConfig,
      endpointUrl: trimmedEndpoint,
      connectTimeoutMs: Math.min(
        storedConfig.connectTimeoutMs,
        INITIAL_BOOT_PROBE_TIMEOUT_MS
      ),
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
  const envProtocol =
    typeof process !== 'undefined' &&
    process.env?.EXPO_PUBLIC_IOT_PROTOCOL === 'backend-bridge-wss'
      ? 'backend-bridge-wss'
      : 'mqtt-wss';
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
    commandTimeoutMs: 5000,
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
  private configListeners = new Set<() => void>();

  getActiveScope(): string {
    return this.activeScope;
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
  }

  resetInMemoryCache(): void {
    this.memoryConfig = null;
    this.memoryCredentials = {};
    this.hydratedConfig = false;
    this.hydratedCredentials = false;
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
    const deviceId = (config.deviceId ?? defaults.deviceId).trim() || 'sp-strip-s4-01';
    return {
      protocol: config.protocol ?? defaults.protocol,
      endpointUrl: (config.endpointUrl ?? defaults.endpointUrl).trim(),
      restBaseUrl: config.restBaseUrl?.trim() || undefined,
      deviceId,
      topicPrefix:
        (config.topicPrefix ?? defaults.topicPrefix).trim() ||
        `smartpower/${deviceId}`,
      smartnestOutletDeviceIds: normalizeSmartnestOutletMap(
        config.smartnestOutletDeviceIds
      ),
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
        this.memoryCredentials = {
          username: parsed.username?.trim() || undefined,
          passwordOrToken: parsed.passwordOrToken || undefined,
          clientId: parsed.clientId?.trim() || undefined,
        };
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
    const cleaned: HardwareCredentials = {
      username: credentials.username?.trim() || undefined,
      passwordOrToken: credentials.passwordOrToken || undefined,
      clientId: credentials.clientId?.trim() || undefined,
    };

    this.memoryCredentials = cleaned;
    this.hydratedCredentials = true;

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
    await secureVault.deleteItem(buildScopedSecretKey(this.activeScope));
    await persistentStorage.removeItem(LEGACY_PLAINTEXT_CREDENTIALS_KEY);
  }

  async hasConfiguredEndpoint(): Promise<boolean> {
    const cfg = await this.getConnectionConfig();
    return cfg.endpointUrl.length > 0;
  }
}

export const credentialStorage = new CredentialStorageService();
