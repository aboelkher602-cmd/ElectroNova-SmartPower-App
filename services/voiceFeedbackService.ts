import type { SpeechOptions, Voice } from 'expo-speech';
import type { AppLanguage } from '../types';

export type VoiceFeedbackEvent =
  | { type: 'outlet_on'; outletName: string }
  | { type: 'outlet_off'; outletName: string }
  | { type: 'already_in_state'; outletName: string; isOn: boolean }
  | { type: 'master_on' }
  | { type: 'master_off'; protectedNames?: string[] }
  | { type: 'offline' }
  | { type: 'unrecognized' }
  | { type: 'dismiss' }
  | { type: 'test_voice' };

interface SpeechModuleLike {
  speak: (text: string, options?: SpeechOptions) => void;
  stop: () => Promise<void>;
  getAvailableVoicesAsync: () => Promise<Voice[]>;
}

function getSpeechModule(): SpeechModuleLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech') as SpeechModuleLike | undefined;
    if (mod && typeof mod.speak === 'function') {
      return mod;
    }
  } catch {
    // Safe fallback in Node unit-test environments without Expo native modules
  }
  return null;
}

/**
 * Generates context-aware spoken confirmation copy in Arabic or English.
 */
export function buildVoiceResponseText(
  event: VoiceFeedbackEvent,
  lang: AppLanguage
): string {
  const isAr = lang === 'ar';

  switch (event.type) {
    case 'outlet_on':
      return isAr
        ? `تَمَّ تَشغيل ${event.outletName}`
        : `Turned on ${event.outletName}`;

    case 'outlet_off':
      return isAr
        ? `تَمَّ إيقاف ${event.outletName}`
        : `Turned off ${event.outletName}`;

    case 'already_in_state':
      if (isAr) {
        return event.isOn
          ? `${event.outletName} يَعمَل بِالفِعل`
          : `${event.outletName} مُتَوَقِّف بِالفِعل`;
      }
      return event.isOn
        ? `${event.outletName} is already on`
        : `${event.outletName} is already off`;

    case 'master_on':
      return isAr ? 'تَمَّ تَشغيل جَميع المَقابِس' : 'Turned on all outlets';

    case 'master_off': {
      const protectedList = event.protectedNames?.filter(Boolean) ?? [];
      if (protectedList.length > 0) {
        const joined = isAr
          ? protectedList.join(' وَ ')
          : protectedList.join(', ');
        return isAr
          ? `تَمَّ إيقاف المَقابِس غَير المَحمِيَّة، وَتَمَّ الإبقاء عَلى ${joined} قَيد التَّشغيل`
          : `Turned off non-protected outlets; ${joined} stayed on for protection`;
      }
      return isAr ? 'تَمَّ إيقاف جَميع المَقابِس بِأَمان' : 'Turned off all outlets';
    }

    case 'offline':
      return isAr
        ? 'تَعَذَّر التَّنفيذ، المُشتَرَك غَير مُتَّصِل حالِيّاً'
        : 'Cannot execute command, power strip is offline';

    case 'unrecognized':
      return isAr
        ? 'لَم أَتَعَرَّف عَلى اسم المَقبِس، حاوِل مَرَّةً أُخرى'
        : "I couldn't recognize that outlet name, please try again";

    case 'dismiss':
      return isAr
        ? 'تَحتَ أَمرَك، يَومُكَ سَعيد!'
        : "You're welcome! Have a great day.";

    case 'test_voice':
      return isAr
        ? 'أَهلاً بِكَ في إِلكترونوفا، التَّحَكُّم الصَّوتي وَالرَّد الصَّوتي جاهِزان لِلعَمَل'
        : 'Welcome to Electronova. Voice control and spoken feedback are ready.';
  }
}

const lastSpokenByPool = new Map<string, string>();
const usedPromptsByPool = new Map<string, Set<string>>();

