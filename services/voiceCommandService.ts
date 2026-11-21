import { localizeDefaultLabel } from '../utils/format';
import type { AppLanguage, Outlet } from '../types';

export type VoiceCommandParseResult =
  | {
      ok: true;
      kind: 'outlet';
      action: boolean;
      outlet: Outlet;
      language: AppLanguage;
      normalizedTranscript: string;
      matchedBy: 'name' | 'index';
    }
  | {
      ok: true;
      kind: 'master';
      action: boolean;
      language: AppLanguage;
      normalizedTranscript: string;
    }
  | {
      ok: true;
      kind: 'dismiss';
      language: AppLanguage;
      normalizedTranscript: string;
    }
  | {
      ok: false;
      reason: 'empty' | 'no_action' | 'no_target';
      language: AppLanguage;
      normalizedTranscript: string;
    };

/**
 * Normalizes Arabic and English voice transcripts for reliable matching:
 * - Arabic: strips tashkeel/tatweel, unifies alef forms (أ/إ/آ -> ا), ة -> ه, ى -> ي, ؤ -> و, ئ -> ي
 * - English: lowercases, strips punctuation, collapses whitespace
 */
export function normalizeVoiceText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectVoiceLanguage(
  raw: string,
  fallback: AppLanguage = 'ar'
): AppLanguage {
  if (/[\u0600-\u06FF]/.test(raw)) return 'ar';
  if (/[a-zA-Z]/.test(raw)) return 'en';
  return fallback;
}

const TURN_ON_PHRASES = [
  'turn on',
  'switch on',
  'power on',
  'enable',
  'start',
  'open',
  'شغل',
  'تشغيل',
  'افتح',
  'فتح',
  'نور',
  'ولع',
  'on',
];

const TURN_OFF_PHRASES = [
  'turn off',
  'switch off',
  'power off',
  'shut off',
  'shut down',
  'disable',
  'close',
  'stop',
  'اطفي',
  'اطفئ',
  'طفي',
  'اقفل',
  'قفل',
  'افصل',
  'فصل',
  'ايقاف',
  'اوقف',
  'off',
];

const NORMALIZED_ON_PHRASES = TURN_ON_PHRASES.map(normalizeVoiceText);
const NORMALIZED_OFF_PHRASES = TURN_OFF_PHRASES.map(normalizeVoiceText);

const UNAMBIGUOUS_DISMISS_PHRASES = [
  'خلاص',
  'تمام كده',
  'شكرا',
  'شكراً',
  'تسلم',
  'اقفل المايك',
  'مع السلامه',
  'بس كده',
  'that s all',
  "that's all",
  'thank you',
  'thanks',
  'stop listening',
  'done',
  'bye',
  'exit',
].map(normalizeVoiceText);

const EXACT_ONLY_DISMISS_PHRASES = ['اقفل', 'close'].map(normalizeVoiceText);

function isDismissCommand(normalized: string): boolean {
  if (!normalized) return false;
  if (EXACT_ONLY_DISMISS_PHRASES.includes(normalized)) {
    return true;
  }
  return UNAMBIGUOUS_DISMISS_PHRASES.some((phrase) =>
    containsWholePhrase(normalized, phrase)
  );
}

function containsWholePhrase(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  const padded = ` ${haystack} `;
  return padded.includes(` ${phrase} `);
}

function stripMatchedAction(haystack: string, phrase: string): string {
  const tokens = haystack.split(' ');
  const phraseTokens = phrase.split(' ');
  if (phraseTokens.length === 1) {
    return tokens
      .filter((t) => t !== phrase)
      .join(' ')
      .trim();
  }
  const padded = ` ${haystack} `;
  return padded.replace(` ${phrase} `, ' ').replace(/\s+/g, ' ').trim();
}

function detectAction(normalized: string): {
  action: boolean | null;
  targetRemainder: string;
} {
  for (const phrase of NORMALIZED_OFF_PHRASES) {
    if (containsWholePhrase(normalized, phrase)) {
      return {
        action: false,
        targetRemainder: stripMatchedAction(normalized, phrase),
      };
    }
  }

  for (const phrase of NORMALIZED_ON_PHRASES) {
    if (containsWholePhrase(normalized, phrase)) {
      return {
        action: true,
        targetRemainder: stripMatchedAction(normalized, phrase),
      };
    }
  }

  // Prefix-tolerant fallback for Arabic verbs attached with "و" or "ب" (e.g. "وشغل", "واطفي")
  const words = normalized.split(' ');
  for (const word of words) {
    const bare = word.startsWith('و') && word.length > 3 ? word.slice(1) : word;
    if (NORMALIZED_OFF_PHRASES.includes(bare)) {
      return {
        action: false,
        targetRemainder: words
          .filter((w) => w !== word)
          .join(' ')
          .trim(),
      };
    }
    if (NORMALIZED_ON_PHRASES.includes(bare)) {
      return {
        action: true,
        targetRemainder: words
          .filter((w) => w !== word)
          .join(' ')
          .trim(),
      };
    }
  }

  return { action: null, targetRemainder: normalized };
}

