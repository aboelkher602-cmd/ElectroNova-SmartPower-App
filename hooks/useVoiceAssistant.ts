/**
 * useVoiceAssistant: starts / stops one live voice conversation.
 *
 * Safety rails (nothing here touches device state directly; every command goes through
 * features/voice/voiceTools -> stripAdapter -> the existing store actions):
 *  - feature flag EXPO_PUBLIC_VOICE_ENABLED (off by default)
 *  - works ONLY with internet; session is closed if the connection drops
 *  - closed when the app goes to background, after 60 s of silence, and after 8 min total
 *  - one session at a time
 */
import NetInfo from '@react-native-community/netinfo';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import { startLiveSession } from '../features/voice/liveSession';
import type { LiveSession } from '../features/voice/liveSession';
import {
  createNativeAudio,
  isNativeAudioAvailable,
} from '../features/voice/nativeAudio';
import { createStripAdapter } from '../features/voice/stripAdapter';
import { logVoice } from '../features/voice/voiceLog';
import { runVoiceTool } from '../features/voice/voiceTools';
import { getSupabaseClient } from '../services/supabaseClient';
import { usePreferencesStore } from '../store/usePreferencesStore';

export type VoiceStatus =
  | 'idle'
  | 'preparing'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error';
export type VoiceBlockReason = 'disabled' | 'unsupported' | 'offline' | null;
export type VoiceErrorCode =
  | 'not_signed_in'
  | 'mic_denied'
  | 'token_failed'
  | 'connect_failed'
  | 'session_error'
  | 'offline';

interface VoiceTokenPayload {
  token?: string;
  model?: string;
  wsUrl?: string;
  expireTime?: string;
}

interface SupabaseVoiceClientLike {
  auth?: {
    getSession?: () => Promise<{
      data?: { session?: { access_token?: string } | null } | null;
      error?: unknown;
    }>;
  };
  functions?: {
    invoke: (
      functionName: string,
      options: { body: Record<string, unknown> }
    ) => Promise<{ data: VoiceTokenPayload | null; error: unknown }>;
  };
}

const IDLE_TIMEOUT_MS = 60_000;
const SESSION_CAP_MS = 8 * 60_000;
const TOKEN_TIMEOUT_MS = 8_000;

const VOICE_ENABLED =
  typeof process !== 'undefined' &&
  process.env.EXPO_PUBLIC_VOICE_ENABLED === 'true';

function isOnline(state: {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}): boolean {
  return Boolean(state.isConnected) && state.isInternetReachable !== false;
}