function pickFreshPrompt(poolKey: string, candidates: readonly string[]): string {
  if (candidates.length === 0) return '';
  if (candidates.length === 1) {
    lastSpokenByPool.set(poolKey, candidates[0]);
    return candidates[0];
  }

  let usedSet = usedPromptsByPool.get(poolKey);
  if (!usedSet) {
    usedSet = new Set<string>();
    usedPromptsByPool.set(poolKey, usedSet);
  }
  const lastSpoken = lastSpokenByPool.get(poolKey) ?? null;

  let available = candidates.filter(
    (phrase) => phrase !== lastSpoken && !usedSet.has(phrase)
  );

  // Once the entire pool has been cycled through, reset history while still avoiding an immediate repeat
  if (available.length === 0) {
    usedSet.clear();
    available = candidates.filter((phrase) => phrase !== lastSpoken);
  }

  const pool = available.length > 0 ? available : [...candidates];
  const chosen = pool[Math.floor(Math.random() * pool.length)];

  usedSet.add(chosen);
  lastSpokenByPool.set(poolKey, chosen);
  return chosen;
}

const TIME_GREETINGS: Record<
  AppLanguage,
  Record<'morning' | 'afternoon' | 'evening' | 'night', readonly string[]>
> = {
  ar: {
    morning: [
      'أهلا، صباح الخير! أقدر أساعدك إزاي النهاردة؟',
      'صباح النور! تحب أشغل أو أطفي أي جهاز؟',
      'صباح الفل! جاهز لأوامرك، نبدأ بأي مقبس؟',
      'أهلا بيك في يوم جديد! تحت أمرك، أتحكم في إيه؟',
    ],
    afternoon: [
      'أهلا بيك، يومك جميل! تحب أتحكم في إيه؟',
      'أهلا وسهلا! تحت أمرك، تحب تشغل أي مقبس دلوقتي؟',
      'منور! قولي، إيه الجهاز اللي عايز تتحكم فيه؟',
    ],
    evening: [
      'أهلا، مساء الخير! إيه الجهاز اللي عايز تتحكم فيه؟',
      'مساء النور! تحت أمرك، تحب تشغل أو تطفي إيه؟',
      'مساء الفل! أنا سامعك، تحب أتحكم في أي مقبس؟',
    ],
    night: [
      'أهلا بيك، مساء الخير! تحب نطفي الأجهزة ولا محتاج حاجة؟',
      'أهلا بيك في السهرة! أساعدك في إيه دلوقتي؟',
      'تصبح على خير مقدما! نقفل المشترك ولا نشغل جهاز؟',
    ],
  },
  en: {
    morning: [
      'Hello, good morning! How can I help you today?',
      'Good morning! Which outlet would you like to control?',
      'Morning! Ready when you are—what should I switch?',
    ],
    afternoon: [
      'Hello, good afternoon! What can I control for you?',
      'Hey there! Ready for your command—which device?',
      'Good afternoon! Which outlet do you need?',
    ],
    evening: [
      'Hello, good evening! How can I help you tonight?',
      'Good evening! Which outlet should I switch on or off?',
      "Evening! Tell me which device you'd like to control.",
    ],
    night: [
      'Hello! Getting ready to wind down, or need a device on?',
      'Hey there! How can I help you tonight?',
      'Late night check-in—which outlet should I switch?',
    ],
  },
};

const MIC_TAP_PROMPTS: Record<AppLanguage, readonly string[]> = {
  ar: [
    'تحت أمرك، أنا سامعك دلوقتي',
    'جاهز، قول اسم المقبس اللي عايزه',
    'أيوة معاك، تحب تشغل أو تطفي إيه؟',
    'سامعك كويس، اتفضل قول أمرك',
    'بكل سرور، تحب أعملك إيه دلوقتي؟',
  ],
  en: [
    "I'm listening! Which outlet should I control?",
    'Go ahead, what would you like to switch?',
    'Right here—tell me which device you need.',
    "Ready when you are! What's the command?",
    'All ears! Which socket do you want on or off?',
  ],
};

const WARM_OPENING_GREETINGS: Record<AppLanguage, readonly string[]> = {
  ar: [
    'أهلاً بيك يا هندسة، إلكترونوفا معاك! تحب أشغّل أو أفصل إيه النهاردة؟',
    'منوّر يا فندم! جاهز أتحكم في كل أجهزة المشترك، أؤمرني.',
    'يا هلا! قولّي محتاج إيه في الكهرباء أو الأجهزة وأنا تحت أمرك.',
    'أهلاً وسهلاً يا هندسة، كل مقابس إلكترونوفا جاهزة! نبدأ بإيه؟',
  ],
  en: [
    'Welcome back! ElectroNova is right here—what should I switch on or off today?',
    'Great to hear you! Ready to control all your outlets—just say the word.',
    'Hey there! Tell me what you need with your power strip and I am on it.',
    'Hello! ElectroNova is listening—which device can I take care of for you?',
  ],
};

