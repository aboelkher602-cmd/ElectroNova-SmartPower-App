/**
 * Voice tools: the ONLY place where a model-requested action is validated and
 * turned into a strip command. Pure logic (no React / store imports) so it can
 * be unit-tested. The real device wiring lives in stripAdapter.ts.
 *
 * All strings here are English on purpose (they are read by the model, not shown in the UI).
 */

export type OutletView = {
  id: string;
  channel: number;
  name: string;
  isOn: boolean;
  bound: boolean;
};

export type StripSnapshot = {
  mode: 'live' | 'demo';
  online: boolean;
  temperatureC: number | null;
  totalAmps: number | null;
  totalWatts: number | null;
  totalKwh: number | null;
  alert: string | null;
  locks: { thermalCut: boolean; totalOverload: boolean };
  outlets: OutletView[];
};

export type ActionResult = { ok: boolean; status?: string; error?: string };

export interface StripAdapter {
  snapshot(): StripSnapshot;
  setOutlet(outletId: string, target: boolean): Promise<ActionResult>;
  setAll(target: boolean): Promise<ActionResult>;
}

export type ToolCall = { id?: string; name: string; args: Record<string, unknown> };
export type ToolResult = Record<string, unknown>;

function parseState(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return null;
}

function parseTarget(v: unknown): 'all' | 1 | 2 | 3 | 4 | null {
  const s = String(v ?? '').trim().toLowerCase();
  if (s === 'all') return 'all';
  if (s === '1' || s === '2' || s === '3' || s === '4') return Number(s) as 1 | 2 | 3 | 4;
  return null;
}

function publicOutlets(snap: StripSnapshot) {
  return snap.outlets
    .filter((o) => o.bound)
    .map((o) => ({ channel: o.channel, name: o.name, isOn: o.isOn }));
}

export async function runVoiceTool(call: ToolCall, adapter: StripAdapter): Promise<ToolResult> {
  if (call.name === 'get_strip_status') {
    const snap = adapter.snapshot();
    return {
      ok: true,
      mode: snap.mode,
      online: snap.online,
      temperatureC: snap.temperatureC,
      totalAmps: snap.totalAmps,
      totalWatts: snap.totalWatts,
      totalKwh: snap.totalKwh,
      alert: snap.alert,
      locks: snap.locks,
      outlets: publicOutlets(snap)
    };
  }

  if (call.name !== 'control_outlet') {
    return { ok: false, error: 'unknown_tool' };
  }

  const target = parseTarget(call.args?.target);
  const state = parseState(call.args?.state);
  if (target === null || state === null) {
    return { ok: false, error: 'invalid_arguments', hint: 'target must be "1".."4" or "all"; state must be boolean.' };
  }

  // Turning EVERYTHING off needs an explicit spoken confirmation first.
  if (target === 'all' && state === false && call.args?.confirmed !== true) {
    return {
      ok: false,
      error: 'confirmation_required',
      hint: 'Ask the user to confirm turning off every outlet, then call again with confirmed=true.'
    };
  }

  const snap = adapter.snapshot();

  if (snap.mode === 'live' && !snap.online) {
    return { ok: false, error: 'strip_offline' };
  }

  if (state === true && (snap.locks.thermalCut || snap.locks.totalOverload)) {
    return { ok: false, error: 'safety_lock_active', alert: snap.alert, locks: snap.locks };
  }

  if (target === 'all') {
    const res = await adapter.setAll(state);
    return { ...res, target: 'all', state, outlets: publicOutlets(adapter.snapshot()) };
  }

  const outlet = snap.outlets.find((o) => o.channel === target);
  if (!outlet || !outlet.bound) {
    return { ok: false, error: 'outlet_not_available', available: publicOutlets(snap) };
  }

  // Always absolute state, never "toggle": a wrong guess can never flip the wrong way.
  if (outlet.isOn === state) {
    return { ok: true, status: 'already_in_state', outlet: { channel: outlet.channel, name: outlet.name }, state };
  }

  const res = await adapter.setOutlet(outlet.id, state);
  return { ...res, outlet: { channel: outlet.channel, name: outlet.name }, state };
}
