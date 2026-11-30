import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Globe,
  Power,
  ShieldCheck,
  Sliders,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  InteractiveStripIllustration,
  type StripSocketItem,
} from '../components/illustrations/InteractiveStripIllustration';
import { AccentColorPicker } from '../components/ui/AccentColorPicker';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ElectronovaLogo } from '../components/ui/ElectronovaLogo';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import { Typography } from '../components/ui/Typography';
import { useHaptics } from '../hooks/useHaptics';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { AppLanguage, ThemeMode } from '../types';

const INITIAL_DEMO_SOCKETS: StripSocketItem[] = [
  {
    id: 'demo-1',
    channelNumber: 1,
    name: 'Studio Display',
    icon: 'monitor',
    accentColor: 'cobalt',
    isOn: true,
  },
  {
    id: 'demo-2',
    channelNumber: 2,
    name: 'Task Lamp',
    icon: 'lamp',
    accentColor: 'amber',
    isOn: true,
  },
  {
    id: 'demo-3',
    channelNumber: 3,
    name: 'Audio Rig',
    icon: 'speaker',
    accentColor: 'emerald',
    isOn: false,
  },
  {
    id: 'demo-4',
    channelNumber: 4,
    name: 'Network Hub',
    icon: 'router',
    accentColor: 'cyan',
    isOn: true,
  },
];