const WARM_CLOSING_FAREWELLS: Record<
  AppLanguage,
  { general: readonly string[]; goodnight: readonly string[] }
> = {
  ar: {
    general: [
      'العفو يا هندسة، تحت أمرك في أي وقت! يومك سعيد.',
      'تم يا فندم، لو احتجت أي حاجة أنا موجود دايماً. في أمان الله!',
      'على راسي يا فندم، تقدر تناديني في أي وقت. مع السلامة!',
    ],
    goodnight: [
      'تصبح على ألف خير يا هندسة، نورتني!',
      'وانت من أهله يا فندم، تصبح على خير وأحلام سعيدة!',
    ],
  },
  en: {
    general: [
      'Anytime! Happy to help whenever you need me. Have a wonderful day!',
      'All set! I am always here if you need anything else. Take care!',
      'My pleasure! Just call anytime you need a hand with your devices.',
    ],
    goodnight: [
      'Good night and rest well! Glad I could help.',
      'Sleep well! Everything is safe for the night.',
    ],
  },
};

export const LOCAL_AR_SPEECH_RATE = 0.98;
export const LOCAL_AR_SPEECH_PITCH = 1.02;

/**
 * Generates a warm, non-repeating Egyptian Arabic (or English) opening greeting
 * when the Voice Assistant modal opens.
 */
export function buildWarmOpeningGreeting(language: AppLanguage): string {
  const candidates =
    WARM_OPENING_GREETINGS[language] ?? WARM_OPENING_GREETINGS.en;
  return pickFreshPrompt(`opening:${language}`, candidates);
}

/**
 * Generates a warm, non-repeating Egyptian Arabic (or English) closing farewell
 * when the user ends or dismisses the voice session.
 */
export function buildWarmClosingFarewell(
  language: AppLanguage,
  variant: 'general' | 'goodnight' = 'general'
): string {
  const pool =
    WARM_CLOSING_FAREWELLS[language]?.[variant] ??
    WARM_CLOSING_FAREWELLS.en[variant];
  return pickFreshPrompt(`closing:${language}:${variant}`, pool);
}

/**
 * Generates a fresh, non-repeating time-of-day greeting for Voice Control modal open.
 */
export function buildTimeAwareVoiceGreeting(
  language: AppLanguage,
  date: Date = new Date()
): string {
  const hour = date.getHours();
  const period: 'morning' | 'afternoon' | 'evening' | 'night' =
    hour >= 5 && hour <= 11
      ? 'morning'
      : hour >= 12 && hour <= 16
        ? 'afternoon'
        : hour >= 17 && hour <= 20
          ? 'evening'
          : 'night';

  const candidates = TIME_GREETINGS[language]?.[period] ?? TIME_GREETINGS.en[period];
  return pickFreshPrompt(`greeting:${language}:${period}`, candidates);
}

/**
 * Generates a fresh, non-repeating conversational prompt whenever the user taps the mic button.
 */
export function buildMicTapPrompt(language: AppLanguage): string {
  const candidates = MIC_TAP_PROMPTS[language] ?? MIC_TAP_PROMPTS.en;
  return pickFreshPrompt(`mictap:${language}`, candidates);
}

export interface ResolvedVoice {
  language: string;
  voiceIdentifier?: string;
}

const resolvedVoiceCache = new Map<AppLanguage, ResolvedVoice>();

