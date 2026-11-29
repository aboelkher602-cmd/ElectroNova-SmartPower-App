import {
  Briefcase,
  Building2,
  Gamepad2,
  Home,
  Monitor,
  User,
  Zap,
} from 'lucide-react-native';
import React, { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { useTheme } from '../../hooks/useTheme';
import type { ProfileAvatarId } from '../../types';
import { Typography } from './Typography';

export const PROFILE_AVATAR_IDS: ProfileAvatarId[] = [
  'smart-home',
  'apartment',
  'studio',
  'gaming',
  'office',
  'energy',
  'user',
  'initials',
];

export interface ProfileAvatarProps {
  avatarId: ProfileAvatarId;
  initials?: string;
  size?: number;
  selected?: boolean;
}

/**
 * Obsidian-styled circular profile/home avatar with radial accent glow
 * and crisp vector icon or user initials.
 */
export const ProfileAvatar = memo(function ProfileAvatar({
  avatarId,
  initials = 'S',
  size = 52,
  selected = true,
}: ProfileAvatarProps) {
  const theme = useTheme();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '_');
  const gradId = `pav_glow_${uid}`;

  const iconSize = Math.round(size * 0.44);
  const borderColor = selected
    ? theme.colors.accent
    : theme.colors.borderDefault;
  const iconColor = selected
    ? theme.colors.accent
    : theme.colors.textSecondary;

  const renderIcon = () => {
    switch (avatarId) {
      case 'smart-home':
        return <Home size={iconSize} color={iconColor} strokeWidth={2.1} />;
      case 'apartment':
        return (
          <Building2 size={iconSize} color={iconColor} strokeWidth={2.1} />
        );
      case 'studio':
        return <Monitor size={iconSize} color={iconColor} strokeWidth={2.1} />;
      case 'gaming':
        return (
          <Gamepad2 size={iconSize} color={iconColor} strokeWidth={2.1} />
        );
      case 'office':
        return (
          <Briefcase size={iconSize} color={iconColor} strokeWidth={2.1} />
        );
      case 'energy':
        return <Zap size={iconSize} color={iconColor} strokeWidth={2.1} />;
      case 'user':
        return <User size={iconSize} color={iconColor} strokeWidth={2.1} />;
      case 'initials':
      default:
        return (
          <Typography
            variant="headline"
            color={iconColor}
            align="center"
            numberOfLines={1}
            style={{
              flexShrink: 0,
              fontSize: Math.max(13, Math.round(size * 0.31)),
              lineHeight: Math.round(size * 0.44),
            }}
          >
            {initials}
          </Typography>
        );
    }
  };

  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor,
          borderWidth: selected ? 1.8 : 1,
          backgroundColor: theme.isDark ? '#121620' : '#EEF2F8',
        },
      ]}
    >
      <View style={styles.backdrop} pointerEvents="none">
        <Svg width={size} height={size} viewBox="0 0 52 52">
          <Defs>
            <RadialGradient id={gradId} cx="50%" cy="50%" r="50%">
              <Stop
                offset="0%"
                stopColor={theme.colors.accent}
                stopOpacity={
                  selected
                    ? theme.isDark
                      ? '0.30'
                      : '0.20'
                    : theme.isDark
                      ? '0.08'
                      : '0.05'
                }
              />
              <Stop offset="78%" stopColor={theme.colors.accent} stopOpacity="0" />
              <Stop offset="100%" stopColor={theme.colors.accent} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx="26" cy="26" r="26" fill={`url(#${gradId})`} />
        </Svg>
      </View>
      {renderIcon()}
    </View>
  );
});

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    flexShrink: 0,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
