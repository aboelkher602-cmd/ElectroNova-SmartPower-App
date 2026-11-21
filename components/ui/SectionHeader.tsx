import React from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useTranslation } from '../../i18n';
import { Typography } from './Typography';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  style?: ViewStyle;
}

export function SectionHeader({
  title,
  subtitle,
  right,
  style,
}: SectionHeaderProps) {
  const { isRTL, rowDirection, alignStart } = useTranslation();

  return (
    <View
      style={[
        styles.row,
        {
          flexDirection: rowDirection,
          justifyContent: right ? 'space-between' : 'flex-start',
        },
        style,
      ]}
    >
      <View style={[styles.left, { alignItems: alignStart }]}>
        <Typography
          variant="sectionTitle"
          tone="primary"
          align={isRTL ? 'right' : 'left'}
          style={styles.fullWidth}
        >
          {title}
        </Typography>
        {subtitle ? (
          <Typography
            variant="small"
            tone="secondary"
            align={isRTL ? 'right' : 'left'}
            style={[styles.fullWidth, styles.sub]}
          >
            {subtitle}
          </Typography>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
    marginTop: 4,
    gap: 12,
  },
  left: {
    flex: 1,
  },
  fullWidth: {
    width: '100%',
  },
  sub: {
    marginTop: 2,
  },
  right: {
    flexShrink: 0,
  },
});
