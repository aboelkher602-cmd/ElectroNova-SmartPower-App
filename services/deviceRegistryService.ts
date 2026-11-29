import { translate } from '../i18n';
import { useAuthStore } from '../store/authStore';
import { createId } from '../utils/format';
import { googleAuthService } from './googleAuthService';
import { persistentStorage } from './storage';
import {
  getSupabaseClient,
  type SupabaseDeviceRow,
  type SupabaseQueryResult,
} from './supabaseClient';

const LOCAL_CLAIMED_DEVICES_KEY = 'sps_claimed_devices_registry_v1';

export interface ClaimedDevice {
  id: string;
  deviceId: string;
  device_id: string;
  ownerUserId: string;
  owner_user_id: string;
  name: string;
  firmwareVersion: string;
  firmware_version: string;
  claimedAt: string;
  claimed_at: string;
}

export type ClaimDeviceStatus =
  | 'claimed'
  | 'already_owned'
  | 'already_claimed_by_other'
  | 'auth_required'
  | 'error';

export type DeviceRegistryErrorCode =
  | 'AUTH_REQUIRED'
  | 'ALREADY_CLAIMED_BY_OTHER'
  | 'INVALID_DEVICE_ID'
  | 'SUPABASE_ERROR';

export interface ClaimDeviceInput {
  deviceId: string;
  name?: string;
  firmwareVersion?: string;
}

export interface ClaimDeviceResult {
  ok: boolean;
  status: ClaimDeviceStatus;
  device?: ClaimedDevice;
  errorCode?: DeviceRegistryErrorCode;
  errorMessage?: string;
}

export interface GetUserDevicesResult {
  ok: boolean;
  devices: ClaimedDevice[];
  errorCode?: DeviceRegistryErrorCode;
  errorMessage?: string;
}

export interface UnclaimDeviceResult {
  ok: boolean;
  deviceId?: string;
  errorCode?: DeviceRegistryErrorCode;
  errorMessage?: string;
}

export interface SupabaseDevicesTable {
  insert(values: Omit<SupabaseDeviceRow, 'id'> & { id?: string }): {
    select?(columns?: string): {
      single?(): Promise<SupabaseQueryResult<SupabaseDeviceRow>>;
      maybeSingle?(): Promise<SupabaseQueryResult<SupabaseDeviceRow>>;
    };
  } & PromiseLike<SupabaseQueryResult<SupabaseDeviceRow | SupabaseDeviceRow[]>>;
  select(columns?: string): {
    eq(
      column: string,
      value: string
    ): {
      maybeSingle?(): Promise<SupabaseQueryResult<SupabaseDeviceRow>>;
      single?(): Promise<SupabaseQueryResult<SupabaseDeviceRow>>;
      order?(
        column: string,
        options?: { ascending?: boolean }
      ): Promise<SupabaseQueryResult<SupabaseDeviceRow[]>>;
    } & PromiseLike<SupabaseQueryResult<SupabaseDeviceRow[]>>;
  };
  delete(): {
    eq(
      column: string,
      value: string
    ): {
      eq?(
        column2: string,
        value2: string
      ): Promise<SupabaseQueryResult<unknown>>;
    } & PromiseLike<SupabaseQueryResult<unknown>>;
  };
}

export interface SupabaseDevicesClientLike {
  from(table: 'devices'): SupabaseDevicesTable;
  auth?: {
    getSession?: () => Promise<{
      data?: { session?: { user?: { id?: string } | null } | null } | null;
      error?: { message: string; code?: string } | null;
    }>;
  };
}

let testDevicesClientOverride: SupabaseDevicesClientLike | null | undefined =
  undefined;

/**
 * Allows unit tests to inject a mock Supabase devices table client directly.
 * Pass `undefined` to restore default `getSupabaseClient()` resolution.
 */
export function setDeviceRegistryClientOverride(
  client: SupabaseDevicesClientLike | null | undefined
): void {
  testDevicesClientOverride = client;
}

function getDevicesClient(): SupabaseDevicesClientLike | null {
  if (testDevicesClientOverride !== undefined) {
    return testDevicesClientOverride;
  }
  const baseClient = getSupabaseClient();
  return baseClient as unknown as SupabaseDevicesClientLike | null;
}

