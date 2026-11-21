import React, { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { resolveAccentColor } from '../../theme';
import type {
  AccentColorId,
  ApplianceIconId,
  CommandStatus,
} from '../../types';
import { ApplianceIcon } from '../device/ApplianceIcon';
import { Typography } from '../ui/Typography';

export interface OutletSocketIllustrationProps {
  channelNumber: 1 | 2 | 3 | 4;
  icon: ApplianceIconId;
  accentColor: AccentColorId;
  isOn: boolean;
  isOffline: boolean;
  commandStatus: CommandStatus;
  onPressToggle: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Interactive circuit & socket schematic for the Outlet Details screen.
 * Shows the AC relay contact switch closing when energized and opening when in standby,
 * connected to the physical 3-pin socket receptacle and appliance load.
 */
export function OutletSocketIllustration({
  channelNumber,
  icon,
  accentColor,
  isOn,
  isOffline,
  commandStatus,
  onPressToggle,
}: OutletSocketIllustrationProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const accent = resolveAccentColor(accentColor, theme.mode);

  const scale = useSharedValue(1);
  const pulse = useSharedValue(1);

  const isPending = commandStatus === 'pending';
  const isError = commandStatus === 'error';
  const isEnergized = !isOffline && isOn;

  useEffect(() => {
    if (isPending && !reduceMotion) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(0.4, { duration: 400 }),
          withTiming(1, { duration: 400 })
        ),
        -1,
        false
      );
    } else {
      pulse.value = withTiming(1, { duration: 180 });
    }
  }, [isPending, reduceMotion, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: pulse.value,
  }));

  const activeStroke = isError
    ? theme.colors.statusError
    : isPending
      ? theme.colors.statusPending
      : isEnergized
        ? accent.color
        : theme.colors.borderStrong;

  return (
    <View style={styles.container}>
      <AnimatedPressable
        onPress={onPressToggle}
        disabled={isPending}
        onPressIn={() => {
          if (!reduceMotion && !isPending) {
            scale.value = withSpring(0.96, theme.animations.springTactile);
          }
        }}
        onPressOut={() => {
          if (!reduceMotion) {
            scale.value = withSpring(1, theme.animations.springTactile);
          }
        }}
        accessibilityRole="switch"
        accessibilityState={{ checked: isOn, busy: isPending }}
        style={[
          styles.diagramBox,
          {
            backgroundColor: theme.colors.surfaceRecessed,
            borderColor: activeStroke,
            borderRadius: theme.radii.lg,
          },
          animStyle,
        ]}
      >
        <Svg width="280" height="84" viewBox="0 0 280 84">
          {/* Left AC Mains Input Node */}
          <Circle
            cx="26"
            cy="42"
            r="10"
            fill={theme.colors.surface}
            stroke={isOffline ? theme.colors.borderSubtle : activeStroke}
            strokeWidth="2"
          />
          <Line
            x1="36"
            y1="42"
            x2="86"
            y2="42"
            stroke={isOffline ? theme.colors.borderSubtle : activeStroke}
            strokeWidth="2.2"
          />

          {/* Relay Contact Switch Gate (Closed when ON, Angled Open when OFF) */}
          <Circle cx="86" cy="42" r="4" fill={activeStroke} />
          <Line
            x1="86"
            y1="42"
            x2="132"
            y2={isEnergized ? '42' : '24'}
            stroke={activeStroke}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <Circle cx="134" cy="42" r="4" fill={activeStroke} />

          {/* Line from Relay to Socket Receptacle */}
          <Line
            x1="134"
            y1="42"
            x2="188"
            y2="42"
            stroke={isEnergized ? accent.color : theme.colors.borderDefault}
            strokeWidth="2.2"
            strokeDasharray={isEnergized ? undefined : '4,4'}
          />

          {/* Socket Receptacle Housing */}
          <Circle
            cx="224"
            cy="42"
            r="32"
            fill={isEnergized ? accent.muted : theme.colors.socketWell}
            stroke={activeStroke}
            strokeWidth="2"
          />
          {/* Socket Blade Slots */}
          <Rect
            x="211"
            y="28"
            width="4.5"
            height="12"
            rx="2"
            fill={isEnergized ? accent.color : theme.colors.textTertiary}
          />
          <Rect
            x="232.5"
            y="28"
            width="4.5"
            height="12"
            rx="2"
            fill={isEnergized ? accent.color : theme.colors.textTertiary}
          />
          <Path
            d="M220.5 50 a3.5 3.5 0 0 1 7 0 v4.5 h-7 z"
            fill={isEnergized ? accent.color : theme.colors.textTertiary}
          />
        </Svg>

        {/* Overlaid Appliance Icon on Socket */}
        <View style={styles.applianceOverlay} pointerEvents="none">
          <ApplianceIcon
            name={icon}
            size={18}
            color={isEnergized ? accent.color : theme.colors.textSecondary}
          />
        </View>

        {/* Relay State Tag */}
        <View
          style={[
            styles.relayBadge,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderSubtle,
            },
          ]}
        >
          <Typography
            variant="mono"
            color={isEnergized ? accent.color : theme.colors.textTertiary}
            style={{ fontSize: 10 }}
          >
            {`RELAY #${channelNumber}: ${
              isPending
                ? t('dashboard:outletDetails.waitAck')
                : isEnergized
                  ? 'CLOSED (ON)'
                  : 'OPEN (OFF)'
            }`}
          </Typography>
        </View>
      </AnimatedPressable>
      <Typography
        variant="caption"
        tone="tertiary"
        align="center"
        style={styles.caption}
      >
        {t('dashboard:outletDetails.socketIllustrationCaption')}
      </Typography>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    marginVertical: 10,
    gap: 6,
  },
  diagramBox: {
    width: '100%',
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  applianceOverlay: {
    position: 'absolute',
    top: 32,
  },
  relayBadge: {
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  caption: {
    fontSize: 11,
  },
});
