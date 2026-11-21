import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Edit3,
  Power,
  RotateCcw,
  Shield,
  Wifi,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { ApplianceIcon } from '../../components/device/ApplianceIcon';
import { OutletEditorSheet } from '../../components/device/OutletEditorSheet';
import { OutletSocketIllustration } from '../../components/illustrations/OutletSocketIllustration';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Switch } from '../../components/ui/Switch';
import { Typography } from '../../components/ui/Typography';
import { useDeviceController } from '../../hooks/useDeviceController';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { resolveAccentColor } from '../../theme';
import type { OutletSettings } from '../../types';
import {
  formatChannelCode,
  formatRelativeTime,
  formatTimeStamp,
  localizeDefaultLabel,
} from '../../utils/format';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function OutletDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { t, isRTL, rowDirection } = useTranslation();
  const reduceMotion = useReducedMotion();
  const controller = useDeviceController();
  const updateOutletSettings = useDeviceStore((s) => s.updateOutletSettings);

  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmOffOpen, setConfirmOffOpen] = useState(false);
  const dialScale = useSharedValue(1);

  const outlet = controller.outlets.find((o) => o.id === id);
  const BackArrowIcon = isRTL ? ArrowRight : ArrowLeft;

  const dialAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: dialScale.value }],
  }));

  if (!outlet) {
    return (
      <ScreenContainer>
        <View style={[styles.topBar, { flexDirection: rowDirection }]}>
          <Pressable
            onPress={() => router.back()}
            style={[
              styles.navBtn,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <BackArrowIcon size={18} color={theme.colors.textPrimary} />
          </Pressable>
        </View>
        <Surface variant="recessed" padding="lg">
          <Typography variant="headline">
            {t('dashboard:outletDetails.notFound')}
          </Typography>
          <Button
            label={t('dashboard:outletDetails.returnDashboard')}
            variant="secondary"
            onPress={() => router.replace('/(tabs)')}
            style={{ marginTop: 14 }}
          />
        </Surface>
      </ScreenContainer>
    );
  }

  const accent = resolveAccentColor(outlet.accentColor, theme.mode);
  const isPending = outlet.commandStatus === 'pending';
  const isError = outlet.commandStatus === 'error';
  const isOffline = controller.connectivity === 'offline';
  const isEnergized = outlet.isOn && !isOffline;
  const displayName = localizeDefaultLabel(outlet.name);

  const handleActuate = () => {
    if (controller.needsOutletOffConfirmation(outlet)) {
      setConfirmOffOpen(true);
      return;
    }
    void controller.executeToggleOutlet(outlet.id);
  };

  const restoreOptions: {
    value: OutletSettings['powerRestoreBehavior'];
    label: string;
  }[] = [
    {
      value: 'last-state',
      label: t('dashboard:outletDetails.restoreLastState'),
    },
    {
      value: 'always-off',
      label: t('dashboard:outletDetails.restoreAlwaysOff'),
    },
    {
      value: 'always-on',
      label: t('dashboard:outletDetails.restoreAlwaysOn'),
    },
  ];

  return (
    <ScreenContainer>
      {/* Navigation Bar */}
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.back')}
          style={[
            styles.navBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <BackArrowIcon size={18} color={theme.colors.textPrimary} />
        </Pressable>

        <View style={styles.topCenter}>
          <Typography variant="mono" tone="secondary" align="center">
            {formatChannelCode(outlet.channelNumber)}
          </Typography>
          <Typography variant="caption" tone="tertiary" align="center">
            {localizeDefaultLabel(controller.deviceInfo.name)}
          </Typography>
        </View>

        <Pressable
          onPress={() => setEditorOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.edit')}
          style={[
            styles.navBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <Edit3 size={16} color={theme.colors.textPrimary} />
        </Pressable>
      </View>

      {isOffline ? (
        <StatusBanner
          tone="offline"
          title={t('dashboard:outletDetails.offlineTitle')}
          message={t('dashboard:outletDetails.offlineMsg')}
          style={styles.banner}
        />
      ) : null}

      {isError && outlet.lastError ? (
        <StatusBanner
          tone="error"
          title={t('dashboard:outletDetails.errorTitle')}
          message={outlet.lastError}
          actionLabel={t('common:actions.retry')}
          onAction={handleActuate}
          style={styles.banner}
        />
      ) : null}

      {/* Primary Machined Outlet Actuator Stage */}
      <Surface
        variant="default"
        padding="lg"
        radius="xl"
        shadow
        style={[
          styles.heroCard,
          {
            borderColor: isEnergized
              ? accent.color
              : theme.colors.borderDefault,
          },
        ]}
      >
        {/* Row 1: Status Badges & Appliance Icon */}
        <View style={[styles.heroTopRow, { flexDirection: rowDirection }]}>
          <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
            <Badge
              label={
                isPending
                  ? t('common:status.awaitingAck')
                  : isOffline
                    ? t('common:status.offline')
                    : outlet.isOn
                      ? t('common:status.energized')
                      : t('common:status.standby')
              }
              tone={
                isPending
                  ? 'warning'
                  : isOffline
                    ? 'offline'
                    : outlet.isOn
                      ? 'online'
                      : 'neutral'
              }
              showDot
            />
            <Badge
              label={t(`common:categories.${outlet.category}`)}
              tone="accent"
            />
          </View>

          <View
            style={[
              styles.iconBadge,
              {
                backgroundColor: isEnergized
                  ? accent.muted
                  : theme.colors.surfaceRecessed,
                borderColor: isEnergized
                  ? accent.color
                  : theme.colors.borderSubtle,
              },
            ]}
          >
            <ApplianceIcon
              name={outlet.icon}
              size={22}
              color={isEnergized ? accent.color : theme.colors.textSecondary}
            />
          </View>
        </View>

        {/* Row 2: Full-Width Outlet Title (Wraps cleanly up to 2 lines) */}
        <View style={styles.heroTitleBlock}>
          <Typography
            variant="display"
            numberOfLines={2}
            style={styles.heroTitle}
          >
            {displayName}
          </Typography>
          <Typography variant="small" tone="secondary">
            {t('dashboard:outletDetails.lastTransition', {
              relative: formatRelativeTime(outlet.lastChangedAt),
              timestamp: formatTimeStamp(outlet.lastChangedAt),
            })}
          </Typography>
        </View>

        {/* Interactive Relay & 3-Pin Socket Circuit Schematic */}
        <OutletSocketIllustration
          channelNumber={outlet.channelNumber}
          icon={outlet.icon}
          accentColor={outlet.accentColor}
          isOn={outlet.isOn}
          isOffline={isOffline}
          commandStatus={outlet.commandStatus}
          onPressToggle={handleActuate}
        />

        {/* Large Precision Rotary/Push Actuator */}
        <View style={styles.dialStage}>
          <AnimatedPressable
            onPress={handleActuate}
            disabled={isPending}
            accessibilityRole="switch"
            accessibilityLabel={displayName}
            accessibilityState={{
              checked: outlet.isOn,
              busy: isPending,
            }}
            onPressIn={() => {
              if (!isPending && !reduceMotion) {
                dialScale.value = withSpring(
                  0.95,
                  theme.animations.springTactile
                );
              }
            }}
            onPressOut={() => {
              if (!reduceMotion) {
                dialScale.value = withSpring(1, theme.animations.springTactile);
              }
            }}
            style={[
              styles.dialOuterRing,
              {
                backgroundColor: theme.colors.socketWell,
                borderColor: isEnergized
                  ? accent.color
                  : theme.colors.borderStrong,
              },
              dialAnimStyle,
            ]}
          >
            <View
              style={[
                styles.dialInnerCap,
                {
                  backgroundColor: isPending
                    ? theme.colors.statusPendingMuted
                    : isEnergized
                      ? accent.color
                      : theme.colors.surfaceElevated,
                  borderColor: isPending
                    ? theme.colors.statusPending
                    : isEnergized
                      ? accent.color
                      : theme.colors.borderDefault,
                },
              ]}
            >
              {isPending ? (
                <ActivityIndicator
                  size="large"
                  color={theme.colors.statusPending}
                />
              ) : (
                <Power
                  size={34}
                  color={
                    isEnergized ? accent.onAccent : theme.colors.textPrimary
                  }
                  strokeWidth={2.2}
                />
              )}
              <Typography
                variant="mono"
                color={
                  isPending
                    ? theme.colors.statusPending
                    : isEnergized
                      ? accent.onAccent
                      : theme.colors.textSecondary
                }
                align="center"
                style={styles.dialLabel}
              >
                {isPending
                  ? t('dashboard:outletDetails.waitAck')
                  : isOffline
                    ? t('common:status.disconnected')
                    : outlet.isOn
                      ? t('dashboard:outletDetails.powerOn')
                      : t('dashboard:outletDetails.standby')}
              </Typography>
            </View>
          </AnimatedPressable>
        </View>

        <View style={styles.heroFooter}>
          <Typography variant="caption" tone="tertiary" align="center">
            {isPending
              ? t('dashboard:outletDetails.waitingHardwareHint')
              : isOffline
                ? t('dashboard:outletDetails.offlineMsg')
                : outlet.isOn
                  ? t('dashboard:outletDetails.tapToStandbyHint')
                  : t('dashboard:outletDetails.tapToEnergizeHint')}
          </Typography>
        </View>
      </Surface>

      {/* Channel Protection & Safety Policies */}
      <SectionHeader
        title={t('dashboard:outletDetails.safetySectionTitle')}
        subtitle={t('dashboard:outletDetails.safetySectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
          <View style={styles.settingText}>
            <Typography variant="subheadline">
              {t('dashboard:outletDetails.confirmBeforeOffTitle')}
            </Typography>
            <Typography variant="caption" tone="secondary">
              {t('dashboard:outletDetails.confirmBeforeOffDesc')}
            </Typography>
          </View>
          <Switch
            value={outlet.settings.confirmBeforeOff}
            onValueChange={(val) =>
              updateOutletSettings(outlet.id, { confirmBeforeOff: val })
            }
            accentColor={accent.color}
            accessibilityLabel={t(
              'dashboard:outletDetails.confirmBeforeOffTitle'
            )}
          />
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
          <View style={styles.settingText}>
            <View
              style={[styles.titleWithIcon, { flexDirection: rowDirection }]}
            >
              <Shield size={14} color={accent.color} />
              <Typography variant="subheadline">
                {t('dashboard:outletDetails.protectMasterOffTitle')}
              </Typography>
            </View>
            <Typography variant="caption" tone="secondary">
              {t('dashboard:outletDetails.protectMasterOffDesc')}
            </Typography>
          </View>
          <Switch
            value={outlet.settings.protectedFromMasterOff}
            onValueChange={(val) =>
              updateOutletSettings(outlet.id, { protectedFromMasterOff: val })
            }
            accentColor={accent.color}
            accessibilityLabel={t(
              'dashboard:outletDetails.protectMasterOffTitle'
            )}
          />
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <View style={styles.restoreBlock}>
          <View style={[styles.restoreHeader, { flexDirection: rowDirection }]}>
            <RotateCcw size={14} color={theme.colors.textSecondary} />
            <Typography variant="subheadline">
              {t('dashboard:outletDetails.restorePolicyTitle')}
            </Typography>
            <Badge label={t('common:status.preview')} tone="neutral" />
          </View>
          <Typography
            variant="caption"
            tone="secondary"
            style={styles.restoreDesc}
          >
            {t('dashboard:outletDetails.restorePolicyDesc')}
          </Typography>
          <SegmentedControl
            options={restoreOptions}
            value={outlet.settings.powerRestoreBehavior}
            onChange={(val) =>
              updateOutletSettings(outlet.id, { powerRestoreBehavior: val })
            }
          />
        </View>
      </Surface>

      {/* Connection & Hardware Diagnostics */}
      <SectionHeader
        title={t('dashboard:outletDetails.diagnosticsTitle')}
        subtitle={t('dashboard:outletDetails.diagnosticsSub')}
      />

      <Surface variant="recessed" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
          <Typography variant="caption" tone="secondary">
            {t('dashboard:outletDetails.hwChannelIndex')}
          </Typography>
          <Typography variant="mono">
            {t('common:channel.relayIndex', { number: outlet.channelNumber })}
          </Typography>
        </View>
        <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
          <Typography variant="caption" tone="secondary">
            {t('dashboard:outletDetails.parentSerial')}
          </Typography>
          <Typography variant="mono">
            {controller.deviceInfo.serialNumber}
          </Typography>
        </View>
        <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
          <Typography variant="caption" tone="secondary">
            {t('dashboard:outletDetails.transportLink')}
          </Typography>
          <View style={[styles.inlineIcon, { flexDirection: rowDirection }]}>
            <Wifi size={12} color={theme.colors.accent} />
            <Typography variant="mono" tone="accent">
              {controller.deviceInfo.transportMode}
            </Typography>
          </View>
        </View>
        <View style={[styles.diagRow, { flexDirection: rowDirection }]}>
          <Typography variant="caption" tone="secondary">
            {t('dashboard:outletDetails.networkEndpoint')}
          </Typography>
          <Typography variant="mono">
            {controller.deviceInfo.networkName} ({controller.deviceInfo.ipAddress})
          </Typography>
        </View>
      </Surface>

      <ConfirmDialog
        visible={confirmOffOpen}
        title={t('dashboard:confirmDialogs.outletOffTitle', {
          name: displayName,
        })}
        message={t('dashboard:outletDetails.confirmOffSimple', {
          channel: formatChannelCode(outlet.channelNumber),
        })}
        confirmLabel={t('common:actions.turnOff')}
        destructive
        onCancel={() => setConfirmOffOpen(false)}
        onConfirm={() => {
          setConfirmOffOpen(false);
          void controller.executeToggleOutlet(outlet.id, false);
        }}
      />

      <OutletEditorSheet
        outlet={outlet}
        visible={editorOpen}
        onClose={() => setEditorOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  navBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topCenter: {
    alignItems: 'center',
  },
  banner: {
    marginBottom: 16,
  },
  heroCard: {
    marginBottom: 24,
  },
  heroTopRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  badgeRow: {
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    flex: 1,
  },
  heroTitleBlock: {
    width: '100%',
    gap: 6,
    marginBottom: 8,
  },
  heroTitle: {
    width: '100%',
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialStage: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
  },
  dialOuterRing: {
    width: 146,
    height: 146,
    borderRadius: 73,
    borderWidth: 2,
    padding: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialInnerCap: {
    width: '100%',
    height: '100%',
    borderRadius: 62,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dialLabel: {
    fontSize: 10.5,
  },
  heroFooter: {
    paddingTop: 4,
  },
  card: {
    marginBottom: 22,
    gap: 14,
  },
  settingRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
  },
  settingText: {
    flex: 1,
    gap: 3,
  },
  titleWithIcon: {
    alignItems: 'center',
    gap: 6,
  },
  divider: {
    height: 1,
    width: '100%',
  },
  restoreBlock: {
    gap: 8,
  },
  restoreHeader: {
    alignItems: 'center',
    gap: 8,
  },
  restoreDesc: {
    marginBottom: 2,
  },
  diagRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  inlineIcon: {
    alignItems: 'center',
    gap: 6,
  },
});
