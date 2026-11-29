import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StateStorage } from 'zustand/middleware';

/**
 * High-performance persistent storage adapter backed by @react-native-async-storage/async-storage.
 * Updates an in-memory write-through cache synchronously so UI actions (switches, theme/accent taps)
 * resolve in <0.1ms on the JS thread while debouncing native SQLite writes in the background.
 */
const memoryCache = new Map<string, string>();
const pendingWriteTimers = new Map<string, ReturnType<typeof setTimeout>>();

function commitToAsyncStorage(name: string, value: string): void {
  try {
    void Promise.resolve(AsyncStorage.setItem(name, value)).catch(() => {});
  } catch {
    // Ignore if native storage is unavailable (e.g., Node test runner)
  }
}

/**
 * Immediately flushes any pending debounced write (for example after an authoritative
 * ESP32 hardware state sync) so reopening the app shows the exact last real hardware state.
 */
export async function flushPersistentStorage(name?: string): Promise<void> {
  const keys = name ? [name] : Array.from(pendingWriteTimers.keys());
  for (const key of keys) {
    const timer = pendingWriteTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      pendingWriteTimers.delete(key);
    }
    const cached = memoryCache.get(key);
    if (cached !== undefined) {
      commitToAsyncStorage(key, cached);
    }
  }
}

export const persistentStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (memoryCache.has(name)) {
      return memoryCache.get(name) ?? null;
    }
    try {
      const value = await AsyncStorage.getItem(name);
      if (value !== null) {
        memoryCache.set(name, value);
      }
      return value;
    } catch {
      return memoryCache.get(name) ?? null;
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    memoryCache.set(name, value);
    const existingTimer = pendingWriteTimers.get(name);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    const timer = setTimeout(() => {
      pendingWriteTimers.delete(name);
      commitToAsyncStorage(name, value);
    }, 80);
    const maybeNodeTimer = timer as unknown as { unref?: () => void };
    if (typeof maybeNodeTimer.unref === 'function') {
      maybeNodeTimer.unref();
    }
    pendingWriteTimers.set(name, timer);
  },
  removeItem: async (name: string): Promise<void> => {
    memoryCache.delete(name);
    const existingTimer = pendingWriteTimers.get(name);
    if (existingTimer) {
      clearTimeout(existingTimer);
      pendingWriteTimers.delete(name);
    }
    try {
      await AsyncStorage.removeItem(name);
    } catch {
      // Ignore if native storage is unavailable
    }
  },
};