const MASTER_PHRASES = [
  'الكل',
  'كل الاجهزه',
  'جميع الاجهزه',
  'المشترك كله',
  'المشترك بالكامل',
  'كل المقابس',
  'جميع المقابس',
  'كله',
  'all outlets',
  'all devices',
  'everything',
  'master',
  'all',
].map(normalizeVoiceText);

function isMasterTarget(targetText: string, fullNormalized: string): boolean {
  for (const phrase of MASTER_PHRASES) {
    if (
      containsWholePhrase(targetText, phrase) ||
      containsWholePhrase(fullNormalized, phrase)
    ) {
      return true;
    }
  }
  return false;
}

const INDEX_PATTERNS: { channel: 1 | 2 | 3 | 4; tokens: string[] }[] = [
  {
    channel: 1,
    tokens: [
      '1',
      'واحد',
      'الاول',
      'اول',
      'مقبس 1',
      'مقبس واحد',
      'المقبس الاول',
      'مقبس الاول',
      'رقم 1',
      'one',
      'first',
      'socket 1',
      'outlet 1',
      'channel 1',
      'ch 1',
      'ch 01',
    ],
  },
  {
    channel: 2,
    tokens: [
      '2',
      'اتنين',
      'اثنين',
      'الثاني',
      'التاني',
      'ثاني',
      'تاني',
      'مقبس 2',
      'مقبس اثنين',
      'مقبس اتنين',
      'المقبس الثاني',
      'رقم 2',
      'two',
      'second',
      'socket 2',
      'outlet 2',
      'channel 2',
      'ch 2',
      'ch 02',
    ],
  },
  {
    channel: 3,
    tokens: [
      '3',
      'ثلاثه',
      'تلاته',
      'الثالث',
      'التالت',
      'ثالث',
      'تالت',
      'مقبس 3',
      'مقبس ثلاثه',
      'المقبس الثالث',
      'رقم 3',
      'three',
      'third',
      'socket 3',
      'outlet 3',
      'channel 3',
      'ch 3',
      'ch 03',
    ],
  },
  {
    channel: 4,
    tokens: [
      '4',
      'اربعه',
      'الرابع',
      'رابع',
      'مقبس 4',
      'مقبس اربعه',
      'المقبس الرابع',
      'رقم 4',
      'four',
      'fourth',
      'socket 4',
      'outlet 4',
      'channel 4',
      'ch 4',
      'ch 04',
    ],
  },
];

function matchOutletIndex(targetText: string): 1 | 2 | 3 | 4 | null {
  for (const entry of INDEX_PATTERNS) {
    for (const token of entry.tokens) {
      if (containsWholePhrase(targetText, normalizeVoiceText(token))) {
        return entry.channel;
      }
    }
  }
  return null;
}

function stripArabicDefiniteArticle(token: string): string {
  return token.startsWith('ال') && token.length > 3 ? token.slice(2) : token;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  return Math.max(0, 1 - levenshtein(a, b) / maxLen);
}

const STOP_WORDS = new Set([
  'the',
  'a',
  'an',
  'my',
  'please',
  'of',
  'to',
  'ممكن',
  'من',
  'فضلك',
  'لو',
  'سمحت',
  'جهاز',
]);