function scoreVoiceCandidate(voice: Voice, lang: AppLanguage): number {
  const normalizedLang = (voice.language ?? '').toLowerCase().replace(/_/g, '-');
  const idLower = (voice.identifier ?? '').toLowerCase();
  const nameLower = (voice.name ?? '').toLowerCase();
  const qualityStr = String(voice.quality ?? '').toLowerCase();

  let localeScore = 0;
  if (lang === 'ar') {
    if (normalizedLang === 'ar-eg') {
      localeScore = 300;
    } else if (normalizedLang === 'ar-xa') {
      localeScore = 240;
    } else if (normalizedLang === 'ar-sa') {
      localeScore = 220;
    } else if (normalizedLang === 'ar-ae' || normalizedLang === 'ar-jo') {
      localeScore = 200;
    } else if (normalizedLang.startsWith('ar')) {
      localeScore = 100;
    } else {
      return -1;
    }
  } else {
    if (normalizedLang === 'en-us') {
      localeScore = 300;
    } else if (normalizedLang === 'en-gb') {
      localeScore = 200;
    } else if (normalizedLang.startsWith('en')) {
      localeScore = 100;
    } else {
      return -1;
    }
  }

  let qualityBonus = 0;
  if (qualityStr === 'enhanced') qualityBonus += 50;
  if (
    idLower.includes('network') ||
    nameLower.includes('network') ||
    idLower.includes('neural') ||
    nameLower.includes('neural') ||
    idLower.includes('wavenet') ||
    idLower.includes('ar-eg-x-') ||
    idLower.includes('ar-xa-x-')
  ) {
    qualityBonus += 35;
  }
  if (idLower.includes('compact') || nameLower.includes('compact')) {
    qualityBonus -= 10;
  }

  return localeScore + qualityBonus;
}

/**
 * Selects the highest-quality native voice for the requested language and caches it.
 */
export async function resolveBestVoice(
  lang: AppLanguage,
  availableVoicesOverride?: Voice[]
): Promise<ResolvedVoice> {
  const fallbackLang = lang === 'ar' ? 'ar-EG' : 'en-US';
  if (!availableVoicesOverride) {
    const cached = resolvedVoiceCache.get(lang);
    if (cached) return cached;
  }

  let voices = availableVoicesOverride;
  if (!voices) {
    const speech = getSpeechModule();
    if (!speech || typeof speech.getAvailableVoicesAsync !== 'function') {
      return { language: fallbackLang };
    }
    try {
      voices = await speech.getAvailableVoicesAsync();
    } catch {
      return { language: fallbackLang };
    }
  }

  if (!Array.isArray(voices) || voices.length === 0) {
    return { language: fallbackLang };
  }

  let bestVoice: Voice | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const score = scoreVoiceCandidate(voice, lang);
    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  const resolved: ResolvedVoice = bestVoice
    ? {
        language: bestVoice.language || fallbackLang,
        voiceIdentifier: bestVoice.identifier,
      }
    : { language: fallbackLang };

  if (!availableVoicesOverride) {
    resolvedVoiceCache.set(lang, resolved);
  }
  return resolved;
}

export interface SpeakCallbacks {
  onStart?: () => void;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
}

export async function stopVoiceFeedback(): Promise<void> {
  const speech = getSpeechModule();
  if (!speech) return;
  try {
    await speech.stop();
  } catch {
    // ignore
  }
}

/**
 * Strips Arabic diacritics/tashkeel (`\u064B-\u065F`, `\u0670`, tatweel `\u0640`),
 * emojis, markdown symbols, and slashes so TTS engines pronounce sentences fluidly without
 * stuttering or reading broken syllables or literal code punctuation.
 */
export function sanitizeSpeechText(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0E}\u{FE0F}]/gu, ' ')
    .replace(/[\\/*_`#~>|[\]{}()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Speaks a phrase via `expo-speech`, interrupting any prior utterance first
 * so responses never talk over each other, using natural Arabic/English prosody.
 */
export async function speakVoiceFeedback(
  text: string,
  lang: AppLanguage,
  callbacks?: SpeakCallbacks
): Promise<void> {
  const speech = getSpeechModule();
  const cleanText = sanitizeSpeechText(text);
  if (!speech || !cleanText) {
    callbacks?.onDone?.();
    return;
  }

  await stopVoiceFeedback();
  const preferred = await resolveBestVoice(lang);

  try {
    speech.speak(cleanText, {
      language: preferred.language,
      voice: preferred.voiceIdentifier,
      rate: lang === 'ar' ? LOCAL_AR_SPEECH_RATE : 0.98,
      pitch: lang === 'ar' ? LOCAL_AR_SPEECH_PITCH : 1.0,
      onStart: callbacks?.onStart,
      onDone: callbacks?.onDone,
      onStopped: callbacks?.onStopped,
      onError: () => callbacks?.onError?.(),
    });
  } catch {
    callbacks?.onError?.();
  }
}