export default function OnboardingScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const router = useRouter();
  const { t, language, isRTL, rowDirection, setLanguage } = useTranslation();

  const themeMode = usePreferencesStore((s) => s.themeMode);
  const accentColor = usePreferencesStore((s) => s.accentColor);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const setAccentColor = usePreferencesStore((s) => s.setAccentColor);
  const completeOnboarding = usePreferencesStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [demoSockets, setDemoSockets] =
    useState<StripSocketItem[]>(INITIAL_DEMO_SOCKETS);

  const handleToggleDemoSocket = (item: StripSocketItem) => {
    haptics.triggerToggle(!item.isOn);
    setDemoSockets((prev) =>
      prev.map((s) => (s.id === item.id ? { ...s, isOn: !s.isOn } : s))
    );
  };

  const handleFinish = () => {
    haptics.triggerSuccess();
    completeOnboarding();
    router.replace('/(tabs)');
  };

  const handleNext = () => {
    haptics.triggerSelection();
    if (step < 2) {
      setStep(step + 1);
    } else {
      handleFinish();
    }
  };

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: 'dark', label: t('settings:customize.themeDark') },
    { value: 'light', label: t('settings:customize.themeLight') },
    { value: 'system', label: t('settings:customize.themeSystem') },
  ];

  const languageOptions: { value: AppLanguage; label: string }[] = [
    { value: 'ar', label: t('settings:settings.arabicOption') },
    { value: 'en', label: t('settings:settings.englishOption') },
  ];

  const NextArrowIcon = isRTL ? ArrowLeft : ArrowRight;

  return (
    <ScreenContainer
      edges={['top', 'bottom', 'left', 'right']}
      paddingBottom={20}
    >
      <View style={styles.root}>
        {/* Top bar with Electronova Brand Badge */}
        <View style={[styles.topBar, { flexDirection: rowDirection }]}>
          <ElectronovaLogo variant="badge" showTagline={false} />

          <View style={[styles.topActions, { flexDirection: rowDirection }]}>
            <Pressable
              onPress={() => {
                haptics.triggerSelection();
                setLanguage(language === 'ar' ? 'en' : 'ar');
              }}
              hitSlop={8}
              style={[
                styles.langPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.borderDefault,
                },
              ]}
            >
              <Globe size={13} color={theme.colors.electricBlue} />
              <Typography variant="mono" tone="primary" style={{ fontSize: 11 }}>
                {language === 'ar' ? 'EN' : 'AR'}
              </Typography>
            </Pressable>

            <Pressable onPress={handleFinish} hitSlop={10}>
              <Typography variant="caption" tone="secondary">
                {t('common:actions.skip')}
              </Typography>
            </Pressable>
          </View>
        </View>

        {/* Step progress bar */}
        <View style={[styles.progressRow, { flexDirection: rowDirection }]}>
          {[0, 1, 2].map((idx) => (
            <Pressable
              key={idx}
              onPress={() => setStep(idx)}
              style={[
                styles.progressBar,
                {
                  backgroundColor:
                    idx <= step
                      ? theme.colors.electricBlue
                      : theme.colors.borderDefault,
                },
              ]}
            />
          ))}
        </View>

        {/* Main step content */}
        <View style={styles.body}>
          {step === 0 ? (
            <View style={styles.stepWrap}>
              {/* Electronova Hero Identity + Interactive Power Strip Command Center */}
              <View style={styles.heroLogoCenter}>
                <ElectronovaLogo variant="hero" size="sm" />
              </View>

              <Surface
                variant="recessed"
                padding="md"
                radius="xl"
                style={styles.chassisHero}
              >
                <View
                  style={[styles.chassisHeader, { flexDirection: rowDirection }]}
                >
                  <Badge
                    label={t('common:onboarding.fourChannelBadge')}
                    tone="accent"
                    showDot
                  />
                  <Typography variant="mono" tone="tertiary">
                    {t('common:onboarding.revision')}
                  </Typography>
                </View>

                <InteractiveStripIllustration
                  sockets={demoSockets}
                  connectivity="online"
                  interactiveHint={t('common:onboarding.step1InteractiveHint')}
                  onPressSocket={handleToggleDemoSocket}
                />
              </Surface>

              <Typography variant="overline" tone="accent" style={styles.kicker}>
                {t('common:onboarding.step1Kicker')}
              </Typography>
              <Typography
                variant="title"
                numberOfLines={2}
                style={styles.heroTitle}
              >
                {t('common:onboarding.step1Title')}
              </Typography>
              <Typography
                variant="body"
                tone="secondary"
                style={styles.heroCopy}
              >
                {t('common:onboarding.step1Copy')}
              </Typography>
            </View>
          ) : null}

          {step === 1 ? (
            <View style={styles.stepWrap}>
              <Typography variant="overline" tone="accent" style={styles.kicker}>
                {t('common:onboarding.step2Kicker')}
              </Typography>
              <Typography
                variant="title"
                numberOfLines={2}
                style={styles.heroTitle}
              >
                {t('common:onboarding.step2Title')}
              </Typography>
              <Typography
                variant="body"
                tone="secondary"
                style={styles.heroCopy}
              >
                {t('common:onboarding.step2Copy')}
              </Typography>

              <View style={styles.pillarList}>
                <FeaturePillar
                  icon={<Power size={18} color={theme.colors.electricBlue} />}
                  title={t('common:onboarding.pillar1Title')}
                  description={t('common:onboarding.pillar1Desc')}
                />
                <FeaturePillar
                  icon={<ShieldCheck size={18} color={theme.colors.energyGold} />}
                  title={t('common:onboarding.pillar2Title')}
                  description={t('common:onboarding.pillar2Desc')}
                />
                <FeaturePillar
                  icon={<Sliders size={18} color={theme.colors.electricBlue} />}
                  title={t('common:onboarding.pillar3Title')}
                  description={t('common:onboarding.pillar3Desc')}
                />
              </View>
            </View>
          ) : null}

          {step === 2 ? (
            <View style={styles.stepWrap}>
              <Typography variant="overline" tone="accent" style={styles.kicker}>
                {t('common:onboarding.step3Kicker')}
              </Typography>
              <Typography
                variant="title"
                numberOfLines={2}
                style={styles.heroTitle}
              >
                {t('common:onboarding.step3Title')}
              </Typography>
              <Typography
                variant="body"
                tone="secondary"
                style={styles.heroCopy}
              >
                {t('common:onboarding.step3Copy')}
              </Typography>

              <View style={styles.prefBlock}>
                <Typography
                  variant="overline"
                  tone="secondary"
                  style={styles.prefLabel}
                >
                  {t('common:onboarding.languageLabel')}
                </Typography>
                <SegmentedControl
                  options={languageOptions}
                  value={language}
                  onChange={setLanguage}
                />
              </View>

              <View style={styles.prefBlock}>
                <Typography
                  variant="overline"
                  tone="secondary"
                  style={styles.prefLabel}
                >
                  {t('common:onboarding.surfaceTheme')}
                </Typography>
                <SegmentedControl
                  options={themeOptions}
                  value={themeMode}
                  onChange={setThemeMode}
                />
              </View>

              <View style={styles.prefBlock}>
                <Typography
                  variant="overline"
                  tone="secondary"
                  style={styles.prefLabel}
                >
                  {t('common:onboarding.primaryAccent')}
                </Typography>
                <AccentColorPicker
                  value={accentColor}
                  onChange={setAccentColor}
                />
              </View>

              <Surface
                variant="recessed"
                padding="md"
                radius="md"
                style={styles.devNote}
              >
                <Typography variant="small" tone="secondary">
                  {t('common:onboarding.devNote')}
                </Typography>
              </Surface>
            </View>
          ) : null}
        </View>

        {/* Bottom navigation CTA */}
        <View style={[styles.footer, { flexDirection: rowDirection }]}>
          {step > 0 ? (
            <Button
              label={t('common:actions.back')}
              variant="secondary"
              onPress={() => {
                haptics.triggerSelection();
                setStep(step - 1);
              }}
              style={styles.backBtn}
            />
          ) : null}

          <Button
            label={
              step === 2
                ? t('common:actions.enterApp')
                : t('common:actions.continue')
            }
            variant="primary"
            size="lg"
            onPress={handleNext}
            icon={
              step === 2 ? (
                <Check
                  size={18}
                  color={theme.colors.onAccent}
                  strokeWidth={2.4}
                />
              ) : (
                <NextArrowIcon
                  size={18}
                  color={theme.colors.onAccent}
                  strokeWidth={2.2}
                />
              )
            }
            style={styles.nextBtn}
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

