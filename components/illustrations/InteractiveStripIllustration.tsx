import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { resolveAccentColor } from '../../theme';
import type {
  AccentColorId,
  ApplianceIconId,
  CommandStatus,
  ConnectivityState,
} from '../../types';
import {
  getOutletDisplayName,
  isOutletConfigured,
  localizeDefaultLabel,
} from '../../utils/format';
import { DeviceIcon3D } from './DeviceIcon3D';
import { Typography } from '../ui/Typography';

export interface StripSocketItem {
  id: string;
  channelNumber: 1 | 2 | 3 | 4;
  isConfigured?: boolean;
  name: string;
  icon: ApplianceIconId;
  accentColor: AccentColorId;
  isOn: boolean;
  commandStatus?: CommandStatus;
}

export interface InteractiveStripIllustrationProps {
  sockets: StripSocketItem[];
  connectivity?: ConnectivityState;
  interactiveHint?: string;
  compact?: boolean;
  onPressSocket?: (socket: StripSocketItem) => void;
}

const StaticChassisBackdrop = memo(function StaticChassisBackdrop({
  isDark,
}: {
  isDark: boolean;
}) {
  return (
    <>
      <View style={styles.chassisBackdrop} pointerEvents="none">
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 360 160"
          preserveAspectRatio="none"
        >
          <Defs>
            <LinearGradient id="chassisBodyGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={isDark ? '#0B1018' : '#F4F7FC'} />
              <Stop offset="50%" stopColor={isDark ? '#0F1622' : '#EBF0F8'} />
              <Stop offset="100%" stopColor={isDark ? '#0A0E15' : '#E2E9F4'} />
            </LinearGradient>
          </Defs>
          <Rect
            x="0"
            y="0"
            width="360"
            height="160"
            fill="url(#chassisBodyGrad)"
          />
        </Svg>
      </View>

      <View
        style={[
          styles.topBevel,
          {
            backgroundColor: isDark
              ? 'rgba(255,255,255,0.09)'
              : 'rgba(255,255,255,0.85)',
          },
        ]}
        pointerEvents="none"
      />
    </>
  );
});

const BusNodeUnit = memo(function BusNodeUnit({
  active,
  color,
  isDark,
  leftHalfActive,
  rightHalfActive,
  leftOpacity,
  rightOpacity,
  borderDefault,
  borderSubtle,
  ledOff,
}: {
  active: boolean;
  color: string;
  isDark: boolean;
  leftHalfActive: boolean;
  rightHalfActive: boolean;
  leftOpacity: number;
  rightOpacity: number;
  borderDefault: string;
  borderSubtle: string;
  ledOff: string;
}) {
  const inactiveRail = isDark ? '#222834' : '#C9D3E3';

  return (
    <View style={styles.busNodeCol}>
      <View style={styles.busSegmentRow}>
        <View
          style={[
            styles.busSegmentHalf,
            {
              backgroundColor: leftHalfActive ? color : inactiveRail,
              opacity: leftOpacity,
            },
          ]}
        />
        <View
          style={[
            styles.busSegmentHalf,
            {
              backgroundColor: rightHalfActive ? color : inactiveRail,
              opacity: rightOpacity,
            },
          ]}
        />
      </View>

      <View
        style={[
          styles.busNodeOuter,
          {
            backgroundColor: active
              ? isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(255,255,255,0.75)'
              : isDark
                ? '#141820'
                : '#DDE5F0',
            borderColor: active ? color : borderDefault,
          },
        ]}
      >
        <View
          style={[
            styles.busNodeCore,
            { backgroundColor: active ? color : ledOff },
          ]}
        />
      </View>

      <View
        style={[
          styles.busDropStem,
          {
            backgroundColor: active ? color : borderSubtle,
            opacity: active ? 0.85 : 0.4,
          },
        ]}
      />
    </View>
  );
});

