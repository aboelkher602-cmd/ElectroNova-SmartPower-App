import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AccountProfile } from '../types';
import { persistentStorage } from './storage';

export interface SupabaseUserProfileRow {
  google_user_id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  settings_snapshot: AccountProfile;
  updated_at: string;
}

export interface SupabaseDeviceRow {
  id: string;
  device_id: string;
  owner_user_id: string;
  name: string | null;
  firmware_version: string | null;
  claimed_at: string;
}

export interface SupabaseQueryResult<T> {
  data: T | null;
  error: { message: string; code?: string; hint?: string } | null;
}

export interface SupabaseAuthSessionUser {
  id?: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}

export interface SupabaseAuthSession {
  access_token?: string;
  refresh_token?: string;
  user?: SupabaseAuthSessionUser | null;
}

export interface SupabaseAuthResponse {
  data?: {
    session?: SupabaseAuthSession | null;
    user?: SupabaseAuthSessionUser | null;
  } | null;
  error?: { message: string; code?: string; status?: number } | null;
}

export interface SupabaseAuthClientLike {
  getSession?: () => Promise<{
    data?: { session?: SupabaseAuthSession | null } | null;
    error?: { message: string; code?: string } | null;
  }>;
  signInWithIdToken?: (credentials: {
    provider: 'google';
    token: string;
    access_token?: string;
    nonce?: string;
  }) => Promise<SupabaseAuthResponse>;
  signOut?: () => Promise<{
    error?: { message: string; code?: string } | null;
  }>;
}

export interface SupabaseLikeClient {
  from(table: 'user_profiles'): {
    select(columns: string): {
      eq(
        column: string,
        value: string
      ): {
        maybeSingle(): Promise<SupabaseQueryResult<SupabaseUserProfileRow>>;
      };
    };
    upsert(
      values: SupabaseUserProfileRow,
      options?: { onConflict?: string }
    ): {
      select?(columns?: string): {
        single?(): Promise<SupabaseQueryResult<SupabaseUserProfileRow>>;
      };
    } & PromiseLike<SupabaseQueryResult<unknown>>;
  };
  auth?: SupabaseAuthClientLike;
}

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';
let testClientOverride: SupabaseLikeClient | null | undefined = undefined;

function isValidSupabaseUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /your-|example\.com|placeholder/i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return true;
    return (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '10.0.2.2')
    );
  } catch {
    return false;
  }
}

export function getSupabaseConfig(): {
  url: string;
  anonKey: string;
  isConfigured: boolean;
} {
  // Direct member expressions required by `babel-preset-expo` inline env transform
  const rawUrl =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '')
      : '';
  const rawAnonKey =
    typeof process !== 'undefined'
      ? (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '')
      : '';

  const url = rawUrl.trim().replace(/\/+$/, '');
  const anonKey = rawAnonKey.trim();
  const isConfigured =
    isValidSupabaseUrl(url) &&
    anonKey.length > 0 &&
    !/your-|replace-with|placeholder/i.test(anonKey);

  return { url, anonKey, isConfigured };
}

/**
 * Registers or clears a test double Supabase client in automated QA verification.
 * Pass `undefined` to restore normal env-based resolution, or `null` to simulate
 * an unconfigured Supabase client.
 */
export function setSupabaseClientOverride(
  client: SupabaseLikeClient | null | undefined
): void {
  testClientOverride = client;
}

const supabaseAuthStorage = {
  getItem: async (key: string): Promise<string | null> =>
    await persistentStorage.getItem(key),
  setItem: async (key: string, value: string): Promise<void> => {
    await persistentStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    await persistentStorage.removeItem(key);
  },
};

/**
 * Returns a lazily initialized Supabase client when `EXPO_PUBLIC_SUPABASE_URL`
 * and `EXPO_PUBLIC_SUPABASE_ANON_KEY` are configured, or `null` otherwise so
 * offline and local-only guest/account caching continue working seamlessly.
 */
export function getSupabaseClient(): SupabaseLikeClient | null {
  if (testClientOverride !== undefined) {
    return testClientOverride;
  }

  const { url, anonKey, isConfigured } = getSupabaseConfig();
  if (!isConfigured) {
    return null;
  }

  const configKey = `${url}::${anonKey}`;
  if (cachedClient && cachedConfigKey === configKey) {
    return cachedClient as unknown as SupabaseLikeClient;
  }

  try {
    cachedClient = createClient(url, anonKey, {
      auth: {
        storage: supabaseAuthStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
      global: {
        fetch: (input: URL | RequestInfo, init?: RequestInit) =>
          globalThis.fetch(input instanceof URL ? input.toString() : input, init),
      },
    });
    cachedConfigKey = configKey;
    return cachedClient as unknown as SupabaseLikeClient;
  } catch {
    cachedClient = null;
    cachedConfigKey = '';
    return null;
  }
}

/**
 * Resolves the authenticated Supabase Auth user ID (`auth.uid()`, i.e. `session.user.id`)
 * when a Supabase Auth session is active, falling back gracefully to `fallbackUserId`
 * for unit tests, mock clients, or offline/local-only mode.
 */
export async function resolveSupabaseAuthUserId(
  client: { auth?: SupabaseAuthClientLike } | null | undefined,
  fallbackUserId?: string | null
): Promise<string | null> {
  if (client?.auth?.getSession) {
    try {
      const sessionRes = await client.auth.getSession();
      const sessionUserId = sessionRes?.data?.session?.user?.id?.trim();
      if (sessionUserId) {
        return sessionUserId;
      }
    } catch {
      // Ignore session lookup error and fall back gracefully
    }
  }
  const trimmedFallback = fallbackUserId?.trim();
  return trimmedFallback ? trimmedFallback : null;
}
