import { Mic, MicOff, Send, Volume2, VolumeX, X } from 'lucide-react-native';
import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useVoiceControl, type VoiceOutcome } from '../../hooks/useVoiceControl';
import { useTranslation } from '../../i18n';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

export interface VoiceControlModalProps {
  visible: boolean;
  onClose: () => void;
}

function SpeakingWaveBar({
  index,
  active,
  color,
  reduceMotion,
}: {
  index: number;
  active: boolean;
  color: string;
  reduceMotion: boolean;
}) {
  const height = useSharedValue(6);

  useEffect(() => {
    if (!active || reduceMotion) {
      cancelAnimation(height);
      height.value = withTiming(active ? 14 : 6, { duration: 150 });
      return;
    }

    const peak = [18, 26, 22, 28, 16][index % 5];
    height.value = withDelay(
      index * 90,
      withRepeat(
        withSequence(
          withTiming(peak, { duration: 260, easing: Easing.inOut(Easing.ease) }),
          withTiming(6, { duration: 260, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      )
    );
    return () => cancelAnimation(height);
  }, [active, height, index, reduceMotion]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <Animated.View
      style={[
        styles.waveBar,
        { backgroundColor: color },
        animStyle,
      ]}
    />
  );
}

function outcomeToBadgeTone(outcome: VoiceOutcome): BadgeTone {
  switch (outcome) {
    case 'success':
      return 'online';
    case 'warning':
      return 'warning';
    case 'error':
      return 'error';
    default:
      return 'accent';
  }
}

export function VoiceControlModal({ visible, onClose }: VoiceControlModalProps) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  const { t, rowDirection, alignStart, textAlign, isRTL } = useTranslation();

  const {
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
    stopSpeaking,
    toggleMute,
    replayLastResponse,
    confirmCriticalActions,
    cancelCriticalActions,
    executeVoiceTranscript,
    resetState,
  } = useVoiceControl({ visible, onClose });

  const pulseScale1 = useSharedValue(1);
  const pulseOpacity1 = useSharedValue(0);
  const pulseScale2 = useSharedValue(1);
  const pulseOpacity2 = useSharedValue(0);

  useEffect(() => {
    if (visible && isListening && !reduceMotion) {
      pulseScale1.value = 1;
      pulseOpacity1.value = 0.55;
      pulseScale1.value = withRepeat(
        withTiming(1.55, { duration: 1300, easing: Easing.out(Easing.ease) }),
        -1,
        false
      );
      pulseOpacity1.value = withRepeat(
        withTiming(0, { duration: 1300, easing: Easing.out(Easing.ease) }),
        -1,
        false
      );

      pulseScale2.value = 1;
      pulseOpacity2.value = 0.4;
      pulseScale2.value = withDelay(
        450,
        withRepeat(
          withTiming(1.45, { duration: 1300, easing: Easing.out(Easing.ease) }),
          -1,
          false
        )
      );
      pulseOpacity2.value = withDelay(
        450,
        withRepeat(
          withTiming(0, { duration: 1300, easing: Easing.out(Easing.ease) }),
          -1,
          false
        )
      );
    } else {
      cancelAnimation(pulseScale1);
      cancelAnimation(pulseOpacity1);
      cancelAnimation(pulseScale2);
      cancelAnimation(pulseOpacity2);
      pulseScale1.value = withTiming(1, { duration: 180 });
      pulseOpacity1.value = withTiming(0, { duration: 180 });
      pulseScale2.value = withTiming(1, { duration: 180 });
      pulseOpacity2.value = withTiming(0, { duration: 180 });
    }
  }, [
    isListening,
    pulseOpacity1,
    pulseOpacity2,
    pulseScale1,
    pulseScale2,
    reduceMotion,
    visible,
  ]);

  const ring1Style = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale1.value }],
    opacity: pulseOpacity1.value,
  }));

  const ring2Style = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale2.value }],
    opacity: pulseOpacity2.value,
  }));

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleSubmit = () => {
    if (!transcript.trim() || isProcessing) return;
    void executeVoiceTranscript(transcript);
  };

  const outcomeLabel = (() => {
    switch (lastOutcome) {
      case 'success':
        return t('dashboard:voice.successStatus');
      case 'warning':
        return t('dashboard:voice.warningStatus');
      case 'error':
        return t('dashboard:voice.errorStatus');
      default:
        return t('dashboard:voice.idleStatus');
    }
  })();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderStrong,
            },
          ]}
        >
          {/* Header */}
          <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
            <View style={[styles.headerText, { alignItems: alignStart }]}>
              <Typography variant="title">{t('dashboard:voice.title')}</Typography>
              <Typography variant="caption" tone="secondary">
                {t('dashboard:voice.subtitle')}
              </Typography>
            </View>

            <View style={[styles.headerActions, { flexDirection: rowDirection }]}>
              <Pressable
                onPress={toggleMute}
                accessibilityRole="button"
                accessibilityLabel={
                  voiceFeedbackEnabled
                    ? t('dashboard:voice.muteBtn')
                    : t('dashboard:voice.unmuteBtn')
                }
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    backgroundColor: voiceFeedbackEnabled
                      ? theme.colors.accentMuted
                      : theme.colors.surfaceElevated,
                    borderColor: voiceFeedbackEnabled
                      ? theme.colors.accentGlow
                      : theme.colors.borderSubtle,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                {voiceFeedbackEnabled ? (
                  <Volume2 size={18} color={theme.colors.accent} />
                ) : (
                  <VolumeX size={18} color={theme.colors.textTertiary} />
                )}
              </Pressable>

              <Pressable
                onPress={handleClose}
                accessibilityRole="button"
                accessibilityLabel={t('common:actions.close')}
                style={({ pressed }) => [
                  styles.closeButton,
                  {
                    backgroundColor: theme.colors.surfaceElevated,
                    borderColor: theme.colors.borderSubtle,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <X size={18} color={theme.colors.textSecondary} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            {/* Conversational Greeting / Prompt Bubble */}
            {activePromptText ? (
              <View
                style={[
                  styles.promptBubble,
                  {
                    backgroundColor: theme.colors.accentMuted,
                    borderColor: theme.colors.accentGlow,
                  },
                ]}
              >
                <Typography
                  variant="bodyMedium"
                  tone="primary"
                  style={[styles.promptText, { textAlign }]}
                >
                  {activePromptText}
                </Typography>
              </View>
            ) : null}

            {/* Animated Mic Orb */}
            <View style={styles.orbArea}>
              <View style={styles.orbWrapper}>
                <Animated.View
                  style={[
                    styles.pulseRing,
                    { borderColor: theme.colors.statusError },
                    ring1Style,
                  ]}
                />
                <Animated.View
                  style={[
                    styles.pulseRing,
                    { borderColor: theme.colors.accent },
                    ring2Style,
                  ]}
                />

                <Pressable
                  onPress={onPressMic}
                  accessibilityRole="button"
                  accessibilityLabel={t('dashboard:voice.micBtn')}
                  style={({ pressed }) => [
                    styles.micOrb,
                    {
                      backgroundColor: isListening
                        ? theme.colors.accent
                        : permissionDenied || !speechRecognitionAvailable
                          ? theme.colors.surfaceRecessed
                          : theme.colors.surfaceElevated,
                      borderColor: isListening
                        ? theme.colors.statusError
                        : permissionDenied
                          ? theme.colors.statusError
                          : !speechRecognitionAvailable
                            ? theme.colors.borderDefault
                            : theme.colors.accentGlow,
                      transform: [{ scale: pressed ? 0.96 : 1 }],
                    },
                  ]}
                >
                  {!speechRecognitionAvailable || permissionDenied ? (
                    <MicOff
                      size={32}
                      color={
                        permissionDenied
                          ? theme.colors.statusError
                          : theme.colors.textTertiary
                      }
                    />
                  ) : (
                    <Mic
                      size={34}
                      color={
                        isListening
                          ? theme.colors.onAccent
                          : theme.colors.accent
                      }
                    />
                  )}
                </Pressable>
              </View>

              <Typography
                variant="subheadline"
                color={
                  isListening
                    ? theme.colors.accent
                    : permissionDenied
                      ? theme.colors.statusError
                      : theme.colors.textPrimary
                }
                style={styles.orbHint}
              >
                {!speechRecognitionAvailable
                  ? t('dashboard:voice.unavailableTitle')
                  : permissionDenied
                    ? t('dashboard:voice.errorStatus')
                    : isListening
                      ? t('dashboard:voice.listening')
                      : t('dashboard:voice.tapToSpeak')}
              </Typography>

              {!speechRecognitionAvailable ? (
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fallbackNotice}
                >
                  {t('dashboard:voice.expoGoFallbackHint')}
                </Typography>
              ) : permissionDenied ? (
                <Typography
                  variant="small"
                  color={theme.colors.statusError}
                  style={styles.fallbackNotice}
                >
                  {t('dashboard:voice.permissionDenied')}
                </Typography>
              ) : null}
            </View>

            {/* Transcript & Manual Input */}
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: theme.colors.surfaceRecessed,
                  borderColor: theme.colors.borderDefault,
                  flexDirection: rowDirection,
                },
              ]}
            >
              <TextInput
                value={transcript}
                onChangeText={setTranscript}
                placeholder={t('dashboard:voice.inputPlaceholder')}
                placeholderTextColor={theme.colors.textTertiary}
                returnKeyType="send"
                onSubmitEditing={handleSubmit}
                style={[
                  styles.textInput,
                  {
                    color: theme.colors.textPrimary,
                    textAlign,
                    writingDirection: isRTL ? 'rtl' : 'ltr',
                  },
                ]}
              />

              <Pressable
                onPress={handleSubmit}
                disabled={!transcript.trim() || isProcessing}
                accessibilityRole="button"
                accessibilityLabel={t('dashboard:voice.sendBtn')}
                style={({ pressed }) => [
                  styles.sendBtn,
                  {
                    backgroundColor: transcript.trim()
                      ? theme.colors.accent
                      : theme.colors.surfaceElevated,
                    opacity: pressed ? 0.8 : !transcript.trim() ? 0.5 : 1,
                  },
                ]}
              >
                <Send
                  size={16}
                  color={
                    transcript.trim()
                      ? theme.colors.onAccent
                      : theme.colors.textTertiary
                  }
                />
              </Pressable>
            </View>

            {/* Feedback & Speaking Waveform */}
            {(lastResponse || isSpeaking || isProcessing) && (
              <Surface variant="elevated" padding="md" radius="lg" style={styles.feedbackCard}>
                <View style={[styles.feedbackHeader, { flexDirection: rowDirection }]}>
                  <Badge
                    label={
                      isProcessing
                        ? t('dashboard:voice.processingStatus')
                        : outcomeLabel
                    }
                    tone={isProcessing ? 'accent' : outcomeToBadgeTone(lastOutcome)}
                    showDot={isProcessing || lastOutcome !== 'idle'}
                  />

                  {isProcessing ? (
                    <ActivityIndicator size="small" color={theme.colors.accent} />
                  ) : isSpeaking ? (
                    <Pressable
                      onPress={() => void stopSpeaking()}
                      accessibilityRole="button"
                      accessibilityLabel={t('dashboard:voice.tapToStop')}
                      style={[
                        styles.waveformPill,
                        {
                          backgroundColor: theme.colors.accentMuted,
                          borderColor: theme.colors.accentGlow,
                          flexDirection: rowDirection,
                        },
                      ]}
                    >
                      <Volume2 size={14} color={theme.colors.accent} />
                      <View style={styles.waveRow}>
                        {[0, 1, 2, 3, 4].map((idx) => (
                          <SpeakingWaveBar
                            key={idx}
                            index={idx}
                            active={isSpeaking}
                            color={theme.colors.accent}
                            reduceMotion={reduceMotion}
                          />
                        ))}
                      </View>
                      <Typography variant="caption" tone="accent">
                        {t('dashboard:voice.tapToStop')}
                      </Typography>
                    </Pressable>
                  ) : lastResponse ? (
                    <Pressable
                      onPress={() => void replayLastResponse()}
                      accessibilityRole="button"
                      accessibilityLabel={t('dashboard:voice.replayBtn')}
                      style={({ pressed }) => [
                        styles.waveformPill,
                        {
                          backgroundColor: theme.colors.surfaceRecessed,
                          borderColor: theme.colors.borderDefault,
                          flexDirection: rowDirection,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <Volume2 size={14} color={theme.colors.accent} />
                      <Typography variant="caption" tone="primary">
                        {t('dashboard:voice.replayBtn')}
                      </Typography>
                    </Pressable>
                  ) : null}
                </View>

                {lastResponse ? (
                  <Typography
                    variant="body"
                    tone="primary"
                    style={{ textAlign }}
                  >
                    {lastResponse}
                  </Typography>
                ) : null}

                {pendingCriticalActions && pendingCriticalActions.length > 0 ? (
                  <View
                    style={[
                      styles.confirmRow,
                      { flexDirection: rowDirection },
                    ]}
                  >
                    <Pressable
                      onPress={() => void confirmCriticalActions()}
                      disabled={isProcessing}
                      style={({ pressed }) => [
                        styles.confirmBtn,
                        {
                          backgroundColor: theme.colors.statusError,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Typography variant="small" color={theme.colors.onAccent}>
                        {t('dashboard:voice.confirmCriticalBtn')}
                      </Typography>
                    </Pressable>

                    <Pressable
                      onPress={() => void cancelCriticalActions()}
                      disabled={isProcessing}
                      style={({ pressed }) => [
                        styles.confirmBtn,
                        {
                          backgroundColor: theme.colors.surfaceRecessed,
                          borderWidth: 1,
                          borderColor: theme.colors.borderDefault,
                          opacity: pressed ? 0.8 : 1,
                        },
                      ]}
                    >
                      <Typography variant="small" tone="primary">
                        {t('dashboard:voice.cancelCriticalBtn')}
                      </Typography>
                    </Pressable>
                  </View>
                ) : null}
              </Surface>
            )}

            {/* Live Dynamic Command Chips */}
            <View style={styles.chipsSection}>
              <Typography
                variant="caption"
                tone="secondary"
                style={{ textAlign, marginBottom: 8 }}
              >
                {t('dashboard:voice.quickCommandsLabel')}
              </Typography>

              <View style={[styles.chipsWrap, { flexDirection: rowDirection }]}>
                {quickCommands.map((cmd) => (
                  <Pressable
                    key={cmd}
                    onPress={() => void executeVoiceTranscript(cmd)}
                    disabled={isProcessing}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        backgroundColor: theme.colors.surfaceElevated,
                        borderColor: theme.colors.borderDefault,
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <Typography variant="small" tone="primary">
                      {cmd}
                    </Typography>
                  </Pressable>
                ))}
              </View>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 7, 10, 0.78)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 28,
  },
  headerRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  headerActions: {
    alignItems: 'center',
    gap: 8,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: 16,
    paddingBottom: 8,
  },
  promptBubble: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  promptText: {
    lineHeight: 22,
  },
  orbArea: {
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  orbWrapper: {
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
  },
  micOrb: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbHint: {
    fontWeight: '600',
    textAlign: 'center',
  },
  fallbackNotice: {
    textAlign: 'center',
    paddingHorizontal: 12,
    lineHeight: 18,
  },
  inputBox: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  textInput: {
    flex: 1,
    minHeight: 42,
    fontSize: 15,
    paddingVertical: 6,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackCard: {
    gap: 10,
  },
  confirmRow: {
    gap: 10,
    marginTop: 4,
  },
  confirmBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  feedbackHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  waveformPill: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  waveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 28,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  chipsSection: {
    marginTop: 4,
  },
  chipsWrap: {
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
});