export const InteractiveStripIllustration = memo(
  function InteractiveStripIllustration({
    sockets,
    connectivity = 'online',
    interactiveHint,
    compact = false,
    onPressSocket,
  }: InteractiveStripIllustrationProps) {
    const theme = useTheme();
    const { t, isRTL, rowDirection } = useTranslation();
    const reduceMotion = useReducedMotion();

    const socketsRef = useRef(sockets);
    const onPressSocketRef = useRef(onPressSocket);
    const [optimisticStates, setOptimisticStates] = useState<
      Record<string, boolean>
    >({});
    const optimisticTimersRef = useRef<
      Record<string, ReturnType<typeof setTimeout>>
    >({});

    useEffect(() => {
      socketsRef.current = sockets;
      onPressSocketRef.current = onPressSocket;
    }, [sockets, onPressSocket]);

    useEffect(() => {
      const timers = optimisticTimersRef.current;
      return () => {
        for (const tId of Object.values(timers)) {
          clearTimeout(tId);
        }
      };
    }, []);

    const handlePressById = useCallback((socketId: string) => {
      const fn = onPressSocketRef.current;
      if (!fn) return;
      const match = socketsRef.current.find((s) => s.id === socketId);
      if (match) {
        const nextOptimistic = !match.isOn;
        setOptimisticStates((prev) => ({
          ...prev,
          [socketId]: nextOptimistic,
        }));
        if (optimisticTimersRef.current[socketId]) {
          clearTimeout(optimisticTimersRef.current[socketId]);
        }
        optimisticTimersRef.current[socketId] = setTimeout(() => {
          delete optimisticTimersRef.current[socketId];
          setOptimisticStates((prev) => {
            if (!(socketId in prev)) return prev;
            const next = { ...prev };
            delete next[socketId];
            return next;
          });
        }, 180);
        fn(match);
      }
    }, []);

    const resolveEffectiveIsOn = (socket: StripSocketItem): boolean => {
      if (socket.commandStatus === 'error') {
        return socket.isOn;
      }
      const opt = optimisticStates[socket.id];
      if (opt !== undefined && socket.commandStatus !== 'pending') {
        return opt;
      }
      return socket.isOn;
    };

    const interactive = Boolean(onPressSocket);
    const isOffline = connectivity === 'offline';
    const activeCount = sockets.filter((s) => resolveEffectiveIsOn(s)).length;
    const anyActive = activeCount > 0;

    return (
      <View
        style={[
          styles.chassisOuter,
          compact ? styles.chassisOuterCompact : null,
          {
            backgroundColor: theme.isDark ? '#0B1018' : '#E6ECF5',
            borderColor: theme.isDark
              ? 'rgba(255,255,255,0.08)'
              : theme.colors.borderDefault,
            borderRadius: theme.radii.lg,
          },
        ]}
        accessibilityLabel={t('dashboard:header.interactiveStripLabel')}
      >
        <StaticChassisBackdrop isDark={theme.isDark} />

        {/* Corner Machined Screw / Hardware Detail & Side Power Inlet */}
        <View
          style={[
            styles.inletBar,
            compact ? styles.inletBarCompact : null,
            { flexDirection: rowDirection },
          ]}
          pointerEvents="none"
        >
          <View
            style={[
              styles.inletCollar,
              {
                backgroundColor: theme.isDark ? '#121926' : '#D5DFEE',
                borderColor: theme.isDark
                  ? 'rgba(255,255,255,0.08)'
                  : theme.colors.borderSubtle,
              },
            ]}
          >
            <View
              style={[
                styles.inletLed,
                {
                  backgroundColor: isOffline
                    ? theme.colors.ledOff
                    : anyActive
                      ? theme.colors.accent
                      : theme.colors.statusOnline,
                },
              ]}
            />
            <Text
              allowFontScaling={false}
              style={[
                styles.inletLabel,
                { color: theme.colors.textTertiary },
              ]}
            >
              PWR BUS · 4CH
            </Text>
          </View>
          <View style={styles.screwDots}>
            <View
              style={[
                styles.screwPin,
                { backgroundColor: theme.colors.borderStrong },
              ]}
            />
          </View>
        </View>

        {/* Live Power Bus Rail: Energy flows visibly only to active channels */}
        <View
          style={[styles.busTrack, compact ? styles.busTrackCompact : null]}
        >
          <View style={[styles.busNodesRow, { flexDirection: rowDirection }]}>
            {sockets.map((socket, index) => {
              const active = resolveEffectiveIsOn(socket);
              const col = resolveAccentColor(socket.accentColor, theme.mode).color;
              const isStartEdge = index === 0;
              const isEndEdge = index === sockets.length - 1;
              const leftHalfActive = isRTL ? !isEndEdge && active : !isStartEdge && active;
              const rightHalfActive = isRTL ? !isStartEdge && active : !isEndEdge && active;
              const leftOpacity =
                isStartEdge && !isRTL
                  ? 0
                  : isEndEdge && isRTL
                    ? 0
                    : active
                      ? 0.85
                      : 0.55;
              const rightOpacity =
                isEndEdge && !isRTL
                  ? 0
                  : isStartEdge && isRTL
                    ? 0
                    : active
                      ? 0.85
                      : 0.55;

              return (
                <BusNodeUnit
                  key={socket.id}
                  active={active}
                  color={col}
                  isDark={theme.isDark}
                  leftHalfActive={leftHalfActive}
                  rightHalfActive={rightHalfActive}
                  leftOpacity={leftOpacity}
                  rightOpacity={rightOpacity}
                  borderDefault={theme.colors.borderDefault}
                  borderSubtle={theme.colors.borderSubtle}
                  ledOff={theme.colors.ledOff}
                />
              );
            })}
          </View>
        </View>

        {/* Four Recessed Hardware Socket Wells (Memoized per-slot with primitive props) */}
        <View style={[styles.socketsRow, { flexDirection: rowDirection }]}>
          {sockets.map((socket) => (
            <SocketReceptacleUnit
              key={socket.id}
              id={socket.id}
              channelNumber={socket.channelNumber}
              name={socket.name}
              isConfigured={isOutletConfigured(socket)}
              icon={socket.icon}
              accentColor={socket.accentColor}
              isOn={resolveEffectiveIsOn(socket)}
              commandStatus={socket.commandStatus}
              reduceMotion={reduceMotion}
              interactive={interactive}
              compact={compact}
              onPressById={handlePressById}
            />
          ))}
        </View>

        {interactiveHint ? (
          <View
            style={[
              styles.hintFooter,
              compact ? styles.hintFooterCompact : null,
              { borderTopColor: theme.colors.borderSubtle },
            ]}
          >
            <Typography variant="caption" tone="tertiary" align="center">
              {interactiveHint}
            </Typography>
          </View>
        ) : null}
      </View>
    );
  }
);

