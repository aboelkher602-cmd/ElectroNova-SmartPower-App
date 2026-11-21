import { Platform } from 'react-native';
import type { AppLanguage } from '../types';
import {
  sanitizeSpeechText,
  speakVoiceFeedback,
  stopVoiceFeedback,
} from './voiceFeedbackService';

export { sanitizeSpeechText };

export interface SpeakReplyOptions {
  /** Optional callback invoked right as audio/TTS playback begins. */
  onStart?: () => void;
  /** Skip cloud neural TTS and use local device speech directly (e.g., offline). */
  preferOffline?: boolean;
}

export type NeuralTtsProvider =
  | 'edge-neural'
  | 'azure-neural'
  | 'gemini-neural'
  | 'google-neural';

export interface NeuralTtsAudioPayload {
  bytes: Uint8Array;
  base64: string;
  mimeType: string;
  extension: 'wav' | 'mp3';
  provider: NeuralTtsProvider;
}

export type TtsFetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  }
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  arrayBuffer?: () => Promise<ArrayBuffer>;
}>;

interface ExpoAudioPlayerLike {
  play: () => void;
  pause: () => void;
  remove: () => void;
  volume?: number;
  playbackRate?: number;
  addListener: (
    event: 'playbackStatusUpdate',
    listener: (status: { didJustFinish?: boolean; playing?: boolean }) => void
  ) => { remove: () => void };
}

interface ExpoAudioModuleLike {
  setAudioModeAsync: (mode: {
    playsInSilentMode?: boolean;
    allowsRecording?: boolean;
    shouldRouteThroughEarpiece?: boolean;
    interruptionMode?: 'mixWithOthers' | 'doNotMix' | 'doNotMixPersistent' | 'duckOthers';
  }) => Promise<void>;
  createAudioPlayer: (
    source: { uri: string },
    options?: { updateInterval?: number }
  ) => ExpoAudioPlayerLike;
}

interface ExpoFileLike {
  uri: string;
  exists?: boolean;
  create: (options?: { overwrite?: boolean }) => void;
  write: (data: Uint8Array | string) => void | Promise<void>;
  delete: () => void;
}

interface ExpoFileSystemModuleLike {
  File: new (parent: unknown, name: string) => ExpoFileLike;
  Paths: { cache: unknown };
}

const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-2.5-flash-preview-tts',
] as const;
export const TTS_FETCH_TIMEOUT_MS = 5000;
const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

let activeSpeechToken = 0;
let activeAbortController: AbortController | null = null;
let activeNativePlayer: ExpoAudioPlayerLike | null = null;
let activeNativeSub: { remove: () => void } | null = null;
let activeTempFile: ExpoFileLike | null = null;
let activeWebAudio: { pause: () => void; src: string } | null = null;
let activeWatchdogTimer: ReturnType<typeof setTimeout> | null = null;

let ttsFetchOverride: TtsFetchLike | null = null;
let ttsPlaybackOverride:
  | ((
      payload: NeuralTtsAudioPayload,
      onStart?: () => void,
      onDone?: () => void
    ) => Promise<boolean>)
  | null = null;

/**
 * Test hook: inject a mock fetch implementation for neural TTS tests.
 */
export function setNeuralTtsFetchOverride(fn: TtsFetchLike | null): void {
  ttsFetchOverride = fn;
}

/**
 * Test hook: inject a mock audio playback handler for neural TTS tests.
 */
export function setNeuralTtsPlaybackOverride(
  fn:
    | ((
        payload: NeuralTtsAudioPayload,
        onStart?: () => void,
        onDone?: () => void
      ) => Promise<boolean>)
    | null
): void {
  ttsPlaybackOverride = fn;
}

function getGeminiApiKey(): string {
  return typeof process !== 'undefined'
    ? (process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '').trim()
    : '';
}

function getAzureSpeechConfig(): {
  key: string;
  region: string;
  arVoice: string;
  enVoice: string;
} {
  if (typeof process === 'undefined') {
    return {
      key: '',
      region: '',
      arVoice: 'ar-EG-SalmaNeural',
      enVoice: 'en-US-JennyNeural',
    };
  }
  return {
    key: (process.env.EXPO_PUBLIC_AZURE_SPEECH_KEY ?? '').trim(),
    region: (process.env.EXPO_PUBLIC_AZURE_SPEECH_REGION ?? '').trim(),
    arVoice:
      (process.env.EXPO_PUBLIC_AZURE_AR_VOICE ?? '').trim() ||
      'ar-EG-SalmaNeural',
    enVoice:
      (process.env.EXPO_PUBLIC_AZURE_EN_VOICE ?? '').trim() ||
      'en-US-JennyNeural',
  };
}

