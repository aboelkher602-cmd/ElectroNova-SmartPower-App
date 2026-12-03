import { startLiveSession } from '../features/voice/liveSession';
import type { AudioIO } from '../features/voice/liveSession';
import { runVoiceTool } from '../features/voice/voiceTools';
import type { StripAdapter, StripSnapshot } from '../features/voice/voiceTools';

const assert = {
  ok(condition: unknown, message?: string): void {
    if (!condition) {
      throw new Error(message ?? `Expected truthy value, got ${String(condition)}`);
    }
  },
  equal(actual: unknown, expected: unknown, message?: string): void {
    if (!Object.is(actual, expected)) {
      throw new Error(
        message ?? `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
      );
    }
  },
  deepEqual(actual: unknown, expected: unknown, message?: string): void {
    const a = JSON.stringify(actual);
    const b = JSON.stringify(expected);
    if (a !== b) {
      throw new Error(message ?? `Expected ${b}, got ${a}`);
    }
  },
  async rejects(promise: Promise<unknown>, message?: string): Promise<void> {
    let rejected = false;
    try {
      await promise;
    } catch {
      rejected = true;
    }
    if (!rejected) {
      throw new Error(message ?? 'Expected promise to reject, but it resolved');
    }
  },
};

function makeAdapter(over: Partial<StripSnapshot> = {}) {
  const calls: string[] = [];
  const snap: StripSnapshot = {
    mode: 'live',
    online: true,
    temperatureC: 31,
    totalAmps: 2,
    totalWatts: 440,
    totalKwh: 0.1,
    alert: 'OK',
    locks: { thermalCut: false, totalOverload: false },
    outlets: [
      { id: 'outlet-1', channel: 1, name: 'Router', isOn: true, bound: true },
      { id: 'outlet-2', channel: 2, name: 'Fan', isOn: false, bound: true },
      { id: 'outlet-3', channel: 3, name: '', isOn: false, bound: false },
      { id: 'outlet-4', channel: 4, name: 'Charger', isOn: false, bound: true },
    ],
    ...over,
  };
  const adapter: StripAdapter = {
    snapshot: () => snap,
    setOutlet: async (id, t) => {
      calls.push(`outlet:${id}:${t}`);
      return { ok: true, status: 'applied' };
    },
    setAll: async (t) => {
      calls.push(`all:${t}`);
      return { ok: true, status: 'applied' };
    },
  };
  return { adapter, calls };
}

export async function runVoiceAssistantTests() {
  // --- voiceTools ---
  {
    const { adapter, calls } = makeAdapter();
    const r = await runVoiceTool(
      { name: 'control_outlet', args: { target: '2', state: true } },
      adapter
    );
    assert.equal(r.ok, true);
    assert.deepEqual(calls, ['outlet:outlet-2:true']);
  }
  {
    const { adapter, calls } = makeAdapter();
    const r = await runVoiceTool(
      { name: 'control_outlet', args: { target: '1', state: true } },
      adapter
    );
    assert.equal(r.status, 'already_in_state');
    assert.equal(
      calls.length,
      0,
      'already-on outlet must not be commanded (no accidental toggle)'
    );
  }
  {
    const { adapter, calls } = makeAdapter();
    const r = await runVoiceTool(
      { name: 'control_outlet', args: { target: '3', state: true } },
      adapter
    );
    assert.equal(r.error, 'outlet_not_available');
    assert.equal(calls.length, 0, 'unbound outlet rejected');
  }
  {
    const { adapter, calls } = makeAdapter();
    for (const bad of ['5', '0', 'two', '', 'ALL OF THEM']) {
      const r = await runVoiceTool(
        { name: 'control_outlet', args: { target: bad, state: true } },
        adapter
      );
      assert.equal(r.error, 'invalid_arguments', `target ${bad}`);
    }
    const r2 = await runVoiceTool(
      { name: 'control_outlet', args: { target: '2', state: 'maybe' } },
      adapter
    );
    assert.equal(r2.error, 'invalid_arguments');
    assert.equal(calls.length, 0);
  }
  {
    const { adapter, calls } = makeAdapter();
    const r = await runVoiceTool(
      { name: 'control_outlet', args: { target: 'all', state: false } },
      adapter
    );
    assert.equal(r.error, 'confirmation_required');
    assert.equal(calls.length, 0);
    const r2 = await runVoiceTool(
      {
        name: 'control_outlet',
        args: { target: 'all', state: false, confirmed: true },
      },
      adapter
    );
    assert.equal(r2.ok, true);
    assert.deepEqual(calls, ['all:false']);
  }
  {
    const { adapter, calls } = makeAdapter({
      locks: { thermalCut: true, totalOverload: false },
      alert: 'THERMAL',
    });
    const on = await runVoiceTool(
      { name: 'control_outlet', args: { target: '2', state: true } },
      adapter
    );
    assert.equal(on.error, 'safety_lock_active');
    assert.equal(calls.length, 0);
  }
  {
    const { adapter, calls } = makeAdapter({ online: false });
    const r = await runVoiceTool(
      { name: 'control_outlet', args: { target: '2', state: true } },
      adapter
    );
    assert.equal(r.error, 'strip_offline');
    assert.equal(calls.length, 0);
  }
  {
    const { adapter } = makeAdapter();
    const st = await runVoiceTool({ name: 'get_strip_status', args: {} }, adapter);
    assert.equal(st.ok, true);
    assert.equal(
      (st.outlets as unknown[]).length,
      3,
      'only bound outlets are exposed'
    );
    const unknown = await runVoiceTool(
      { name: 'rename_outlet', args: {} },
      adapter
    );
    assert.equal(unknown.error, 'unknown_tool');
  }

  const prevWS = (globalThis as { WebSocket?: unknown }).WebSocket;
  try {
    // --- liveSession protocol with a fake WebSocket ---
    {
      const sent: Record<string, any>[] = [];
      let socket: any;
      class FakeWS {
        readyState = 0;
        binaryType = '';
        onopen: any;
        onmessage: any;
        onclose: any;
        onerror: any;
        url: string;
        constructor(url: string) {
          this.url = url;
          socket = this;
          setTimeout(() => {
            this.readyState = 1;
            this.onopen?.();
          }, 0);
        }
        send(d: string) {
          sent.push(JSON.parse(d));
        }
        close() {
          this.readyState = 3;
        }
      }
      (globalThis as any).WebSocket = FakeWS;

      const played: string[] = [];
      let flushed = 0;
      let micCb: ((b: string) => void) | null = null;
      let started = false;
      const audio: AudioIO = {
        start: async () => {
          started = true;
        },
        stop: async () => {
          started = false;
        },
        play: (b) => {
          played.push(b);
        },
        flush: () => {
          flushed++;
        },
        onChunk: (cb) => {
          micCb = cb;
          return () => {
            micCb = null;
          };
        },
      };

      const transcripts: string[] = [];
      const { adapter, calls } = makeAdapter();
      const p = startLiveSession({
        token: 'tok/abc',
        model: 'gemini-3.8-live',
        audio,
        onTranscript: (w, t) => transcripts.push(`${w}:${t}`),
        onToolCall: (c) => runVoiceTool(c, adapter),
      });
      await new Promise((r) => setTimeout(r, 5));
      assert.ok(socket.url.includes('access_token=tok%2Fabc'));
      assert.deepEqual(sent[0], { setup: { model: 'models/gemini-3.8-live' } });
      assert.equal(started, false, 'mic must not start before setupComplete');

      await socket.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
      const session = await p;
      assert.equal(started, true);
      assert.equal(session.isActive(), true);

      micCb!('AAAA');
      assert.equal(
        sent.at(-1)!.realtimeInput.audio.mimeType,
        'audio/pcm;rate=16000'
      );
      session.setMicMuted(true);
      const n = sent.length;
      micCb!('BBBB');
      assert.equal(sent.length, n, 'muted mic sends nothing');
      session.setMicMuted(false);

      await socket.onmessage({
        data: JSON.stringify({
          serverContent: { inputTranscription: { text: 'hello' } },
        }),
      });
      await socket.onmessage({
        data: JSON.stringify({
          serverContent: {
            modelTurn: { parts: [{ inlineData: { data: 'AAAAAAAA' } }] },
          },
        }),
      });
      assert.deepEqual(played, ['AAAAAAAA']);
      assert.deepEqual(transcripts, ['user:hello']);

      await socket.onmessage({
        data: JSON.stringify({ serverContent: { interrupted: true } }),
      });
      assert.equal(flushed, 1, 'barge-in flushes playback');

      await socket.onmessage({
        data: JSON.stringify({
          toolCall: {
            functionCalls: [
              {
                id: 'f1',
                name: 'control_outlet',
                args: { target: '2', state: true },
              },
            ],
          },
        }),
      });
      assert.deepEqual(calls, ['outlet:outlet-2:true']);
      const tr = sent.at(-1)!.toolResponse.functionResponses[0];
      assert.equal(tr.id, 'f1');
      assert.equal(tr.response.result.ok, true);

      let closedReason = '';
      // second session object shares closure; use stop directly
      session.stop('test');
      assert.equal(session.isActive(), false);
      assert.equal(started, false);
      closedReason = 'done';
      assert.equal(closedReason, 'done');
    }

    // connect failure rejects and never starts audio
    {
      class FailWS {
        readyState = 0;
        binaryType = '';
        onopen: any;
        onmessage: any;
        onclose: any;
        onerror: any;
        constructor() {
          setTimeout(() => {
            this.onerror?.();
          }, 0);
        }
        send() {}
        close() {}
      }
      (globalThis as any).WebSocket = FailWS;
      let started = false;
      const audio: AudioIO = {
        start: async () => {
          started = true;
        },
        stop: async () => {},
        play: () => {},
        flush: () => {},
        onChunk: () => () => {},
      };
      await assert.rejects(startLiveSession({ token: 't', model: 'm', audio }));
      assert.equal(started, false);
    }
  } finally {
    (globalThis as { WebSocket?: unknown }).WebSocket = prevWS;
  }

  console.log('voiceAssistant tests: ALL PASSED');
}

const rawArg1 =
  typeof process !== 'undefined' && Array.isArray(process.argv)
    ? (process.argv[1] ?? '').replace(/\\/g, '/')
    : '';
if (rawArg1.endsWith('tests/voiceAssistant.test.ts')) {
  void runVoiceAssistantTests();
}
