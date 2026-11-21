import type { AppLanguage, Outlet } from '../types';
import {
  detectVoiceLanguage,
  parseVoiceCommand,
} from './voiceCommandService';

export const MAX_AI_HISTORY_TURNS = 4;

const GEMINI_ENDPOINT_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const GEMINI_REQUEST_TIMEOUT_MS = 12000;

export interface AiVoiceOutletInput {
  id: number;
  name: string;
  isOn: boolean;
  isCritical?: boolean;
}

export interface AiConversationTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiVoiceAction {
  channel: 1 | 2 | 3 | 4;
  state: 'ON' | 'OFF';
}

export interface AiVoiceIntentRequest {
  transcript: string;
  outlets: AiVoiceOutletInput[];
  language: 'ar' | 'en';
  history?: AiConversationTurn[];
  /** Explicit offline hint (e.g. strip offline simulation or no network). */
  isOffline?: boolean;
}

export interface AiVoiceIntentResponse {
  understood: boolean;
  actions: AiVoiceAction[];
  reply: string;
  followUpExpected: boolean;
  requiresCriticalConfirm: boolean;
  /** Optional metadata indicating which engine produced the decision. */
  source?: 'gemini' | 'local';
  /** True when user asked to close/end the voice conversation. */
  dismiss?: boolean;
}

export type AiFetchLike = (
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
}>;

let aiFetchOverride: AiFetchLike | null = null;
let geminiApiKeyOverride: string | null | undefined = undefined;

/**
 * Test hook: inject a mock fetch implementation for deterministic unit tests.
 */
export function setAiFetchOverride(fetchFn: AiFetchLike | null): void {
  aiFetchOverride = fetchFn;
}

/**
 * Test hook: override `EXPO_PUBLIC_GEMINI_API_KEY` (`undefined` restores env lookup).
 */
export function setGeminiApiKeyOverride(key: string | null | undefined): void {
  geminiApiKeyOverride = key;
}

/**
 * Reads `EXPO_PUBLIC_GEMINI_API_KEY` using direct member access so Expo/Babel
 * `inline-env-vars` bundles the literal key cleanly in production builds.
 */
export function getGeminiApiKey(): string {
  if (geminiApiKeyOverride !== undefined) {
    return (geminiApiKeyOverride ?? '').trim();
  }
  return typeof process !== 'undefined'
    ? (process.env.EXPO_PUBLIC_GEMINI_API_KEY ?? '').trim()
    : '';
}

/**
 * Converts live Zustand `Outlet[]` models to the compact payload expected by
 * the Cloud AI Voice engine.
 */
export function mapOutletsToAiInput(outlets: Outlet[]): AiVoiceOutletInput[] {
  return [...outlets]
    .sort((a, b) => a.order - b.order)
    .map((outlet) => ({
      id: outlet.channelNumber,
      name: outlet.name,
      isOn: outlet.isOn,
      isCritical: outlet.settings.protectedFromMasterOff,
    }));
}

/**
 * Keeps only the most recent non-empty conversation turns (up to `maxTurns`).
 */
export function trimConversationHistory(
  history?: AiConversationTurn[],
  maxTurns: number = MAX_AI_HISTORY_TURNS
): AiConversationTurn[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  const cleaned = history.filter(
    (turn) =>
      turn &&
      (turn.role === 'user' || turn.role === 'assistant') &&
      typeof turn.text === 'string' &&
      turn.text.trim().length > 0
  );
  return cleaned.slice(-Math.max(1, maxTurns));
}

function toPseudoOutlets(inputs: AiVoiceOutletInput[]): Outlet[] {
  return inputs.map((item, idx) => {
    const ch =
      item.id === 1 || item.id === 2 || item.id === 3 || item.id === 4
        ? item.id
        : ((idx + 1) as 1 | 2 | 3 | 4);
    return {
      id: `ch-${ch}`,
      channelNumber: ch,
      order: idx,
      name: item.name,
      category: 'General',
      icon: 'plug',
      accentColor: 'cyan',
      isOn: Boolean(item.isOn),
      commandStatus: 'idle',
      lastError: null,
      lastChangedAt: '',
      settings: {
        confirmBeforeOff: false,
        protectedFromMasterOff: Boolean(item.isCritical),
        powerRestoreBehavior: 'last-state',
      },
    };
  });
}

