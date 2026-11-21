import React from 'react';
import { StyleSheet, View } from 'react-native';
import { EmptyStateIllustration } from '../illustrations/EmptyStateIllustration';
import { Button } from './Button';
import { ElectronovaLogo } from './ElectronovaLogo';
import { Surface } from './Surface';
import { Typography } from './Typography';

export interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <Surface variant="recessed" padding="lg" style={styles.container}>
      <EmptyStateIllustration>{icon}</EmptyStateIllustration>
      <View style={styles.brandMark}>
        <ElectronovaLogo variant="emblem" size="sm" />
      </View>
      <Typography variant="headline" align="center" style={styles.title}>
        {title}
      </Typography>
      <Typography
        variant="body"
        tone="secondary"
        align="center"
        style={styles.description}
      >
        {description}
      </Typography>
      {actionLabel && onAction ? (
        <Button
          label={actionLabel}
          variant="secondary"
          size="sm"
          onPress={onAction}
          style={styles.button}
        />
      ) : null}
    </Surface>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 22,
  },
  brandMark: {
    marginBottom: 10,
  },
  title: {
    marginBottom: 6,
  },
  description: {
    maxWidth: 320,
  },
  button: {
    marginTop: 18,
  },
});
