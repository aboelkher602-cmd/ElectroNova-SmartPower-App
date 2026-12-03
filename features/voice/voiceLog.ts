/** Tiny ring buffer so every heard / requested / executed step can be inspected (e.g. from the diagnostics screen). */
export type VoiceLogEntry = { t: number; kind: string; data?: unknown };

const MAX = 200;
const buffer: VoiceLogEntry[] = [];

export function logVoice(kind: string, data?: unknown) {
  buffer.push({ t: Date.now(), kind, data });
  if (buffer.length > MAX) buffer.shift();
  console.info(`[voice] ${kind}`, data ?? '');
}

export function getVoiceLog(): VoiceLogEntry[] {
  return buffer.slice();
}

export function clearVoiceLog() {
  buffer.length = 0;
}