export function getEdgeSpeechConfig(): {
  arVoice: string;
  enVoice: string;
  customUrl: string;
} {
  if (typeof process === 'undefined') {
    return {
      arVoice: 'ar-EG-SalmaNeural',
      enVoice: 'en-US-JennyNeural',
      customUrl: '',
    };
  }
  return {
    arVoice:
      (process.env.EXPO_PUBLIC_AR_VOICE ?? '').trim() ||
      (process.env.EXPO_PUBLIC_AZURE_AR_VOICE ?? '').trim() ||
      'ar-EG-SalmaNeural',
    enVoice:
      (process.env.EXPO_PUBLIC_EN_VOICE ?? '').trim() ||
      (process.env.EXPO_PUBLIC_AZURE_EN_VOICE ?? '').trim() ||
      'en-US-JennyNeural',
    customUrl: (process.env.EXPO_PUBLIC_EDGE_TTS_URL ?? '').trim(),
  };
}

/**
 * Splits text into conversational phrases (<= maxLen characters) along sentence and
 * clause punctuation boundaries to prevent single-request payload limits.
 */
export function splitTextForTts(text: string, maxLen = 180): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const sentences = text.split(/([.،؟!?\n]+)/);
  let current = '';
  for (const part of sentences) {
    if ((current + part).length <= maxLen) {
      current += part;
    } else {
      if (current.trim()) chunks.push(current.trim());
      if (part.length <= maxLen) {
        current = part;
      } else {
        const words = part.split(' ');
        for (const word of words) {
          if ((current + ' ' + word).length <= maxLen) {
            current += (current ? ' ' : '') + word;
          } else {
            if (current.trim()) chunks.push(current.trim());
            current = word;
          }
        }
      }
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length > 0 ? chunks : [text.slice(0, maxLen)];
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  let padding = 0;
  if (clean.endsWith('==')) padding = 2;
  else if (clean.endsWith('=')) padding = 1;

  const byteLen = Math.max(0, Math.floor((len * 3) / 4) - padding);
  const out = new Uint8Array(byteLen);
  let outIdx = 0;

  for (let i = 0; i < len; i += 4) {
    const a = BASE64_CHARS.indexOf(clean[i]);
    const b = BASE64_CHARS.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);

    const triplet = (a << 18) | (b << 12) | (c << 6) | d;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triplet & 0xff;
  }

  return out;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

/**
 * Wraps raw signed 16-bit little-endian mono PCM bytes into a playable RIFF/WAVE buffer.
 */
function pcm16ToWavBytes(pcmBytes: Uint8Array, sampleRate = 24000): Uint8Array {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const headerSize = 44;
  const wav = new Uint8Array(headerSize + pcmBytes.length);
  const view = new DataView(wav.buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      wav[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, pcmBytes.length, true);
  wav.set(pcmBytes, headerSize);

  return wav;
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function probeOptionalNativeModule(moduleName: string): unknown | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const core = require('expo-modules-core') as
      | { requireOptionalNativeModule?: (name: string) => unknown }
      | undefined;
    if (typeof core?.requireOptionalNativeModule === 'function') {
      return core.requireOptionalNativeModule(moduleName) ?? null;
    }
  } catch {
    // Unavailable in headless Node test environments
  }
  return null;
}

function getExpoAudioModule(): ExpoAudioModuleLike | null {
  try {
    if (Platform.OS !== 'web' && !probeOptionalNativeModule('ExpoAudio')) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-audio') as ExpoAudioModuleLike | undefined;
    if (
      mod &&
      typeof mod.createAudioPlayer === 'function' &&
      typeof mod.setAudioModeAsync === 'function'
    ) {
      return mod;
    }
  } catch {
    // Unavailable in Node tests or legacy runtimes without expo-audio native build
  }
  return null;
}

function getExpoFileSystemModule(): ExpoFileSystemModuleLike | null {
  try {
    if (Platform.OS !== 'web' && !probeOptionalNativeModule('FileSystem')) {
      return null;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-file-system') as
      | ExpoFileSystemModuleLike
      | undefined;
    if (mod && typeof mod.File === 'function' && mod.Paths?.cache) {
      return mod;
    }
  } catch {
    // Unavailable in Node tests or web without native expo-file-system
  }
  return null;
}

function cleanupActiveAudioResources(): void {
  if (activeWatchdogTimer !== null) {
    clearTimeout(activeWatchdogTimer);
    activeWatchdogTimer = null;
  }
  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // ignore abort errors
    }
    activeAbortController = null;
  }
  if (activeNativeSub) {
    try {
      activeNativeSub.remove();
    } catch {
      // ignore
    }
    activeNativeSub = null;
  }
  if (activeNativePlayer) {
    try {
      activeNativePlayer.pause();
      activeNativePlayer.remove();
    } catch {
      // ignore
    }
    activeNativePlayer = null;
  }
  if (activeTempFile) {
    try {
      activeTempFile.delete();
    } catch {
      // ignore cache cleanup failures
    }
    activeTempFile = null;
  }
  if (activeWebAudio) {
    try {
      activeWebAudio.pause();
      activeWebAudio.src = '';
    } catch {
      // ignore
    }
    activeWebAudio = null;
  }
}

