import { Cloud, LogOut, RefreshCw, UserCheck } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { hasConfiguredGoogleOAuth } from '../../services/googleAuthService';
import { useAuthStore } from '../../store/authStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import { formatInitials } from '../../utils/format';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { GoogleLogoIcon } from '../ui/GoogleLogoIcon';
import { SectionHeader } from '../ui/SectionHeader';
import { StatusBanner } from '../ui/StatusBanner';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

function formatSyncTimestamp(iso: string | null, language: string): string {
  if (!iso) return '';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', {
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

function GoogleAccountSyncCardImpl() {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, language, rowDirection, alignStart } = useTranslation();

  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  const isSyncing = useAuthStore((s) => s.isSyncing);
  const syncStatus = useAuthStore((s) => s.syncStatus);
  const lastSyncedAt = useAuthStore((s) => s.lastSyncedAt);
  const syncError = useAuthStore((s) => s.syncError);
  const authError = useAuthStore((s) => s.authError);
  const dirty = useAuthStore((s) => s.dirty);

  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);
  const signOut = useAuthStore((s) => s.signOut);
  const syncNow = useAuthStore((s) => s.syncNow);
  const clearErrors = useAuthStore((s) => s.clearErrors);

  const oauthConfigured = useMemo(() => hasConfiguredGoogleOAuth(), []);

  // Strict UI rule: NEVER show "Synced" unless an actual cloud sync succeeded
  const badgeInfo = useMemo<{
    label: string;
    tone: 'online' | 'warning' | 'error' | 'neutral' | 'accent';
  }>(() => {
    if (isSyncing || syncStatus === 'syncing') {
      return {
        label: t('settings:settings.googleSync.statusSyncing'),
        tone: 'accent',
      };
    }
    if (syncStatus === 'synced' && lastSyncedAt) {
      return {
        label: t('settings:settings.googleSync.statusSynced'),
        tone: 'online',
      };
    }
    if (syncStatus === 'error') {
      return {
        label: t('settings:settings.googleSync.statusError'),
        tone: 'error',
      };
    }
    if (syncStatus === 'offline') {
      return {
        label: t('settings:settings.googleSync.statusOffline'),
        tone: 'warning',
      };
    }
    return {
      label: t('settings:settings.googleSync.statusIdle'),
      tone: 'neutral',
    };
  }, [isSyncing, lastSyncedAt, syncStatus, t]);

  const formattedLastSync = useMemo(
    () => formatSyncTimestamp(lastSyncedAt, language),
    [lastSyncedAt, language]
  );

  const handleGoogleSignIn = () => {
    haptics.triggerSelection();
    void signInWithGoogle().catch(() => {});
  };

  const handleSyncNow = async () => {
    haptics.triggerSelection();
    const showNotice = useDeviceStore.getState().showNotice;
    try {
      const ok = await syncNow();
      const latest = useAuthStore.getState();
      if (ok) {
        haptics.triggerSuccess();
        const timeText = latest.lastSyncedAt
          ? formatSyncTimestamp(latest.lastSyncedAt, language)
          : '';
        showNotice(
          'success',
          t('settings:settings.googleSync.statusSynced'),
          timeText
            ? t('settings:settings.googleSync.lastSyncedLabel', { time: timeText })
            : undefined
        );
      } else if (latest.syncStatus === 'offline') {
        showNotice(
          'warning',
          t('settings:settings.googleSync.statusOffline'),
          latest.syncError || t('settings:settings.googleSync.offlineError')
        );
      } else {
        showNotice(
          'error',
          t('settings:settings.googleSync.statusError'),
          latest.syncError || t('settings:settings.googleSync.syncFailedError')
        );
      }
    } catch (err) {
      showNotice(
        'error',
        t('settings:settings.googleSync.statusError'),
        err instanceof Error
          ? err.message
          : t('settings:settings.googleSync.syncFailedError')
      );
    }
  };

  const handleSignOut = () => {
    haptics.triggerSelection();
    void signOut().catch(() => {});
  };

  return (
    <View style={styles.wrapper}>
      <SectionHeader
        title={t('settings:settings.googleSync.sectionTitle')}
        subtitle={t('settings:settings.googleSync.sectionSub')}
      />

      <Surface variant="elevated" padding="md" radius="lg" style={styles.card}>
        {!isAuthenticated || !user ? (
          <>
            <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.googleBadgeBox,
                  {
                    backgroundColor: '#FFFFFF',
                    borderColor: theme.colors.borderDefault,
                  },
                ]}
              >
                <GoogleLogoIcon size={22} />
              </View>
              <View style={[styles.flex1, { alignItems: alignStart }]}>
                <Typography variant="headline" style={styles.fullWidth}>
                  {t('settings:settings.googleSync.signInTitle')}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.googleSync.signInDescription')}
                </Typography>
              </View>
            </View>

            <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
              <Badge
                label={t('settings:settings.googleSync.guestBadge')}
                tone="neutral"
                showDot
              />
            </View>

            {!oauthConfigured ? (
              <StatusBanner
                tone="warning"
                title={t('settings:settings.googleSync.missingConfigWarningTitle')}
                message={t('settings:settings.googleSync.missingConfigError')}
              />
            ) : null}

            {authError ? (
              <StatusBanner
                tone="error"
                title={t('settings:settings.googleSync.signInTitle')}
                message={authError}
                actionLabel={t('common:actions.ok')}
                onAction={clearErrors}
              />
            ) : null}

            <Button
              label={
                isLoading
                  ? t('settings:settings.googleSync.signingInBtn')
                  : t('settings:settings.googleSync.signInBtn')
              }
              variant="primary"
              size="md"
              fullWidth
              loading={isLoading}
              disabled={isLoading}
              icon={!isLoading ? <GoogleLogoIcon size={18} /> : undefined}
              onPress={handleGoogleSignIn}
            />

            <Typography variant="caption" tone="tertiary" style={styles.fullWidth}>
              {t('settings:settings.googleSync.guestHint')}
            </Typography>
          </>
        ) : (
          <>
            <View style={[styles.headerRow, { flexDirection: rowDirection }]}>
              {user.avatarUrl ? (
                <Image
                  source={{ uri: user.avatarUrl }}
                  style={[
                    styles.avatarImg,
                    { borderColor: theme.colors.accent },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.avatarFallback,
                    {
                      backgroundColor: theme.colors.accentMuted,
                      borderColor: theme.colors.accent,
                    },
                  ]}
                >
                  <Typography variant="headline" color={theme.colors.accent}>
                    {formatInitials(user.name)}
                  </Typography>
                </View>
              )}

              <View style={[styles.flex1, { alignItems: alignStart }]}>
                <Typography
                  variant="headline"
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  adjustsFontSizeToFit={false}
                  style={[styles.fullWidth, styles.accountName]}
                >
                  {user.name}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  numberOfLines={1}
                  ellipsizeMode="tail"
                  adjustsFontSizeToFit={false}
                  style={styles.fullWidth}
                >
                  {user.email}
                </Typography>
              </View>

              <Badge
                label={badgeInfo.label}
                tone={badgeInfo.tone}
                showDot
                style={styles.statusBadge}
              />
            </View>

            <View
              style={[
                styles.metaBox,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surfaceRecessed,
                  borderColor: theme.colors.borderSubtle,
                  borderRadius: theme.radii.md,
                },
              ]}
            >
              <Cloud size={15} color={theme.colors.accent} />
              <Typography variant="small" tone="secondary" style={styles.flex1}>
                {lastSyncedAt
                  ? t('settings:settings.googleSync.lastSyncedLabel', {
                      time: formattedLastSync,
                    })
                  : t('settings:settings.googleSync.neverSynced')}
              </Typography>
              {dirty && !isSyncing ? (
                <Badge
                  label={t('settings:settings.googleSync.pendingChangesBadge', {
                    count: 1,
                  })}
                  tone="warning"
                />
              ) : null}
            </View>

            {syncError || authError ? (
              <StatusBanner
                tone={syncStatus === 'offline' && !authError ? 'warning' : 'error'}
                title={
                  syncStatus === 'offline' && !authError
                    ? t('settings:settings.googleSync.statusOffline')
                    : t('settings:settings.googleSync.statusError')
                }
                message={syncError || authError || ''}
                actionLabel={t('common:actions.ok')}
                onAction={clearErrors}
              />
            ) : null}

            <View style={styles.actionsContainer}>
              <Button
                label={
                  isSyncing
                    ? t('settings:settings.googleSync.syncingBtn')
                    : t('settings:settings.googleSync.syncNowBtn')
                }
                variant="primary"
                size="sm"
                fullWidth
                loading={isSyncing}
                disabled={isSyncing || isLoading}
                adjustsFontSizeToFit={false}
                ellipsizeMode="tail"
                icon={
                  !isSyncing ? (
                    <RefreshCw size={15} color={theme.colors.onAccent} />
                  ) : undefined
                }
                onPress={() => {
                  void handleSyncNow();
                }}
                style={styles.actionButton}
                labelStyle={styles.actionButtonLabel}
              />
              <View
                style={[styles.secondaryActionsRow, { flexDirection: rowDirection }]}
              >
                <Button
                  label={t('settings:settings.googleSync.switchAccountBtn')}
                  variant="secondary"
                  size="sm"
                  disabled={isLoading || isSyncing}
                  adjustsFontSizeToFit={false}
                  ellipsizeMode="tail"
                  icon={<UserCheck size={14} color={theme.colors.textPrimary} />}
                  onPress={handleGoogleSignIn}
                  style={[styles.flex1, styles.actionButton]}
                  labelStyle={styles.actionButtonLabel}
                />
                <Button
                  label={t('settings:settings.googleSync.signOutBtn')}
                  variant="secondary"
                  size="sm"
                  disabled={isLoading}
                  adjustsFontSizeToFit={false}
                  ellipsizeMode="tail"
                  icon={<LogOut size={14} color={theme.colors.statusError} />}
                  onPress={handleSignOut}
                  style={[styles.flex1, styles.actionButton]}
                  labelStyle={styles.actionButtonLabel}
                />
              </View>
            </View>
          </>
        )}
      </Surface>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 4,
  },
  card: {
    marginBottom: 24,
    gap: 14,
  },
  headerRow: {
    alignItems: 'center',
    gap: 12,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fullWidth: {
    width: '100%',
  },
  accountName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  statusBadge: {
    flexShrink: 0,
  },
  googleBadgeBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  badgeRow: {
    alignItems: 'center',
    gap: 8,
  },
  avatarImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaBox: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
  },
  actionsContainer: {
    gap: 10,
  },
  secondaryActionsRow: {
    gap: 8,
    alignItems: 'stretch',
  },
  actionButton: {
    minHeight: 44,
    paddingHorizontal: 12,
  },
  actionButtonLabel: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
});

export const GoogleAccountSyncCard = React.memo(GoogleAccountSyncCardImpl);