export function normalizeClaimedDeviceRow(
  row: Partial<SupabaseDeviceRow> & {
    device_id: string;
    owner_user_id: string;
  }
): ClaimedDevice {
  const id = row.id?.trim() || createId('dev');
  const deviceId = row.device_id.trim();
  const ownerUserId = row.owner_user_id.trim();
  const name =
    row.name?.trim() || translate('common:defaults.deviceName');
  const firmwareVersion = row.firmware_version?.trim() || 'v1.0.0';
  const claimedAt = row.claimed_at || new Date().toISOString();

  return {
    id,
    deviceId,
    device_id: deviceId,
    ownerUserId,
    owner_user_id: ownerUserId,
    name,
    firmwareVersion,
    firmware_version: firmwareVersion,
    claimedAt,
    claimed_at: claimedAt,
  };
}

/**
 * Resolves the currently authenticated user's primary ID (`session.user.id` / `auth.uid()`)
 * from an active Supabase Auth session first, falling back gracefully to `useAuthStore`
 * or `googleAuthService` for unit tests and local/offline mode.
 */
export async function resolveCurrentAuthenticatedUserId(
  client?: SupabaseDevicesClientLike | null
): Promise<string | null> {
  if (client?.auth?.getSession) {
    try {
      const sessionRes = await client.auth.getSession();
      const sessionUserId = sessionRes?.data?.session?.user?.id?.trim();
      if (sessionUserId) {
        return sessionUserId;
      }
    } catch {
      // ignore session lookup failure and fall back to local auth state
    }
  }

  const authState = useAuthStore.getState();
  if (authState.isAuthenticated && authState.user?.id?.trim()) {
    return authState.user.id.trim();
  }

  const cachedGoogle = googleAuthService.getCachedSession();
  if (cachedGoogle?.user?.id?.trim()) {
    return cachedGoogle.user.id.trim();
  }

  return null;
}

