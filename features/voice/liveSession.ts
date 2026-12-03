/**
 * Gemini Live WebSocket session (React Native). Same wire protocol as the web client:
 *   setup{model} -> setupComplete -> realtimeInput.audio (16 kHz PCM) <-> inlineData audio (24 kHz PCM)
 *   toolCall -> toolResponse, serverContent.interrupted -> flush playback.
 * Audio hardware is injected (AudioIO) so this file has no native dependency.
 */

export interface AudioIO {
  start(): Promise<void>;
  stop(): Promise<void> | void;
  play(base64Pcm24k: string): void;
  flush(): void;
  onChunk(cb: (base64Pcm16k: string) => void): () => void;
}

export type LiveState = { connected?: boolean; listening?: boolean; speaking?: boolean };

export type LiveSessionOptions = {
  token: string;
  model: string;
  wsUrl?: string;
  audio: AudioIO;
  connectTimeoutMs?: number;
  onState?: (s: LiveState) => void;
  onTranscript?: (who: 'user' | 'model', text: string) => void;
  onToolCall?: (call: { id?: string; name: string; args: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  onActivity?: () => void;
  onError?: (err: Error) => void;
  onClose?: (reason: string) => void;
};

export type LiveSession = {
  stop(reason?: string): void;
  isActive(): boolean;
  setMicMuted(muted: boolean): void;
  sendText(text: string): boolean;
};

const DEFAULT_WS =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

function decodeFrame(data: unknown): string | null {
  if (typeof data === 'string') return data;
  if (data instanceof ArrayBuffer) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(data);
    const bytes = new Uint8Array(data);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    try {
      return decodeURIComponent(escape(bin));
    } catch {
      return bin;
    }
  }
  return null;
}

function pcm24kDurationMs(base64: string): number {
  const bytes = Math.floor((base64.length * 3) / 4);
  return (bytes / 2 / 24000) * 1000;
}

export function startLiveSession(opts: LiveSessionOptions): Promise<LiveSession> {
  const { token, audio, onState, onTranscript, onToolCall, onActivity, onError, onClose } = opts;
  const model = opts.model.startsWith('models/') ? opts.model : `models/${opts.model}`;
  const url = `${opts.wsUrl || DEFAULT_WS}?access_token=${encodeURIComponent(token)}`;

  let ws: WebSocket | null = null;
  let ready = false;
  let closed = false;
  let micMuted = false;
  let unsubChunk: (() => void) | null = null;
  let speakingUntil = 0;
  let speakTimer: ReturnType<typeof setTimeout> | null = null;

  function setSpeaking(on: boolean) {
    onState?.({ speaking: on, listening: !on });
  }

  function trackSpeaking(durMs: number) {
    const now = Date.now();
    speakingUntil = Math.max(now, speakingUntil) + durMs;
    setSpeaking(true);
    if (speakTimer) clearTimeout(speakTimer);
    speakTimer = setTimeout(() => {
      if (!closed && Date.now() >= speakingUntil - 5) setSpeaking(false);
    }, Math.max(50, speakingUntil - now + 150));
  }

  function stop(reason = 'stopped') {
    if (closed) return;
    closed = true;
    ready = false;
    if (speakTimer) clearTimeout(speakTimer);
    try { unsubChunk?.(); } catch { /* ignore */ }
    unsubChunk = null;
    try { audio.flush(); } catch { /* ignore */ }
    Promise.resolve(audio.stop()).catch(() => {});
    if (ws) {
      try {
        if (ws.readyState === 1) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        ws.close();
      } catch { /* ignore */ }
      ws = null;
    }
    onState?.({ connected: false, listening: false, speaking: false });
    onClose?.(reason);
  }

  return new Promise<LiveSession>((resolve, reject) => {
    let settled = false;
    let connectTimer: ReturnType<typeof setTimeout> | null = null;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      if (connectTimer) clearTimeout(connectTimer);
      stop('connect_failed');
      reject(err);
    };

    connectTimer = setTimeout(() => fail(new Error('live_connect_timeout')), opts.connectTimeoutMs ?? 9000);

    ws = new WebSocket(url);
    (ws as unknown as { binaryType: string }).binaryType = 'arraybuffer';

    ws.onopen = () => {
      ws?.send(JSON.stringify({ setup: { model } }));
    };

    ws.onerror = () => {
      if (!ready) fail(new Error('live_socket_error'));
      else onError?.(new Error('live_socket_error'));
    };

    ws.onclose = (ev: { code?: number; reason?: string }) => {
      if (!ready) {
        fail(new Error(ev?.reason || `live_closed_${ev?.code ?? 'unknown'}`));
        return;
      }
      if (!closed) stop('socket_closed');
    };

    ws.onmessage = async (evt: { data: unknown }) => {
      const text = decodeFrame(evt.data);
      if (!text) return;
      let msg: any;
      try { msg = JSON.parse(text); } catch { return; }

      if (msg.setupComplete && !ready) {
        ready = true;
        try {
          unsubChunk = audio.onChunk((b64) => {
            if (!ready || closed || micMuted || !ws || ws.readyState !== 1) return;
            ws.send(JSON.stringify({ realtimeInput: { audio: { data: b64, mimeType: 'audio/pcm;rate=16000' } } }));
          });
          await audio.start();
        } catch (err) {
          ready = false;
          fail(err instanceof Error ? err : new Error('audio_start_failed'));
          return;
        }
        settled = true;
        if (connectTimer) clearTimeout(connectTimer);
        onState?.({ connected: true, listening: true, speaking: false });
        resolve({
          stop,
          isActive: () => ready && !closed,
          setMicMuted: (m) => { micMuted = m; },
          sendText: (t) => {
            if (!ready || closed || !ws || ws.readyState !== 1 || !t) return false;
            ws.send(JSON.stringify({ realtimeInput: { text: String(t) } }));
            return true;
          }
        });
        return;
      }
      if (!ready || closed) return;

      if (msg.goAway) {
        stop('go_away');
        return;
      }

      const sc = msg.serverContent;
      if (sc?.interrupted) {
        audio.flush();
        speakingUntil = 0;
        setSpeaking(false);
      }
      if (sc?.inputTranscription?.text) {
        onActivity?.();
        onTranscript?.('user', sc.inputTranscription.text);
      }
      if (sc?.outputTranscription?.text) {
        onTranscript?.('model', sc.outputTranscription.text);
      }
      const parts = sc?.modelTurn?.parts;
      if (Array.isArray(parts)) {
        for (const part of parts) {
          const data = part?.inlineData?.data;
          if (typeof data === 'string' && data) {
            onActivity?.();
            audio.play(data);
            trackSpeaking(pcm24kDurationMs(data));
          }
        }
      }

      const calls = msg.toolCall?.functionCalls;
      if (Array.isArray(calls) && calls.length) {
        onActivity?.();
        const responses: { id?: string; name: string; response: { result: unknown } }[] = [];
        for (const fc of calls) {
          let result: Record<string, unknown>;
          try {
            result = (await onToolCall?.({ id: fc.id, name: fc.name, args: fc.args || {} })) ?? { ok: true };
          } catch (err) {
            result = { ok: false, error: err instanceof Error ? err.message : 'execution_failed' };
          }
          responses.push({ id: fc.id, name: fc.name, response: { result } });
        }
        if (ws && ws.readyState === 1 && !closed) {
          ws.send(JSON.stringify({ toolResponse: { functionResponses: responses } }));
        }
      }
    };
  });
}
