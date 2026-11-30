import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  Palette,
  ShieldCheck,
  Sparkles,
  Wifi,
  Zap,
} from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Badge } from '../components/ui/Badge';
import { ElectronovaLogo } from '../components/ui/ElectronovaLogo';
import { PageHeader } from '../components/ui/PageHeader';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { Surface } from '../components/ui/Surface';
import { Typography } from '../components/ui/Typography';
import { APP_VERSION } from '../constants/defaults';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';

export default function ReleaseNotesScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t, isRTL, rowDirection } = useTranslation();

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;

  const features = [
    {
      icon: <Zap size={20} color={theme.colors.energyGold} />,
      title: t('settings:releaseNotes.item1Title'),
      desc: t('settings:releaseNotes.item1Desc'),
    },
    {
      icon: <Cpu size={20} color={theme.colors.electricBlue} />,
      title: t('settings:releaseNotes.item2Title'),
      desc: t('settings:releaseNotes.item2Desc'),
    },
    {
      icon: <Wifi size={20} color={theme.colors.statusOnline} />,
      title: t('settings:releaseNotes.item3Title'),
      desc: t('settings:releaseNotes.item3Desc'),
    },
    {
      icon: <ShieldCheck size={20} color={theme.colors.energyGold} />,
      title: t('settings:releaseNotes.item4Title'),
      desc: t('settings:releaseNotes.item4Desc'),
    },
    {
      icon: <Sparkles size={20} color={theme.colors.electricBlue} />,
      title: t('settings:releaseNotes.item5Title'),
      desc: t('settings:releaseNotes.item5Desc'),
    },
    {
      icon: <Palette size={20} color={theme.colors.energyGold} />,
      title: t('settings:releaseNotes.item6Title'),
      desc: t('settings:releaseNotes.item6Desc'),
    },
  ];

  return (
    <ScreenContainer>
      <View style={[styles.topBar, { flexDirection: rowDirection }]}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/(tabs)');
            }
          }}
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
        <Badge label={`v${APP_VERSION} · Electronova`} tone="accent" showDot />
      </View>

      <PageHeader
        kicker={t('settings:releaseNotes.kicker')}
        title={t('settings:releaseNotes.title')}
        subtitle={`${t('settings:releaseNotes.versionHeader', { version: APP_VERSION })} · ${t('settings:releaseNotes.versionDate')}`}
      />

      <Surface
        variant="recessed"
        padding="md"
        radius="xl"
        style={styles.brandBanner}
      >
        <ElectronovaLogo variant="hero" size="sm" />
      </Surface>

      <View style={styles.list}>
        {features.map((f, idx) => (
          <Surface
            key={idx}
            variant="default"
            padding="md"
            radius="lg"
            style={styles.card}
          >
            <View style={[styles.row, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.iconBox,
                  {
                    backgroundColor: theme.colors.surfaceRecessed,
                    borderColor: theme.colors.borderSubtle,
                  },
                ]}
              >
                {f.icon}
              </View>
              <View style={styles.textCol}>
                <Typography variant="headline" numberOfLines={2}>
                  {f.title}
                </Typography>
                <Typography variant="body" tone="secondary">
                  {f.desc}
                </Typography>
              </View>
            </View>
          </Surface>
        ))}
      </View>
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
  brandBanner: {
    alignItems: 'center',
    marginBottom: 20,
  },
  list: {
    gap: 16,
  },
  card: {
    gap: 8,
  },
  row: {
    alignItems: 'flex-start',
    gap: 14,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 4,
  },
});
