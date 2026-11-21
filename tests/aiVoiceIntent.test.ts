import {
  MAX_AI_HISTORY_TURNS,
  resolveAiVoiceIntent,
  setAiFetchOverride,
  setGeminiApiKeyOverride,
  trimConversationHistory,
  type AiConversationTurn,
  type AiVoiceOutletInput,
} from '../services/aiVoiceIntentService';
import { speakReply, stopSpeaking } from '../services/voiceSpeechService';

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string): void {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${message}`);
  } else {
    failed += 1;
    console.error(`  FAIL  ${message}`);
  }
}

const SAMPLE_OUTLETS: AiVoiceOutletInput[] = [
  { id: 1, name: 'شاشة الاستوديو', isOn: false, isCritical: false },
  { id: 2, name: 'الراوتر', isOn: true, isCritical: true },
  { id: 3, name: 'لمبة المكتب', isOn: false, isCritical: false },
  { id: 4, name: 'ماكينة القهوة', isOn: false, isCritical: false },
];

async function runTests(): Promise<void> {
  console.log('\n[Suite 1] Colloquial Egyptian Arabic via Gemini 2.5 Flash');
  {
    let capturedUrl = '';
    interface CapturedGeminiBody {
      generationConfig?: {
        responseMimeType?: string;
        temperature?: number;
      };
    }
    let capturedBody: CapturedGeminiBody | null = null;

    setGeminiApiKeyOverride('unit-test-gemini-key');
    setAiFetchOverride(async (url, init) => {
      capturedUrl = url;
      capturedBody = init?.body ? (JSON.parse(init.body) as CapturedGeminiBody) : null;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      understood: true,
                      actions: [{ channel: 3, state: 'ON' }],
                      reply: 'نورتلك لمبة المكتب، تحب أشغل الشاشة كمان؟',
                      followUpExpected: true,
                      requiresCriticalConfirm: false,
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });

    const result = await resolveAiVoiceIntent({
      transcript: 'الجو ضلمة أوي هنا',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });

    const parsedBody = capturedBody as CapturedGeminiBody | null;
    assert(
      capturedUrl.includes(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
      ),
      'Calls Gemini 2.5 Flash generateContent endpoint'
    );
    assert(
      parsedBody?.generationConfig?.responseMimeType === 'application/json' &&
        parsedBody?.generationConfig?.temperature === 0.4,
      'Sends responseMimeType: application/json and temperature: 0.4'
    );
    assert(
      result.understood === true &&
        result.actions.length === 1 &&
        result.actions[0].channel === 3 &&
        result.actions[0].state === 'ON' &&
        result.followUpExpected === true &&
        result.requiresCriticalConfirm === false &&
        result.source === 'gemini',
      'Parses colloquial Egyptian lighting request into channel 3 ON with followUpExpected=true'
    );
  }

  console.log('\n[Suite 2] Multi-Turn Context & 4-Turn History Trimming');
  {
    const longHistory: AiConversationTurn[] = [
      { role: 'user', text: 'turn 1' },
      { role: 'assistant', text: 'reply 1' },
      { role: 'user', text: 'turn 2' },
      { role: 'assistant', text: 'reply 2' },
      { role: 'user', text: 'الجو ضلمة' },
      { role: 'assistant', text: 'تحب أشغل لمبة المكتب؟' },
    ];
    const trimmed = trimConversationHistory(longHistory);
    assert(
      trimmed.length === MAX_AI_HISTORY_TURNS &&
        trimmed[0].text === 'turn 2' &&
        trimmed[3].text === 'تحب أشغل لمبة المكتب؟',
      'trimConversationHistory caps history to the latest 4 turns'
    );

    let capturedContentsLength = 0;
    setGeminiApiKeyOverride('unit-test-gemini-key');
    setAiFetchOverride(async (_url, init) => {
      const body = JSON.parse(init?.body ?? '{}') as {
        contents?: { role: string; parts: { text: string }[] }[];
      };
      capturedContentsLength = body.contents?.length ?? 0;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: '```json\n{"understood":true,"actions":[{"channel":3,"state":"ON"}],"reply":"تم تشغيل لمبة المكتب.","followUpExpected":false,"requiresCriticalConfirm":false}\n```',
                  },
                ],
              },
            },
          ],
        }),
      };
    });

    const followUp = await resolveAiVoiceIntent({
      transcript: 'أيوه شغّلها',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
      history: longHistory,
    });

    assert(
      capturedContentsLength === MAX_AI_HISTORY_TURNS + 1,
      'Sends last 4 history turns plus current user prompt to Gemini'
    );
    assert(
      followUp.understood &&
        followUp.actions.length === 1 &&
        followUp.actions[0].channel === 3 &&
        followUp.followUpExpected === false,
      'Executes multi-turn follow-up confirmation even with markdown code fences'
    );
  }

  console.log('\n[Suite 3] Critical Outlet Safety Protection');
  {
    setGeminiApiKeyOverride('');
    setAiFetchOverride(null);

    const masterOffFallback = await resolveAiVoiceIntent({
      transcript: 'اطفي الكل',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    const targetsCritical = masterOffFallback.actions.some((a) => a.channel === 2);
    assert(
      masterOffFallback.understood &&
        !targetsCritical &&
        masterOffFallback.actions.length === 3 &&
        masterOffFallback.requiresCriticalConfirm === false,
      'Turn-off-all automatically protects critical channel 2 (الراوتر)'
    );

    const explicitCriticalOff = await resolveAiVoiceIntent({
      transcript: 'اطفي الراوتر',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      explicitCriticalOff.understood &&
        explicitCriticalOff.requiresCriticalConfirm === true &&
        explicitCriticalOff.followUpExpected === true &&
        explicitCriticalOff.actions.length === 1 &&
        explicitCriticalOff.actions[0].channel === 2 &&
        explicitCriticalOff.actions[0].state === 'OFF',
      'Explicitly turning off critical outlet sets requiresCriticalConfirm=true and followUpExpected=true'
    );
  }

  console.log('\n[Suite 4] Offline & Missing Key / Network Failure Fallbacks');
  {
    let fetchCalled = false;
    setGeminiApiKeyOverride('unit-test-gemini-key');
    setAiFetchOverride(async () => {
      fetchCalled = true;
      return { ok: false, status: 503, json: async () => ({}) };
    });

    const offlineBypass = await resolveAiVoiceIntent({
      transcript: 'شغل شاشة الاستوديو',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
      isOffline: true,
    });
    assert(
      !fetchCalled &&
        offlineBypass.source === 'local' &&
        offlineBypass.actions.length === 1 &&
        offlineBypass.actions[0].channel === 1 &&
        offlineBypass.actions[0].state === 'ON',
      'isOffline bypasses Gemini API call and matches local outlet command'
    );

    const httpErrorFallback = await resolveAiVoiceIntent({
      transcript: 'Turn on coffee machine',
      outlets: [
        { id: 1, name: 'Studio Display', isOn: false, isCritical: false },
        { id: 4, name: 'Coffee Machine', isOn: false, isCritical: false },
      ],
      language: 'en',
    });
    assert(
      fetchCalled &&
        httpErrorFallback.source === 'local' &&
        httpErrorFallback.actions.length === 1 &&
        httpErrorFallback.actions[0].channel === 4 &&
        httpErrorFallback.actions[0].state === 'ON',
      'Gemini HTTP 503 smoothly falls back to local English parser'
    );

    setGeminiApiKeyOverride('');
    const dismissRes = await resolveAiVoiceIntent({
      transcript: 'خلاص شكرا',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      dismissRes.understood && dismissRes.dismiss === true && dismissRes.followUpExpected === false,
      'Local fallback preserves voice dismiss command handling'
    );
  }

  console.log('\n[Suite 5] voiceSpeechService (TTS Wrapper Safety)');
  {
    let doneCount = 0;
    await speakReply('أهلاً بك في إلكترونوفا', 'ar', () => {
      doneCount += 1;
    });
    assert(
      doneCount === 1,
      'speakReply invokes onDone exactly once in headless/unavailable TTS environments'
    );

    let emptyDoneCount = 0;
    await speakReply('   ', 'en', () => {
      emptyDoneCount += 1;
    });
    assert(
      emptyDoneCount === 1,
      'speakReply with blank text invokes onDone immediately without throwing'
    );

    let stopThrew = false;
    try {
      await stopSpeaking();
    } catch {
      stopThrew = true;
    }
    assert(!stopThrew, 'stopSpeaking resolves cleanly when TTS module is unavailable');
  }

  // Restore hooks
  setAiFetchOverride(null);
  setGeminiApiKeyOverride(undefined);

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

void runTests();
