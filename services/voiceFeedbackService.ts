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
      'أَهلاً، صَباحُ الخَير! كَيفَ يُمكِنُني مُساعَدَتُك اليَوم؟',
      'صَباحُ النّور! تُحِبُّ تَشغيلَ أَو إيقافَ أَيِّ جِهاز؟',
      'صَباحُ الفُلّ! جاهِزٌ لِأَوامِرَك، نَبدأُ بِأَيِّ مَقبِس؟',
      'أَهلاً بِكَ في يَومٍ جَديد! تَحتَ أَمرَك، أَتَحَكَّمُ في إيه؟',
    ],
    afternoon: [
      'أَهلاً بِكَ، طابَ يَومُك! تُحِبُّ أَتَحَكَّمَ في إيه؟',
      'أَهلاً وَسَهلاً! تَحتَ أَمرَك، تُحِبُّ تَشغيلَ أَيِّ مَقبِس الآن؟',
      'مَنَوَّر! قُل لي، ما الجِهازُ الَّذي تُريدُ التَّحَكُّمَ بِه؟',
    ],
    evening: [
      'أَهلاً، مَساءُ الخَير! ما الجِهازُ الَّذي تُريدُ التَّحَكُّمَ بِه؟',
      'مَساءُ النّور! تَحتَ أَمرَك، تُحِبُّ تَشغيلَ أَو إيقافَ إيه؟',
      'مَساءُ الفُلّ! أنا أَسمَعُك، تُحِبُّ أَتَحَكَّمَ في أَيِّ مَقبِس؟',
    ],
    night: [
      'أَهلاً بِكَ، مَساءُ الخَير! تُحِبُّ إيقافَ الأَجهِزَة أَم تَحتاجُ شَيئاً؟',
      'أَهلاً بِكَ في السَّهرَة! كَيفَ يُمكِنُني مُساعَدَتُك الآن؟',
      'تُصبِحُ عَلى خَيرٍ مُقَدَّماً! هَل نُغلِقُ المُشتَرَك أَم نُشَغِّلُ جِهازاً؟',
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
    'تَحتَ أَمرَك، أنا أَسمَعُك الآن',
    'جاهِز، قُل اسمَ المَقبِس الَّذي تُريدُه',
    'أَيوَه مَعاك، تُحِبُّ تَشغيلَ أَو إيقافَ إيه؟',
    'سامِعَك كُوَيِّس، اتفَضَّل قُل أَمرَك',
    'بِكُلِّ سُرور، ما الَّذي أَفعَلُهُ الآن؟',
  ],
  en: [
    "I'm listening! Which outlet should I control?",
    'Go ahead, what would you like to switch?',
    'Right here—tell me which device you need.',
    "Ready when you are! What's the command?",
    'All ears! Which socket do you want on or off?',
  ],
};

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
    } else if (
      normalizedLang === 'ar-sa' ||
      normalizedLang === 'ar-ae' ||
      normalizedLang === 'ar-jo' ||
      normalizedLang === 'ar-xa'
    ) {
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
  if (qualityStr === 'enhanced') qualityBonus += 40;
  if (
    idLower.includes('network') ||
    nameLower.includes('network') ||
    idLower.includes('ar-eg-x-')
  ) {
    qualityBonus += 30;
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
 * Speaks a phrase via `expo-speech`, interrupting any prior utterance first
 * so responses never talk over each other, using natural Arabic/English prosody.
 */
export async function speakVoiceFeedback(
  text: string,
  lang: AppLanguage,
  callbacks?: SpeakCallbacks
): Promise<void> {
  const speech = getSpeechModule();
  if (!speech || !text.trim()) {
    callbacks?.onDone?.();
    return;
  }

  await stopVoiceFeedback();
  const preferred = await resolveBestVoice(lang);

  try {
    speech.speak(text, {
      language: preferred.language,
      voice: preferred.voiceIdentifier,
      rate: lang === 'ar' ? 1.0 : 0.98,
      pitch: lang === 'ar' ? 1.02 : 1.0,
      onStart: callbacks?.onStart,
      onDone: callbacks?.onDone,
      onStopped: callbacks?.onStopped,
      onError: () => callbacks?.onError?.(),
    });
  } catch {
    callbacks?.onError?.();
  }
}
