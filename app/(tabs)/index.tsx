import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Cpu,
  ShieldCheck,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DeviceRenameSheet } from '../../components/device/DeviceRenameSheet';
import { MasterPowerControl } from '../../components/device/MasterPowerControl';
import { OutletEditorSheet } from '../../components/device/OutletEditorSheet';
import { OutletModule } from '../../components/device/OutletModule';
import { SimulationSheet } from '../../components/device/SimulationSheet';
import { StripStatusHeader } from '../../components/device/StripStatusHeader';
import { VoiceControlModal } from '../../components/voice/VoiceControlModal';
import { BreathingDot } from '../../components/ui/BreathingDot';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SkeletonCard } from '../../components/ui/SkeletonCard';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Typography } from '../../components/ui/Typography';
import { APP_VERSION } from '../../constants/defaults';
import { localizeActivityDescription } from '../../features/activity/helpers';
import { useDeviceController } from '../../hooks/useDeviceController';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useActivityStore } from '../../store/useActivityStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { Outlet } from '../../types';
import {
  formatChannelCode,
  formatRelativeTime,
  localizeDefaultLabel,
} from '../../utils/format';

export default function ControlDashboardScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { t, language, isRTL, rowDirection, alignStart } = useTranslation();
  const controller = useDeviceController();
  const setOfflineMode = useDeviceStore((s) => s.setOfflineMode);
  const recentEvents = useActivityStore((s) => s.events);
  const dismissedReleaseVersion = usePreferencesStore(
    (s) => s.dismissedReleaseVersion
  );
  const dismissReleaseVersion = usePreferencesStore(
    (s) => s.dismissReleaseVersion
  );

  const [simulationOpen, setSimulationOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const showUpdateBanner = dismissedReleaseVersion !== APP_VERSION;
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);
  const [pendingConfirmOutlet, setPendingConfirmOutlet] =
    useState<Outlet | null>(null);
  const [masterOffConfirmOpen, setMasterOffConfirmOpen] = useState(false);

  const {
    deviceInfo,
    outlets,
    summary,
    connectivity,
    lastSyncedAt,
    masterCommandStatus,
    masterError,
    isSyncing,
    simulation,
    transportEnvironment,
    autoFallbackActive,
    isProbingHardware,
    connectionLifecycle,
    connectionDetail,
  } = controller;

  const isDemoMode = transportEnvironment === 'mock';
  const isHwUnconfigured =
    !isDemoMode && connectionLifecycle === 'unconfigured';

  const handleToggleOutletRequest = useCallback(
    (outlet: Outlet) => {
      if (controller.needsOutletOffConfirmation(outlet)) {
        setPendingConfirmOutlet(outlet);
        return;
      }
      void controller.executeToggleOutlet(outlet.id);
    },
    [controller.needsOutletOffConfirmation, controller.executeToggleOutlet]
  );

  const handleMasterToggleRequest = useCallback(
    (targetState: boolean) => {
      if (!targetState && controller.needsMasterOffConfirmation()) {
        setMasterOffConfirmOpen(true);
        return;
      }
      void controller.executeMasterPower(targetState, false);
    },
    [controller.needsMasterOffConfirmation, controller.executeMasterPower]
  );

  const handleSync = useCallback(() => {
    void controller.executeSync();
  }, [controller.executeSync]);

  const handleOpenRename = useCallback(() => {
    setRenameOpen(true);
  }, []);

  const protectedCount = outlets.filter(
    (o) => o.settings.protectedFromMasterOff
  ).length;
  const protectedActiveCount = summary.protectedActiveCount;
  const activeNonProtectedCount = summary.activeCount - protectedActiveCount;
  const onlyProtectedActive =
    activeNonProtectedCount === 0 && protectedActiveCount > 0;
  const latestTwoEvents = recentEvents.slice(0, 2);
  const ChevronIcon = isRTL ? ChevronLeft : ChevronRight;

  return (
    <ScreenContainer
      refreshing={isSyncing}
      onRefresh={handleSync}
    >
      <StripStatusHeader
        deviceInfo={deviceInfo}
        outlets={outlets}
        connectivity={connectivity}
        lastSyncedAt={lastSyncedAt}
        isSyncing={isSyncing}
        onSync={handleSync}
        onToggleOutlet={handleToggleOutletRequest}
        onOpenRename={handleOpenRename}
        onOpenVoice={() => setVoiceOpen(true)}
      />

      {/* Active Mode Strip (hidden when hardware is unconfigured to avoid duplicate setup banners) */}
      {!isHwUnconfigured ? (
        <Surface
          variant="recessed"
          padding="sm"
          radius="md"
          style={[styles.transportStrip, { flexDirection: rowDirection }]}
        >
          <View style={[styles.transportLeft, { flexDirection: rowDirection }]}>
            <Cpu
              size={15}
              color={
                isDemoMode
                  ? theme.colors.accent
                  : connectionLifecycle === 'connected'
                    ? theme.colors.statusOnline
                    : theme.colors.statusWarning
              }
            />
            <Typography variant="small" tone="secondary">
              {isProbingHardware
                ? t('dashboard:transportStrip.probingHardware')
                : isDemoMode
                  ? autoFallbackActive
                    ? t('dashboard:transportStrip.autoDemoMode')
                    : t('dashboard:transportStrip.demoMode')
                  : t('dashboard:transportStrip.liveHardware', {
                      state: t(`common:status.${connectionLifecycle}`),
                    })}
            </Typography>
          </View>
          <Pressable
            onPress={() => router.push('/(tabs)/settings')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard:transportStrip.configure')}
          >
            <Typography variant="caption" tone="accent" style={styles.boldLink}>
              {isDemoMode
                ? t('dashboard:transportStrip.iotSetup')
                : t('dashboard:transportStrip.configure')}
            </Typography>
          </Pressable>
        </Surface>
      ) : null}

      {/* Dismissible Update / What's New Banner */}
      {showUpdateBanner ? (
        <Surface
          variant="default"
          padding="sm"
          radius="md"
          style={[
            styles.updateBanner,
            {
              flexDirection: rowDirection,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <Sparkles size={16} color={theme.colors.accent} />
          <Pressable
            onPress={() => {
              dismissReleaseVersion(APP_VERSION);
              router.push('/release-notes');
            }}
            style={[styles.updateTextCol, { alignItems: alignStart }]}
          >
            <Typography variant="small" style={[styles.boldLink, styles.fullWidth]}>
              {t('dashboard:updateBanner.title', { version: APP_VERSION })}
            </Typography>
            <Typography variant="caption" tone="secondary" style={styles.fullWidth}>
              {t('dashboard:updateBanner.subtitle')}
            </Typography>
          </Pressable>
          <Pressable
            onPress={() => {
              dismissReleaseVersion(APP_VERSION);
              router.push('/release-notes');
            }}
            hitSlop={6}
          >
            <Typography variant="caption" tone="accent" style={styles.boldLink}>
              {t('dashboard:updateBanner.whatsNew')}
            </Typography>
          </Pressable>
          <Pressable
            onPress={() => dismissReleaseVersion(APP_VERSION)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('common:actions.dismiss')}
          >
            <X size={15} color={theme.colors.textTertiary} />
          </Pressable>
        </Surface>
      ) : null}

      {/* Auto-Fallback Notice Banner when physical strip was unreachable on boot */}
      {isDemoMode && autoFallbackActive ? (
        <StatusBanner
          tone="info"
          title={t('dashboard:banners.autoFallbackTitle')}
          message={t('dashboard:banners.autoFallbackMsg')}
          actionLabel={t('dashboard:banners.openIotSettings')}
          onAction={() => router.push('/(tabs)/settings')}
          style={styles.banner}
        />
      ) : null}

      {/* Hardware Connection / Offline Status Banners */}
      {isHwUnconfigured ? (
        <StatusBanner
          tone="warning"
          title={t('dashboard:banners.hwUnconfiguredTitle')}
          message={
            connectionDetail
              ? localizeActivityDescription(connectionDetail, language)
              : t('dashboard:banners.hwUnconfiguredMsg')
          }
          actionLabel={t('dashboard:banners.openIotSettings')}
          onAction={() => router.push('/(tabs)/settings')}
          style={styles.banner}
        />
      ) : null}

      {!isDemoMode &&
      (connectionLifecycle === 'error' ||
        connectionLifecycle === 'disconnected' ||
        connectionLifecycle === 'reconnecting') ? (
        <StatusBanner
          tone="offline"
          title={
            connectionLifecycle === 'reconnecting'
              ? t('dashboard:banners.reconnectingTitle')
              : t('dashboard:banners.disconnectedTitle')
          }
          message={
            connectionDetail
              ? localizeActivityDescription(connectionDetail, language)
              : t('dashboard:banners.disconnectedMsg')
          }
          actionLabel={t('dashboard:banners.retryConnection')}
          onAction={() => {
            void controller.executeSync();
          }}
          style={styles.banner}
        />
      ) : null}

      {isDemoMode && connectivity === 'offline' ? (
        <StatusBanner
          tone="offline"
          title={t('dashboard:banners.simOfflineTitle')}
          message={t('dashboard:banners.simOfflineMsg')}
          actionLabel={t('common:actions.goOnline')}
          onAction={() => setOfflineMode(false)}
          style={styles.banner}
        />
      ) : null}

      {isDemoMode &&
      connectivity !== 'offline' &&
      (simulation.failNextCommand || simulation.alwaysFailCommands) ? (
        <StatusBanner
          tone="warning"
          title={t('dashboard:banners.simFailureArmedTitle')}
          message={
            simulation.alwaysFailCommands
              ? t('dashboard:banners.simFailureAlwaysMsg')
              : t('dashboard:banners.simFailureNextMsg')
          }
          actionLabel={t('dashboard:banners.simOptions')}
          onAction={() => setSimulationOpen(true)}
          style={styles.banner}
        />
      ) : null}

      {/* Master Power Control */}
      <MasterPowerControl
        summary={summary}
        connectivity={connectivity}
        status={masterCommandStatus}
        error={masterError}
        onPressToggle={handleMasterToggleRequest}
        onDismissError={controller.clearMasterError}
      />

      {/* Four Independent Outlet Channels */}
      <SectionHeader
        title={t('dashboard:channels.sectionTitle')}
        subtitle={
          connectivity === 'offline'
            ? t('dashboard:channels.sectionSubtitleOffline')
            : t('dashboard:channels.sectionSubtitle', {
                active: summary.activeCount,
                standby: summary.standbyCount,
              })
        }
        right={
          <Pressable
            onPress={() => router.push('/(tabs)/customize')}
            hitSlop={8}
            style={[styles.customizePill, { flexDirection: rowDirection }]}
          >
            <Sliders size={13} color={theme.colors.textSecondary} />
            <Typography variant="caption" tone="secondary">
              {t('dashboard:channels.layoutBtn')}
            </Typography>
          </Pressable>
        }
      />

      {isSyncing ? (
        <View style={styles.channelList}>
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : null}

      <View style={styles.channelList}>
        {outlets.map((outlet) => (
          <OutletModule
            key={outlet.id}
            outlet={outlet}
            connectivity={connectivity}
            locked={masterCommandStatus === 'pending'}
            onToggle={handleToggleOutletRequest}
            onOpenDetails={(item) => router.push(`/outlet/${item.id}`)}
            onDismissError={controller.clearOutletError}
          />
        ))}
      </View>

      {/* Consumer Trust & Live Activity Timeline Card */}
      <Surface
        variant="default"
        padding="md"
        radius="lg"
        style={styles.trustCard}
      >
        <Pressable
          onPress={() => router.push('/diagnostics')}
          style={[styles.trustHeader, { flexDirection: rowDirection }]}
        >
          <View style={[styles.trustTitleRow, { flexDirection: rowDirection }]}>
            <BreathingDot
              color={
                connectivity === 'online'
                  ? theme.colors.statusOnline
                  : theme.colors.statusOffline
              }
              active={connectivity === 'online'}
              size={8}
            />
            <Typography variant="headline">
              {t('dashboard:trustCard.title')}
            </Typography>
          </View>
          <ChevronIcon size={16} color={theme.colors.textTertiary} />
        </Pressable>

        <Typography variant="small" tone="secondary" style={styles.fullWidth}>
          {connectivity === 'online'
            ? t('dashboard:trustCard.healthyStatus')
            : t('dashboard:trustCard.offlineStatus')}
        </Typography>

        <View
          style={[
            styles.protectionPill,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderSubtle,
            },
          ]}
        >
          <ShieldCheck size={16} color={theme.colors.accent} />
          <Typography variant="small" tone="primary" style={styles.flex1}>
            {protectedCount > 0
              ? t('dashboard:trustCard.protectedSummary', {
                  count: protectedCount,
                })
              : t('dashboard:trustCard.noProtectedSummary')}
          </Typography>
        </View>

        {latestTwoEvents.length > 0 ? (
          <View
            style={[
              styles.timelineBlock,
              { borderTopColor: theme.colors.borderSubtle },
            ]}
          >
            <View
              style={[styles.timelineHeader, { flexDirection: rowDirection }]}
            >
              <View
                style={[styles.trustTitleRow, { flexDirection: rowDirection }]}
              >
                <Activity size={14} color={theme.colors.textSecondary} />
                <Typography variant="caption" tone="secondary">
                  {t('dashboard:trustCard.recentActivityTitle')}
                </Typography>
              </View>
              <Pressable
                onPress={() => router.push('/(tabs)/activity')}
                hitSlop={8}
              >
                <Typography
                  variant="caption"
                  tone="accent"
                  style={styles.boldLink}
                >
                  {t('dashboard:trustCard.viewAllActivity')}
                </Typography>
              </Pressable>
            </View>

            {latestTwoEvents.map((evt) => (
              <View
                key={evt.id}
                style={[styles.timelineRow, { flexDirection: rowDirection }]}
              >
                <Typography
                  variant="small"
                  tone="primary"
                  numberOfLines={2}
                  style={styles.flex1}
                >
                  {evt.title}
                </Typography>
                <Typography variant="caption" tone="tertiary">
                  {formatRelativeTime(evt.timestamp)}
                </Typography>
              </View>
            ))}
          </View>
        ) : null}
      </Surface>

      {/* Individual Outlet OFF Confirmation Dialog */}
      <ConfirmDialog
        visible={pendingConfirmOutlet !== null}
        title={
          pendingConfirmOutlet
            ? t('dashboard:confirmDialogs.outletOffTitle', {
                name: localizeDefaultLabel(pendingConfirmOutlet.name),
              })
            : ''
        }
        message={
          pendingConfirmOutlet
            ? t('dashboard:confirmDialogs.outletOffMessage', {
                channel: formatChannelCode(pendingConfirmOutlet.channelNumber),
                protectedClause: pendingConfirmOutlet.settings
                  .protectedFromMasterOff
                  ? t('dashboard:confirmDialogs.protectedClause')
                  : '',
              })
            : ''
        }
        confirmLabel={t('common:actions.cutPower')}
        destructive
        onCancel={() => setPendingConfirmOutlet(null)}
        onConfirm={() => {
          const target = pendingConfirmOutlet;
          setPendingConfirmOutlet(null);
          if (target) {
            void controller.executeToggleOutlet(target.id, false);
          }
        }}
      />

      {/* Master OFF Confirmation Dialog */}
      <ConfirmDialog
        visible={masterOffConfirmOpen}
        title={
          onlyProtectedActive
            ? t('dashboard:confirmDialogs.masterOnlyProtectedTitle')
            : t('dashboard:confirmDialogs.masterOffTitle')
        }
        message={
          onlyProtectedActive
            ? t('dashboard:confirmDialogs.masterOnlyProtectedMsg')
            : protectedActiveCount > 0
              ? t('dashboard:confirmDialogs.masterOffWithProtected', {
                  unprotectedCount: activeNonProtectedCount,
                  protectedCount: protectedActiveCount,
                })
              : t('dashboard:confirmDialogs.masterOffAll', {
                  activeCount: summary.activeCount,
                })
        }
        confirmLabel={
          onlyProtectedActive
            ? t('dashboard:confirmDialogs.turnOnUnprotected')
            : protectedActiveCount > 0
              ? t('dashboard:confirmDialogs.turnOffUnprotected')
              : t('dashboard:confirmDialogs.powerDownAll')
        }
        secondaryActionLabel={
          protectedActiveCount > 0
            ? t('dashboard:confirmDialogs.forceAllOff')
            : undefined
        }
        onSecondaryAction={
          protectedActiveCount > 0
            ? () => {
                setMasterOffConfirmOpen(false);
                void controller.executeMasterPower(false, true);
              }
            : undefined
        }
        destructive={!onlyProtectedActive}
        onCancel={() => setMasterOffConfirmOpen(false)}
        onConfirm={() => {
          setMasterOffConfirmOpen(false);
          void controller.executeMasterPower(onlyProtectedActive, false);
        }}
      />

      <OutletEditorSheet
        outlet={editingOutlet}
        visible={editingOutlet !== null}
        onClose={() => setEditingOutlet(null)}
      />

      <DeviceRenameSheet
        visible={renameOpen}
        onClose={() => setRenameOpen(false)}
      />

      <SimulationSheet
        visible={simulationOpen}
        onClose={() => setSimulationOpen(false)}
      />

      <VoiceControlModal
        visible={voiceOpen}
        onClose={() => setVoiceOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  transportStrip: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 12,
  },
  transportLeft: {
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  boldLink: {
    fontWeight: '600',
  },
  updateBanner: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    gap: 10,
    marginBottom: 16,
  },
  updateTextCol: {
    flex: 1,
    gap: 2,
  },
  banner: {
    marginBottom: 16,
  },
  customizePill: {
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  channelList: {
    marginBottom: 12,
  },
  trustCard: {
    marginTop: 8,
    gap: 12,
  },
  trustHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trustTitleRow: {
    alignItems: 'center',
    gap: 8,
  },
  protectionPill: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  timelineBlock: {
    paddingTop: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  timelineHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  timelineRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  flex1: {
    flex: 1,
  },
  fullWidth: {
    width: '100%',
  },
});
