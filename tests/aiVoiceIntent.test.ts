import {
  CLOUD_LLM_TIMEOUT_MS,
  MAX_AI_HISTORY_TURNS,
  isValidGroqApiKey,
  resetResolvedGeminiModel,
  resolveAiVoiceIntent,
  setAiFetchOverride,
  setGeminiApiKeyOverride,
  setGroqApiKeyOverride,
  setLlmTimeoutOverride,
  trimConversationHistory,
  type AiConversationTurn,
  type AiVoiceOutletInput,
} from '../services/aiVoiceIntentService';
import {
  LOCAL_AR_SPEECH_PITCH,
  LOCAL_AR_SPEECH_RATE,
  buildWarmClosingFarewell,
  buildWarmOpeningGreeting,
} from '../services/voiceFeedbackService';
import {
  TTS_FETCH_TIMEOUT_MS,
  getTtsProxyUrl,
  resolveSpeechRecognitionModule,
  sanitizeSpeechText,
  setNeuralTtsFetchOverride,
  setNeuralTtsPlaybackOverride,
  setTtsProxyUrlOverride,
  speakReply,
  stopSpeaking,
  type NeuralTtsAudioPayload,
} from '../services/voiceSpeechService';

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
  console.log('\n[Suite 1] Gemini-First Routing & Instant 503/429 Model Failover');
  {
    resetResolvedGeminiModel();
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
      transcript: 'شغل المصابيح كلها',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });

    const parsedBody = capturedBody as CapturedGeminiBody | null;
    assert(
      capturedUrl.includes(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
      ),
      'Routes natural Arabic command directly to fastest gemini-3.5-flash-lite first'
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

    // Verify 503 / 429 instantly fails over through gemini-3.5-flash-lite -> gemini-flash-latest -> gemini-3.8-flash and caches the winner
    resetResolvedGeminiModel();
    const calledUrls: string[] = [];
    setAiFetchOverride(async (url) => {
      calledUrls.push(url);
      if (url.includes('gemini-3.5-flash-lite')) {
        return {
          ok: false,
          status: 503,
          json: async () => ({ error: { message: 'High demand' } }),
          text: async () => 'Service temporarily unavailable',
        };
      }
      if (url.includes('gemini-flash-latest')) {
        return {
          ok: false,
          status: 429,
          json: async () => ({ error: { message: 'Rate limit exceeded' } }),
          text: async () => 'Too Many Requests',
        };
      }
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
                      actions: [],
                      reply: 'وانت من أهله! تحب أفصل الأجهزة غير الأساسية قبل ما تنام؟',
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

    const goodNight = await resolveAiVoiceIntent({
      transcript: 'تصبح على خير',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      calledUrls.length === 3 &&
        calledUrls[0].includes('gemini-3.5-flash-lite') &&
        calledUrls[1].includes('gemini-flash-latest') &&
        calledUrls[2].includes('gemini-3.8-flash') &&
        goodNight.source === 'gemini' &&
        goodNight.modelUsed === 'gemini-3.8-flash' &&
        goodNight.followUpExpected === true,
      'Fails over instantly on 503/429 (gemini-3.5-flash-lite -> gemini-flash-latest -> gemini-3.8-flash)'
    );

    // Next turn reuses the cached working model first
    const cachedFollowUp = await resolveAiVoiceIntent({
      transcript: 'أيوة',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      calledUrls.length === 4 &&
        calledUrls[3].includes('gemini-3.8-flash') &&
        cachedFollowUp.modelUsed === 'gemini-3.8-flash',
      'Caches the succeeding model for subsequent turns with zero failover overhead'
    );
  }

  console.log('\n[Suite 2] 6-Turn Rolling Memory & Continuous Turn-Taking');
  {
    resetResolvedGeminiModel();
    const longHistory: AiConversationTurn[] = [
      { role: 'user', text: 'turn 1' },
      { role: 'assistant', text: 'reply 1' },
      { role: 'user', text: 'turn 2' },
      { role: 'assistant', text: 'reply 2' },
      { role: 'user', text: 'turn 3' },
      { role: 'assistant', text: 'reply 3' },
      { role: 'user', text: 'الجو ضلمة' },
      { role: 'assistant', text: 'تحب أشغل لمبة المكتب؟' },
    ];
    const trimmed = trimConversationHistory(longHistory);
    assert(
      MAX_AI_HISTORY_TURNS === 6 &&
        trimmed.length === MAX_AI_HISTORY_TURNS &&
        trimmed[0].text === 'turn 2' &&
        trimmed[5].text === 'تحب أشغل لمبة المكتب؟',
      'trimConversationHistory caps rolling memory to the latest 6 turns'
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
                    text: '```json\n{"understood":true,"actions":[],"reply":"تحت أمرك، يومك سعيد!","followUpExpected":false,"requiresCriticalConfirm":false,"dismiss":true}\n```',
                  },
                ],
              },
            },
          ],
        }),
      };
    });

    const closingTurn = await resolveAiVoiceIntent({
      transcript: 'شكراً تمام كده',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
      history: longHistory,
    });

    assert(
      capturedContentsLength === MAX_AI_HISTORY_TURNS + 1,
      'Sends last 6 history turns plus current user prompt to Gemini'
    );
    assert(
      closingTurn.understood &&
        closingTurn.followUpExpected === false &&
        closingTurn.dismiss === true,
      'Closes continuous conversation cleanly (followUpExpected=false) on farewell'
    );
  }

  console.log('\n[Suite 3] Critical Outlet Safety Protection');
  {
    resetResolvedGeminiModel();
    setGeminiApiKeyOverride('');
    setGroqApiKeyOverride('');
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
        masterOffFallback.requiresCriticalConfirm === false &&
        Boolean(masterOffFallback.diagnostic),
      'Turn-off-all protects critical channel 2 (الراوتر) and exposes dev diagnostic when API key is empty'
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

  console.log('\n[Suite 4] Offline & HTTP Failure Fallbacks + Groq Failover + Egyptian Local NLU');
  {
    resetResolvedGeminiModel();
    let fetchCalled = false;
    setGeminiApiKeyOverride('unit-test-gemini-key');
    setGroqApiKeyOverride('');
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
        httpErrorFallback.actions[0].state === 'ON' &&
        Boolean(httpErrorFallback.diagnostic?.includes('503')),
      'Gemini HTTP 503 falls back cleanly with clear HTTP 503 diagnostic'
    );

    // Instant 0ms Groq failover on Gemini 503 when key starts with `gsk_`
    resetResolvedGeminiModel();
    setGeminiApiKeyOverride('unit-test-gemini-key');
    setGroqApiKeyOverride('gsk_unit_test_groq_key');
    const failoverUrls: string[] = [];
    let groqAuthHeader = '';
    let groqModelSent = '';
    let groqResponseFormatType = '';
    setAiFetchOverride(async (url, init) => {
      failoverUrls.push(url);
      if (url.includes('generativelanguage.googleapis.com')) {
        return { ok: false, status: 503, json: async () => ({}) };
      }
      groqAuthHeader = init?.headers?.Authorization ?? '';
      const parsed = JSON.parse(init?.body ?? '{}') as {
        model?: string;
        response_format?: { type?: string };
      };
      groqModelSent = parsed.model ?? '';
      groqResponseFormatType = parsed.response_format?.type ?? '';
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  understood: true,
                  actions: [{ channel: 3, state: 'ON' }],
                  reply: 'نورتلك لمبة المكتب يا باشا، تحب أعمل حاجة تانية؟',
                  followUpExpected: true,
                  requiresCriticalConfirm: false,
                }),
              },
            },
          ],
        }),
      };
    });

    const groqResult = await resolveAiVoiceIntent({
      transcript: 'الجو ضلمة أوي',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
      history: [{ role: 'user', text: 'مساء الخير' }],
    });

    assert(
      CLOUD_LLM_TIMEOUT_MS === 4500 &&
        TTS_FETCH_TIMEOUT_MS === 5000 &&
        isValidGroqApiKey('gsk_unit_test_groq_key') &&
        !isValidGroqApiKey('not_a_groq_key'),
      'Enforces 4500ms LLM / 5000ms TTS strict timeouts and validates gsk_ Groq key prefix'
    );
    assert(
      failoverUrls.length === 2 &&
        failoverUrls[0].includes('gemini-3.5-flash-lite') &&
        failoverUrls[1] === 'https://api.groq.com/openai/v1/chat/completions' &&
        groqAuthHeader === 'Bearer gsk_unit_test_groq_key' &&
        groqModelSent === 'llama-3.3-70b-versatile' &&
        groqResponseFormatType === 'json_object' &&
        groqResult.source === 'groq' &&
        groqResult.modelUsed === 'llama-3.3-70b-versatile' &&
        groqResult.actions.length === 1 &&
        groqResult.actions[0].channel === 3,
      'Fails over immediately (0ms, no retry loop) on Gemini 503 to Groq llama-3.3-70b-versatile when key starts with gsk_'
    );

    // Invalid Groq key (not starting with gsk_) is skipped cleanly with clear diagnostic hint
    resetResolvedGeminiModel();
    setGeminiApiKeyOverride('unit-test-gemini-key');
    setGroqApiKeyOverride('invalid-groq-key-without-prefix');
    let groqCalledWithBadKey = false;
    setAiFetchOverride(async (url) => {
      if (url.includes('api.groq.com')) {
        groqCalledWithBadKey = true;
      }
      return { ok: false, status: 503, json: async () => ({}) };
    });

    const skippedGroq = await resolveAiVoiceIntent({
      transcript: 'شغل شاشة الاستوديو',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      !groqCalledWithBadKey &&
        skippedGroq.source === 'local' &&
        Boolean(skippedGroq.diagnostic?.includes('gsk_')),
      'Skips Groq when EXPO_PUBLIC_GROQ_API_KEY lacks gsk_ prefix and logs clear gsk_ hint'
    );

    // Fast timeout on hanging Gemini request fails over immediately to Groq
    resetResolvedGeminiModel();
    setLlmTimeoutOverride(60);
    setGeminiApiKeyOverride('unit-test-gemini-key');
    setGroqApiKeyOverride('gsk_fast_timeout_key');
    setAiFetchOverride(async (url, init) => {
      if (url.includes('generativelanguage.googleapis.com')) {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener(
            'abort',
            () => reject(new Error('Aborted due to timeout')),
            { once: true }
          );
        });
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  understood: true,
                  actions: [{ channel: 1, state: 'ON' }],
                  reply: 'شغلتلك شاشة الاستوديو فورا.',
                  followUpExpected: false,
                  requiresCriticalConfirm: false,
                }),
              },
            },
          ],
        }),
      };
    });

    const tStart = Date.now();
    const timeoutFailover = await resolveAiVoiceIntent({
      transcript: 'شغل الشاشة',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    const elapsedMs = Date.now() - tStart;
    setLlmTimeoutOverride(null);
    assert(
      timeoutFailover.source === 'groq' &&
        timeoutFailover.actions.length === 1 &&
        timeoutFailover.actions[0].channel === 1 &&
        elapsedMs < 1000,
      'AbortController timeout cancels hung Gemini request and fails over immediately to Groq'
    );

    // External caller AbortController cancels in-flight request cleanly when newer speech arrives
    const callerAbort = new AbortController();
    callerAbort.abort();
    const abortedResult = await resolveAiVoiceIntent({
      transcript: 'شغل المصابيح',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
      signal: callerAbort.signal,
    });
    assert(
      abortedResult.aborted === true && abortedResult.actions.length === 0,
      'External AbortSignal cancels stale AI request cleanly without executing actions'
    );

    // Upgraded Smart Egyptian Local NLU when offline / no cloud keys
    setGeminiApiKeyOverride('');
    setGroqApiKeyOverride('');
    setAiFetchOverride(null);

    const lightsLocal = await resolveAiVoiceIntent({
      transcript: 'شغل المصابيح كلها',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      lightsLocal.understood &&
        lightsLocal.actions.length === 1 &&
        lightsLocal.actions[0].channel === 3 &&
        lightsLocal.actions[0].state === 'ON',
      'Smart Egyptian local NLU maps "شغل المصابيح كلها" to lamp outlet ON'
    );

    const exceptLocal = await resolveAiVoiceIntent({
      transcript: 'اقفل كله ما عدا النت',
      outlets: [
        { id: 1, name: 'شاشة الاستوديو', isOn: true, isCritical: false },
        { id: 2, name: 'الراوتر', isOn: true, isCritical: true },
        { id: 3, name: 'لمبة المكتب', isOn: true, isCritical: false },
        { id: 4, name: 'ماكينة القهوة', isOn: true, isCritical: false },
      ],
      language: 'ar',
    });
    assert(
      exceptLocal.understood &&
        !exceptLocal.actions.some((a) => a.channel === 2) &&
        exceptLocal.actions.length === 3 &&
        exceptLocal.actions.every((a) => a.state === 'OFF'),
      'Smart Egyptian local NLU handles "اقفل كله ما عدا النت" keeping Router on'
    );

    const goodnightLocal = await resolveAiVoiceIntent({
      transcript: 'تصبح على خير',
      outlets: [
        { id: 1, name: 'شاشة الاستوديو', isOn: true, isCritical: false },
        { id: 2, name: 'الراوتر', isOn: true, isCritical: true },
      ],
      language: 'ar',
    });
    assert(
      goodnightLocal.understood &&
        goodnightLocal.actions.length === 0 &&
        goodnightLocal.followUpExpected === true &&
        goodnightLocal.reply.includes('وانت من أهله'),
      'Smart Egyptian local NLU responds warmly to "تصبح على خير" and offers sleep shutoff'
    );

    const greetingLocal = await resolveAiVoiceIntent({
      transcript: 'إزيك',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    const statusLocal = await resolveAiVoiceIntent({
      transcript: 'إيه اللي شغال',
      outlets: SAMPLE_OUTLETS,
      language: 'ar',
    });
    assert(
      greetingLocal.understood &&
        greetingLocal.followUpExpected &&
        statusLocal.understood &&
        statusLocal.reply.includes('الراوتر'),
      'Smart Egyptian local NLU handles warm greetings and live status questions'
    );
  }

  console.log('\n[Suite 5] Neural TTS Sanitizer, Playback & Safe Fallback');
  {
    const sanitized = sanitizeSpeechText('تَمَّ تَشغيل **لَمبَة المَكتَب** 💡✨ / (1) \\ 2');
    assert(
      sanitized === 'تم تشغيل لمبة المكتب 1 2',
      'sanitizeSpeechText strips Arabic tashkeel diacritics, markdown, emojis, and slashes'
    );

    // Primary #1: Vercel Edge Neural TTS Proxy (EXPO_PUBLIC_TTS_PROXY_URL)
    setTtsProxyUrlOverride('https://electronova-tts.vercel.app');
    let capturedProxyUrl = '';
    let capturedProxyMethod = '';
    interface CapturedProxyBody {
      text?: string;
      voice?: string;
    }
    let capturedProxyBody: CapturedProxyBody | null = null;
    let playedProxyPayload: NeuralTtsAudioPayload | null = null;
    let proxyDoneCount = 0;

    setNeuralTtsFetchOverride(async (url, init) => {
      capturedProxyUrl = url;
      capturedProxyMethod = init?.method ?? 'GET';
      capturedProxyBody = init?.body
        ? (JSON.parse(init.body) as CapturedProxyBody)
        : null;
      if (url.includes('electronova-tts.vercel.app/api/tts')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({}),
          arrayBuffer: async () =>
            new Uint8Array([255, 251, 144, 100, 0, 0, 0, 0]).buffer,
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    setNeuralTtsPlaybackOverride(async (payload, onStart, onDone) => {
      playedProxyPayload = payload;
      onStart?.();
      onDone?.();
      return true;
    });

    await speakReply('منوّر يا فندم! أؤمرني', 'ar', () => {
      proxyDoneCount += 1;
    });

    const proxyAudio = playedProxyPayload as NeuralTtsAudioPayload | null;
    const bodyAr = capturedProxyBody as CapturedProxyBody | null;
    assert(
      getTtsProxyUrl() === 'https://electronova-tts.vercel.app' &&
        capturedProxyUrl === 'https://electronova-tts.vercel.app/api/tts' &&
        capturedProxyMethod === 'POST' &&
        bodyAr?.voice === 'ar-EG-SalmaNeural' &&
        proxyAudio !== null &&
        proxyAudio.provider === 'edge-neural' &&
        proxyAudio.extension === 'mp3' &&
        proxyAudio.mimeType === 'audio/mpeg' &&
        proxyDoneCount === 1,
      'speakReply sends single clean POST to EXPO_PUBLIC_TTS_PROXY_URL with ar-EG-SalmaNeural and plays MP3'
    );

    // English proxy routing
    await speakReply('Hello! Welcome to ElectroNova.', 'en', () => {});
    const bodyEn = capturedProxyBody as CapturedProxyBody | null;
    assert(
      bodyEn?.voice === 'en-US-JennyNeural',
      'speakReply routes English requests to en-US-JennyNeural on the TTS proxy'
    );

    // Secondary Cloud Fallback: When proxy is unset or fails, falls back to Gemini Neural TTS
    setTtsProxyUrlOverride('');
    let playedGeminiPayload: NeuralTtsAudioPayload | null = null;
    let geminiDoneCount = 0;
    process.env.EXPO_PUBLIC_GEMINI_API_KEY =
      process.env.EXPO_PUBLIC_GEMINI_API_KEY || 'test-tts-key';
    setNeuralTtsFetchOverride(async (url) => {
      // Simulate proxy down, only gemini tts responding
      if (url.includes('generativelanguage.googleapis.com') && url.includes('tts')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: 'audio/wav',
                        data: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=',
                      },
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    setNeuralTtsPlaybackOverride(async (payload, onStart, onDone) => {
      playedGeminiPayload = payload;
      onStart?.();
      onDone?.();
      return true;
    });

    await speakReply('أَهلاً بِكَ في إلكترونوفا ✨', 'ar', () => {
      geminiDoneCount += 1;
    });

    const geminiAudio = playedGeminiPayload as NeuralTtsAudioPayload | null;
    assert(
      geminiAudio !== null &&
        geminiAudio.provider === 'gemini-neural' &&
        geminiAudio.mimeType === 'audio/wav' &&
        geminiDoneCount === 1,
      'speakReply falls back smoothly to Gemini Neural TTS (WAV) if TTS proxy is unconfigured or down'
    );

    // Offline fallback path
    setNeuralTtsPlaybackOverride(null);
    setNeuralTtsFetchOverride(null);
    let fallbackDoneCount = 0;
    await speakReply('أهلا بك في إلكترونوفا', 'ar', () => {
      fallbackDoneCount += 1;
    }, { preferOffline: true });
    assert(
      fallbackDoneCount === 1,
      'speakReply falls back safely to local expo-speech when offline/preferOffline and invokes onDone once'
    );

    let stopThrew = false;
    try {
      await stopSpeaking();
    } catch {
      stopThrew = true;
    }
    assert(!stopThrew, 'stopSpeaking interrupts cleanly without throwing');
  }

  console.log('\n[Suite 6] Warm Egyptian Greetings/Closings, Prosody & Expo Go Native-Module Safety');
  {
    const openAr1 = buildWarmOpeningGreeting('ar');
    const openAr2 = buildWarmOpeningGreeting('ar');
    const openEn1 = buildWarmOpeningGreeting('en');
    const openEn2 = buildWarmOpeningGreeting('en');
    assert(
      openAr1.length > 0 &&
        openAr2.length > 0 &&
        openAr1 !== openAr2 &&
        openEn1.length > 0 &&
        openEn1 !== openEn2,
      'buildWarmOpeningGreeting cycles non-repeating warm Egyptian & English opening phrases'
    );

    const closeAr1 = buildWarmClosingFarewell('ar', 'general');
    const closeAr2 = buildWarmClosingFarewell('ar', 'general');
    const goodnightAr = buildWarmClosingFarewell('ar', 'goodnight');
    assert(
      closeAr1.length > 0 &&
        closeAr1 !== closeAr2 &&
        goodnightAr.includes('خير'),
      'buildWarmClosingFarewell returns varied warm Egyptian closings and goodnight farewells'
    );

    setGeminiApiKeyOverride('');
    setGroqApiKeyOverride('');
    setAiFetchOverride(null);
    for (const phrase of ['شكراً', 'تمام كده', 'سلام', 'اقفل']) {
      const farewellRes = await resolveAiVoiceIntent({
        transcript: phrase,
        outlets: SAMPLE_OUTLETS,
        language: 'ar',
      });
      assert(
        farewellRes.understood &&
          farewellRes.dismiss === true &&
          farewellRes.followUpExpected === false &&
          farewellRes.reply.length > 0,
        `Closing phrase "${phrase}" triggers warm farewell with dismiss=true`
      );
    }

    const goodnightQuiet = await resolveAiVoiceIntent({
      transcript: 'تصبح على خير',
      outlets: [
        { id: 1, name: 'شاشة الاستوديو', isOn: false, isCritical: false },
        { id: 2, name: 'الراوتر', isOn: true, isCritical: true },
      ],
      language: 'ar',
    });
    assert(
      goodnightQuiet.understood &&
        goodnightQuiet.dismiss === true &&
        goodnightQuiet.followUpExpected === false &&
        goodnightQuiet.reply.includes('خير'),
      '"تصبح على خير" when non-critical outlets are off responds with warm goodnight closing'
    );

    assert(
      LOCAL_AR_SPEECH_RATE === 0.98 && LOCAL_AR_SPEECH_PITCH === 1.02,
      'Local Arabic expo-speech fallback uses smooth 0.98 rate and 1.02 pitch'
    );

    // Expo Go missing-native-module guard: checks requireOptionalNativeModule FIRST and never calls require('expo-speech-recognition')
    let packageRequireInvokedWhenMissing = false;
    const absentNativeResult = resolveSpeechRecognitionModule({
      platformOS: 'android',
      probeNativeModule: () => null,
      loadPackage: () => {
        packageRequireInvokedWhenMissing = true;
        throw new Error("Cannot find native module 'ExpoSpeechRecognition'");
      },
    });
    assert(
      absentNativeResult === null && !packageRequireInvokedWhenMissing,
      'Returns null cleanly without calling require("expo-speech-recognition") when requireOptionalNativeModule returns null'
    );

    const crashedLoaderResult = resolveSpeechRecognitionModule({
      platformOS: 'android',
      probeNativeModule: () => ({}),
      loadPackage: () => {
        throw new Error("Cannot find native module 'ExpoSpeechRecognition'");
      },
    });
    const invalidModuleResult = resolveSpeechRecognitionModule({
      platformOS: 'android',
      probeNativeModule: () => ({}),
      loadPackage: () => ({
        ExpoSpeechRecognitionModule: {},
      }),
    });
    const validModuleResult = resolveSpeechRecognitionModule({
      platformOS: 'android',
      probeNativeModule: () => ({}),
      loadPackage: () => ({
        ExpoSpeechRecognitionModule: {
          start: () => {},
          stop: () => {},
          requestPermissionsAsync: async () => ({ granted: true }),
        },
      }),
    });
    assert(
      crashedLoaderResult === null &&
        invalidModuleResult === null &&
        validModuleResult !== null,
      'resolveSpeechRecognitionModule handles thrown loaders, invalid objects, and valid native modules safely'
    );
  }

  // Restore hooks
  setAiFetchOverride(null);
  setGeminiApiKeyOverride(undefined);
  setGroqApiKeyOverride(undefined);
  setLlmTimeoutOverride(null);
  setNeuralTtsFetchOverride(null);
  setNeuralTtsPlaybackOverride(null);
  setTtsProxyUrlOverride(null);
  resetResolvedGeminiModel();

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

void runTests();