async function synthesizeAzureNeuralSpeech(
  cleanText: string,
  language: AppLanguage,
  fetchImpl: TtsFetchLike,
  signal?: AbortSignal
): Promise<NeuralTtsAudioPayload | null> {
  const azure = getAzureSpeechConfig();
  if (!azure.key || !azure.region) return null;

  const voiceName = language === 'ar' ? azure.arVoice : azure.enVoice;
  const xmlLang = language === 'ar' ? 'ar-EG' : 'en-US';
  const ssml = `<speak version='1.0' xml:lang='${xmlLang}'><voice name='${voiceName}'><prosody rate='1.0' pitch='0%'>${escapeXml(cleanText)}</prosody></voice></speak>`;

  try {
    const res = await fetchImpl(
      `https://${encodeURIComponent(azure.region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
      {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': azure.key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        },
        body: ssml,
        signal,
      }
    );

    if (!res.ok || typeof res.arrayBuffer !== 'function') {
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length === 0) return null;

    return {
      bytes,
      base64: uint8ArrayToBase64(bytes),
      mimeType: 'audio/mpeg',
      extension: 'mp3',
      provider: 'azure-neural',
    };
  } catch {
    return null;
  }
}

/**
 * Synthesizes speech using a direct, zero-key, high-speed Egyptian Arabic Neural voice
 * (Edge Neural `ar-EG-SalmaNeural` / `ar-EG-ShakirNeural` / StreamElements / Google Neural Arabic TTS)
 * returning MP3 audio bytes with zero quota or API keys required.
 */
export async function synthesizeEdgeNeuralSpeech(
  cleanText: string,
  language: AppLanguage,
  fetchImpl: TtsFetchLike,
  signal?: AbortSignal
): Promise<NeuralTtsAudioPayload | null> {
  const edgeCfg = getEdgeSpeechConfig();
  const voice = language === 'ar' ? edgeCfg.arVoice : edgeCfg.enVoice;

  // 1. Try custom Edge TTS URL or StreamElements zero-key endpoint
  const candidateUrls: string[] = [];
  if (edgeCfg.customUrl) {
    candidateUrls.push(
      `${edgeCfg.customUrl}?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(cleanText)}`
    );
  }
  candidateUrls.push(
    `https://api.streamelements.com/kappa/v2/speech?voice=${encodeURIComponent(voice)}&text=${encodeURIComponent(cleanText)}`
  );

  for (const url of candidateUrls) {
    if (signal?.aborted) return null;
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'audio/mpeg, audio/mp3, audio/wav, */*',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0',
        },
        signal,
      });

      if (res.ok && typeof res.arrayBuffer === 'function') {
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        if (bytes.length > 0) {
          return {
            bytes,
            base64: uint8ArrayToBase64(bytes),
            mimeType: 'audio/mpeg',
            extension: 'mp3',
            provider: 'edge-neural',
          };
        }
      }
    } catch {
      // Continue to next candidate
    }
  }

  // 2. Direct high-speed zero-key Google Neural Arabic TTS HTTP stream
  try {
    if (signal?.aborted) return null;
    const targetLang = language === 'ar' ? 'ar' : 'en';
    const chunks = splitTextForTts(cleanText, 180);
    const audioBuffers: Uint8Array[] = [];

    for (const chunk of chunks) {
      if (signal?.aborted) return null;
      const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(targetLang)}&client=tw-ob&q=${encodeURIComponent(chunk)}`;
      const res = await fetchImpl(ttsUrl, {
        method: 'GET',
        headers: {
          Accept: 'audio/mpeg, audio/mp3, */*',
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36',
        },
        signal,
      });

      if (!res.ok || typeof res.arrayBuffer !== 'function') {
        return null;
      }

      const buf = await res.arrayBuffer();
      const chunkBytes = new Uint8Array(buf);
      if (chunkBytes.length === 0) return null;
      audioBuffers.push(chunkBytes);
    }

    if (audioBuffers.length === 1) {
      const bytes = audioBuffers[0];
      return {
        bytes,
        base64: uint8ArrayToBase64(bytes),
        mimeType: 'audio/mpeg',
        extension: 'mp3',
        provider: 'edge-neural',
      };
    }

    if (audioBuffers.length > 1) {
      const totalLen = audioBuffers.reduce((sum, b) => sum + b.length, 0);
      const combined = new Uint8Array(totalLen);
      let offset = 0;
      for (const b of audioBuffers) {
        combined.set(b, offset);
        offset += b.length;
      }
      return {
        bytes: combined,
        base64: uint8ArrayToBase64(combined),
        mimeType: 'audio/mpeg',
        extension: 'mp3',
        provider: 'edge-neural',
      };
    }
  } catch {
    // Continue to next candidate
  }

  return null;
}

async function synthesizeGeminiNeuralSpeech(
  cleanText: string,
  language: AppLanguage,
  fetchImpl: TtsFetchLike,
  signal?: AbortSignal
): Promise<NeuralTtsAudioPayload | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const voiceName = language === 'ar' ? 'Aoede' : 'Aoede';

  for (const model of GEMINI_TTS_MODELS) {
    if (signal?.aborted) return null;
    try {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: cleanText }] }],
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName },
                },
              },
            },
          }),
          signal,
        }
      );

      if (!res.ok) {
        if (res.status === 503 || res.status === 429 || signal?.aborted) {
          return null;
        }
        continue;
      }

      const payload = (await res.json()) as {
        candidates?: {
          content?: {
            parts?: {
              inlineData?: { mimeType?: string; data?: string };
            }[];
          };
        }[];
      };

      const inlineData = payload?.candidates?.[0]?.content?.parts?.find(
        (p) => p?.inlineData?.data
      )?.inlineData;
      if (!inlineData?.data) continue;

      const rawMime = (inlineData.mimeType ?? 'audio/wav').toLowerCase();
      const rawBytes = base64ToUint8Array(inlineData.data);
      if (rawBytes.length === 0) continue;

      if (rawMime.includes('audio/l16') || rawMime.includes('pcm')) {
        const rateMatch = rawMime.match(/rate=(\d+)/);
        const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
        const wavBytes = pcm16ToWavBytes(rawBytes, sampleRate);
        return {
          bytes: wavBytes,
          base64: uint8ArrayToBase64(wavBytes),
          mimeType: 'audio/wav',
          extension: 'wav',
          provider: 'gemini-neural',
        };
      }

      const isMp3 = rawMime.includes('mpeg') || rawMime.includes('mp3');
      return {
        bytes: rawBytes,
        base64: inlineData.data,
        mimeType: isMp3 ? 'audio/mpeg' : 'audio/wav',
        extension: isMp3 ? 'mp3' : 'wav',
        provider: 'gemini-neural',
      };
    } catch {
      // Try next neural TTS model or fall back gracefully
    }
  }

  return null;
}

async function playNeuralPayload(
  payload: NeuralTtsAudioPayload,
  token: number,
  onStart?: () => void,
  onDone?: () => void
): Promise<boolean> {
  if (ttsPlaybackOverride) {
    return ttsPlaybackOverride(payload, onStart, onDone);
  }

  // Web HTML5 Audio playback
  if (Platform.OS === 'web') {
    const AudioCtor = (
      globalThis as unknown as {
        Audio?: new (src: string) => {
          play: () => Promise<void>;
          pause: () => void;
          src: string;
          onplay: (() => void) | null;
          onended: (() => void) | null;
          onerror: (() => void) | null;
        };
      }
    ).Audio;

    if (typeof AudioCtor !== 'function') {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      if (activeSpeechToken !== token) {
        resolve(true);
        return;
      }

      const audio = new AudioCtor(
        `data:${payload.mimeType};base64,${payload.base64}`
      );
      activeWebAudio = audio;

      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (activeWebAudio === audio) {
          activeWebAudio = null;
        }
        if (ok) {
          onDone?.();
        }
        resolve(ok);
      };

      audio.onplay = () => {
        if (activeSpeechToken === token) {
          onStart?.();
        }
      };
      audio.onended = () => done(true);
      audio.onerror = () => done(false);

      audio.play().catch(() => done(false));
    });
  }

  // Native Android / iOS playback via Expo SDK 58 `expo-audio` + `expo-file-system`
  const audioMod = getExpoAudioModule();
  const fsMod = getExpoFileSystemModule();
  if (!audioMod || !fsMod) {
    return false;
  }

  try {
    await audioMod.setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: true,
      shouldRouteThroughEarpiece: false,
      interruptionMode: 'duckOthers',
    });

    if (activeSpeechToken !== token) {
      return true;
    }

    const tempFile = new fsMod.File(
      fsMod.Paths.cache,
      `electronova-neural-tts-${token}.${payload.extension}`
    );
    tempFile.create({ overwrite: true });
    await tempFile.write(payload.bytes);

    if (activeSpeechToken !== token) {
      try {
        tempFile.delete();
      } catch {
        // ignore
      }
      return true;
    }

    activeTempFile = tempFile;
    const player = audioMod.createAudioPlayer(
      { uri: tempFile.uri },
      { updateInterval: 100 }
    );
    try {
      player.volume = 1.0;
      player.playbackRate = 1.0;
    } catch {
      // Ignore if platform player treats volume/rate as read-only before load
    }
    activeNativePlayer = player;

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let started = false;

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (activeWatchdogTimer !== null) {
          clearTimeout(activeWatchdogTimer);
          activeWatchdogTimer = null;
        }
        if (activeNativeSub) {
          try {
            activeNativeSub.remove();
          } catch {
            // ignore
          }
          activeNativeSub = null;
        }
        if (activeNativePlayer === player) {
          try {
            player.pause();
            player.remove();
          } catch {
            // ignore
          }
          activeNativePlayer = null;
        }
        if (activeTempFile === tempFile) {
          try {
            tempFile.delete();
          } catch {
            // ignore
          }
          activeTempFile = null;
        }
        if (ok) {
          onDone?.();
        }
        resolve(ok);
      };

      activeNativeSub = player.addListener('playbackStatusUpdate', (status) => {
        if (activeSpeechToken !== token) {
          finish(true);
          return;
        }
        if (status?.playing && !started) {
          started = true;
          onStart?.();
        }
        if (status?.didJustFinish) {
          finish(true);
        }
      });

      // Watchdog fallback so hands-free loop can never hang if OS drops didJustFinish
      activeWatchdogTimer = setTimeout(() => {
        finish(true);
      }, 30000);

      try {
        player.play();
        if (!started && activeSpeechToken === token) {
          started = true;
          onStart?.();
        }
      } catch {
        finish(false);
      }
    });
  } catch {
    cleanupActiveAudioResources();
    return false;
  }
}

/**
 * Speaks an assistant reply with natural human cloud neural TTS:
 * 1. Azure Neural (`ar-EG-SalmaNeural`/`en-US-JennyNeural` when configured)
 * 2. Direct Zero-Key Egyptian Neural TTS (Edge Neural / StreamElements / Google Neural Arabic TTS)
 * 3. Gemini Neural TTS (`gemini-3.8-flash-lite-tts`) as secondary cloud fallback
 * All played with volume: 1.0 through the main speaker via `expo-audio` (or Web Audio),
 * falling back to sanitized local device `expo-speech` ONLY when completely offline
 * or if all cloud neural endpoints fail.
 */
export async function speakReply(
  text: string,
  language: AppLanguage,
  onDone?: () => void,
  options?: SpeakReplyOptions
): Promise<void> {
  const token = ++activeSpeechToken;
  cleanupActiveAudioResources();
  await stopVoiceFeedback();

  let finished = false;
  const finishOnce = () => {
    if (finished) return;
    finished = true;
    try {
      onDone?.();
    } catch {
      // Ignore listener callback errors during unmount
    }
  };

  const cleanText = sanitizeSpeechText(text);
  if (!cleanText) {
    finishOnce();
    return;
  }

  const fetchImpl: TtsFetchLike | null =
    ttsFetchOverride ??
    (typeof globalThis.fetch === 'function'
      ? (globalThis.fetch as unknown as TtsFetchLike)
      : null);

  if (!options?.preferOffline && fetchImpl) {
    const controller =
      typeof AbortController !== 'undefined' ? new AbortController() : null;
    activeAbortController = controller;
    const timeoutId = controller
      ? setTimeout(() => controller.abort(), TTS_FETCH_TIMEOUT_MS)
      : null;

    try {
      const payload =
        (await synthesizeAzureNeuralSpeech(
          cleanText,
          language,
          fetchImpl,
          controller?.signal
        )) ??
        (await synthesizeEdgeNeuralSpeech(
          cleanText,
          language,
          fetchImpl,
          controller?.signal
        )) ??
        (await synthesizeGeminiNeuralSpeech(
          cleanText,
          language,
          fetchImpl,
          controller?.signal
        ));

      if (timeoutId !== null) clearTimeout(timeoutId);
      if (activeAbortController === controller) {
        activeAbortController = null;
      }

      if (activeSpeechToken !== token) {
        finishOnce();
        return;
      }

      if (payload) {
        const played = await playNeuralPayload(
          payload,
          token,
          () => {
            if (activeSpeechToken === token) {
              try {
                options?.onStart?.();
              } catch {
                // ignore
              }
            }
          },
          finishOnce
        );

        if (played) {
          finishOnce();
          return;
        }
      }
    } catch {
      if (timeoutId !== null) clearTimeout(timeoutId);
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
    }
  }

  if (activeSpeechToken !== token) {
    finishOnce();
    return;
  }

  // Fallback ONLY when offline or neural TTS unavailable/failed
  try {
    await speakVoiceFeedback(cleanText, language, {
      onStart: () => {
        if (activeSpeechToken === token) {
          try {
            options?.onStart?.();
          } catch {
            // ignore
          }
        }
      },
      onDone: finishOnce,
      onStopped: finishOnce,
      onError: finishOnce,
    });
  } catch {
    finishOnce();
  }
}

/**
 * Safely checks `requireOptionalNativeModule('ExpoSpeechRecognition')` from
 * `expo-modules-core` FIRST before ever executing `require('expo-speech-recognition')`,
 * so Expo Go or outdated native binaries NEVER trigger `requireNativeModule`
 * and never show a fatal red screen. Returns `null` when unavailable so text
 * chat + TTS continue working seamlessly.
 */
export function resolveSpeechRecognitionModule<
  T extends {
    start: (...args: never[]) => unknown;
    stop: (...args: never[]) => unknown;
    requestPermissionsAsync: (...args: never[]) => unknown;
    isRecognitionAvailable?: () => boolean;
  },
>(options?: {
  probeNativeModule?: (name: string) => unknown | null;
  loadPackage?: () => unknown;
  platformOS?: string;
}): T | null {
  try {
    const os = options?.platformOS ?? Platform.OS;
    const probe = options?.probeNativeModule ?? probeOptionalNativeModule;

    // On native platforms, verify native module registration BEFORE requiring the package
    if (os !== 'web') {
      const optionalNative = probe('ExpoSpeechRecognition');
      if (!optionalNative) {
        return null;
      }
    }

    const pkg = (
      options?.loadPackage
        ? options.loadPackage()
        : // eslint-disable-next-line @typescript-eslint/no-require-imports
          require('expo-speech-recognition')
    ) as { ExpoSpeechRecognitionModule?: T } | undefined;

    const mod = pkg?.ExpoSpeechRecognitionModule;
    if (
      mod &&
      typeof mod.start === 'function' &&
      typeof mod.stop === 'function' &&
      typeof mod.requestPermissionsAsync === 'function'
    ) {
      if (
        os === 'web' &&
        typeof mod.isRecognitionAvailable === 'function' &&
        !mod.isRecognitionAvailable()
      ) {
        return null;
      }
      return mod;
    }
  } catch {
    // Expected in Expo Go / headless test environments where native module is absent
  }
  return null;
}

/**
 * Immediately interrupts any in-flight cloud neural TTS fetch, active `expo-audio`
 * or Web audio playback, and local `expo-speech` engine (supports instant barge-in).
 */
export async function stopSpeaking(): Promise<void> {
  activeSpeechToken += 1;
  cleanupActiveAudioResources();
  try {
    await stopVoiceFeedback();
  } catch {
    // Ignore errors when TTS engine is unavailable or already idle
  }
}
