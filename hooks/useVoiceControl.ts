import type {
  ExpoSpeechRecognitionErrorEvent,
  ExpoSpeechRecognitionModule,
  ExpoSpeechRecognitionResultEvent,
} from 'expo-speech-recognition';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useTranslation } from '../i18n';
import type { AppLanguage } from '../types';
import {
  buildLiveVoiceQuickCommands,
  detectVoiceLanguage,
  normalizeVoiceText,
} from '../services/voiceCommandService';
import {
  MAX_AI_HISTORY_TURNS,
  mapOutletsToAiInput,
  resolveAiVoiceIntent,
  trimConversationHistory,
  type AiConversationTurn,
  type AiVoiceAction,
} from '../services/aiVoiceIntentService';
import {
  buildMicTapPrompt,
  buildTimeAwareVoiceGreeting,
  buildVoiceResponseText,
  type VoiceFeedbackEvent,
} from '../services/voiceFeedbackService';
import {
  speakReply,
  stopSpeaking as stopSpeechEngine,
} from '../services/voiceSpeechService';
import { useActivityStore } from '../store/useActivityStore';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import { localizeDefaultLabel } from '../utils/format';
import { useDeviceController } from './useDeviceController';
import { useHaptics } from './useHaptics';

export type VoiceOutcome = 'idle' | 'success' | 'warning' | 'error';

export interface UseVoiceControlOptions {
  /** Tracks modal visibility to auto-start listening on open and stop on close. */
  visible?: boolean;
  /** Optional modal close callback invoked automatically after voice dismiss commands. */
  onClose?: () => void;
}

type NativeSpeechModule = typeof ExpoSpeechRecognitionModule;

const MAX_SILENT_RETRIES = 3;
const RELISTEN_AFTER_TTS_DELAY_MS = 350;
const RELISTEN_NO_TTS_DELAY_MS = 600;
const SILENCE_RETRY_DELAY_MS = 500;

const CRITICAL_CONFIRM_PHRASES = new Set(
  [
    'ايوه',
    'أيوة',
    'نعم',
    'أكيد',
    'اكيد',
    'تمام',
    'افصله',
    'اقفله',
    'اطفيه',
    'موافق',
    'yes',
    'yeah',
    'yep',
    'sure',
    'confirm',
    'do it',
    'turn it off',
    'shut it off',
  ].map(normalizeVoiceText)
);

const CRITICAL_CANCEL_PHRASES = new Set(
  [
    'لا',
    'إلغاء',
    'الغاء',
    'الغي',
    'سيبه',
    'خليه',
    'بلاش',
    'لا شكرا',
    'no',
    'nope',
    'cancel',
    'keep it',
    'keep it on',
    'never mind',
  ].map(normalizeVoiceText)
);

function getSpeechRecognitionModule(): NativeSpeechModule | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pkg = require('expo-speech-recognition') as {
      ExpoSpeechRecognitionModule?: NativeSpeechModule;
    };
    const mod = pkg?.ExpoSpeechRecognitionModule;
    if (
      mod &&
      typeof mod.start === 'function' &&
      typeof mod.stop === 'function' &&
      typeof mod.requestPermissionsAsync === 'function'
    ) {
      if (
        Platform.OS === 'web' &&
        typeof mod.isRecognitionAvailable === 'function' &&
        !mod.isRecognitionAvailable()
      ) {
        return null;
      }
      return mod;
    }
  } catch {
    // Standard Expo Go does not include the native ExpoSpeechRecognition module
  }
  return null;
}

