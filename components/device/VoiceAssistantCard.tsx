import { Mic, MicOff, Square } from 'lucide-react-native';
import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { logVoice } from '../../features/voice/voiceLog';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useVoiceAssistant } from '../../hooks/useVoiceAssistant';
import { useTranslation } from '../../i18n';
import { BreathingDot } from '../ui/BreathingDot';
import { Button } from '../ui/Button';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

interface VoiceBoundaryProps {
  children: ReactNode;
}

interface VoiceBoundaryState {
  hasError: boolean;
}

class VoiceAssistantErrorBoundary extends Component<
  VoiceBoundaryProps,
  VoiceBoundaryState
> {
  state: VoiceBoundaryState = { hasError: false };

  static getDerivedStateFromError(): VoiceBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    logVoice('ui_boundary_error', {
      message: error.message,
      stack: info.componentStack?.slice(0, 200),
    });
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function VoiceAssistantInner() {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, rowDirection, alignStart } = useTranslation();
  const v = useVoiceAssistant();

  if (v.blockReason === 'disabled' || v.blockReason === 'unsupported') {
    return null;
  }

  const isOfflineBlocked = v.blockReason === 'offline';
  const isBusy = v.status === 'preparing' || v.status === 'connecting';
  const isError = v.status === 'error';

  const statusText = isOfflineBlocked
    ? t('voice:needsInternet')
    : v.status === 'preparing'
      ? t('voice:preparing')
      : v.status === 'connecting'
        ? t('voice:connecting')
        : v.status === 'listening'
          ? t('voice:listening')
          : v.status === 'speaking'
            ? t('voice:speaking')
            : isError
              ? t(`voice:error.${v.errorCode ?? 'session_error'}`)
              : t('voice:tapToTalk');

  const dotColor = isOfflineBlocked
    ? theme.colors.statusOffline
    : isError
      ? theme.colors.statusError
      : v.status === 'listening'
        ? theme.colors.statusOnline
        : v.status === 'speaking'
          ? theme.accent
          : theme.colors.textTertiary;

  const hasTranscript = Boolean(v.userText || v.modelText);

  return (
    <Surface
      variant="default"
      padding="sm"
      radius="lg"
      style={[
        styles.card,
        {
          borderColor: isError
            ? theme.colors.statusError
            : v.isActive
              ? theme.accentBorder
              : theme.colors.borderDefault,
        },
      ]}
    >
      <View style={[styles.topRow, { flexDirection: rowDirection }]}>
        <View style={[styles.infoGroup, { flexDirection: rowDirection }]}>
          <BreathingDot
            color={dotColor}
            active={v.status === 'listening' || v.status === 'speaking'}
            size={8}
          />
          <View style={[styles.textCol, { alignItems: alignStart }]}>
            <Typography variant="subheadline" numberOfLines={1} style={styles.fullWidth}>
              {t('voice:title')}
            </Typography>
            <Typography
              variant="caption"
              tone={
                isError
                  ? 'error'
                  : isOfflineBlocked
                    ? 'warning'
                    : v.isActive
                      ? 'accent'
                      : 'secondary'
              }
              numberOfLines={2}
              style={styles.fullWidth}
            >
              {statusText}
            </Typography>
          </View>
        </View>

        <Button
          size="md"
          variant={v.isActive ? 'danger' : 'primary'}
          disabled={isOfflineBlocked}
          loading={isBusy}
          label={v.isActive ? t('voice:stop') : t('voice:tapToTalk')}
          accessibilityLabel={
            isOfflineBlocked
              ? `${t('voice:title')} - ${t('voice:needsInternet')}`
              : v.isActive
                ? t('voice:stop')
                : t('voice:tapToTalk')
          }
          icon={
            v.isActive ? (
              <Square size={14} color={theme.colors.statusError} strokeWidth={2} />
            ) : isOfflineBlocked ? (
              <MicOff size={16} color={theme.colors.onAccent} strokeWidth={2} />
            ) : (
              <Mic size={16} color={theme.colors.onAccent} strokeWidth={2} />
            )
          }
          onPress={() => {
            void haptics.triggerLightImpact();
            if (v.isActive) {
              v.stop();
            } else {
              void v.start();
            }
          }}
        />
      </View>

      {hasTranscript ? (
        <View
          style={[
            styles.transcriptBox,
            {
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderSubtle,
              alignItems: alignStart,
            },
          ]}
        >
          {v.userText ? (
            <Typography variant="small" tone="secondary" numberOfLines={2} style={styles.fullWidth}>
              {`${t('voice:youSaid')}: ${v.userText}`}
            </Typography>
          ) : null}
          {v.modelText ? (
            <Typography variant="small" tone="primary" numberOfLines={3} style={styles.fullWidth}>
              {`${t('voice:assistantSaid')}: ${v.modelText}`}
            </Typography>
          ) : null}
        </View>
      ) : null}
    </Surface>
  );
}

export function VoiceAssistantCard() {
  return (
    <VoiceAssistantErrorBoundary>
      <VoiceAssistantInner />
    </VoiceAssistantErrorBoundary>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 12,
    gap: 10,
  },
  topRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  infoGroup: {
    flex: 1,
    alignItems: 'center',
    gap: 10,
  },
  textCol: {
    flex: 1,
    gap: 2,
  },
  fullWidth: {
    width: '100%',
  },
  transcriptBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
  },
});