async function loadLocalDeviceRows(): Promise<SupabaseDeviceRow[]> {
  try {
    const raw = await persistentStorage.getItem(LOCAL_CLAIMED_DEVICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SupabaseDeviceRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function saveLocalDeviceRows(rows: SupabaseDeviceRow[]): Promise<void> {
  try {
    await persistentStorage.setItem(
      LOCAL_CLAIMED_DEVICES_KEY,
      JSON.stringify(rows)
    );
  } catch {
    // ignore storage errors
  }
}

async function upsertLocalCacheRow(row: SupabaseDeviceRow): Promise<void> {
  const rows = await loadLocalDeviceRows();
  const filtered = rows.filter((r) => r.device_id !== row.device_id);
  filtered.unshift(row);
  await saveLocalDeviceRows(filtered);
}

async function removeLocalCacheRow(
  deviceId: string,
  ownerUserId: string
): Promise<void> {
  const rows = await loadLocalDeviceRows();
  const filtered = rows.filter(
    (r) => !(r.device_id === deviceId && r.owner_user_id === ownerUserId)
  );
  await saveLocalDeviceRows(filtered);
}

/**
 * Claims an ElectroNova ESP32 Smart Power Strip in `public.devices` for the
 * currently authenticated user (`owner_user_id = session.user.id`).
 *
 * Anti-Duplicate-Claim rules:
 * - Unauthenticated -> `{ ok: false, status: 'auth_required', errorCode: 'AUTH_REQUIRED' }`
 * - PostgreSQL `23505` (unique_violation on `device_id`):
 *   - Owned by current user -> `{ ok: true, status: 'already_owned', device }`
 *   - Owned by another user -> `{ ok: false, status: 'already_claimed_by_other', errorCode: 'ALREADY_CLAIMED_BY_OTHER' }`
 */
export async function claimDevice(
  input: ClaimDeviceInput | string
): Promise<ClaimDeviceResult> {
  const normalizedInput: ClaimDeviceInput =
    typeof input === 'string' ? { deviceId: input } : input;
  const deviceId = (normalizedInput.deviceId ?? '').trim();

  if (!deviceId) {
    return {
      ok: false,
      status: 'error',
      errorCode: 'INVALID_DEVICE_ID',
      errorMessage: translate('settings:pairing.errors.invalidDeviceId'),
    };
  }

  const client = getDevicesClient();
  const userId = await resolveCurrentAuthenticatedUserId(client);

  if (!userId) {
    return {
      ok: false,
      status: 'auth_required',
      errorCode: 'AUTH_REQUIRED',
      errorMessage: translate('settings:pairing.errors.authRequired'),
    };
  }

  const nowIso = new Date().toISOString();
  const insertRow: Omit<SupabaseDeviceRow, 'id'> = {
    device_id: deviceId,
    owner_user_id: userId,
    name:
      normalizedInput.name?.trim() || translate('common:defaults.deviceName'),
    firmware_version: normalizedInput.firmwareVersion?.trim() || 'v1.0.0',
    claimed_at: nowIso,
  };

  // Fallback to local persistent registry when Supabase is unconfigured in local dev
  if (!client) {
    const localRows = await loadLocalDeviceRows();
    const existing = localRows.find((r) => r.device_id === deviceId);
    if (existing) {
      if (existing.owner_user_id === userId) {
        return {
          ok: true,
          status: 'already_owned',
          device: normalizeClaimedDeviceRow(existing),
        };
      }
      return {
        ok: false,
        status: 'already_claimed_by_other',
        errorCode: 'ALREADY_CLAIMED_BY_OTHER',
        errorMessage: translate('settings:pairing.errors.alreadyClaimedByOther'),
      };
    }

    const created: SupabaseDeviceRow = {
      id: createId('dev'),
      ...insertRow,
    };
    await upsertLocalCacheRow(created);
    return {
      ok: true,
      status: 'claimed',
      device: normalizeClaimedDeviceRow(created),
    };
  }

  try {
    const table = client.from('devices');
    const insertCall = table.insert(insertRow);
    let insertResult: SupabaseQueryResult<
      SupabaseDeviceRow | SupabaseDeviceRow[]
    >;

    if (typeof insertCall.select === 'function') {
      const selectCall = insertCall.select('*');
      if (typeof selectCall.single === 'function') {
        insertResult = await selectCall.single();
      } else if (typeof selectCall.maybeSingle === 'function') {
        insertResult = await selectCall.maybeSingle();
      } else {
        insertResult = await insertCall;
      }
    } else {
      insertResult = await insertCall;
    }

    if (insertResult.error) {
      if (insertResult.error.code === '23505') {
        // Unique constraint violation on device_id — check ownership
        const eqCall = table.select('*').eq('device_id', deviceId);
        let existingRow: SupabaseDeviceRow | null = null;

        if (typeof eqCall.maybeSingle === 'function') {
          const singleRes = await eqCall.maybeSingle();
          existingRow = singleRes.data ?? null;
        } else if (typeof eqCall.single === 'function') {
          const singleRes = await eqCall.single();
          existingRow = singleRes.data ?? null;
        } else {
          const listRes = await eqCall;
          existingRow = Array.isArray(listRes.data)
            ? (listRes.data[0] ?? null)
            : null;
        }

        if (existingRow && existingRow.owner_user_id === userId) {
          const normalized = normalizeClaimedDeviceRow(existingRow);
          await upsertLocalCacheRow({
            id: normalized.id,
            device_id: normalized.deviceId,
            owner_user_id: normalized.ownerUserId,
            name: normalized.name,
            firmware_version: normalized.firmwareVersion,
            claimed_at: normalized.claimedAt,
          });
          return {
            ok: true,
            status: 'already_owned',
            device: normalized,
          };
        }

        return {
          ok: false,
          status: 'already_claimed_by_other',
          errorCode: 'ALREADY_CLAIMED_BY_OTHER',
          errorMessage: translate(
            'settings:pairing.errors.alreadyClaimedByOther'
          ),
        };
      }

      return {
        ok: false,
        status: 'error',
        errorCode: 'SUPABASE_ERROR',
        errorMessage:
          insertResult.error.message ||
          translate('settings:pairing.errors.claimFailed'),
      };
    }

    const rawCreated = Array.isArray(insertResult.data)
      ? insertResult.data[0]
      : insertResult.data;
    const normalized = normalizeClaimedDeviceRow(
      rawCreated ?? {
        id: createId('dev'),
        ...insertRow,
      }
    );

    await upsertLocalCacheRow({
      id: normalized.id,
      device_id: normalized.deviceId,
      owner_user_id: normalized.ownerUserId,
      name: normalized.name,
      firmware_version: normalized.firmwareVersion,
      claimed_at: normalized.claimedAt,
    });

    return {
      ok: true,
      status: 'claimed',
      device: normalized,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      errorCode: 'SUPABASE_ERROR',
      errorMessage:
        err instanceof Error
          ? err.message
          : translate('settings:pairing.errors.claimFailed'),
    };
  }
}

/**
 * Returns all ElectroNova power strips claimed by the currently signed-in user,
 * enabling seamless multi-phone access under the same account.
 */
export async function getUserDevices(): Promise<GetUserDevicesResult> {
  const client = getDevicesClient();
  const userId = await resolveCurrentAuthenticatedUserId(client);

  if (!userId) {
    return {
      ok: false,
      devices: [],
      errorCode: 'AUTH_REQUIRED',
      errorMessage: translate('settings:pairing.errors.authRequired'),
    };
  }

  if (!client) {
    const localRows = await loadLocalDeviceRows();
    const userDevices = localRows
      .filter((r) => r.owner_user_id === userId)
      .map(normalizeClaimedDeviceRow);
    return {
      ok: true,
      devices: userDevices,
    };
  }

  try {
    const eqCall = client
      .from('devices')
      .select('*')
      .eq('owner_user_id', userId);
    const queryRes =
      typeof eqCall.order === 'function'
        ? await eqCall.order('claimed_at', { ascending: false })
        : await eqCall;

    if (queryRes.error) {
      // Fallback to local cached rows for this user if offline
      const localRows = await loadLocalDeviceRows();
      const cached = localRows
        .filter((r) => r.owner_user_id === userId)
        .map(normalizeClaimedDeviceRow);
      if (cached.length > 0) {
        return { ok: true, devices: cached };
      }
      return {
        ok: false,
        devices: [],
        errorCode: 'SUPABASE_ERROR',
        errorMessage: queryRes.error.message,
      };
    }

    const devices = (queryRes.data ?? []).map(normalizeClaimedDeviceRow);

    // Sync local cache for this user
    const allLocal = await loadLocalDeviceRows();
    const otherUsers = allLocal.filter((r) => r.owner_user_id !== userId);
    const currentUserRows: SupabaseDeviceRow[] = devices.map((d) => ({
      id: d.id,
      device_id: d.deviceId,
      owner_user_id: d.ownerUserId,
      name: d.name,
      firmware_version: d.firmwareVersion,
      claimed_at: d.claimedAt,
    }));
    await saveLocalDeviceRows([...currentUserRows, ...otherUsers]);

    return {
      ok: true,
      devices,
    };
  } catch (err) {
    return {
      ok: false,
      devices: [],
      errorCode: 'SUPABASE_ERROR',
      errorMessage:
        err instanceof Error
          ? err.message
          : translate('settings:pairing.errors.fetchDevicesFailed'),
    };
  }
}

/**
 * Unclaims (deletes) a device row owned by the currently authenticated user
 * so the strip can be factory-reset or paired with another account.
 */
export async function unclaimDevice(
  deviceId: string
): Promise<UnclaimDeviceResult> {
  const normalizedDeviceId = (deviceId ?? '').trim();
  if (!normalizedDeviceId) {
    return {
      ok: false,
      errorCode: 'INVALID_DEVICE_ID',
      errorMessage: translate('settings:pairing.errors.invalidDeviceId'),
    };
  }

  const client = getDevicesClient();
  const userId = await resolveCurrentAuthenticatedUserId(client);

  if (!userId) {
    return {
      ok: false,
      errorCode: 'AUTH_REQUIRED',
      errorMessage: translate('settings:pairing.errors.authRequired'),
    };
  }

  if (!client) {
    await removeLocalCacheRow(normalizedDeviceId, userId);
    return {
      ok: true,
      deviceId: normalizedDeviceId,
    };
  }

  try {
    const delEq1 = client
      .from('devices')
      .delete()
      .eq('device_id', normalizedDeviceId);
    const delRes =
      typeof delEq1.eq === 'function'
        ? await delEq1.eq('owner_user_id', userId)
        : await delEq1;

    if (delRes.error) {
      return {
        ok: false,
        errorCode: 'SUPABASE_ERROR',
        errorMessage: delRes.error.message,
      };
    }

    await removeLocalCacheRow(normalizedDeviceId, userId);
    return {
      ok: true,
      deviceId: normalizedDeviceId,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'SUPABASE_ERROR',
      errorMessage:
        err instanceof Error
          ? err.message
          : translate('settings:pairing.errors.unclaimFailed'),
    };
  }
}

export const deviceRegistryService = {
  claimDevice,
  getUserDevices,
  unclaimDevice,
  setDeviceRegistryClientOverride,
};