/**
 * Fast local deterministic matcher used when offline, when `EXPO_PUBLIC_GEMINI_API_KEY`
 * is absent, or if Gemini cannot be reached.
 */
export function resolveLocalFallbackIntent(
  request: AiVoiceIntentRequest
): AiVoiceIntentResponse {
  const lang: AppLanguage = detectVoiceLanguage(
    request.transcript,
    request.language
  );
  const isAr = lang === 'ar';
  const pseudoOutlets = toPseudoOutlets(request.outlets);
  const parsed = parseVoiceCommand(request.transcript, pseudoOutlets, lang);

  if (!parsed.ok) {
    return {
      understood: false,
      actions: [],
      reply: isAr
        ? 'مقدرتش أفهم المقصد بدقة. ممكن تقول اسم المقبس وتشغّله أو تفصله؟'
        : "I didn't catch that clearly. Please mention the outlet name and whether to turn it on or off.",
      followUpExpected: true,
      requiresCriticalConfirm: false,
      source: 'local',
    };
  }

  if (parsed.kind === 'dismiss') {
    return {
      understood: true,
      actions: [],
      reply: isAr
        ? 'تمام، تحت أمرك في أي وقت.'
        : 'All set! Let me know anytime you need help.',
      followUpExpected: false,
      requiresCriticalConfirm: false,
      source: 'local',
      dismiss: true,
    };
  }

  if (parsed.kind === 'master') {
    const targetState: 'ON' | 'OFF' = parsed.action ? 'ON' : 'OFF';
    const criticalNames = request.outlets
      .filter((o) => o.isCritical)
      .map((o) => o.name);

    const candidateOutlets =
      targetState === 'OFF'
        ? request.outlets.filter((o) => !o.isCritical)
        : request.outlets;

    const actions: AiVoiceAction[] = candidateOutlets
      .filter(
        (o): o is AiVoiceOutletInput & { id: 1 | 2 | 3 | 4 } =>
          o.id === 1 || o.id === 2 || o.id === 3 || o.id === 4
      )
      .map((o) => ({
        channel: o.id,
        state: targetState,
      }));

    if (targetState === 'ON') {
      return {
        understood: true,
        actions,
        reply: isAr
          ? 'حاضر، شغّلتلك كل المقابس. تحب أعمل حاجة تانية؟'
          : 'Done, all outlets are now turned on. Need anything else?',
        followUpExpected: false,
        requiresCriticalConfirm: false,
        source: 'local',
      };
    }

    const reply =
      criticalNames.length > 0
        ? isAr
          ? `فصلت الأجهزة غير الأساسية، وسيبت ${criticalNames.join(' و ')} شغال بأمان.`
          : `Turned off non-essential outlets and kept ${criticalNames.join(', ')} safely on.`
        : isAr
          ? 'تمام، قفلت كل المقابس.'
          : 'All outlets have been turned off.';

    return {
      understood: true,
      actions,
      reply,
      followUpExpected: false,
      requiresCriticalConfirm: false,
      source: 'local',
    };
  }

  // Single outlet matched
  const targetChannel = parsed.outlet.channelNumber;
  const matchedMeta = request.outlets.find((o) => o.id === targetChannel);
  const isCritical = Boolean(
    matchedMeta?.isCritical ?? parsed.outlet.settings.protectedFromMasterOff
  );
  const targetState: 'ON' | 'OFF' = parsed.action ? 'ON' : 'OFF';

  if (targetState === 'OFF' && isCritical) {
    return {
      understood: true,
      actions: [{ channel: targetChannel, state: 'OFF' }],
      reply: isAr
        ? `${parsed.outlet.name} جهاز أساسي محمي. متأكد إنك عايز تفصله؟`
        : `${parsed.outlet.name} is marked as a critical device. Are you sure you want to turn it off?`,
      followUpExpected: true,
      requiresCriticalConfirm: true,
      source: 'local',
    };
  }

  return {
    understood: true,
    actions: [{ channel: targetChannel, state: targetState }],
    reply: isAr
      ? targetState === 'ON'
        ? `تمام، شغّلت ${parsed.outlet.name}.`
        : `تمام، فصلت ${parsed.outlet.name}.`
      : targetState === 'ON'
        ? `Turned on ${parsed.outlet.name}.`
        : `Turned off ${parsed.outlet.name}.`,
    followUpExpected: false,
    requiresCriticalConfirm: false,
    source: 'local',
  };
}