export function useVoiceControl(options?: UseVoiceControlOptions) {
  const modalVisible = options?.visible;
  const { language } = useTranslation();
  const haptics = useHaptics();
  const controller = useDeviceController();

  const outlets = useDeviceStore((s) => s.outlets);
  const voiceFeedbackEnabled = usePreferencesStore((s) => s.voiceFeedbackEnabled);
  const setVoiceFeedbackEnabled = usePreferencesStore(
    (s) => s.setVoiceFeedbackEnabled
  );

  const nativeSpeech = useMemo(() => getSpeechRecognitionModule(), []);
  const speechRecognitionAvailable = nativeSpeech !== null;

  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [activePromptText, setActivePromptText] = useState('');
  const [transcript, setTranscript] = useState('');
  const [lastResponse, setLastResponse] = useState('');
  const [lastOutcome, setLastOutcome] = useState<VoiceOutcome>('idle');
  const [pendingCriticalActions, setPendingCriticalActions] = useState<
    AiVoiceAction[] | null
  >(null);

  const isMountedRef = useRef(true);
  const handsFreeActiveRef = useRef(false);
  const silentRetryCountRef = useRef(0);
  const silenceHandledForTurnRef = useRef(false);
  const finalHandledRef = useRef(false);
  const latestTranscriptRef = useRef('');
  const promptSessionRef = useRef(0);
  const permissionDeniedRef = useRef(false);
  const relistenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conversationHistoryRef = useRef<AiConversationTurn[]>([]);
  const pendingCriticalRef = useRef<AiVoiceAction[] | null>(null);

  const setPendingCritical = useCallback(
    (actions: AiVoiceAction[] | null) => {
      pendingCriticalRef.current = actions;
      if (isMountedRef.current) {
        setPendingCriticalActions(actions);
      }
    },
    []
  );

  const appendHistoryExchange = useCallback(
    (userText: string, assistantText: string) => {
      conversationHistoryRef.current = trimConversationHistory(
        [
          ...conversationHistoryRef.current,
          { role: 'user', text: userText },
          { role: 'assistant', text: assistantText },
        ],
        MAX_AI_HISTORY_TURNS
      );
    },
    []
  );

  const modalVisibleRef = useRef(modalVisible);
  const onCloseRef = useRef(options?.onClose);

  useEffect(() => {
    modalVisibleRef.current = modalVisible;
    onCloseRef.current = options?.onClose;
  }, [modalVisible, options?.onClose]);

  const clearRelistenTimer = useCallback(() => {
    if (relistenTimerRef.current !== null) {
      clearTimeout(relistenTimerRef.current);
      relistenTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      handsFreeActiveRef.current = false;
      clearRelistenTimer();
      void stopSpeechEngine();
      try {
        nativeSpeech?.abort?.();
      } catch {
        // ignore cleanup errors
      }
    };
  }, [clearRelistenTimer, nativeSpeech]);

  const quickCommands = useMemo(
    () => buildLiveVoiceQuickCommands(outlets, language),
    [outlets, language]
  );

  const stopSpeaking = useCallback(async () => {
    await stopSpeechEngine();
    if (isMountedRef.current) {
      setIsSpeaking(false);
    }
  }, []);

  const startListening = useCallback(async () => {
    clearRelistenTimer();
    await stopSpeaking();
    haptics.triggerSelection();

    if (!nativeSpeech) {
      // Never fake active listening in Expo Go when native module is absent
      if (isMountedRef.current) {
        setIsListening(false);
      }
      return;
    }

    try {
      const perm = await nativeSpeech.requestPermissionsAsync();
      if (!perm.granted) {
        permissionDeniedRef.current = true;
        handsFreeActiveRef.current = false;
        if (isMountedRef.current) {
          setPermissionDenied(true);
          setIsListening(false);
          setLastOutcome('error');
        }
        return;
      }

      permissionDeniedRef.current = false;
      if (isMountedRef.current) {
        setPermissionDenied(false);
        setTranscript('');
        setLastOutcome('idle');
        setIsListening(true);
      }

      finalHandledRef.current = false;
      silenceHandledForTurnRef.current = false;
      latestTranscriptRef.current = '';

      const liveOutlets = useDeviceStore.getState().outlets;
      const contextualStrings = Array.from(
        new Set(
          liveOutlets
            .flatMap((outlet) => [
              outlet.name.trim(),
              localizeDefaultLabel(outlet.name, 'ar').trim(),
              localizeDefaultLabel(outlet.name, 'en').trim(),
            ])
            .filter(Boolean)
        )
      );

      nativeSpeech.start({
        lang: language === 'ar' ? 'ar-EG' : 'en-US',
        interimResults: true,
        continuous: false,
        contextualStrings,
      });
    } catch {
      if (isMountedRef.current) {
        setIsListening(false);
        setLastOutcome('error');
      }
    }
  }, [clearRelistenTimer, haptics, language, nativeSpeech, stopSpeaking]);

  const stopListening = useCallback(() => {
    clearRelistenTimer();
    if (isMountedRef.current) {
      setIsListening(false);
    }
    try {
      nativeSpeech?.stop?.();
    } catch {
      // ignore stop errors
    }
  }, [clearRelistenTimer, nativeSpeech]);

  const scheduleRelisten = useCallback(
    (delayMs: number) => {
      clearRelistenTimer();
      if (
        !isMountedRef.current ||
        modalVisibleRef.current !== true ||
        !handsFreeActiveRef.current ||
        permissionDeniedRef.current ||
        !speechRecognitionAvailable
      ) {
        return;
      }

      relistenTimerRef.current = setTimeout(() => {
        relistenTimerRef.current = null;
        if (
          isMountedRef.current &&
          modalVisibleRef.current === true &&
          handsFreeActiveRef.current &&
          !permissionDeniedRef.current &&
          speechRecognitionAvailable
        ) {
          void startListening();
        }
      }, delayMs);
    },
    [clearRelistenTimer, speechRecognitionAvailable, startListening]
  );

  const speakText = useCallback(
    async (
      text: string,
      spokenLang: AppLanguage = language,
      optionsArg?: {
        forceSpeak?: boolean;
        relistenAfter?: boolean;
        onSpeechComplete?: () => void;
        skipLastResponse?: boolean;
      }
    ): Promise<string> => {
      const token = promptSessionRef.current;
      const forceSpeak = optionsArg?.forceSpeak ?? false;
      const relistenAfter = optionsArg?.relistenAfter ?? false;
      const onSpeechComplete = optionsArg?.onSpeechComplete;

      if (!optionsArg?.skipLastResponse && isMountedRef.current) {
        setLastResponse(text);
      }

      if (!forceSpeak && !voiceFeedbackEnabled) {
        onSpeechComplete?.();
        if (relistenAfter) {
          scheduleRelisten(RELISTEN_NO_TTS_DELAY_MS);
        }
        return text;
      }

      let finished = false;
      const handleFinished = () => {
        if (finished) return;
        finished = true;
        if (isMountedRef.current) {
          setIsSpeaking(false);
        }
        if (promptSessionRef.current !== token) {
          return;
        }
        onSpeechComplete?.();
        if (relistenAfter) {
          scheduleRelisten(RELISTEN_AFTER_TTS_DELAY_MS);
        }
      };

      await speakReply(text, spokenLang, handleFinished, {
        onStart: () => {
          if (isMountedRef.current && promptSessionRef.current === token) {
            setIsSpeaking(true);
          }
        },
      });

      return text;
    },
    [language, scheduleRelisten, voiceFeedbackEnabled]
  );

  const speakResponse = useCallback(
    async (
      event: VoiceFeedbackEvent,
      spokenLang = language,
      optionsArg?: {
        forceSpeak?: boolean;
        relistenAfter?: boolean;
        onSpeechComplete?: () => void;
      }
    ): Promise<string> => {
      const text = buildVoiceResponseText(event, spokenLang);
      return speakText(text, spokenLang, optionsArg);
    },
    [language, speakText]
  );

  const executeOutletActions = useCallback(
    async (
      actions: AiVoiceAction[],
      sourceTranscript: string,
      activeLang: AppLanguage
    ): Promise<{ ok: boolean; offlineError: boolean }> => {
      const stateSnapshot = useDeviceStore.getState();
      const isDemoMode = stateSnapshot.transportEnvironment === 'mock';
      const activitySource = isDemoMode ? 'demo' : 'hardware';
      const isAr = activeLang === 'ar';

      for (const action of actions) {
        const liveOutlets = useDeviceStore.getState().outlets;
        const targetOutlet = liveOutlets.find(
          (o) => o.channelNumber === action.channel
        );
        if (!targetOutlet) continue;

        const targetState = action.state === 'ON';
        if (targetOutlet.isOn === targetState) {
          continue;
        }

        const res = await controller.executeToggleOutlet(
          targetOutlet.id,
          targetState
        );

        if (!res.ok) {
          const nowOffline =
            useDeviceStore.getState().connectivity === 'offline' ||
            res.errorCode === 'UNCONFIGURED';
          return { ok: false, offlineError: nowOffline };
        }

        const displayName = localizeDefaultLabel(targetOutlet.name, activeLang);
        useActivityStore.getState().recordEvent({
          source: activitySource,
          type: targetState ? 'outlet_on' : 'outlet_off',
          outcome: 'success',
          title: isAr
            ? `تحكم صوتي · ${displayName}`
            : `Voice Control · ${displayName}`,
          description: isAr
            ? `تم التنفيذ بالمساعد الذكي: "${sourceTranscript}"`
            : `Executed via Voice AI: "${sourceTranscript}"`,
          outletId: targetOutlet.id,
          channelNumber: targetOutlet.channelNumber,
        });
      }

      return { ok: true, offlineError: false };
    },
    [controller]
  );

  const confirmCriticalActions = useCallback(async () => {
    const actionsToRun = pendingCriticalRef.current;
    if (!actionsToRun || actionsToRun.length === 0) return;

    promptSessionRef.current += 1;
    clearRelistenTimer();
    await stopSpeaking();

    const activeLang = language;
    const isAr = activeLang === 'ar';
    if (isMountedRef.current) {
      setIsProcessing(true);
    }

    try {
      const stateSnapshot = useDeviceStore.getState();
      if (stateSnapshot.connectivity === 'offline') {
        haptics.triggerError();
        if (isMountedRef.current) setLastOutcome('error');
        await speakResponse({ type: 'offline' }, activeLang, {
          relistenAfter: false,
        });
        return;
      }

      const execResult = await executeOutletActions(
        actionsToRun,
        isAr ? 'تأكيد إيقاف جهاز محمي' : 'Confirmed critical device shutoff',
        activeLang
      );

      setPendingCritical(null);

      if (!execResult.ok) {
        haptics.triggerError();
        if (isMountedRef.current) setLastOutcome('error');
        await speakResponse(
          { type: execResult.offlineError ? 'offline' : 'unrecognized' },
          activeLang,
          { relistenAfter: true }
        );
        return;
      }

      const confirmReply = isAr
        ? 'تم التأكيد وفصل الجهاز المطلوب.'
        : 'Confirmed. Turned off the protected device.';
      appendHistoryExchange(isAr ? 'نعم متأكد' : 'Yes, confirm', confirmReply);
      haptics.triggerSuccess();
      if (isMountedRef.current) setLastOutcome('success');
      await speakText(confirmReply, activeLang, { relistenAfter: false });
    } finally {
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  }, [
    appendHistoryExchange,
    clearRelistenTimer,
    executeOutletActions,
    haptics,
    language,
    setPendingCritical,
    speakResponse,
    speakText,
    stopSpeaking,
  ]);

  const cancelCriticalActions = useCallback(async () => {
    if (!pendingCriticalRef.current) return;

    promptSessionRef.current += 1;
    clearRelistenTimer();
    await stopSpeaking();
    setPendingCritical(null);
    haptics.triggerSelection();

    const activeLang = language;
    const cancelReply =
      activeLang === 'ar'
        ? 'تمام، سيبت الجهاز شغال بأمان.'
        : 'Got it, keeping the critical device safely on.';
    appendHistoryExchange(
      activeLang === 'ar' ? 'لا، إبقاءه شغال' : 'No, keep it on',
      cancelReply
    );
    if (isMountedRef.current) {
      setLastOutcome('success');
    }
    await speakText(cancelReply, activeLang, { relistenAfter: false });
  }, [
    appendHistoryExchange,
    clearRelistenTimer,
    haptics,
    language,
    setPendingCritical,
    speakText,
    stopSpeaking,
  ]);

  const executeVoiceTranscript = useCallback(
    async (rawText: string) => {
      promptSessionRef.current += 1;
      clearRelistenTimer();
      await stopSpeaking();
      silentRetryCountRef.current = 0;

      const trimmed = rawText.trim();
      const responseLang = detectVoiceLanguage(trimmed, language);

      if (!trimmed) {
        if (isMountedRef.current) setLastOutcome('warning');
        await speakResponse({ type: 'unrecognized' }, responseLang, {
          relistenAfter: true,
        });
        return;
      }

      // Direct verbal response to an active critical-device confirmation prompt
      if (pendingCriticalRef.current && pendingCriticalRef.current.length > 0) {
        const norm = normalizeVoiceText(trimmed);
        if (CRITICAL_CANCEL_PHRASES.has(norm)) {
          await cancelCriticalActions();
          return;
        }
        if (CRITICAL_CONFIRM_PHRASES.has(norm)) {
          await confirmCriticalActions();
          return;
        }
      }

      if (isMountedRef.current) {
        setTranscript(trimmed);
        setIsProcessing(true);
      }

      try {
        const stateSnapshot = useDeviceStore.getState();
        const aiResult = await resolveAiVoiceIntent({
          transcript: trimmed,
          outlets: mapOutletsToAiInput(stateSnapshot.outlets),
          language: responseLang,
          history: conversationHistoryRef.current,
          isOffline: false,
        });

        // Voice Dismiss intent stops continuous listening and closes modal after farewell TTS
        if (aiResult.dismiss) {
          setPendingCritical(null);
          handsFreeActiveRef.current = false;
          stopListening();
          haptics.triggerSelection();
          appendHistoryExchange(trimmed, aiResult.reply);
          if (isMountedRef.current) {
            setLastOutcome('success');
          }
          await speakText(aiResult.reply, responseLang, {
            relistenAfter: false,
            onSpeechComplete: () => {
              if (isMountedRef.current && modalVisibleRef.current === true) {
                onCloseRef.current?.();
              }
            },
          });
          return;
        }

        // Critical device protection: ask confirmation before cutting power
        if (aiResult.requiresCriticalConfirm && aiResult.actions.length > 0) {
          setPendingCritical(aiResult.actions);
          appendHistoryExchange(trimmed, aiResult.reply);
          haptics.triggerSelection();
          if (isMountedRef.current) {
            setLastOutcome('warning');
          }
          await speakText(aiResult.reply, responseLang, {
            relistenAfter: aiResult.followUpExpected,
          });
          return;
        }

        if (aiResult.actions.length > 0) {
          if (useDeviceStore.getState().connectivity === 'offline') {
            setPendingCritical(null);
            haptics.triggerError();
            if (isMountedRef.current) setLastOutcome('error');
            await speakResponse({ type: 'offline' }, responseLang, {
              relistenAfter: true,
            });
            return;
          }

          setPendingCritical(null);
          const execResult = await executeOutletActions(
            aiResult.actions,
            trimmed,
            responseLang
          );

          if (!execResult.ok) {
            haptics.triggerError();
            if (isMountedRef.current) setLastOutcome('error');
            await speakResponse(
              { type: execResult.offlineError ? 'offline' : 'unrecognized' },
              responseLang,
              { relistenAfter: true }
            );
            return;
          }

          appendHistoryExchange(trimmed, aiResult.reply);
          haptics.triggerSuccess();
          if (isMountedRef.current) setLastOutcome('success');
          await speakText(aiResult.reply, responseLang, {
            relistenAfter: aiResult.followUpExpected,
          });
          return;
        }

        // Pure conversational turn / clarifying question
        setPendingCritical(null);
        appendHistoryExchange(trimmed, aiResult.reply);
        if (aiResult.understood) {
          haptics.triggerSelection();
          if (isMountedRef.current) setLastOutcome('success');
        } else {
          haptics.triggerError();
          if (isMountedRef.current) setLastOutcome('warning');
        }

        await speakText(aiResult.reply, responseLang, {
          relistenAfter: aiResult.followUpExpected,
        });
      } finally {
        if (isMountedRef.current) {
          setIsProcessing(false);
        }
      }
    },
    [
      appendHistoryExchange,
      cancelCriticalActions,
      clearRelistenTimer,
      confirmCriticalActions,
      executeOutletActions,
      haptics,
      language,
      setPendingCritical,
      speakResponse,
      speakText,
      stopListening,
      stopSpeaking,
    ]
  );

  const toggleMute = useCallback(() => {
    const next = !voiceFeedbackEnabled;
    setVoiceFeedbackEnabled(next);
    if (!next) {
      void stopSpeaking();
    }
  }, [setVoiceFeedbackEnabled, stopSpeaking, voiceFeedbackEnabled]);

  const replayLastResponse = useCallback(async () => {
    const text = lastResponse.trim();
    if (!text) return;
    promptSessionRef.current += 1;
    clearRelistenTimer();
    const spokenLang = detectVoiceLanguage(text, language);
    await speakText(text, spokenLang, {
      forceSpeak: true,
      relistenAfter: false,
    });
  }, [clearRelistenTimer, language, lastResponse, speakText]);

  // Subscribe cleanly to ExpoSpeechRecognitionModule events when native module exists
  useEffect(() => {
    if (!nativeSpeech || typeof nativeSpeech.addListener !== 'function') {
      return undefined;
    }

    const handleSilentTurnEnd = () => {
      if (silenceHandledForTurnRef.current) return;
      silenceHandledForTurnRef.current = true;

      if (
        modalVisibleRef.current === true &&
        handsFreeActiveRef.current &&
        !permissionDeniedRef.current &&
        silentRetryCountRef.current < MAX_SILENT_RETRIES
      ) {
        silentRetryCountRef.current += 1;
        scheduleRelisten(SILENCE_RETRY_DELAY_MS);
      } else if (silentRetryCountRef.current >= MAX_SILENT_RETRIES) {
        handsFreeActiveRef.current = false;
      }
    };

    const startSub = nativeSpeech.addListener('start', () => {
      finalHandledRef.current = false;
      silenceHandledForTurnRef.current = false;
      latestTranscriptRef.current = '';
      if (isMountedRef.current) {
        setIsListening(true);
      }
    });

    const resultSub = nativeSpeech.addListener(
      'result',
      (event: ExpoSpeechRecognitionResultEvent) => {
        const text = event?.results?.[0]?.transcript?.trim() ?? '';
        if (text) {
          silentRetryCountRef.current = 0;
          latestTranscriptRef.current = text;
          if (isMountedRef.current) {
            setTranscript(text);
          }
        }
        if (event?.isFinal && text && !finalHandledRef.current) {
          finalHandledRef.current = true;
          if (isMountedRef.current) {
            setIsListening(false);
          }
          void executeVoiceTranscript(text);
        }
      }
    );

    const endSub = nativeSpeech.addListener('end', () => {
      if (isMountedRef.current) {
        setIsListening(false);
      }
      const pendingText = latestTranscriptRef.current.trim();
      if (pendingText && !finalHandledRef.current) {
        finalHandledRef.current = true;
        silentRetryCountRef.current = 0;
        void executeVoiceTranscript(pendingText);
        return;
      }
      if (!finalHandledRef.current && !pendingText) {
        handleSilentTurnEnd();
      }
    });

    const errorSub = nativeSpeech.addListener(
      'error',
      (event: ExpoSpeechRecognitionErrorEvent) => {
        if (!isMountedRef.current) return;
        setIsListening(false);

        if (event?.error === 'aborted') {
          return;
        }
        if (
          event?.error === 'not-allowed' ||
          event?.error === 'service-not-allowed'
        ) {
          permissionDeniedRef.current = true;
          handsFreeActiveRef.current = false;
          clearRelistenTimer();
          setPermissionDenied(true);
          setLastOutcome('error');
          return;
        }
        if (
          event?.error === 'no-speech' ||
          event?.error === 'speech-timeout'
        ) {
          handleSilentTurnEnd();
          return;
        }
        setLastOutcome('warning');
      }
    );

    return () => {
      startSub.remove();
      resultSub.remove();
      endSub.remove();
      errorSub.remove();
    };
  }, [clearRelistenTimer, executeVoiceTranscript, nativeSpeech, scheduleRelisten]);

  const testVoice = useCallback(async () => {
    promptSessionRef.current += 1;
    haptics.triggerSelection();
    if (isSpeaking) {
      await stopSpeaking();
      return;
    }
    setLastOutcome('success');
    await speakResponse({ type: 'test_voice' }, language, {
      forceSpeak: true,
      relistenAfter: false,
    });
  }, [haptics, isSpeaking, language, speakResponse, stopSpeaking]);

  const speakPromptThenListen = useCallback(
    async (promptText: string) => {
      const token = ++promptSessionRef.current;
      clearRelistenTimer();

      try {
        nativeSpeech?.abort?.();
      } catch {
        // ignore abort errors before speaking next prompt
      }
      if (isMountedRef.current) {
        setIsListening(false);
        setActivePromptText(promptText);
      }

      if (!voiceFeedbackEnabled) {
        if (
          speechRecognitionAvailable &&
          modalVisibleRef.current !== false &&
          handsFreeActiveRef.current
        ) {
          await startListening();
        }
        return;
      }

      let finished = false;
      const handlePromptFinished = () => {
        if (finished) return;
        finished = true;
        if (isMountedRef.current) {
          setIsSpeaking(false);
        }
        if (
          isMountedRef.current &&
          promptSessionRef.current === token &&
          modalVisibleRef.current !== false &&
          handsFreeActiveRef.current &&
          speechRecognitionAvailable
        ) {
          void startListening();
        }
      };

      await speakReply(promptText, language, handlePromptFinished, {
        onStart: () => {
          if (isMountedRef.current && promptSessionRef.current === token) {
            setIsSpeaking(true);
          }
        },
      });
    },
    [
      clearRelistenTimer,
      language,
      nativeSpeech,
      speechRecognitionAvailable,
      startListening,
      voiceFeedbackEnabled,
    ]
  );

  const onPressMic = useCallback(() => {
    if (isListening) {
      handsFreeActiveRef.current = false;
      promptSessionRef.current += 1;
      stopListening();
      return;
    }

    handsFreeActiveRef.current = true;
    silentRetryCountRef.current = 0;
    const promptText = buildMicTapPrompt(language);
    void speakPromptThenListen(promptText);
  }, [isListening, language, speakPromptThenListen, stopListening]);

  const resetState = useCallback(() => {
    handsFreeActiveRef.current = false;
    silentRetryCountRef.current = 0;
    silenceHandledForTurnRef.current = false;
    promptSessionRef.current += 1;
    finalHandledRef.current = false;
    latestTranscriptRef.current = '';
    conversationHistoryRef.current = [];
    setPendingCritical(null);
    clearRelistenTimer();
    if (isMountedRef.current) {
      setIsListening(false);
      setIsProcessing(false);
      setActivePromptText('');
      setTranscript('');
      setLastResponse('');
      setLastOutcome('idle');
    }
    try {
      nativeSpeech?.abort?.();
    } catch {
      // ignore
    }
    void stopSpeaking();
  }, [clearRelistenTimer, nativeSpeech, setPendingCritical, stopSpeaking]);

  // On modal open: activate hands-free loop, speak fresh time greeting, then start mic
  const prevVisibleRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    const prev = prevVisibleRef.current;
    prevVisibleRef.current = modalVisible;

    if (modalVisible === true && prev !== true) {
      handsFreeActiveRef.current = true;
      silentRetryCountRef.current = 0;
      const greetingText = buildTimeAwareVoiceGreeting(language);
      void speakPromptThenListen(greetingText);
    } else if (modalVisible === false && prev === true) {
      resetState();
    }
  }, [language, modalVisible, resetState, speakPromptThenListen]);

  return {
    speechRecognitionAvailable,
    permissionDenied,
    activePromptText,
    isListening,
    isSpeaking,
    isProcessing,
    voiceFeedbackEnabled,
    pendingCriticalActions,
    transcript,
    setTranscript,
    lastResponse,
    lastOutcome,
    quickCommands,
    onPressMic,
    startListening,
    stopListening,
    stopSpeaking,
    toggleMute,
    replayLastResponse,
    confirmCriticalActions,
    cancelCriticalActions,
    executeVoiceTranscript,
    testVoice,
    resetState,
  };
}