function FeaturePillar({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  const theme = useTheme();
  const { rowDirection } = useTranslation();

  return (
    <Surface
      variant="default"
      padding="md"
      radius="lg"
      style={[styles.pillar, { flexDirection: rowDirection }]}
    >
      <View
        style={[
          styles.pillarIcon,
          {
            backgroundColor: theme.colors.accentMuted,
            borderColor: theme.colors.borderSubtle,
          },
        ]}
      >
        {icon}
      </View>
      <View style={styles.pillarText}>
        <Typography variant="subheadline" style={styles.pillarTitle}>
          {title}
        </Typography>
        <Typography
          variant="small"
          tone="secondary"
          style={styles.pillarDesc}
        >
          {description}
        </Typography>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'space-between',
    minHeight: 620,
  },
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  topActions: {
    alignItems: 'center',
    gap: 12,
  },
  langPill: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  progressRow: {
    gap: 8,
    marginBottom: 20,
  },
  progressBar: {
    flex: 1,
    height: 3.5,
    borderRadius: 2,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  stepWrap: {
    paddingVertical: 4,
  },
  heroLogoCenter: {
    alignItems: 'center',
    marginBottom: 16,
  },
  chassisHero: {
    marginBottom: 20,
  },
  chassisHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  kicker: {
    marginBottom: 8,
  },
  heroTitle: {
    width: '100%',
    marginBottom: 10,
  },
  heroCopy: {
    lineHeight: 23,
    marginBottom: 18,
  },
  pillarList: {
    gap: 12,
  },
  pillar: {
    alignItems: 'flex-start',
    gap: 12,
  },
  pillarIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarText: {
    flex: 1,
  },
  pillarTitle: {
    marginBottom: 3,
  },
  pillarDesc: {
    lineHeight: 19,
  },
  prefBlock: {
    marginBottom: 16,
  },
  prefLabel: {
    marginBottom: 8,
  },
  devNote: {
    marginTop: 4,
  },
  footer: {
    gap: 10,
    marginTop: 22,
  },
  backBtn: {
    minWidth: 96,
  },
  nextBtn: {
    flex: 1,
  },
});
