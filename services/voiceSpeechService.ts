import type { AppLanguage } from '../types';
import {
  speakVoiceFeedback,
  stopVoiceFeedback,
} from './voiceFeedbackService';

export interface SpeakReplyOptions {
  /** Optional callback invoked right as native TTS begins speaking. */
  onStart?: () => void;
}

/**
 * Safely speaks an AI assistant reply out loud using the device's native
 * `expo-speech` engine (Egyptian/Arabic or English prosody via `voiceFeedbackService`).
 * Never throws in Web, Expo Go, or Node test environments when TTS is unavailable,
 * and guarantees `onDone` fires at most once when playback ends, stops, or is skipped.
 */
export async function speakReply(
  text: string,
  language: AppLanguage,
  onDone?: () => void,
  options?: SpeakReplyOptions
): Promise<void> {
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

  const trimmed = text.trim();
  if (!trimmed) {
    finishOnce();
    return;
  }

  try {
    await speakVoiceFeedback(trimmed, language, {
      onStart: () => {
        try {
          options?.onStart?.();
        } catch {
          // Ignore UI state callback errors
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
 * Safely stops any active native TTS playback without throwing if TTS is unavailable.
 */
export async function stopSpeaking(): Promise<void> {
  try {
    await stopVoiceFeedback();
  } catch {
    // Ignore errors when TTS engine is unavailable or already idle
  }
}
