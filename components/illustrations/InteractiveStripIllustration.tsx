import React, { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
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
import { formatChannelCode, localizeDefaultLabel } from '../../utils/format';
import { Typography } from '../ui/Typography';
import { DeviceIcon3D } from './DeviceIcon3D';

export interface StripSocketItem {
  id: string;
  channelNumber: 1 | 2 | 3 | 4;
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
  onPressSocket?: (socket: StripSocketItem) => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const InteractiveStripIllustration = memo(
  function InteractiveStripIllustration({
    sockets,
    connectivity = 'online',
    interactiveHint,
    onPressSocket,
  }: InteractiveStripIllustrationProps) {
    const theme = useTheme();
    const { t, isRTL, rowDirection } = useTranslation();
    const reduceMotion = useReducedMotion();

    const isOffline = connectivity === 'offline';
    const activeCount = isOffline
      ? 0
      : sockets.filter((s) => s.isOn).length;
    const anyActive = activeCount > 0;

    return (
      <View
        style={[
          styles.chassisOuter,
          {
            backgroundColor: theme.isDark ? '#0B0D12' : '#E6ECF5',
            borderColor: anyActive
              ? theme.colors.borderStrong
              : theme.colors.borderDefault,
            borderRadius: theme.radii.lg,
          },
        ]}
        accessibilityLabel={t('dashboard:header.interactiveStripLabel')}
      >
        {/* Brushed Obsidian Aluminum Chassis Backdrop & Top Metallic Bevel */}
        <View style={styles.chassisBackdrop} pointerEvents="none">
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 360 160"
            preserveAspectRatio="none"
          >
            <Defs>
              <LinearGradient id="chassisBodyGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop
                  offset="0%"
                  stopColor={theme.isDark ? '#171B24' : '#F4F7FC'}
                />
                <Stop
                  offset="45%"
                  stopColor={theme.isDark ? '#10131A' : '#EBF0F8'}
                />
                <Stop
                  offset="100%"
                  stopColor={theme.isDark ? '#090B0F' : '#DFE6F2'}
                />
              </LinearGradient>
              <LinearGradient id="chassisAmbient" x1="0" y1="0" x2="1" y2="1">
                <Stop
                  offset="0%"
                  stopColor={anyActive ? theme.colors.accent : '#181B22'}
                  stopOpacity={
                    anyActive ? (theme.isDark ? '0.18' : '0.09') : '0'
                  }
                />
                <Stop offset="100%" stopColor="#06070A" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect
              x="0"
              y="0"
              width="360"
              height="160"
              fill="url(#chassisBodyGrad)"
            />
            <Rect
              x="0"
              y="0"
              width="360"
              height="160"
              fill="url(#chassisAmbient)"
            />
          </Svg>
        </View>

        {/* Crisp Top Metallic Bevel Highlight */}
        <View
          style={[
            styles.topBevel,
            {
              backgroundColor: theme.isDark
                ? 'rgba(255,255,255,0.13)'
                : 'rgba(255,255,255,0.85)',
            },
          ]}
          pointerEvents="none"
        />

        {/* Corner Machined Screw / Hardware Detail & Side Power Inlet */}
        <View
          style={[styles.inletBar, { flexDirection: rowDirection }]}
          pointerEvents="none"
        >
          <View
            style={[
              styles.inletCollar,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.isDark ? '#1A1F29' : '#D5DFEE',
                borderColor: theme.colors.borderSubtle,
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
            <Typography
              variant="mono"
              tone="tertiary"
              style={styles.inletLabel}
            >
              PWR BUS · 4CH
            </Typography>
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
        <View style={styles.busTrack}>
          <View style={[styles.busNodesRow, { flexDirection: rowDirection }]}>
            {sockets.map((socket, index) => {
              const active = !isOffline && socket.isOn;
              const col = resolveAccentColor(socket.accentColor, theme.mode).color;
              const isStartEdge = index === 0;
              const isEndEdge = index === sockets.length - 1;
              const leftHalfActive = isRTL ? !isEndEdge && active : !isStartEdge && active;
              const rightHalfActive = isRTL ? !isStartEdge && active : !isEndEdge && active;

              return (
                <View key={socket.id} style={styles.busNodeCol}>
                  {/* Per-channel horizontal bus segments */}
                  <View style={styles.busSegmentRow}>
                    <View
                      style={[
                        styles.busSegmentHalf,
                        {
                          backgroundColor: leftHalfActive
                            ? col
                            : theme.isDark
                              ? '#222834'
                              : '#C9D3E3',
                          opacity: isStartEdge && !isRTL ? 0 : isEndEdge && isRTL ? 0 : active ? 0.85 : 0.55,
                        },
                      ]}
                    />
                    <View
                      style={[
                        styles.busSegmentHalf,
                        {
                          backgroundColor: rightHalfActive
                            ? col
                            : theme.isDark
                              ? '#222834'
                              : '#C9D3E3',
                          opacity: isEndEdge && !isRTL ? 0 : isStartEdge && isRTL ? 0 : active ? 0.85 : 0.55,
                        },
                      ]}
                    />
                  </View>

                  {/* Glowing Junction Node */}
                  <View
                    style={[
                      styles.busNodeOuter,
                      {
                        backgroundColor: active
                          ? theme.isDark
                            ? 'rgba(255,255,255,0.08)'
                            : 'rgba(255,255,255,0.75)'
                          : theme.isDark
                            ? '#141820'
                            : '#DDE5F0',
                        borderColor: active ? col : theme.colors.borderDefault,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.busNodeCore,
                        {
                          backgroundColor: active ? col : theme.colors.ledOff,
                        },
                      ]}
                    />
                  </View>

                  {/* Drop stem feeding into socket well */}
                  <View
                    style={[
                      styles.busDropStem,
                      {
                        backgroundColor: active ? col : theme.colors.borderSubtle,
                        opacity: active ? 0.85 : 0.4,
                      },
                    ]}
                  />
                </View>
              );
            })}
          </View>
        </View>

        {/* Four Recessed Hardware Socket Wells */}
        <View style={[styles.socketsRow, { flexDirection: rowDirection }]}>
          {sockets.map((socket) => (
            <SocketReceptacleUnit
              key={socket.id}
              socket={socket}
              isOffline={isOffline}
              reduceMotion={reduceMotion}
              onPress={onPressSocket ? () => onPressSocket(socket) : undefined}
            />
          ))}
        </View>

        {interactiveHint ? (
          <View
            style={[
              styles.hintFooter,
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

const SocketReceptacleUnit = memo(function SocketReceptacleUnit({
  socket,
  isOffline,
  reduceMotion,
  onPress,
}: {
  socket: StripSocketItem;
  isOffline: boolean;
  reduceMotion: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const accent = resolveAccentColor(socket.accentColor, theme.mode);
  const scale = useSharedValue(1);

  const isError = socket.commandStatus === 'error';
  const isEnergized = !isOffline && socket.isOn;

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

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

  const ledGlowId = `stripLedGlow_${socket.channelNumber}`;

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: socket.isOn }}
      accessibilityLabel={`${formatChannelCode(socket.channelNumber)} ${localizeDefaultLabel(socket.name)}`}
      onPressIn={() => {
        if (onPress && !reduceMotion) {
          scale.value = withTiming(0.93, { duration: 75 });
        }
      }}
      onPressOut={() => {
        if (!reduceMotion) {
          scale.value = withTiming(1, { duration: 95 });
        }
      }}
      style={[
        styles.socketCard,
        {
          backgroundColor: isEnergized
            ? theme.isDark
              ? '#161A23'
              : '#FFFFFF'
            : theme.isDark
              ? '#0E1117'
              : '#E9EEF6',
          borderColor: ringColor,
          borderTopColor: isEnergized
            ? accent.color
            : theme.isDark
              ? 'rgba(255,255,255,0.12)'
              : 'rgba(255,255,255,0.8)',
        },
        cardStyle,
      ]}
    >
      {/* LED Status Indicator Pill with Soft Radial Halo */}
      <View style={styles.ledStage}>
        {isEnergized || isError ? (
          <View style={styles.ledHaloSvg} pointerEvents="none">
            <Svg width="44" height="16" viewBox="0 0 44 16">
              <Defs>
                <RadialGradient id={ledGlowId} cx="50%" cy="50%" r="50%">
                  <Stop
                    offset="0%"
                    stopColor={ledColor}
                    stopOpacity="0.65"
                  />
                  <Stop offset="100%" stopColor={ledColor} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="44" height="16" fill={`url(#${ledGlowId})`} />
            </Svg>
          </View>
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

      {/* Recessed Socket Well with Subtle 3-Pin Etching & 3D Device Icon */}
      <View
        style={[
          styles.recessedWell,
          {
            backgroundColor: isEnergized
              ? theme.isDark
                ? '#0C0F15'
                : '#F3F7FD'
              : theme.isDark
                ? '#090B0F'
                : '#DFE6F2',
            borderColor: isEnergized
              ? accent.color
              : theme.isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(15,23,42,0.1)',
          },
        ]}
      >
        {/* Subtle recessed socket blade slots in background */}
        <View style={styles.socketPinOverlay} pointerEvents="none">
          <Svg width="48" height="48" viewBox="0 0 48 48">
            <Circle
              cx="24"
              cy="24"
              r="20"
              stroke={isEnergized ? accent.color : '#64748B'}
              strokeOpacity={isEnergized ? 0.22 : 0.12}
              strokeWidth="1"
              fill="none"
            />
            <Rect
              x="16"
              y="17"
              width="2.4"
              height="6"
              rx="1.2"
              fill={isEnergized ? accent.color : '#64748B'}
              opacity={isEnergized ? 0.14 : 0.08}
            />
            <Rect
              x="29.6"
              y="17"
              width="2.4"
              height="6"
              rx="1.2"
              fill={isEnergized ? accent.color : '#64748B'}
              opacity={isEnergized ? 0.14 : 0.08}
            />
            <Path
              d="M21.8 29.5 a2.2 2.2 0 0 1 4.4 0 v2.2 h-4.4 z"
              fill={isEnergized ? accent.color : '#64748B'}
              opacity={isEnergized ? 0.14 : 0.08}
            />
          </Svg>
        </View>

        <DeviceIcon3D
          name={socket.icon}
          size={30}
          isOn={isEnergized}
          accentColor={accent.color}
          instanceId={`strip_${socket.channelNumber}`}
        />
      </View>

      <Typography
        variant="mono"
        color={isEnergized ? accent.color : theme.colors.textTertiary}
        align="center"
        style={styles.chCode}
      >
        0{socket.channelNumber}
      </Typography>
      <Typography
        variant="caption"
        tone={isEnergized ? 'primary' : 'secondary'}
        align="center"
        numberOfLines={2}
        style={styles.socketName}
      >
        {localizeDefaultLabel(socket.name)}
      </Typography>
    </AnimatedPressable>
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
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  inletLed: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  inletLabel: {
    fontSize: 9,
    lineHeight: 12,
    letterSpacing: 0.6,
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
  ledHaloSvg: {
    position: 'absolute',
    width: 44,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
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
    position: 'relative',
  },
  socketPinOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chCode: {
    fontSize: 9.5,
  },
  socketName: {
    fontSize: 10.5,
    width: '100%',
  },
  hintFooter: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
  },
});
