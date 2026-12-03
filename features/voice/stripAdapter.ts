/**
 * Bridge between the voice tools and the app's real device store.
 * ONLY file in the voice feature that touches useDeviceStore.
 *
 * Verified against store/useDeviceStore.ts & types/index.ts:
 * - outlets[].channelNumber / isOn / isConfigured / name
 * - espOnline, mqttConnected, isDemoMode, simulation.offlineMode
 * - thermalCut, thermalCooldownSec, totalOverload, safetyAlert
 * - temperatureC / temperature / telemetry.temp / telemetry.tempExt (no top-level `temp` field)
 * - totalAmps, totalWatts, totalKwh
 * - getVisibleLiveOutlets(), toggleOutlet(outletId, explicitTarget?), setMasterPower(targetState)
 * - CommandResult uses `ok`, `errorCode`, `errorMessage`
 */
import { useDeviceStore } from '../../store/useDeviceStore';
import type { ActionResult, StripAdapter, StripSnapshot } from './voiceTools';

const ACK_WAIT_MS = 4000;

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function readSnapshot(): StripSnapshot {
  const s = useDeviceStore.getState();
  const visible =
    typeof s.getVisibleLiveOutlets === 'function'
      ? s.getVisibleLiveOutlets()
      : (s.outlets ?? []);
  const visibleIds = new Set<string>(visible.map((o) => o.id));
  const demo = Boolean(s.isDemoMode);
  const rawTemp =
    s.temperatureC ??
    s.temperature ??
    s.telemetry?.temp ??
    s.telemetry?.tempExt ??
    null;

  return {
    mode: demo ? 'demo' : 'live',
    online: demo
      ? !s.simulation?.offlineMode
      : Boolean(s.espOnline && s.mqttConnected),
    temperatureC: num(rawTemp),
    totalAmps: num(s.totalAmps),
    totalWatts: num(s.totalWatts),
    totalKwh: num(s.totalKwh),
    alert:
      typeof s.safetyAlert === 'string'
        ? s.safetyAlert
        : s.safetyAlert
          ? String(s.safetyAlert)
          : null,
    locks: {
      thermalCut: Boolean(s.thermalCut || s.thermalCooldownSec > 0),
      totalOverload: Boolean(s.totalOverload),
    },
    outlets: (s.outlets ?? []).map((o) => ({
      id: String(o.id),
      channel: Number(o.channelNumber),
      name: String(o.name ?? ''),
      isOn: Boolean(o.isOn),
      bound: visibleIds.has(o.id) && o.isConfigured !== false,
    })),
  };
}

function normalize(r: unknown): ActionResult {
  if (r && typeof r === 'object') {
    const o = r as Record<string, unknown>;
    const success = o.success ?? o.ok;
    if (success === false) {
      return {
        ok: false,
        error: String(
          o.errorCode ??
            o.errorMessage ??
            o.message ??
            o.error ??
            'command_failed'
        ),
      };
    }
  }
  return { ok: true, status: 'applied' };
}

/** Never let the model say "done" for a command the strip has not confirmed: cap the wait and report honestly. */
async function withAckWait(run: () => Promise<unknown>): Promise<ActionResult> {
  try {
    const pending = run().then(normalize);
    const timeout = new Promise<ActionResult>((resolve) =>
      setTimeout(
        () => resolve({ ok: true, status: 'sent_awaiting_confirmation' }),
        ACK_WAIT_MS
      )
    );
    return await Promise.race([pending, timeout]);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'command_failed',
    };
  }
}

export function createStripAdapter(): StripAdapter {
  return {
    snapshot: readSnapshot,
    setOutlet: (outletId, target) =>
      withAckWait(() =>
        useDeviceStore.getState().toggleOutlet(outletId, target)
      ),
    setAll: (target) =>
      withAckWait(() => useDeviceStore.getState().setMasterPower(target)),
  };
}