export function useVoiceAssistant() {
  const language = usePreferencesStore((s) => s.language);
  const adapter = useMemo(() => createStripAdapter(), []);

  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [errorCode, setErrorCode] = useState<VoiceErrorCode | null>(null);
  const [online, setOnline] = useState(true);
  const [userText, setUserText] = useState('');
  const [modelText, setModelText] = useState('');

  const sessionRef = useRef<LiveSession | null>(null);
  const startingRef = useRef(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const capTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const blockReason: VoiceBlockReason = !VOICE_ENABLED
    ? 'disabled'
    : Platform.OS !== 'android' || !isNativeAudioAvailable()
      ? 'unsupported'
      : !online
        ? 'offline'
        : null;

  const clearTimers = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (capTimer.current) clearTimeout(capTimer.current);
    idleTimer.current = null;
    capTimer.current = null;
  }, []);

  const stop = useCallback(
    (reason = 'user') => {
      clearTimers();
      const s = sessionRef.current;
      sessionRef.current = null;
      if (s) {
        logVoice('session_stop', { reason });
        s.stop(reason);
      }
      setStatus((cur) => (cur === 'error' ? cur : 'idle'));
      setUserText('');
      setModelText('');
    },
    [clearTimers]
  );

  const armIdleTimer = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => stop('idle_timeout'), IDLE_TIMEOUT_MS);
  }, [stop]);

  const fail = useCallback(
    (code: VoiceErrorCode, detail?: unknown) => {
      logVoice('error', { code, detail });
      clearTimers();
      sessionRef.current?.stop(code);
      sessionRef.current = null;
      setErrorCode(code);
      setStatus('error');
    },
    [clearTimers]
  );

  const start = useCallback(async () => {
    if (blockReason || startingRef.current || sessionRef.current) return;
    startingRef.current = true;
    setErrorCode(null);
    setStatus('preparing');

    try {
      const net = await NetInfo.fetch();
      if (!isOnline(net)) {
        setOnline(false);
        fail('offline');
        return;
      }

      if (Platform.OS === 'android') {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          fail('mic_denied');
          return;
        }
      }

      const supabase =
        getSupabaseClient() as unknown as SupabaseVoiceClientLike | null;
      if (!supabase?.auth?.getSession || !supabase.functions?.invoke) {
        fail('not_signed_in');
        return;
      }

      const { data: sess } = await supabase.auth.getSession();
      if (!sess?.session) {
        fail('not_signed_in');
        return;
      }

      const snap = adapter.snapshot();
      const invoke = supabase.functions.invoke('voice-live-token', {
        body: {
          language,
          outlets: snap.outlets.map((o) => ({
            channel: o.channel,
            name: o.name,
            bound: o.bound,
          })),
        },
      });
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('token_timeout')), TOKEN_TIMEOUT_MS)
      );
      const { data, error } = await Promise.race([invoke, timeout]);
      if (error || !data?.token) {
        fail('token_failed', error);
        return;
      }

      setStatus('connecting');
      const session = await startLiveSession({
        token: data.token,
        model: data.model ?? 'gemini-3.8-live',
        wsUrl: data.wsUrl,
        audio: createNativeAudio((m) => logVoice('native_audio_error', m)),
        onState: (s) => {
          if (s.speaking) setStatus('speaking');
          else if (s.listening) setStatus('listening');
        },
        onTranscript: (who, text) => {
          logVoice(who === 'user' ? 'heard' : 'said', text);
          if (who === 'user') setUserText((p) => (p + text).slice(-200));
          else setModelText((p) => (p + text).slice(-200));
        },
        onActivity: armIdleTimer,
        onToolCall: async (call) => {
          logVoice('tool_request', call);
          const result = await runVoiceTool(call, adapter);
          logVoice('tool_result', result);
          return result;
        },
        onError: (e) => logVoice('socket_error', e.message),
        onClose: (reason) => {
          logVoice('session_closed', { reason });
          if (sessionRef.current) {
            sessionRef.current = null;
            clearTimers();
            setStatus('idle');
          }
        },
      });

      sessionRef.current = session;
      setStatus('listening');
      armIdleTimer();
      capTimer.current = setTimeout(() => stop('session_cap'), SESSION_CAP_MS);
      logVoice('session_start', { language });
    } catch (err) {
      fail('connect_failed', err instanceof Error ? err.message : err);
    } finally {
      startingRef.current = false;
    }
  }, [adapter, armIdleTimer, blockReason, clearTimers, fail, language, stop]);

  // Internet is mandatory: track it, and drop the session if it disappears.
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const ok = isOnline(state);
      setOnline(ok);
      if (!ok && sessionRef.current) {
        stop('offline');
        setErrorCode('offline');
        setStatus('error');
      }
    });
    return unsub;
  }, [stop]);

  // Never keep the mic open in the background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && sessionRef.current) stop('background');
    });
    return () => sub.remove();
  }, [stop]);

  useEffect(() => () => stop('unmount'), [stop]);

  const stopUser = useCallback(() => stop('user'), [stop]);

  return {
    status,
    errorCode,
    blockReason,
    isActive:
      status === 'listening' ||
      status === 'speaking' ||
      status === 'connecting' ||
      status === 'preparing',
    userText,
    modelText,
    start,
    stop: stopUser,
  };
}
