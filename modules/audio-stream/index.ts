import { requireNativeModule } from 'expo-modules-core';

type Sub = { remove(): void };

export type AudioStreamNative = {
  start(): Promise<void>;
  stop(): Promise<void>;
  play(base64Pcm24k: string): void;
  flush(): void;
  isRunning(): boolean;
  addListener(event: 'onAudioChunk', cb: (e: { data: string }) => void): Sub;
  addListener(event: 'onError', cb: (e: { code: number; message: string }) => void): Sub;
};

let cached: AudioStreamNative | null | undefined;

/** Returns null when the native module is missing (Expo Go, iOS, or a build made before adding it). */
export function getAudioStreamNative(): AudioStreamNative | null {
  if (cached !== undefined) return cached;
  try {
    cached = requireNativeModule<AudioStreamNative>('AudioStream');
  } catch {
    cached = null;
  }
  return cached;
}