function buildSystemInstruction(request: AiVoiceIntentRequest): string {
  const outletSummary = request.outlets
    .map(
      (o) =>
        `- channel ${o.id}: "${o.name}" | currently ${o.isOn ? 'ON' : 'OFF'} | isCritical: ${Boolean(o.isCritical)}`
    )
    .join('\n');

  const preferredLangLabel =
    request.language === 'ar'
      ? 'Warm colloquial Egyptian Arabic (مصري طبيعي مختصر ومفهوم) by default unless the user writes/speaks in English'
      : 'Friendly, concise natural English by default unless the user writes/speaks in Arabic';

  return [
    'You are ElectroNova SmartPower AI Assistant — an intelligent, warm voice assistant controlling a 4-channel smart power strip.',
    'You understand Egyptian colloquial Arabic (مصري), Modern Standard Arabic, English, and Arabizi/mixed speech, including indirect/situational intent (e.g., "الجو ضلمة" -> turn on lamp/lighting; "أنا رايح أنام" or "عايز أنام" -> turn off lights/monitors while keeping critical devices like Wi-Fi Router on; "أووف الكافيه" / "حضر القهوة" -> coffee maker; "افصل كله ما عدا النت" -> turn off everything except router).',
    '',
    'Connected power strip channels:',
    outletSummary,
    '',
    'CRITICAL SAFETY RULES:',
    '1. If the user asks a broad "turn off everything / اطفي الكل / أنا نازل / رايح أنام" command, EXCLUDE channels where isCritical is true (unless explicitly named), and reassure the user in `reply` that the critical device stayed on.',
    '2. If the user EXPLICITLY asks to turn OFF a channel where isCritical is true (for example "اطفي الراوتر"), and the conversation history shows they have NOT yet confirmed it, set `requiresCriticalConfirm: true`, `followUpExpected: true`, include `[{"channel": <id>, "state": "OFF"}]` in `actions`, and ask briefly for confirmation in `reply`.',
    '3. If the previous assistant turn asked for confirmation and the user just confirmed ("أيوه", "نعم", "أكيد", "yes", "do it"), emit the confirmed `actions` with `requiresCriticalConfirm: false` and `followUpExpected: false`.',
    '4. If the user declines or says they are done ("لا تمام كده", "خلاص شكرا", "no thanks", "done"), return `actions: []`, a brief polite closing `reply`, and `followUpExpected: false`.',
    '5. Never invent channel numbers outside 1, 2, 3, 4 or hardware outlets that do not exist.',
    '',
    `Reply language & style: ${preferredLangLabel}. Keep replies concise (1-2 natural spoken sentences suitable for TTS, no markdown symbols, emojis, or bullet lists).`,
    'Set `followUpExpected: true` whenever you ask a clarifying question, propose another helpful action, or request critical confirmation.',
    '',
    'Respond STRICTLY with valid JSON matching this exact schema:',
    '{"understood": boolean, "actions": [{"channel": 1|2|3|4, "state": "ON"|"OFF"}], "reply": string, "followUpExpected": boolean, "requiresCriticalConfirm": boolean}',
  ].join('\n');
}

