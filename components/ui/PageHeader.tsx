import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { BreathingDot } from './BreathingDot';
import { Typography } from './Typography';

export interface PageHeaderProps {
  kicker?: string;
  title: string;
  subtitle?: string;
  rightBadge?: React.ReactNode;
  accentDotColor?: string;
  style?: ViewStyle;
}

/**
 * Redesigned Electronova Major Page Header
 * - Generous vertical spacing
 * - True Arabic RTL alignment
 * - Full-width 2-line wrapping title (zero competition with badges)
 * - Electric Blue / Energy Gold live indicator dot
 */
export function PageHeader({
  kicker,
  title,
  subtitle,
  rightBadge,
  accentDotColor,
  style,
}: PageHeaderProps) {
  const theme = useTheme();
  const { isRTL, rowDirection, alignStart } = useTranslation();
  const dotColor = accentDotColor ?? theme.colors.accent;

  return (
    <View style={[styles.container, { alignItems: alignStart }, style]}>
      {/* Row 1: Electronova Kicker & Optional Status Badge */}
      {kicker || rightBadge ? (
        <View
          style={[
            styles.kickerRow,
            {
              flexDirection: rowDirection,
              justifyContent: rightBadge ? 'space-between' : 'flex-start',
            },
          ]}
        >
          {kicker ? (
            <View
              style={[
                styles.kickerPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surfaceRecessed,
                  borderColor: theme.colors.borderDefault,
                },
              ]}
            >
              <BreathingDot color={dotColor} active size={6} />
              <Typography
                variant="mono"
                color={dotColor}
                style={styles.kickerText}
              >
                {kicker}
              </Typography>
            </View>
          ) : null}
          {rightBadge ? <View>{rightBadge}</View> : null}
        </View>
      ) : null}

      {/* Row 2: Full-Width Page Title (Wraps cleanly up to 2 lines, strictly right-aligned in RTL) */}
      <View style={[styles.titleBlock, { alignItems: alignStart }]}>
        <Typography
          variant="title"
          numberOfLines={2}
          align={isRTL ? 'right' : 'left'}
          style={styles.title}
        >
          {title}
        </Typography>
      </View>

      {/* Row 3: Subtitle */}
      {subtitle ? (
        <View style={[styles.subtitleBlock, { alignItems: alignStart }]}>
          <Typography
            variant="body"
            tone="secondary"
            align={isRTL ? 'right' : 'left'}
            style={styles.subtitle}
          >
            {subtitle}
          </Typography>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    paddingTop: 8,
    marginBottom: 26,
    gap: 10,
  },
  kickerRow: {
    width: '100%',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  kickerPill: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    gap: 6,
  },
  kickerText: {
    fontSize: 11,
  },
  titleBlock: {
    width: '100%',
  },
  title: {
    width: '100%',
  },
  subtitleBlock: {
    width: '100%',
  },
  subtitle: {
    width: '100%',
  },
});
