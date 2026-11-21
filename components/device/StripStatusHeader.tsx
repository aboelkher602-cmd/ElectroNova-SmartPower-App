import { Edit3, Mic, RefreshCw, Zap } from 'lucide-react-native';
import React, { memo, useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import type { ConnectivityState, DeviceInfo, Outlet } from '../../types';
import { getNativeDirectionStyle, getWebDirProp } from '../../utils/direction';
import { formatRelativeTime, localizeDefaultLabel } from '../../utils/format';
import { InteractiveStripIllustration } from '../illustrations/InteractiveStripIllustration';
import { Badge } from '../ui/Badge';
import { ElectronovaLogo } from '../ui/ElectronovaLogo';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

export interface StripStatusHeaderProps {
  deviceInfo: DeviceInfo;
  outlets: Outlet[];
  connectivity: ConnectivityState;
  lastSyncedAt: string;
  isSyncing: boolean;
  onSync: () => void;
  onToggleOutlet?: (outlet: Outlet) => void;
  onOpenRename?: () => void;
  onOpenVoice?: () => void;
}

/**
 * Electronova Smart Power Command Center Hero Header
 * - Row 1: Connection status badge + Electronova Environment badge
 * - Row 2: Full-width Main Strip Name (wraps up to 2 lines, never truncates early)
 * - Row 3: Room & last updated description
 * - Row 4: Visually separated Command Action Toolbar (Voice, Edit, Refresh)
 * - Row 5: Interactive 4-outlet power strip schematic
 */
export const StripStatusHeader = memo(function StripStatusHeader({
  deviceInfo,
  outlets,
  connectivity,
  lastSyncedAt,
  isSyncing,
  onSync,
  onToggleOutlet,
  onOpenRename,
  onOpenVoice,
}: StripStatusHeaderProps) {
  const theme = useTheme();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);

  useEffect(() => {
    if (isSyncing && !reduceMotion) {
      spin.value = 0;
      spin.value = withRepeat(
        withTiming(360, { duration: 900, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      spin.value = 0;
    }
  }, [isSyncing, reduceMotion, spin]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const connectionLifecycle = useDeviceStore((s) => s.connectionLifecycle);

  const isHardware = transportEnvironment === 'hardware';

  const statusTone =
    isHardware && connectionLifecycle === 'error'
      ? 'error'
      : isHardware &&
          (connectionLifecycle === 'reconnecting' ||
            connectionLifecycle === 'connecting')
        ? 'warning'
        : connectivity === 'online'
          ? 'online'
          : connectivity === 'syncing'
            ? 'warning'
            : 'offline';

  const statusLabel =
    isHardware && connectionLifecycle === 'reconnecting'
      ? t('common:status.reconnecting')
      : isHardware && connectionLifecycle === 'error'
        ? t('common:status.error')
        : connectivity === 'online'
          ? t('common:status.online')
          : connectivity === 'syncing'
            ? t('common:status.syncing')
            : t('common:status.offline');

  const environmentLabel =
    deviceInfo.transportMode === 'local-mock'
      ? t('dashboard:header.demoMode')
      : deviceInfo.transportMode === 'hardware-smartnest'
        ? t('dashboard:header.smartnestCloud')
        : deviceInfo.transportMode === 'hardware-mqtt-wss'
          ? t('dashboard:header.mqttWss')
          : deviceInfo.transportMode === 'hardware-bridge'
            ? t('dashboard:header.secureBridge')
            : t('dashboard:header.hwUnconfigured');

  const roomLabel = localizeDefaultLabel(deviceInfo.room);
  const stripName = localizeDefaultLabel(deviceInfo.name);
  const syncDescription =
    connectivity === 'offline'
      ? t('dashboard:header.lastSeen', {
          time: formatRelativeTime(lastSyncedAt),
          mode: roomLabel,
        })
      : t('dashboard:header.synced', {
          time: formatRelativeTime(lastSyncedAt),
          mode: roomLabel,
        });

  return (
    <Surface
      variant="default"
      padding="md"
      radius="xl"
      shadow
      style={[
        styles.commandHero,
        {
          borderColor:
            connectivity === 'online'
              ? theme.colors.borderStrong
              : theme.colors.borderDefault,
          borderTopColor:
            connectivity === 'online'
              ? theme.colors.accent
              : theme.colors.borderDefault,
        },
      ]}
    >
      {/* Ambient Hardware Gradient & Circuit Mesh Backdrop */}
      <View style={styles.heroAmbientBackdrop} pointerEvents="none">
        <Svg
          width="100%"
          height="190"
          viewBox="0 0 400 190"
          preserveAspectRatio="none"
        >
          <Defs>
            <RadialGradient id="heroTopOrb" cx="80%" cy="10%" r="75%">
              <Stop
                offset="0%"
                stopColor={theme.colors.accent}
                stopOpacity={theme.isDark ? '0.24' : '0.10'}
              />
              <Stop
                offset="55%"
                stopColor="#10B981"
                stopOpacity={theme.isDark ? '0.07' : '0.03'}
              />
              <Stop offset="100%" stopColor="#06070A" stopOpacity="0" />
            </RadialGradient>
            <LinearGradient id="heroMeshLine" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={theme.colors.accent} stopOpacity="0" />
              <Stop
                offset="50%"
                stopColor={theme.colors.accent}
                stopOpacity={theme.isDark ? '0.18' : '0.09'}
              />
              <Stop offset="100%" stopColor={theme.colors.accent} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="400" height="190" fill="url(#heroTopOrb)" />
          <Line
            x1="20"
            y1="56"
            x2="380"
            y2="56"
            stroke="url(#heroMeshLine)"
            strokeWidth="1"
          />
          <Circle
            cx="340"
            cy="34"
            r="52"
            stroke={theme.colors.accent}
            strokeOpacity={theme.isDark ? '0.08' : '0.05'}
            strokeWidth="1"
            fill="none"
          />
          <Circle
            cx="340"
            cy="34"
            r="84"
            stroke={theme.colors.accent}
            strokeOpacity={theme.isDark ? '0.05' : '0.03'}
            strokeWidth="1"
            fill="none"
          />
        </Svg>
      </View>

      {/* Top Brand Header: Outer Start EN Logo + ELECTRONOVA Wordmark -> Connection Status Badge */}
      <View
        {...getWebDirProp('ltr')}
        style={[
          styles.topBadgeRow,
          getNativeDirectionStyle('ltr'),
          {
            flexDirection: isRTL ? 'row-reverse' : 'row',
          },
        ]}
      >
        <ElectronovaLogo
          variant="badge"
          size="lg"
          showTagline={false}
          style={[
            styles.brandLockup,
            { flexDirection: isRTL ? 'row-reverse' : 'row' },
          ]}
        />
        <Badge
          label={statusLabel}
          tone={statusTone}
          showDot
          style={styles.statusPill}
        />
      </View>

      {/* Environment Pill Row (balanced for RTL without crowding the logo or status badge) */}
      <View style={[styles.envRow, { flexDirection: rowDirection }]}>
        <View
          style={[
            styles.brandChip,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surfaceRecessed,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <Zap size={12} color={theme.colors.accent} />
          <Typography
            variant="mono"
            color={theme.colors.textSecondary}
            style={{ fontSize: 10.5 }}
          >
            {environmentLabel}
          </Typography>
        </View>
      </View>

      {/* Row 2: Full-Width Main Strip Name (Wraps up to 2 lines cleanly, strictly right-aligned in RTL) */}
      <View style={[styles.titleContainer, { alignItems: alignStart }]}>
        <Typography
          variant="title"
          numberOfLines={2}
          align={isRTL ? 'right' : 'left'}
          style={styles.mainTitle}
        >
          {stripName}
        </Typography>
      </View>

      {/* Row 3: Room & Last Sync Description */}
      <View style={[styles.descriptionContainer, { alignItems: alignStart }]}>
        <Typography
          variant="body"
          tone="secondary"
          align={isRTL ? 'right' : 'left'}
          style={styles.fullWidth}
        >
          {syncDescription}
        </Typography>
      </View>

      {/* Row 4: Single-Row Action Bar (Voice, Edit, Refresh) */}
      <View style={[styles.actionToolbar, { flexDirection: rowDirection }]}>
        {onOpenVoice ? (
          <Pressable
            onPress={onOpenVoice}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard:voice.title')}
            style={[
              styles.actionPill,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.colors.accentMuted,
                borderColor: theme.colors.accentGlow,
              },
            ]}
          >
            <Mic size={14} color={theme.colors.accent} />
            <Typography variant="small" tone="accent" numberOfLines={1}>
              {t('dashboard:voice.headerBtn')}
            </Typography>
          </Pressable>
        ) : null}

        {onOpenRename ? (
          <Pressable
            onPress={onOpenRename}
            accessibilityRole="button"
            accessibilityLabel={t('dashboard:header.renameStripHint')}
            style={[
              styles.actionPill,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.colors.surfaceElevated,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <Edit3 size={14} color={theme.colors.accent} />
            <Typography variant="small" tone="primary" numberOfLines={1}>
              {t('common:actions.edit')}
            </Typography>
          </Pressable>
        ) : null}

        <Pressable
          onPress={onSync}
          disabled={isSyncing}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.sync')}
          style={[
            styles.actionPill,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surfaceElevated,
              borderColor: isSyncing
                ? theme.colors.accent
                : theme.colors.borderDefault,
            },
          ]}
        >
          <Animated.View style={spinStyle}>
            <RefreshCw
              size={14}
              color={
                isSyncing
                  ? theme.colors.accent
                  : theme.colors.textSecondary
              }
            />
          </Animated.View>
          <Typography
            variant="small"
            numberOfLines={1}
            color={
              isSyncing ? theme.colors.accent : theme.colors.textSecondary
            }
          >
            {isSyncing
              ? t('common:actions.syncing')
              : t('common:actions.sync')}
          </Typography>
        </Pressable>
      </View>

      {/* Row 5: Interactive 4-Outlet Power Strip Schematic Illustration */}
      <InteractiveStripIllustration
        sockets={outlets}
        connectivity={connectivity}
        onPressSocket={
          onToggleOutlet
            ? (socket) => {
                const match = outlets.find((o) => o.id === socket.id);
                if (match) {
                  onToggleOutlet(match);
                }
              }
            : undefined
        }
      />
    </Surface>
  );
});

const styles = StyleSheet.create({
  commandHero: {
    marginBottom: 20,
    borderTopWidth: 2,
    overflow: 'hidden',
    position: 'relative',
  },
  heroAmbientBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 190,
  },
  topBadgeRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'nowrap',
    gap: 8,
    marginBottom: 10,
  },
  brandLockup: {
    flexShrink: 0,
  },
  statusPill: {
    flexShrink: 1,
    paddingHorizontal: 10,
    alignSelf: 'center',
  },
  envRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 10,
  },
  brandChip: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    gap: 5,
  },
  titleContainer: {
    width: '100%',
    marginBottom: 6,
  },
  mainTitle: {
    width: '100%',
  },
  descriptionContainer: {
    width: '100%',
    marginBottom: 14,
  },
  fullWidth: {
    width: '100%',
  },
  actionToolbar: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'nowrap',
    gap: 8,
    marginBottom: 16,
  },
  actionPill: {
    flex: 1,
    minHeight: 40,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