interface SocketReceptacleUnitProps {
  id: string;
  channelNumber: 1 | 2 | 3 | 4;
  name: string;
  isConfigured: boolean;
  icon: ApplianceIconId;
  accentColor: AccentColorId;
  isOn: boolean;
  commandStatus?: CommandStatus;
  reduceMotion: boolean;
  interactive: boolean;
  compact?: boolean;
  onPressById: (id: string) => void;
}

const SocketReceptacleUnit = memo(function SocketReceptacleUnit({
  id,
  channelNumber,
  name,
  isConfigured,
  icon,
  accentColor,
  isOn,
  commandStatus,
  reduceMotion,
  interactive,
  compact = false,
  onPressById,
}: SocketReceptacleUnitProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const accent = resolveAccentColor(accentColor, theme.mode);

  const isError = commandStatus === 'error';
  const isEnergized = isOn;

  const ringColor = isError
    ? theme.colors.statusError
    : isEnergized
      ? accent.color
      : theme.colors.borderDefault;

  const ledColor = isError
    ? theme.colors.statusError
    : isEnergized
      ? accent.color
      : theme.colors.ledOff;

  const displayLabel = isConfigured
    ? localizeDefaultLabel(name)
    : t('common:defaults.addDeviceHint');
  const accessibilityLabel = getOutletDisplayName({
    channelNumber,
    name,
    isConfigured,
  });

  const handlePress = useCallback(() => {
    if (!interactive) return;
    onPressById(id);
  }, [interactive, onPressById, id]);

  return (
    <Pressable
      onPress={interactive ? handlePress : undefined}
      disabled={!interactive}
      unstable_pressDelay={0}
      accessibilityRole="switch"
      accessibilityState={{ checked: isOn }}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.socketCard,
        compact ? styles.socketCardCompact : null,
        {
          backgroundColor: isEnergized
            ? theme.isDark
              ? '#161B26'
              : '#FFFFFF'
            : theme.isDark
              ? '#0E121A'
              : '#E9EEF6',
          borderColor: ringColor,
          borderTopColor: isEnergized
            ? accent.color
            : theme.isDark
              ? 'rgba(255,255,255,0.12)'
              : 'rgba(255,255,255,0.8)',
          transform: [
            { scale: pressed && interactive && !reduceMotion ? 0.96 : 1 },
          ],
        },
      ]}
    >
      {/* Lightweight Pure-Native LED Indicator Pill & Glow */}
      <View style={styles.ledStage}>
        {isEnergized || isError ? (
          <View
            pointerEvents="none"
            style={[styles.ledHaloNative, { backgroundColor: ledColor }]}
          />
        ) : null}
        <View
          style={[
            styles.ledPill,
            {
              backgroundColor: ledColor,
            },
          ]}
        />
      </View>

      {/* Recessed Socket Well + Memoized 3D Hardware Icon */}
      <View
        style={[
          styles.recessedWell,
          compact ? styles.recessedWellCompact : null,
          {
            backgroundColor: isEnergized
              ? theme.isDark
                ? '#0C0F15'
                : '#F3F7FD'
              : theme.isDark
                ? '#090C12'
                : '#DFE6F2',
            borderColor: isEnergized
              ? accent.color
              : theme.isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(15,23,42,0.1)',
          },
        ]}
      >
        <DeviceIcon3D
          name={icon}
          size={compact ? 24 : 30}
          isOn={isEnergized}
          accentColor={accent.color}
          instanceId={`strip_${channelNumber}`}
        />
      </View>

      <Typography
        variant="mono"
        color={isEnergized ? accent.color : theme.colors.textTertiary}
        align="center"
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        allowFontScaling={false}
        style={styles.chCode}
      >
        {`CH ${channelNumber}`}
      </Typography>
      <Text
        allowFontScaling={false}
        numberOfLines={2}
        style={[
          styles.socketName,
          {
            color: isEnergized
              ? theme.colors.textPrimary
              : theme.colors.textSecondary,
            ...(Platform.OS === 'android'
              ? { fontWeight: '500' as const }
              : { fontFamily: 'IBMPlexSansArabic_500Medium' }),
          },
        ]}
      >
        {displayLabel}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  chassisOuter: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  chassisBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  topBevel: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
  },
  inletBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  inletCollar: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  inletLed: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  inletLabel: {
    flexShrink: 0,
    fontSize: 9.5,
    lineHeight: 14,
    letterSpacing: 0,
    writingDirection: 'ltr',
    paddingHorizontal: 2,
  },
  screwDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  screwPin: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    opacity: 0.45,
  },
  busTrack: {
    height: 20,
    marginBottom: 2,
    justifyContent: 'center',
    position: 'relative',
  },
  busNodesRow: {
    justifyContent: 'space-between',
    gap: 8,
  },
  busNodeCol: {
    flex: 1,
    alignItems: 'center',
    position: 'relative',
  },
  busSegmentRow: {
    position: 'absolute',
    top: 6,
    left: -4,
    right: -4,
    height: 2,
    flexDirection: 'row',
  },
  busSegmentHalf: {
    flex: 1,
    height: 2,
  },
  busNodeOuter: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  busNodeCore: {
    width: 6.5,
    height: 6.5,
    borderRadius: 3.25,
  },
  busDropStem: {
    width: 1.5,
    height: 6,
  },
  socketsRow: {
    justifyContent: 'space-between',
    gap: 8,
  },
  socketCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingTop: 6,
    paddingBottom: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 4,
  },
  ledStage: {
    width: '100%',
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ledHaloNative: {
    position: 'absolute',
    width: 34,
    height: 10,
    borderRadius: 999,
    opacity: 0.26,
  },
  ledPill: {
    width: 22,
    height: 3.5,
    borderRadius: 2,
  },
  recessedWell: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chCode: {
    width: '100%',
    fontSize: 10,
    lineHeight: 14,
    letterSpacing: 0.2,
    writingDirection: 'ltr',
    textAlign: 'center',
  },
  socketName: {
    fontSize: 10.5,
    lineHeight: 14,
    width: '100%',
    textAlign: 'center',
  },
  hintFooter: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
  },
  chassisOuterCompact: {
    paddingTop: 8,
    paddingBottom: 8,
  },
  inletBarCompact: {
    marginBottom: 4,
  },
  busTrackCompact: {
    height: 16,
    marginBottom: 1,
  },
  socketCardCompact: {
    paddingTop: 5,
    paddingBottom: 6,
    gap: 2,
  },
  recessedWellCompact: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  hintFooterCompact: {
    marginTop: 6,
    paddingTop: 5,
  },
});
