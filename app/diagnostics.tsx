import { useRouter } from 'expo-router';
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Shield,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ConnectionStateIllustration } from '../components/illustrations/ConnectionStateIllustration';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { PageHeader } from '../components/ui/PageHeader';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { StatusBanner } from '../components/ui/StatusBanner';
import { Surface } from '../components/ui/Surface';
import { Typography } from '../components/ui/Typography';
import { useDeviceController } from '../hooks/useDeviceController';
import { getVoiceLog } from '../features/voice/voiceLog';
import { useHaptics } from '../hooks/useHaptics';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import { deviceConnectionService } from '../services/deviceConnectionService';
import { isNativeMqttTcpAvailable } from '../services/nativeMqttTcpTransport';
import { formatRelativeTime, formatTimeStamp } from '../utils/format';

export default function DiagnosticsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection } = useTranslation();
  const controller = useDeviceController();

  const [isTesting, setIsTesting] = useState(false);
  const [lastCheckResult, setLastCheckResult] = useState<
    'idle' | 'passed' | 'offline'
  >('idle');

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;

  const handleRunHealthCheck = async () => {
    setIsTesting(true);
    haptics.triggerSelection();
    const res = await controller.executeSync();
    setIsTesting(false);
    if (res.ok) {
      setLastCheckResult('passed');
    } else {
      setLastCheckResult('offline');
    }
  };

  const isOnline = controller.connectivity === 'online';
  const protectedCount = controller.outlets.filter(
    (o) => o.settings.protectedFromMasterOff
  ).length;
  const activeTransportKind = deviceConnectionService.getActiveTransportKind();
  const resolvedEndpoint = deviceConnectionService.getResolvedEndpointUrl();
  const transportChannelLabel =
    activeTransportKind === 'native-tcp' ||
    (activeTransportKind === 'none' && isNativeMqttTcpAvailable())
      ? t('settings:diagnostics.transportNativeTcp')
      : resolvedEndpoint || t('settings:diagnostics.transportWsFallback');

  return (
    <ScreenContainer>
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)');
            }
          }}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.back')}
          style={[
            styles.backBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <BackIcon size={18} color={theme.colors.textPrimary} />
        </Pressable>
        <Typography variant="mono" tone="accent">
          {t('settings:diagnostics.kicker')}
        </Typography>
        <View style={styles.spacer} />
      </View>

      <PageHeader
        kicker={t('settings:diagnostics.kicker')}
        title={t('settings:diagnostics.title')}
        subtitle={t('settings:diagnostics.subtitle')}
      />

      {/* Interactive Connection Topology & Health Check Runner */}
      <Surface variant="default" padding="md" radius="xl" style={styles.card}>
        <ConnectionStateIllustration
          transportEnvironment={
            controller.developerMode
              ? controller.transportEnvironment
              : 'hardware'
          }
          lifecycle={controller.connectionLifecycle}
        />

        <Button
          label={
            isTesting
              ? t('settings:diagnostics.runningCheckBtn')
              : t('settings:diagnostics.runCheckBtn')
          }
          variant="primary"
          loading={isTesting}
          icon={<Activity size={16} color={theme.colors.onAccent} />}
          onPress={() => {
            void handleRunHealthCheck();
          }}
        />
      </Surface>

      {isTesting ? (
        <View style={styles.skeletonWrap}>
          <SkeletonCard lines={2} />
        </View>
      ) : null}

      {!isTesting && lastCheckResult === 'passed' ? (
        <StatusBanner
          tone="info"
          title={t('settings:diagnostics.checkPassedTitle')}
          message={t('settings:diagnostics.checkPassedDesc')}
          style={styles.banner}
        />
      ) : null}

      {!isTesting && lastCheckResult === 'offline' ? (
        <StatusBanner
          tone="offline"
          title={t('settings:diagnostics.checkOfflineTitle')}
          message={t('settings:diagnostics.checkOfflineDesc')}
          style={styles.banner}
        />
      ) : null}

      <SectionHeader title={t('settings:diagnostics.healthCardTitle')} />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
            {isOnline ? (
              <Wifi size={16} color={theme.colors.statusOnline} />
            ) : (
              <WifiOff size={16} color={theme.colors.statusOffline} />
            )}
            <Typography variant="subheadline">
              {t('settings:diagnostics.connectionStatus')}
            </Typography>
          </View>
          <Badge
            label={
              isOnline
                ? t('common:status.online')
                : t('common:status.offline')
            }
            tone={isOnline ? 'online' : 'offline'}
            showDot
          />
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
            <Shield size={16} color={theme.colors.accent} />
            <Typography variant="subheadline">
              {t('settings:diagnostics.protectedChannels')}
            </Typography>
          </View>
          <Typography variant="bodyMedium">
            {t('settings:diagnostics.protectedChannelsVal', {
              count: protectedCount,
            })}
          </Typography>
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
            <CheckCircle2 size={16} color={theme.colors.statusOnline} />
            <Typography variant="subheadline">
              {t('settings:diagnostics.lastVerified')}
            </Typography>
          </View>
          <Typography variant="bodyMedium">
            {formatRelativeTime(controller.lastSyncedAt)}
          </Typography>
        </View>
      </Surface>

      <SectionHeader title={t('settings:diagnostics.technicalCardTitle')} />

      <Surface variant="recessed" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Typography variant="small" tone="secondary">
            {t('settings:diagnostics.deviceId')}
          </Typography>
          <Typography variant="mono">{controller.deviceInfo.id}</Typography>
        </View>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Typography variant="small" tone="secondary">
            {t('settings:settings.serialNumber')}
          </Typography>
          <Typography variant="mono">
            {controller.deviceInfo.serialNumber}
          </Typography>
        </View>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Typography variant="small" tone="secondary">
            {t('dashboard:telemetry.network')}
          </Typography>
          <Typography variant="mono">
            {controller.deviceInfo.networkName?.trim() ||
              (isOnline
                ? controller.connectionMode === 'smartnest' ||
                  controller.deviceInfo.transportMode === 'hardware-smartnest'
                  ? 'Wokwi-GUEST'
                  : t('dashboard:trustCard.wifiCloudConnected')
                : '—')}
          </Typography>
        </View>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Typography variant="small" tone="secondary">
            {t('dashboard:telemetry.hostIp')}
          </Typography>
          <Typography variant="mono">
            {controller.deviceInfo.ipAddress || '—'}
          </Typography>
        </View>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Typography variant="small" tone="secondary">
            {t('settings:diagnostics.transportChannel')}
          </Typography>
          <Typography variant="mono" tone="accent">
            {transportChannelLabel}
          </Typography>
        </View>
        <View style={[styles.row, { flexDirection: rowDirection }]}>
          <Typography variant="small" tone="secondary">
            {t('dashboard:telemetry.firmware')}
          </Typography>
          <Typography variant="mono">
            {controller.deviceInfo.firmwareVersion}
          </Typography>
        </View>
      </Surface>

      {(typeof __DEV__ !== 'undefined' && __DEV__) ||
      controller.developerMode ? (
        <>
          <SectionHeader title={t('voice:title')} />
          <Surface
            variant="recessed"
            padding="md"
            radius="lg"
            style={styles.card}
          >
            {(() => {
              const entries = getVoiceLog().slice().reverse();
              if (entries.length === 0) {
                return (
                  <Typography variant="small" tone="secondary">
                    {t('voice:logEmpty')}
                  </Typography>
                );
              }
              return entries.map((entry, idx) => {
                const timeStr = formatTimeStamp(
                  new Date(entry.t).toISOString()
                );
                const payloadStr =
                  entry.data === undefined
                    ? ''
                    : typeof entry.data === 'string'
                      ? entry.data
                      : JSON.stringify(entry.data);
                return (
                  <View
                    key={`${entry.t}-${idx}`}
                    style={styles.voiceLogEntry}
                  >
                    <View
                      style={[styles.row, { flexDirection: rowDirection }]}
                    >
                      <Typography variant="mono" tone="accent">
                        {entry.kind}
                      </Typography>
                      <Typography variant="mono" tone="tertiary">
                        {timeStr}
                      </Typography>
                    </View>
                    {payloadStr ? (
                      <Typography
                        variant="mono"
                        tone="secondary"
                        selectable
                      >
                        {payloadStr}
                      </Typography>
                    ) : null}
                  </View>
                );
              });
            })()}
          </Surface>
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spacer: {
    width: 44,
  },
  header: {
    marginBottom: 20,
    gap: 4,
  },
  card: {
    marginBottom: 24,
    gap: 14,
  },
  skeletonWrap: {
    marginBottom: 16,
  },
  banner: {
    marginBottom: 20,
  },
  row: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  iconLabel: {
    alignItems: 'center',
    gap: 10,
  },
  divider: {
    height: 1,
  },
  voiceLogEntry: {
    gap: 4,
  },
});