function stripJsonCodeFences(rawText: string): string {
  const trimmed = rawText.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function extractGeminiResponseText(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const candidates = (
    payload as {
      candidates?: {
        content?: { parts?: { text?: string }[] };
      }[];
    }
  ).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const parts = candidates[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  for (const part of parts) {
    if (typeof part?.text === 'string' && part.text.trim()) {
      return part.text.trim();
    }
  }
  return null;
}

function normalizeGeminiPayload(
  rawJson: unknown,
  outlets: AiVoiceOutletInput[],
  fallbackLang: 'ar' | 'en'
): AiVoiceIntentResponse | null {
  if (!rawJson || typeof rawJson !== 'object') return null;
  const obj = rawJson as Record<string, unknown>;

  const validChannels = new Set<number>(outlets.map((o) => o.id));
  const dedupedActions = new Map<1 | 2 | 3 | 4, 'ON' | 'OFF'>();

  if (Array.isArray(obj.actions)) {
    for (const item of obj.actions) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const ch = Number(rec.channel);
      const state =
        typeof rec.state === 'string' ? rec.state.toUpperCase() : '';
      if (
        (ch === 1 || ch === 2 || ch === 3 || ch === 4) &&
        validChannels.has(ch) &&
        (state === 'ON' || state === 'OFF')
      ) {
        dedupedActions.set(ch, state);
      }
    }
  }

  const actions: AiVoiceAction[] = Array.from(dedupedActions.entries()).map(
    ([channel, state]) => ({ channel, state })
  );

  const reply =
    typeof obj.reply === 'string' && obj.reply.trim()
      ? obj.reply.trim()
      : fallbackLang === 'ar'
        ? 'تم معالجة طلبك.'
        : 'Your request has been processed.';

  const understood =
    typeof obj.understood === 'boolean'
      ? obj.understood
      : actions.length > 0 || reply.length > 0;

  return {
    understood,
    actions,
    reply,
    followUpExpected: Boolean(obj.followUpExpected),
    requiresCriticalConfirm: Boolean(obj.requiresCriticalConfirm),
    source: 'gemini',
  };
}

/**
 * Resolves conversational natural-language voice intent using Gemini 2.5 Flash
 * with short multi-turn context when online & configured, or smoothly falls back
 * to the fast local bilingual parser when offline or missing an API key.
 */
export async function resolveAiVoiceIntent(
  request: AiVoiceIntentRequest
): Promise<AiVoiceIntentResponse> {
  const transcript = request.transcript.trim();
  const detectedLang = detectVoiceLanguage(transcript, request.language);

  if (!transcript) {
    return {
      understood: false,
      actions: [],
      reply:
        detectedLang === 'ar'
          ? 'مسمعتش أمر واضح، تحب أساعدك في إيه؟'
          : "I didn't hear a command yet. How can I help?",
      followUpExpected: true,
      requiresCriticalConfirm: false,
      source: 'local',
    };
  }

  const apiKey = getGeminiApiKey();
  const fetchImpl: AiFetchLike | null =
    aiFetchOverride ??
    (typeof globalThis.fetch === 'function'
      ? (globalThis.fetch as unknown as AiFetchLike)
      : null);

  if (request.isOffline || !apiKey || !fetchImpl) {
    return resolveLocalFallbackIntent({
      ...request,
      transcript,
      language: detectedLang,
    });
  }

  const trimmedHistory = trimConversationHistory(
    request.history,
    MAX_AI_HISTORY_TURNS
  );

  const contents = [
    ...trimmedHistory.map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user',
      parts: [{ text: transcript }],
    },
  ];

  const controller =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId = controller
    ? setTimeout(() => controller.abort(), GEMINI_REQUEST_TIMEOUT_MS)
    : null;

  try {
    const response = await fetchImpl(
      `${GEMINI_ENDPOINT_BASE}?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildSystemInstruction({ ...request, language: detectedLang }) }],
          },
          contents,
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.4,
          },
        }),
        signal: controller?.signal,
      }
    );

    if (!response.ok) {
      return resolveLocalFallbackIntent({
        ...request,
        transcript,
        language: detectedLang,
      });
    }

    const payload = await response.json();
    const rawText = extractGeminiResponseText(payload);
    if (!rawText) {
      return resolveLocalFallbackIntent({
        ...request,
        transcript,
        language: detectedLang,
      });
    }

    const parsedJson = JSON.parse(stripJsonCodeFences(rawText));
    const normalized = normalizeGeminiPayload(
      parsedJson,
      request.outlets,
      detectedLang
    );

    if (!normalized) {
      return resolveLocalFallbackIntent({
        ...request,
        transcript,
        language: detectedLang,
      });
    }

    return normalized;
  } catch {
    return resolveLocalFallbackIntent({
      ...request,
      transcript,
      language: detectedLang,
    });
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
  }
}
