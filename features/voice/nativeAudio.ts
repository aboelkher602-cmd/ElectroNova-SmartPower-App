import { getAudioStreamNative } from '../../modules/audio-stream';
import type { AudioIO } from './liveSession';

export function isNativeAudioAvailable(): boolean {
  return getAudioStreamNative() !== null;
}

/** AudioIO backed by the local `audio-stream` Expo module (Android only). */
export function createNativeAudio(onNativeError?: (message: string) => void): AudioIO {
  const native = getAudioStreamNative();
  if (!native) throw new Error('audio_module_missing');

  let errSub: { remove(): void } | null = null;

  return {
    async start() {
      errSub?.remove();
      errSub = native.addListener('onError', (e) => onNativeError?.(e.message));
      await native.start();
    },
    async stop() {
      errSub?.remove();
      errSub = null;
      await native.stop();
    },
    play: (b64) => native.play(b64),
    flush: () => native.flush(),
    onChunk(cb) {
      const sub = native.addListener('onAudioChunk', (e) => cb(e.data));
      return () => sub.remove();
    }
  };
}
