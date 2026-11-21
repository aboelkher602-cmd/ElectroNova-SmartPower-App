import type * as SecureStoreTypes from 'expo-secure-store';
import { Platform } from 'react-native';

type SecureStoreModule = typeof SecureStoreTypes;

let cachedSecureStore: SecureStoreModule | null | undefined;

function getNativeSecureStore(): SecureStoreModule | null {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
    return null;
  }
  if (cachedSecureStore !== undefined) {
    return cachedSecureStore;
  }
  try {
    // Lazy-loaded so clients without a rebuilt native binary degrade to RAM safely
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-secure-store') as SecureStoreModule;
    if (
      mod &&
      typeof mod.getItemAsync === 'function' &&
      typeof mod.setItemAsync === 'function' &&
      typeof mod.deleteItemAsync === 'function'
    ) {
      cachedSecureStore = mod;
      return mod;
    }
  } catch {
    // Native module not linked in current binary
  }
  cachedSecureStore = null;
  return null;
}

export interface SecureVaultAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

/**
 * Normalizes arbitrary profile/user identifiers into keys valid for
 * Expo SecureStore (`[A-Za-z0-9._-]+`).
 */
export function sanitizeSecureStoreKey(rawKey: string): string {
  const cleaned = rawKey.replace(/[^A-Za-z0-9._-]/g, '_');
  return cleaned.length > 0 ? cleaned.slice(0, 120) : 'default_key';
}

const volatileMemoryVault = new Map<string, string>();
let customTestAdapter: SecureVaultAdapter | null = null;

/**
 * Registers a test-only SecureStore adapter in Node/unit tests.
 */
export function setSecureVaultTestAdapter(
  adapter: SecureVaultAdapter | null
): void {
  customTestAdapter = adapter;
  volatileMemoryVault.clear();
}

/**
 * Secure secret vault backed by hardware-encrypted Keystore/Keychain on Android & iOS
 * via `expo-secure-store`, and strict volatile in-memory storage on Web/test runtimes.
 *
 * Security invariant: Sensitive tokens, OAuth credentials, and broker secrets are NEVER
 * written to plaintext AsyncStorage or Web localStorage.
 */
export const secureVault: SecureVaultAdapter = {
  async getItem(key: string): Promise<string | null> {
    const safeKey = sanitizeSecureStoreKey(key);
    if (customTestAdapter) {
      return customTestAdapter.getItem(safeKey);
    }
    const nativeStore = getNativeSecureStore();
    if (nativeStore) {
      try {
        return await nativeStore.getItemAsync(safeKey);
      } catch {
        return volatileMemoryVault.get(safeKey) ?? null;
      }
    }
    return volatileMemoryVault.get(safeKey) ?? null;
  },

  async setItem(key: string, value: string): Promise<void> {
    const safeKey = sanitizeSecureStoreKey(key);
    if (customTestAdapter) {
      await customTestAdapter.setItem(safeKey, value);
      return;
    }
    const nativeStore = getNativeSecureStore();
    if (nativeStore) {
      try {
        await nativeStore.setItemAsync(safeKey, value, {
          keychainAccessible: nativeStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
        });
        return;
      } catch {
        // Fallback strictly to volatile RAM, never plaintext disk storage
        volatileMemoryVault.set(safeKey, value);
        return;
      }
    }
    volatileMemoryVault.set(safeKey, value);
  },

  async deleteItem(key: string): Promise<void> {
    const safeKey = sanitizeSecureStoreKey(key);
    volatileMemoryVault.delete(safeKey);
    if (customTestAdapter) {
      await customTestAdapter.deleteItem(safeKey);
      return;
    }
    const nativeStore = getNativeSecureStore();
    if (nativeStore) {
      try {
        await nativeStore.deleteItemAsync(safeKey);
      } catch {
        // ignore missing key errors
      }
    }
  },
};
