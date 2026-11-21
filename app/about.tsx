import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Code2,
  Cpu,
  ExternalLink,
  Globe,
  Lock,
  ShieldCheck,
} from 'lucide-react-native';
import React from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ElectronovaLogo } from '../components/ui/ElectronovaLogo';
import { PageHeader } from '../components/ui/PageHeader';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { SectionHeader } from '../components/ui/SectionHeader';
import { Surface } from '../components/ui/Surface';
import { Typography } from '../components/ui/Typography';
import { APP_VERSION } from '../constants/defaults';
import { useHaptics } from '../hooks/useHaptics';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import { useDeviceStore } from '../store/useDeviceStore';

const ENGINEER_PORTFOLIO_URL = 'https://mohamedayman-dev.vercel.app/';

export default function AboutScreen() {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const deviceInfo = useDeviceStore((s) => s.deviceInfo);
  const showNotice = useDeviceStore((s) => s.showNotice);

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  const specValueAlign = isRTL ? 'left' : 'right';

  const handleOpenPortfolio = async () => {
    haptics.triggerSelection();
    try {
      const supported = await Linking.canOpenURL(ENGINEER_PORTFOLIO_URL);
      if (!supported) {
        showNotice(
          'error',
          t('settings:about.developerPortfolioErrorTitle'),
          t('settings:about.developerPortfolioErrorMsg')
        );
        return;
      }
      await Linking.openURL(ENGINEER_PORTFOLIO_URL);
    } catch {
      showNotice(
        'error',
        t('settings:about.developerPortfolioErrorTitle'),
        t('settings:about.developerPortfolioErrorMsg')
      );
    }
  };

  return (
    <ScreenContainer>
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t('common:actions.back')}
          style={[
            styles.backBtn,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.borderDefault,
            },
          ]}
        >
          <BackIcon size={18} color={theme.colors.textPrimary} />
        </Pressable>
        <Badge
          label={t('settings:about.versionBadge', { version: APP_VERSION })}
          tone="accent"
          showDot
        />
      </View>

      <PageHeader
        kicker={t('settings:about.kicker')}
        title={t('settings:about.title')}
        subtitle={t('settings:about.heroTitle')}
      />

      {/* Official Electronova Brand Identity Hero Card */}
      <Surface
        variant="default"
        padding="lg"
        radius="xl"
        shadow
        style={[
          styles.heroCard,
          { borderColor: theme.colors.borderStrong },
        ]}
      >
        <ElectronovaLogo variant="hero" size="lg" />
        <Typography
          variant="body"
          tone="secondary"
          align="center"
          style={styles.heroCopy}
        >
          {t('settings:about.heroCopy')}
        </Typography>
      </Surface>

      {/* About ElectroNova Company Highlight Card */}
      <SectionHeader title={t('settings:about.companySectionTitle')} />
      <Surface
        variant="elevated"
        padding="lg"
        radius="xl"
        style={[
          styles.companyCard,
          {
            borderColor: theme.colors.accent,
            backgroundColor: theme.colors.surfaceElevated,
          },
        ]}
      >
        <View style={[styles.companyHeaderRow, { flexDirection: rowDirection }]}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: theme.colors.accentMuted },
            ]}
          >
            <Cpu size={20} color={theme.colors.accent} />
          </View>
          <Badge
            label={t('settings:about.companyBadge')}
            tone="accent"
            showDot
          />
        </View>
        <Typography
          variant="headline"
          color={theme.colors.textPrimary}
          style={styles.fullWidth}
        >
          {t('settings:about.companyTitle')}
        </Typography>
        <Typography
          variant="body"
          tone="secondary"
          style={styles.fullWidth}
        >
          {t('settings:about.companyDescription')}
        </Typography>
      </Surface>

      {/* Core Engineering Pillars */}
      <View style={styles.pillars}>
        <Surface variant="default" padding="md" radius="lg">
          <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.colors.statusOnlineMuted },
              ]}
            >
              <ShieldCheck size={20} color={theme.colors.statusOnline} />
            </View>
            <View style={styles.pillarText}>
              <Typography variant="headline" numberOfLines={2}>
                {t('settings:about.safetyTitle')}
              </Typography>
              <Typography variant="body" tone="secondary">
                {t('settings:about.safetyDesc')}
              </Typography>
            </View>
          </View>
        </Surface>

        <Surface variant="default" padding="md" radius="lg">
          <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.colors.accentMuted },
              ]}
            >
              <Lock size={20} color={theme.colors.electricBlue} />
            </View>
            <View style={styles.pillarText}>
              <Typography variant="headline" numberOfLines={2}>
                {t('settings:about.privacyTitle')}
              </Typography>
              <Typography variant="body" tone="secondary">
                {t('settings:about.privacyDesc')}
              </Typography>
            </View>
          </View>
        </Surface>

        <Surface variant="default" padding="md" radius="lg">
          <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.colors.energyGoldMuted },
              ]}
            >
              <Globe size={20} color={theme.colors.energyGold} />
            </View>
            <View style={styles.pillarText}>
              <Typography variant="headline" numberOfLines={2}>
                {t('settings:about.craftTitle')}
              </Typography>
              <Typography variant="body" tone="secondary">
                {t('settings:about.craftDesc')}
              </Typography>
            </View>
          </View>
        </Surface>
      </View>

      <SectionHeader title={t('settings:about.specsCardTitle')} />

      <Surface variant="recessed" padding="md" radius="lg" style={styles.specs}>
        <View style={[styles.specRow, { flexDirection: rowDirection }]}>
          <Typography
            variant="small"
            tone="secondary"
            style={styles.specLabel}
          >
            {t('common:app.brand')}
          </Typography>
          <Typography
            variant="small"
            tone="primary"
            align={specValueAlign}
            style={styles.specValue}
          >
            {t('settings:about.manufacturer')}
          </Typography>
        </View>
        <View style={[styles.specRow, { flexDirection: rowDirection }]}>
          <Typography
            variant="small"
            tone="secondary"
            style={styles.specLabel}
          >
            {t('settings:settings.modelRevision')}
          </Typography>
          <Typography
            variant="bodyMedium"
            align={specValueAlign}
            style={styles.specValue}
          >
            {deviceInfo.model}
          </Typography>
        </View>
        <View style={[styles.specRow, { flexDirection: rowDirection }]}>
          <Typography
            variant="small"
            tone="secondary"
            style={styles.specLabel}
          >
            {t('settings:settings.firmwareBuild')}
          </Typography>
          <Typography
            variant="mono"
            align={specValueAlign}
            style={styles.specValue}
          >
            {deviceInfo.firmwareVersion}
          </Typography>
        </View>
        <View style={[styles.specRow, { flexDirection: rowDirection }]}>
          <Typography
            variant="small"
            tone="secondary"
            style={styles.specLabel}
          >
            {t('common:onboarding.fourChannelBadge')}
          </Typography>
          <Typography
            variant="small"
            align={specValueAlign}
            style={styles.specValue}
          >
            {t('settings:about.supportedChannels')}
          </Typography>
        </View>
      </Surface>

      {/* Lead Engineer Credit & Interactive Portfolio CTA */}
      <SectionHeader title={t('settings:about.developerSectionTitle')} />
      <Surface
        variant="default"
        padding="md"
        radius="lg"
        style={[
          styles.developerCard,
          { borderColor: theme.colors.borderStrong },
        ]}
      >
        <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
          <View
            style={[
              styles.iconBadge,
              { backgroundColor: theme.colors.accentMuted },
            ]}
          >
            <Code2 size={20} color={theme.colors.accent} />
          </View>
          <View style={[styles.pillarText, { alignItems: alignStart }]}>
            <Typography variant="headline" style={styles.fullWidth}>
              {t('settings:about.developerCreditTitle')}
            </Typography>
            <Typography
              variant="small"
              tone="secondary"
              style={styles.fullWidth}
            >
              {t('settings:about.developerCreditSubtitle')}
            </Typography>
          </View>
        </View>
        <Button
          label={t('settings:about.developerPortfolioBtn')}
          variant="primary"
          size="md"
          fullWidth
          icon={<ExternalLink size={16} color={theme.colors.onAccent} />}
          onPress={() => {
            void handleOpenPortfolio();
          }}
        />
      </Surface>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  heroCard: {
    marginBottom: 24,
    alignItems: 'center',
    gap: 14,
  },
  heroCopy: {
    maxWidth: 440,
  },
  companyCard: {
    marginBottom: 24,
    gap: 12,
    borderWidth: 1,
  },
  companyHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  pillars: {
    gap: 16,
    marginBottom: 24,
  },
  pillarRow: {
    alignItems: 'flex-start',
    gap: 14,
  },
  iconBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarText: {
    flex: 1,
    gap: 4,
  },
  specs: {
    gap: 12,
    marginBottom: 24,
  },
  specRow: {
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  specLabel: {
    flexShrink: 0,
  },
  specValue: {
    flex: 1,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  developerCard: {
    marginBottom: 24,
    gap: 16,
  },
});