function meaningfulTokens(text: string): string[] {
  return text
    .split(' ')
    .map((t) => stripArabicDefiniteArticle(t.trim()))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function scoreOutletCandidate(targetText: string, candidateName: string): number {
  const targetNorm = normalizeVoiceText(targetText);
  const candNorm = normalizeVoiceText(candidateName);
  if (!targetNorm || !candNorm) return 0;

  if (targetNorm === candNorm) return 1.0;

  // Substring containment (e.g. "شاشة الاستوديو" in "لو سمحت شاشة الاستوديو")
  if (candNorm.length >= 3 && targetNorm.includes(candNorm)) {
    return 0.94;
  }
  if (targetNorm.length >= 3 && candNorm.includes(targetNorm)) {
    return 0.88;
  }

  const tTokens = meaningfulTokens(targetNorm);
  const cTokens = meaningfulTokens(candNorm);
  if (tTokens.length === 0 || cTokens.length === 0) {
    return stringSimilarity(targetNorm, candNorm);
  }

  let matchedSum = 0;
  for (const tt of tTokens) {
    let bestToken = 0;
    for (const ct of cTokens) {
      if (tt === ct) {
        bestToken = 1;
        break;
      }
      if (ct.length >= 3 && (ct.includes(tt) || tt.includes(ct))) {
        bestToken = Math.max(bestToken, 0.86);
      } else {
        const sim = stringSimilarity(tt, ct);
        if (sim >= 0.72) {
          bestToken = Math.max(bestToken, sim);
        }
      }
    }
    matchedSum += bestToken;
  }

  const tokenRecall = matchedSum / cTokens.length;
  const tokenPrecision = matchedSum / tTokens.length;
  const tokenScore = 0.65 * tokenRecall + 0.35 * tokenPrecision;

  const fullSim = stringSimilarity(
    tTokens.join(' '),
    cTokens.join(' ')
  );

  return Math.max(tokenScore, fullSim);
}

function resolveOutletByName(
  targetText: string,
  outlets: Outlet[]
): Outlet | null {
  let bestOutlet: Outlet | null = null;
  let bestScore = 0;

  for (const outlet of outlets) {
    const candidates = [
      outlet.name,
      localizeDefaultLabel(outlet.name, 'ar'),
      localizeDefaultLabel(outlet.name, 'en'),
    ];
    for (const candidate of candidates) {
      const score = scoreOutletCandidate(targetText, candidate);
      if (score > bestScore) {
        bestScore = score;
        bestOutlet = outlet;
      }
    }
  }

  return bestScore >= 0.5 ? bestOutlet : null;
}

/**
 * Parses a bilingual (Arabic / English) voice transcript against live outlets
 * from `useDeviceStore`.
 */
export function parseVoiceCommand(
  transcript: string,
  outlets: Outlet[],
  fallbackLang: AppLanguage = 'ar'
): VoiceCommandParseResult {
  const language = detectVoiceLanguage(transcript, fallbackLang);
  const normalizedTranscript = normalizeVoiceText(transcript);

  if (!normalizedTranscript) {
    return {
      ok: false,
      reason: 'empty',
      language,
      normalizedTranscript,
    };
  }

  if (isDismissCommand(normalizedTranscript)) {
    return {
      ok: true,
      kind: 'dismiss',
      language,
      normalizedTranscript,
    };
  }

  const { action, targetRemainder } = detectAction(normalizedTranscript);
  if (action === null) {
    return {
      ok: false,
      reason: 'no_action',
      language,
      normalizedTranscript,
    };
  }

  const targetText = targetRemainder || normalizedTranscript;

  // Priority 1: Master / All Outlets
  if (isMasterTarget(targetText, normalizedTranscript)) {
    return {
      ok: true,
      kind: 'master',
      action,
      language,
      normalizedTranscript,
    };
  }

  // Priority 2: Live Custom Outlet Name Match
  const matchedByName = resolveOutletByName(targetText, outlets);
  if (matchedByName) {
    return {
      ok: true,
      kind: 'outlet',
      action,
      outlet: matchedByName,
      language,
      normalizedTranscript,
      matchedBy: 'name',
    };
  }

  // Priority 3: Outlet Index Fallback (1-4)
  const channelNum = matchOutletIndex(targetText);
  if (channelNum !== null) {
    const matchedByIndex = outlets.find(
      (o) => o.channelNumber === channelNum
    );
    if (matchedByIndex) {
      return {
        ok: true,
        kind: 'outlet',
        action,
        outlet: matchedByIndex,
        language,
        normalizedTranscript,
        matchedBy: 'index',
      };
    }
  }

  return {
    ok: false,
    reason: 'no_target',
    language,
    normalizedTranscript,
  };
}

/**
 * Generates localized quick voice command chips from the user's live outlets.
 */
export function buildLiveVoiceQuickCommands(
  outlets: Outlet[],
  lang: AppLanguage
): string[] {
  const ordered = [...outlets].sort((a, b) => a.order - b.order);
  const chips: string[] = [];

  if (ordered[0]) {
    const name0 = localizeDefaultLabel(ordered[0].name, lang);
    chips.push(lang === 'ar' ? `شغل ${name0}` : `Turn on ${name0}`);
  }
  if (ordered[1]) {
    const name1 = localizeDefaultLabel(ordered[1].name, lang);
    chips.push(lang === 'ar' ? `اطفي ${name1}` : `Turn off ${name1}`);
  }
  if (ordered[2]) {
    const name2 = localizeDefaultLabel(ordered[2].name, lang);
    chips.push(
      ordered[2].isOn
        ? lang === 'ar'
          ? `اطفي ${name2}`
          : `Turn off ${name2}`
        : lang === 'ar'
          ? `شغل ${name2}`
          : `Turn on ${name2}`
    );
  }
  chips.push(lang === 'ar' ? 'شغل الكل' : 'Turn on all');
  chips.push(lang === 'ar' ? 'اطفي الكل' : 'Turn off all');

  return chips;
}
