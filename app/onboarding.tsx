import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Globe,
  Mic,
  Power,
  ShieldCheck,
  Sparkles,
  Thermometer,
  Wifi,
  Zap,
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { ApplianceIcon } from '../components/device/ApplianceIcon';
import { AccentColorPicker } from '../components/ui/AccentColorPicker';
import { Badge } from '../components/ui/Badge';
import { BreathingDot } from '../components/ui/BreathingDot';
import { Button } from '../components/ui/Button';
import { ElectronovaLogo } from '../components/ui/ElectronovaLogo';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import { Typography } from '../components/ui/Typography';
import { useHaptics } from '../hooks/useHaptics';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import { MAX_TOTAL_STRIP_AMPS } from '../services/dailyEnergyService';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { ApplianceIconId, AppLanguage, ThemeMode } from '../types';

const TOTAL_STEPS = 3;

const DARK_CARD_BG = '#11161F';
const DARK_CARD_ELEVATED = '#151B27';
const DARK_CARD_BORDER = 'rgba(255, 255, 255, 0.09)';
const DARK_BODY_TEXT = '#CBD5E1';

const ACCENT_CYAN = '#06B6D4';
const ACCENT_AMBER = '#F59E0B';
const ACCENT_EMERALD = '#10B981';
const ACCENT_VIOLET = '#8B5CF6';
const PORT_LIMIT_AMPS = 9.0;

interface PlaygroundOutlet {
  id: string;
  channelNumber: 1 | 2 | 3 | 4;
  labelKey:
    | 'common:onboarding.playgroundOutlet1'
    | 'common:onboarding.playgroundOutlet2'
    | 'common:onboarding.playgroundOutlet3'
    | 'common:onboarding.playgroundOutlet4';
  icon: ApplianceIconId;
  color: string;
  ampsWhenOn: number;
  isOn: boolean;
}

type CoachInteractionState =
  | { kind: 'default' }
  | { kind: 'outlet'; outletId: string; isOn: boolean }
  | { kind: 'master'; targetOn: boolean };

const INITIAL_PLAYGROUND_OUTLETS: PlaygroundOutlet[] = [
  {
    id: 'play-1',
    channelNumber: 1,
    labelKey: 'common:onboarding.playgroundOutlet1',
    icon: 'coffee',
    color: ACCENT_AMBER,
    ampsWhenOn: 4.2,
    isOn: true,
  },
  {
    id: 'play-2',
    channelNumber: 2,
    labelKey: 'common:onboarding.playgroundOutlet2',
    icon: 'tv',
    color: ACCENT_CYAN,
    ampsWhenOn: 0.9,
    isOn: true,
  },
  {
    id: 'play-3',
    channelNumber: 3,
    labelKey: 'common:onboarding.playgroundOutlet3',
    icon: 'cpu',
    color: ACCENT_EMERALD,
    ampsWhenOn: 1.5,
    isOn: false,
  },
  {
    id: 'play-4',
    channelNumber: 4,
    labelKey: 'common:onboarding.playgroundOutlet4',
    icon: 'printer',
    color: '#3B82F6',
    ampsWhenOn: 1.1,
    isOn: true,
  },
];

export default function OnboardingScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const reduceMotion = useReducedMotion();
  const router = useRouter();
  const { t, language, isRTL, rowDirection, alignStart, setLanguage } =
    useTranslation();

  const themeMode = usePreferencesStore((s) => s.themeMode);
  const accentColor = usePreferencesStore((s) => s.accentColor);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const setAccentColor = usePreferencesStore((s) => s.setAccentColor);
  const completeOnboarding = usePreferencesStore((s) => s.completeOnboarding);

  const [step, setStep] = useState(0);
  const [outlets, setOutlets] = useState<PlaygroundOutlet[]>(
    INITIAL_PLAYGROUND_OUTLETS
  );
  const [coachEvent, setCoachEvent] = useState<CoachInteractionState>({
    kind: 'default',
  });

  const cardSurfaceBg = theme.isDark ? DARK_CARD_BG : theme.colors.surface;
  const elevatedCardBg = theme.isDark
    ? DARK_CARD_ELEVATED
    : theme.colors.surfaceElevated;
  const cardBorderColor = theme.isDark
    ? DARK_CARD_BORDER
    : theme.colors.borderDefault;
  const bodyCopyColor = theme.isDark
    ? DARK_BODY_TEXT
    : theme.colors.textSecondary;

  const playgroundStats = useMemo(() => {
    const activeCount = outlets.filter((o) => o.isOn).length;
    const totalAmps = Number(
      outlets
        .reduce((sum, o) => sum + (o.isOn ? o.ampsWhenOn : 0), 0)
        .toFixed(1)
    );
    const totalWatts = Math.round(totalAmps * 220);
    const headroomAmps = Math.max(
      0,
      Number((MAX_TOTAL_STRIP_AMPS - totalAmps).toFixed(1))
    );
    const tempC = (34.4 + activeCount * 0.7).toFixed(1);
    const loadPercent = Math.min(
      100,
      Math.max(
        activeCount > 0 ? 10 : 0,
        Math.round((totalAmps / MAX_TOTAL_STRIP_AMPS) * 100)
      )
    );
    return {
      activeCount,
      anyOn: activeCount > 0,
      totalAmps,
      totalWatts,
      headroomAmps,
      tempC,
      loadPercent,
    };
  }, [outlets]);

  const handleToggleOutlet = (id: string) => {
    const targetItem = outlets.find((item) => item.id === id);
    const nextOn = targetItem ? !targetItem.isOn : true;
    haptics.triggerToggle(nextOn);
    setOutlets((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isOn: nextOn } : item))
    );
    setCoachEvent({ kind: 'outlet', outletId: id, isOn: nextOn });
  };

  const handleToggleMaster = () => {
    const target = !playgroundStats.anyOn;
    haptics.triggerSuccess();
    setOutlets((prev) => prev.map((item) => ({ ...item, isOn: target })));
    setCoachEvent({ kind: 'master', targetOn: target });
  };

  const coachContent = useMemo(() => {
    if (coachEvent.kind === 'outlet') {
      const target = outlets.find((o) => o.id === coachEvent.outletId);
      if (target) {
        const name = t(target.labelKey);
        const channel = `0${target.channelNumber}`;
        if (coachEvent.isOn) {
          const watts = Math.round(target.ampsWhenOn * 220);
          return {
            accent: target.color,
            badge: t('common:onboarding.coachOutletOnBadge'),
            title: t('common:onboarding.coachOutletOnTitle', {
              name,
              watts,
            }),
            body: t('common:onboarding.coachOutletOnBody', {
              channel,
              amps: target.ampsWhenOn.toFixed(1),
              headroom: playgroundStats.headroomAmps.toFixed(1),
            }),
          };
        }
        return {
          accent: ACCENT_EMERALD,
          badge: t('common:onboarding.coachOutletOffBadge'),
          title: t('common:onboarding.coachOutletOffTitle', { name }),
          body: t('common:onboarding.coachOutletOffBody', { channel }),
        };
      }
    }

    if (coachEvent.kind === 'master') {
      if (coachEvent.targetOn) {
        return {
          accent: ACCENT_AMBER,
          badge: t('common:onboarding.coachMasterOnBadge'),
          title: t('common:onboarding.coachMasterOnTitle', {
            amps: playgroundStats.totalAmps.toFixed(1),
          }),
          body: t('common:onboarding.coachMasterOnBody', {
            watts: playgroundStats.totalWatts,
          }),
        };
      }
      return {
        accent: ACCENT_CYAN,
        badge: t('common:onboarding.coachMasterOffBadge'),
        title: t('common:onboarding.coachMasterOffTitle'),
        body: t('common:onboarding.coachMasterOffBody'),
      };
    }

    return {
      accent: ACCENT_CYAN,
      badge: t('common:onboarding.coachDefaultBadge'),
      title: t('common:onboarding.coachDefaultTitle'),
      body: t('common:onboarding.coachDefaultBody'),
    };
  }, [coachEvent, outlets, playgroundStats, t]);

  const handleFinish = () => {
    haptics.triggerSuccess();
    completeOnboarding();
    router.replace('/(tabs)');
  };

  const handleNext = () => {
    haptics.triggerSelection();
    if (step < TOTAL_STEPS - 1) {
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
  const insets = useSafeAreaInsets();
  const androidTopFallback =
    Platform.OS === 'android' && insets.top === 0
      ? Math.max(StatusBar.currentHeight ?? 28, 28)
      : 0;
  const topClearancePadding = androidTopFallback + 8;
  const bottomSafePadding = Math.max(insets.bottom, 16);

  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={[
        styles.safeArea,
        {
          backgroundColor: theme.colors.canvas,
          paddingTop: topClearancePadding,
        },
      ]}
    >
      <View
        style={[
          styles.inner,
          {
            maxWidth: theme.layout.maxContentWidth,
            paddingHorizontal: theme.layout.screenPaddingHorizontal,
          },
        ]}
      >
        {/* Top Bar */}
        <View style={[styles.topBar, { flexDirection: rowDirection }]}>
          <ElectronovaLogo variant="badge" size="sm" showTagline={false} />

          <View style={[styles.topActions, { flexDirection: rowDirection }]}>
            <Pressable
              onPress={() => {
                haptics.triggerSelection();
                setLanguage(language === 'ar' ? 'en' : 'ar');
              }}
              hitSlop={10}
              accessibilityRole="button"
              style={[
                styles.langPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: cardSurfaceBg,
                  borderColor: cardBorderColor,
                },
              ]}
            >
              <Globe size={14} color={theme.colors.accent} />
              <Typography
                variant="mono"
                tone="primary"
                allowFontScaling={false}
                style={styles.langPillText}
              >
                {language === 'ar' ? 'EN' : 'AR'}
              </Typography>
            </Pressable>

            <Pressable
              onPress={handleFinish}
              hitSlop={10}
              accessibilityRole="button"
            >
              <Typography
                variant="small"
                tone="secondary"
                style={styles.skipText}
              >
                {t('common:actions.skip')}
              </Typography>
            </Pressable>
          </View>
        </View>

        {/* Segmented Progress Bar + Step Counter */}
        <View style={[styles.progressWrap, { flexDirection: rowDirection }]}>
          <View style={[styles.progressRow, { flexDirection: rowDirection }]}>
            {[0, 1, 2].map((idx) => (
              <Pressable
                key={idx}
                onPress={() => {
                  haptics.triggerSelection();
                  setStep(idx);
                }}
                hitSlop={{ top: 8, bottom: 8 }}
                accessibilityRole="button"
                style={[
                  styles.progressBar,
                  {
                    backgroundColor:
                      idx <= step
                        ? theme.colors.accent
                        : theme.isDark
                          ? 'rgba(255, 255, 255, 0.14)'
                          : theme.colors.borderDefault,
                  },
                ]}
              />
            ))}
          </View>
          <Typography
            variant="mono"
            tone="secondary"
            allowFontScaling={false}
            style={styles.stepCounter}
          >
            {t('common:onboarding.stepCount', {
              current: step + 1,
              total: TOTAL_STEPS,
            })}
          </Typography>
        </View>

        {/* Main Content (top-aligned to eliminate empty black top void; scroll only as tiny-viewport fallback) */}
        <ScrollView
          style={styles.bodyScroll}
          contentContainerStyle={styles.bodyContent}
          bounces={false}
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* SCREEN 1/3: HERO HARDWARE SHOWCASE + BALANCED FULL-VIEWPORT BENTO HIGHLIGHTS */}
          {step === 0 ? (
            <View style={styles.stepWrapBalanced}>
              {/* Clean Symmetrical Vector Hardware Showcase (zero misaligned circle overlays) */}
              <SmartPowerHeroStage
                isDark={theme.isDark}
                borderColor={cardBorderColor}
                rowDirection={rowDirection}
                liveLabel={t('common:onboarding.heroStatusLive')}
              />

              {/* Punchy Headline + 1-Line Subtitle */}
              <View style={[styles.heroCopyBlock, { alignItems: alignStart }]}>
                <Typography
                  variant="sectionTitle"
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.9}
                  style={styles.heroHeadline}
                >
                  {t('common:onboarding.step1Title')}
                </Typography>
                <Typography
                  variant="body"
                  color={bodyCopyColor}
                  numberOfLines={2}
                  style={styles.heroSubtitle}
                >
                  {t('common:onboarding.step1Copy')}
                </Typography>
              </View>

              {/* Full-Viewport Balanced Bento Grid (Hardware Stats + Offline Voice + App Capabilities) */}
              <View style={styles.bentoContainer}>
                <View
                  style={[styles.bentoRow, { flexDirection: rowDirection }]}
                >
                  {/* Bento Tile 1: 4 Smart Outlets */}
                  <BentoStatTile
                    isDark={theme.isDark}
                    accentHex={ACCENT_CYAN}
                    borderColor={cardBorderColor}
                    bodyColor={bodyCopyColor}
                    rowDirection={rowDirection}
                    alignStart={alignStart}
                    icon={<Zap size={18} color={ACCENT_CYAN} />}
                    statValue={t('common:onboarding.bentoOutletsValue')}
                    title={t('common:onboarding.bentoOutletsTitle')}
                    subtitle={t('common:onboarding.bentoOutletsSub')}
                  />

                  {/* Bento Tile 2: 14A / 65C Guard */}
                  <BentoStatTile
                    isDark={theme.isDark}
                    accentHex={ACCENT_EMERALD}
                    borderColor={cardBorderColor}
                    bodyColor={bodyCopyColor}
                    rowDirection={rowDirection}
                    alignStart={alignStart}
                    icon={<ShieldCheck size={18} color={ACCENT_EMERALD} />}
                    statValue={t('common:onboarding.bentoGuardValue')}
                    title={t('common:onboarding.bentoGuardTitle')}
                    subtitle={t('common:onboarding.bentoGuardSub')}
                  />
                </View>

                {/* Bento Tile 3: Full-Width Offline Voice & Touch */}
                <LinearGradient
                  colors={
                    theme.isDark
                      ? ['rgba(245, 158, 11, 0.14)', 'rgba(17, 22, 31, 0.96)']
                      : ['rgba(245, 158, 11, 0.10)', '#FFFFFF']
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[
                    styles.bentoWideTile,
                    {
                      flexDirection: rowDirection,
                      borderColor: theme.isDark
                        ? 'rgba(245, 158, 11, 0.30)'
                        : cardBorderColor,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.bentoWideIcon,
                      {
                        backgroundColor: 'rgba(245, 158, 11, 0.16)',
                        borderColor: 'rgba(245, 158, 11, 0.40)',
                      },
                    ]}
                  >
                    <Mic size={19} color={ACCENT_AMBER} />
                  </View>

                  <View
                    style={[styles.bentoWideCopy, { alignItems: alignStart }]}
                  >
                    <Typography
                      variant="subheadline"
                      tone="primary"
                      numberOfLines={1}
                      style={styles.bentoTileTitle}
                    >
                      {t('common:onboarding.bentoOfflineTitle')}
                    </Typography>
                    <Typography
                      variant="small"
                      color={bodyCopyColor}
                      numberOfLines={1}
                      style={styles.bentoTileSub}
                    >
                      {t('common:onboarding.bentoOfflineSub')}
                    </Typography>
                  </View>

                  <View
                    style={[
                      styles.offlineChip,
                      {
                        backgroundColor: theme.isDark
                          ? 'rgba(245, 158, 11, 0.16)'
                          : 'rgba(245, 158, 11, 0.12)',
                        borderColor: 'rgba(245, 158, 11, 0.42)',
                      },
                    ]}
                  >
                    <Typography
                      variant="mono"
                      color={theme.isDark ? '#FBBF24' : '#B45309'}
                      allowFontScaling={false}
                      style={styles.offlineChipText}
                    >
                      {t('common:onboarding.bentoOfflineBadge')}
                    </Typography>
                  </View>
                </LinearGradient>

                {/* Second Bento Row: Core App Capabilities (4-Step Wi-Fi Setup + Cloud & Smart Routines) */}
                <View
                  style={[styles.bentoRow, { flexDirection: rowDirection }]}
                >
                  <BentoFeatureTile
                    isDark={theme.isDark}
                    accentHex={ACCENT_CYAN}
                    borderColor={cardBorderColor}
                    bodyColor={bodyCopyColor}
                    alignStart={alignStart}
                    icon={<Wifi size={16} color={ACCENT_CYAN} />}
                    title={t('common:onboarding.bentoWifiTitle')}
                    subtitle={t('common:onboarding.bentoWifiSub')}
                  />

                  <BentoFeatureTile
                    isDark={theme.isDark}
                    accentHex={ACCENT_VIOLET}
                    borderColor={cardBorderColor}
                    bodyColor={bodyCopyColor}
                    alignStart={alignStart}
                    icon={<Clock size={16} color={ACCENT_VIOLET} />}
                    title={t('common:onboarding.bentoCloudTitle')}
                    subtitle={t('common:onboarding.bentoCloudSub')}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {/* SCREEN 2/3: AUTHENTIC 3D-ICON INTERACTIVE STRIP + DYNAMIC INTERACTIVE COACH BANNER */}
          {step === 1 ? (
            <View style={styles.stepWrapBalanced}>
              {/* Compact Header */}
              <View style={[styles.headerCompact, { alignItems: alignStart }]}>
                <Badge
                  label={t('common:onboarding.step2Kicker')}
                  tone="online"
                  showDot
                />
                <Typography
                  variant="sectionTitle"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.86}
                  style={styles.heroHeadline}
                >
                  {t('common:onboarding.step2Title')}
                </Typography>
              </View>

              {/* Interactive 4-Port SmartPower S4 Control Deck */}
              <View
                style={[
                  styles.playgroundDeck,
                  {
                    backgroundColor: cardSurfaceBg,
                    borderColor: playgroundStats.anyOn
                      ? theme.isDark
                        ? 'rgba(6, 182, 212, 0.30)'
                        : 'rgba(6, 182, 212, 0.42)'
                      : cardBorderColor,
                  },
                ]}
              >
                {/* Console Telemetry + Glowing Master Power Pill */}
                <View
                  style={[
                    styles.deckHeaderRow,
                    { flexDirection: rowDirection },
                  ]}
                >
                  <View
                    style={[styles.telemetryReadout, { alignItems: alignStart }]}
                  >
                    <View
                      style={[
                        styles.telemetryValueRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Typography
                        variant="mono"
                        tone="primary"
                        allowFontScaling={false}
                        style={styles.telemetryBigAmps}
                      >
                        {`\u2066${playgroundStats.totalAmps.toFixed(1)}A\u2069`}
                      </Typography>
                      <Typography
                        variant="mono"
                        color={bodyCopyColor}
                        allowFontScaling={false}
                        style={styles.telemetrySubMeta}
                      >
                        {`\u2066/ ${MAX_TOTAL_STRIP_AMPS.toFixed(0)}A · ${playgroundStats.totalWatts}W\u2069`}
                      </Typography>
                    </View>

                    <View
                      style={[
                        styles.thermalMetaRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Thermometer
                        size={13}
                        color={
                          playgroundStats.activeCount >= 3
                            ? ACCENT_AMBER
                            : ACCENT_EMERALD
                        }
                      />
                      <Typography
                        variant="mono"
                        color={
                          playgroundStats.activeCount >= 3
                            ? theme.isDark
                              ? '#FBBF24'
                              : '#B45309'
                            : theme.isDark
                              ? '#34D399'
                              : '#0B7A4B'
                        }
                        allowFontScaling={false}
                        style={styles.thermalText}
                      >
                        {`\u2066${playgroundStats.tempC}°C\u2069`}
                      </Typography>
                      <Typography
                        variant="small"
                        color={bodyCopyColor}
                        style={styles.thermalSeparator}
                      >
                        ·
                      </Typography>
                      <Typography
                        variant="small"
                        color={bodyCopyColor}
                        numberOfLines={1}
                        style={styles.thermalLabel}
                      >
                        {t('common:onboarding.playgroundLoadLabel')}
                      </Typography>
                    </View>
                  </View>

                  {/* Tactile Glowing Master Power Pill */}
                  <SpringMasterPill
                    anyOn={playgroundStats.anyOn}
                    isDark={theme.isDark}
                    reduceMotion={reduceMotion}
                    rowDirection={rowDirection}
                    label={
                      playgroundStats.anyOn
                        ? t('common:onboarding.playgroundMasterOn')
                        : t('common:onboarding.playgroundMasterOff')
                    }
                    onPress={handleToggleMaster}
                  />
                </View>

                {/* Live Thermal & Current Bar */}
                <View
                  style={[
                    styles.loadBarTrack,
                    {
                      backgroundColor: theme.isDark
                        ? 'rgba(255, 255, 255, 0.08)'
                        : theme.colors.borderSubtle,
                    },
                  ]}
                >
                  <LinearGradient
                    colors={[ACCENT_CYAN, ACCENT_EMERALD, ACCENT_AMBER]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[
                      styles.loadBarFill,
                      { width: `${playgroundStats.loadPercent}%` },
                    ]}
                  />
                </View>

                {/* 2x2 Authentic 3D-Icon Outlet Cards (Coffee Maker, TV, PC, Printer) */}
                <View style={styles.outletGrid}>
                  {[outlets.slice(0, 2), outlets.slice(2, 4)].map(
                    (rowItems, rowIdx) => (
                      <View
                        key={`deck-row-${rowIdx}`}
                        style={[
                          styles.outletGridRow,
                          { flexDirection: rowDirection },
                        ]}
                      >
                        {rowItems.map((item) => (
                          <SpringOutletPad
                            key={item.id}
                            item={item}
                            label={t(item.labelKey)}
                            stateLabel={
                              item.isOn
                                ? t('common:onboarding.playgroundStateOn')
                                : t('common:onboarding.playgroundStateOff')
                            }
                            isDark={theme.isDark}
                            cardBg={elevatedCardBg}
                            borderColor={cardBorderColor}
                            bodyColor={bodyCopyColor}
                            rowDirection={rowDirection}
                            alignStart={alignStart}
                            isRTL={isRTL}
                            reduceMotion={reduceMotion}
                            onPress={() => handleToggleOutlet(item.id)}
                          />
                        ))}
                      </View>
                    )
                  )}
                </View>
              </View>

              {/* Dynamic Interactive Coach & Safety Preview Card (replaces cramped 3-box dock) */}
              <LinearGradient
                colors={
                  theme.isDark
                    ? [`${coachContent.accent}1A`, '#11161F']
                    : [`${coachContent.accent}10`, '#FFFFFF']
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[
                  styles.coachBannerCard,
                  {
                    borderColor: theme.isDark
                      ? `${coachContent.accent}42`
                      : cardBorderColor,
                  },
                ]}
              >
                <View
                  style={[
                    styles.coachHeaderRow,
                    { flexDirection: rowDirection },
                  ]}
                >
                  <View
                    style={[
                      styles.coachIconBox,
                      {
                        backgroundColor: `${coachContent.accent}20`,
                        borderColor: `${coachContent.accent}48`,
                      },
                    ]}
                  >
                    <Sparkles size={15} color={coachContent.accent} />
                  </View>

                  <View
                    style={[
                      styles.coachBadgePill,
                      {
                        backgroundColor: `${coachContent.accent}1C`,
                        borderColor: `${coachContent.accent}3D`,
                      },
                    ]}
                  >
                    <Typography
                      variant="mono"
                      color={coachContent.accent}
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={styles.coachBadgeText}
                    >
                      {coachContent.badge}
                    </Typography>
                  </View>
                </View>

                <View style={[styles.coachCopyBlock, { alignItems: alignStart }]}>
                  <Typography
                    variant="subheadline"
                    tone="primary"
                    numberOfLines={2}
                    align={isRTL ? 'right' : 'left'}
                    style={styles.coachTitle}
                  >
                    {coachContent.title}
                  </Typography>
                  <Typography
                    variant="small"
                    color={bodyCopyColor}
                    numberOfLines={3}
                    align={isRTL ? 'right' : 'left'}
                    style={styles.coachBody}
                  >
                    {coachContent.body}
                  </Typography>
                </View>

                {/* Inline Protection Threshold Micro-Pills */}
                <View
                  style={[
                    styles.coachSpecsRow,
                    { flexDirection: rowDirection },
                  ]}
                >
                  {[
                    {
                      key: 'port',
                      color: ACCENT_CYAN,
                      label: t('common:onboarding.coachSpecPortCap'),
                    },
                    {
                      key: 'total',
                      color: ACCENT_AMBER,
                      label: t('common:onboarding.coachSpecTotalCap'),
                    },
                    {
                      key: 'thermal',
                      color: ACCENT_EMERALD,
                      label: t('common:onboarding.coachSpecThermal'),
                    },
                  ].map((spec) => (
                    <View
                      key={spec.key}
                      style={[
                        styles.coachSpecChip,
                        {
                          flexDirection: rowDirection,
                          backgroundColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.04)'
                            : theme.colors.surfaceRecessed,
                          borderColor: theme.isDark
                            ? 'rgba(255, 255, 255, 0.08)'
                            : theme.colors.borderSubtle,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.coachSpecDot,
                          { backgroundColor: spec.color },
                        ]}
                      />
                      <Typography
                        variant="caption"
                        color={bodyCopyColor}
                        allowFontScaling={false}
                        numberOfLines={1}
                        style={styles.coachSpecLabel}
                      >
                        {spec.label}
                      </Typography>
                    </View>
                  ))}
                </View>
              </LinearGradient>
            </View>
          ) : null}

          {/* SCREEN 3/3: PERSONALIZE LANGUAGE, THEME & ACCENT (PRESERVED INTACT) */}
          {step === 2 ? (
            <View style={styles.stepWrap}>
              <View style={[styles.headerBlock, { alignItems: alignStart }]}>
                <Badge
                  label={t('common:onboarding.step3Kicker')}
                  tone="accent"
                  showDot
                />
                <Typography
                  variant="sectionTitle"
                  numberOfLines={2}
                  adjustsFontSizeToFit
                  minimumFontScale={0.9}
                  style={styles.heroHeadline}
                >
                  {t('common:onboarding.step3Title')}
                </Typography>
                <Typography
                  variant="body"
                  color={bodyCopyColor}
                  style={styles.heroSubtitle}
                >
                  {t('common:onboarding.step3Copy')}
                </Typography>
              </View>

              <Surface
                variant="default"
                padding="md"
                radius="xl"
                style={[
                  styles.prefsCard,
                  {
                    backgroundColor: cardSurfaceBg,
                    borderColor: cardBorderColor,
                  },
                ]}
              >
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

                <View style={styles.prefBlockLast}>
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
              </Surface>

              <View
                style={[
                  styles.tipCard,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: elevatedCardBg,
                    borderColor: cardBorderColor,
                  },
                ]}
              >
                <Sparkles size={17} color={theme.colors.accent} />
                <Typography
                  variant="small"
                  color={bodyCopyColor}
                  style={[styles.flex1, styles.tipText]}
                >
                  {t('common:onboarding.devNote')}
                </Typography>
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Pinned Bottom CTA (outside ScrollView, respecting insets.bottom) */}
        <View
          style={[
            styles.footer,
            {
              flexDirection: rowDirection,
              paddingBottom: bottomSafePadding,
            },
          ]}
        >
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

          {step === TOTAL_STEPS - 1 ? (
            <Pressable
              onPress={handleNext}
              unstable_pressDelay={0}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={t('common:actions.enterApp')}
              style={[
                styles.finalCtaBtn,
                {
                  flexDirection: isRTL ? 'row-reverse' : 'row',
                  borderRadius: theme.radii.md,
                  backgroundColor: theme.colors.accent,
                  borderColor: theme.colors.accent,
                },
              ]}
            >
              <View
                style={[
                  styles.finalCtaContent,
                  { flexDirection: isRTL ? 'row-reverse' : 'row' },
                ]}
              >
                <Check
                  size={18}
                  color={theme.colors.onAccent}
                  strokeWidth={2.4}
                />
                <Typography
                  variant="subheadline"
                  color={theme.colors.onAccent}
                  align="center"
                  numberOfLines={1}
                  allowFontScaling={false}
                  style={styles.finalCtaLabel}
                >
                  {t('common:actions.enterApp')}
                </Typography>
              </View>
            </Pressable>
          ) : (
            <Button
              label={t('common:actions.continue')}
              variant="primary"
              size="lg"
              onPress={handleNext}
              icon={
                <NextArrowIcon
                  size={18}
                  color={theme.colors.onAccent}
                  strokeWidth={2.2}
                />
              }
              style={styles.nextBtn}
            />
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

/**
 * Crisp symmetrical vector SVG hardware hero of the SmartPower S4 4-outlet strip:
 * - Strictly concentric SVG rings (`cx`/`cy` aligned inside a single viewBox — zero misaligned overlays)
 * - Clean cord strain relief + illuminated master switch + port numbering (`01`–`04`)
 * - Single live-ports badge (no duplicate `14A` text inside the illustration)
 */
function SmartPowerHeroStage({
  isDark,
  borderColor,
  rowDirection,
  liveLabel,
}: {
  isDark: boolean;
  borderColor: string;
  rowDirection: 'row' | 'row-reverse';
  liveLabel: string;
}) {
  const socketCenters = [98, 162, 226, 290];
  const socketCy = 90;
  const socketColors = [ACCENT_AMBER, ACCENT_CYAN, ACCENT_EMERALD, '#3B82F6'];

  return (
    <LinearGradient
      colors={
        isDark
          ? ['#0A101B', '#111827', '#0B0F18']
          : ['#EEF5FF', '#F8FAFC', '#FFF9EE']
      }
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.heroStage, { borderColor }]}
    >
      {/* Ambient Radial Glow + Symmetrical Vector Hardware Strip Chassis */}
      <View style={styles.heroSvgWrap} pointerEvents="none">
        <Svg
          width="100%"
          height="100%"
          viewBox="0 0 360 172"
          preserveAspectRatio="xMidYMid meet"
        >
          <Defs>
            <RadialGradient id="heroGlowAmber" cx="24%" cy="54%" rx="44%" ry="56%">
              <Stop
                offset="0%"
                stopColor={ACCENT_AMBER}
                stopOpacity={isDark ? 0.28 : 0.18}
              />
              <Stop offset="100%" stopColor={ACCENT_AMBER} stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id="heroGlowCyan" cx="76%" cy="50%" rx="46%" ry="56%">
              <Stop
                offset="0%"
                stopColor={ACCENT_CYAN}
                stopOpacity={isDark ? 0.28 : 0.18}
              />
              <Stop offset="100%" stopColor={ACCENT_CYAN} stopOpacity={0} />
            </RadialGradient>
            <SvgLinearGradient id="stripShellGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={isDark ? '#1E293B' : '#FFFFFF'} />
              <Stop offset="55%" stopColor={isDark ? '#11161F' : '#F1F5F9'} />
              <Stop offset="100%" stopColor={isDark ? '#0B0F19' : '#E2E8F0'} />
            </SvgLinearGradient>
            <SvgLinearGradient id="railGlowGrad" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0%" stopColor={ACCENT_AMBER} />
              <Stop offset="50%" stopColor={ACCENT_CYAN} />
              <Stop offset="100%" stopColor={ACCENT_EMERALD} />
            </SvgLinearGradient>
          </Defs>

          {/* Dual Atmospheric Radial Glows */}
          <Rect x="0" y="0" width="360" height="172" fill="url(#heroGlowAmber)" />
          <Rect x="0" y="0" width="360" height="172" fill="url(#heroGlowCyan)" />

          {/* Subtle Tech Horizon Line */}
          <Line
            x1="20"
            y1="149"
            x2="340"
            y2="149"
            stroke={isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.08)'}
            strokeWidth="1"
          />

          {/* Power Cord & Strain Relief on Left Edge */}
          <Rect
            x="0"
            y="86"
            width="12"
            height="8"
            rx="3"
            fill={isDark ? '#334155' : '#94A3B8'}
          />
          <Rect
            x="10"
            y="83"
            width="16"
            height="14"
            rx="4"
            fill={isDark ? '#1E293B' : '#CBD5E1'}
          />

          {/* Soft Cast Shadow Under Chassis */}
          <Rect
            x="30"
            y="134"
            width="302"
            height="12"
            rx="6"
            fill={isDark ? 'rgba(0,0,0,0.62)' : 'rgba(15,23,42,0.12)'}
          />

          {/* Symmetrical SmartPower S4 Matte Chassis */}
          <Rect
            x="24"
            y="44"
            width="312"
            height="94"
            rx="22"
            fill="url(#stripShellGrad)"
            stroke={isDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.14)'}
            strokeWidth="1.4"
          />

          {/* Top Specular Bevel Highlight */}
          <Line
            x1="46"
            y1="46"
            x2="314"
            y2="46"
            stroke={isDark ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.95)'}
            strokeWidth="1.2"
          />

          {/* Master LED Energy Bus Accent Line */}
          <Rect
            x="48"
            y="53"
            width="264"
            height="3"
            rx="1.5"
            fill="url(#railGlowGrad)"
            opacity={0.9}
          />

          {/* Illuminated Master Rocker / Power Switch on Left Chassis Side */}
          <Rect
            x="36"
            y="74"
            width="22"
            height="32"
            rx="8"
            fill={isDark ? '#0B1120' : '#E2E8F0'}
            stroke={isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)'}
            strokeWidth="1.1"
          />
          <Circle
            cx="47"
            cy={socketCy}
            r="6.5"
            fill={isDark ? '#111827' : '#FFFFFF'}
            stroke={ACCENT_AMBER}
            strokeWidth="1.5"
          />
          <Circle cx="47" cy={socketCy} r="2.4" fill={ACCENT_AMBER} />

          {/* 4 Strictly Concentric Smart Sockets + Clean Port Numbers (01–04) */}
          {socketCenters.map((cx, idx) => {
            const ringColor = socketColors[idx];
            return (
              <React.Fragment key={`hero-socket-${idx}`}>
                {/* Strictly Concentric Outer Halo */}
                <Circle
                  cx={cx}
                  cy={socketCy}
                  r="23.5"
                  fill={ringColor}
                  opacity={isDark ? 0.11 : 0.09}
                />
                {/* Strictly Concentric Power Ring */}
                <Circle
                  cx={cx}
                  cy={socketCy}
                  r="19.5"
                  fill={isDark ? '#090D16' : '#FFFFFF'}
                  stroke={ringColor}
                  strokeWidth="2"
                />
                {/* Inner Socket Well Bevel */}
                <Circle
                  cx={cx}
                  cy={socketCy}
                  r="14"
                  fill={isDark ? '#101726' : '#F8FAFC'}
                  stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)'}
                  strokeWidth="1"
                />
                {/* Left & Right Receptacle Pins */}
                <Circle
                  cx={cx - 5.5}
                  cy={socketCy}
                  r="2.4"
                  fill={isDark ? '#030712' : '#475569'}
                />
                <Circle
                  cx={cx + 5.5}
                  cy={socketCy}
                  r="2.4"
                  fill={isDark ? '#030712' : '#475569'}
                />
                {/* Top & Bottom Ground Clips */}
                <Rect
                  x={cx - 1.3}
                  y={socketCy - 12.2}
                  width="2.6"
                  height="3.6"
                  rx="1"
                  fill={isDark ? '#64748B' : '#94A3B8'}
                />
                <Rect
                  x={cx - 1.3}
                  y={socketCy + 8.6}
                  width="2.6"
                  height="3.6"
                  rx="1"
                  fill={isDark ? '#64748B' : '#94A3B8'}
                />
                {/* Clean Port Numbering (01–04) */}
                <SvgText
                  x={cx}
                  y="126"
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  fill={isDark ? '#94A3B8' : '#475569'}
                >
                  {`0${idx + 1}`}
                </SvgText>
                {/* Bottom Channel LED Accent Bar */}
                <Rect
                  x={cx - 6}
                  y="131"
                  width="12"
                  height="2.5"
                  rx="1.25"
                  fill={ringColor}
                />
              </React.Fragment>
            );
          })}
        </Svg>
      </View>

      {/* Single Clean Floating Hardware Pill (No duplicate 14A label inside illustration) */}
      <View
        style={[styles.heroTopChipsRow, { flexDirection: rowDirection }]}
        pointerEvents="none"
      >
        <View
          style={[
            styles.heroFloatChip,
            {
              flexDirection: rowDirection,
              backgroundColor: isDark
                ? 'rgba(11, 16, 27, 0.78)'
                : 'rgba(255, 255, 255, 0.88)',
              borderColor: isDark
                ? 'rgba(6, 182, 212, 0.35)'
                : 'rgba(6, 182, 212, 0.4)',
            },
          ]}
        >
          <BreathingDot color={ACCENT_CYAN} size={6} />
          <Typography
            variant="mono"
            color={isDark ? '#67E8F9' : '#0E7490'}
            allowFontScaling={false}
            style={styles.heroChipText}
          >
            {liveLabel}
          </Typography>
        </View>
      </View>
    </LinearGradient>
  );
}

/**
 * Compact second-row Bento feature card for core app capabilities on Screen 1/3.
 */
function BentoFeatureTile({
  isDark,
  accentHex,
  borderColor,
  bodyColor,
  alignStart,
  icon,
  title,
  subtitle,
}: {
  isDark: boolean;
  accentHex: string;
  borderColor: string;
  bodyColor: string;
  alignStart: 'flex-start' | 'flex-end';
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <View
      style={[
        styles.bentoFeatureCard,
        {
          alignItems: alignStart,
          backgroundColor: isDark ? DARK_CARD_BG : '#FFFFFF',
          borderColor: isDark ? `${accentHex}33` : borderColor,
        },
      ]}
    >
      <View
        style={[
          styles.bentoFeatureIcon,
          {
            backgroundColor: `${accentHex}1C`,
            borderColor: `${accentHex}40`,
          },
        ]}
      >
        {icon}
      </View>
      <View style={{ alignItems: alignStart, gap: 2, width: '100%' }}>
        <Typography
          variant="subheadline"
          tone="primary"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.84}
          style={styles.bentoFeatureTitle}
        >
          {title}
        </Typography>
        <Typography
          variant="small"
          color={bodyColor}
          numberOfLines={1}
          style={styles.bentoFeatureSub}
        >
          {subtitle}
        </Typography>
      </View>
    </View>
  );
}

/**
 * Compact high-contrast Bento highlight tile with bold stat + concise label.
 */
function BentoStatTile({
  isDark,
  accentHex,
  borderColor,
  bodyColor,
  rowDirection,
  alignStart,
  icon,
  statValue,
  title,
  subtitle,
}: {
  isDark: boolean;
  accentHex: string;
  borderColor: string;
  bodyColor: string;
  rowDirection: 'row' | 'row-reverse';
  alignStart: 'flex-start' | 'flex-end';
  icon: React.ReactNode;
  statValue: string;
  title: string;
  subtitle: string;
}) {
  return (
    <LinearGradient
      colors={
        isDark
          ? [`${accentHex}1F`, '#0E131D']
          : [`${accentHex}14`, '#FFFFFF']
      }
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        styles.bentoStatCard,
        {
          borderColor: isDark ? `${accentHex}38` : borderColor,
        },
      ]}
    >
      <View style={[styles.bentoStatTop, { flexDirection: rowDirection }]}>
        <View
          style={[
            styles.bentoIconWrap,
            {
              backgroundColor: `${accentHex}20`,
              borderColor: `${accentHex}45`,
            },
          ]}
        >
          {icon}
        </View>
        <Typography
          variant="mono"
          color={accentHex}
          allowFontScaling={false}
          style={styles.bentoBigStat}
        >
          {statValue}
        </Typography>
      </View>

      <View style={{ alignItems: alignStart, gap: 2 }}>
        <Typography
          variant="subheadline"
          tone="primary"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.86}
          style={styles.bentoTileTitle}
        >
          {title}
        </Typography>
        <Typography
          variant="small"
          color={bodyColor}
          numberOfLines={1}
          style={styles.bentoTileSub}
        >
          {subtitle}
        </Typography>
      </View>
    </LinearGradient>
  );
}

/**
 * Tactile spring-animated Master Power pill button for the Screen 2/3 playground.
 */
function SpringMasterPill({
  anyOn,
  isDark,
  reduceMotion,
  rowDirection,
  label,
  onPress,
}: {
  anyOn: boolean;
  isDark: boolean;
  reduceMotion: boolean;
  rowDirection: 'row' | 'row-reverse';
  label: string;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const triggerSpringPress = () => {
    if (!reduceMotion) {
      scale.set(
        withSequence(
          withSpring(0.92, { damping: 14, stiffness: 320 }),
          withSpring(1, { damping: 14, stiffness: 260 })
        )
      );
    }
    onPress();
  };

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPress={triggerSpringPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: anyOn }}
        style={styles.masterPillPressable}
      >
        <LinearGradient
          colors={
            anyOn
              ? [ACCENT_AMBER, '#D97706']
              : isDark
                ? ['#1E293B', '#131A26']
                : ['#E2E8F0', '#CBD5E1']
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[
            styles.masterPillGrad,
            {
              flexDirection: rowDirection,
              borderColor: anyOn
                ? 'rgba(251, 191, 36, 0.65)'
                : isDark
                  ? 'rgba(255, 255, 255, 0.12)'
                  : 'rgba(15, 23, 42, 0.12)',
            },
          ]}
        >
          <Power
            size={15}
            color={anyOn ? '#090D16' : isDark ? '#CBD5E1' : '#334155'}
            strokeWidth={2.5}
          />
          <Typography
            variant="small"
            color={anyOn ? '#090D16' : isDark ? '#F8FAFC' : '#0F172A'}
            allowFontScaling={false}
            style={styles.masterPillText}
          >
            {label}
          </Typography>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

/**
 * Authentic 3D-icon interactive outlet card mirroring the main dashboard's `OutletModule.tsx`:
 * - Elevated `#11161F` / `#151923` card aesthetic with localized radial backlight glow
 * - 3D appliance illustration + glowing circular tactile power button
 * - Unclipped status pill (`alignSelf: 'flex-start'`, `paddingHorizontal: 12`, `paddingVertical: 4`, `numberOfLines={1}`)
 * - 3px per-port 9A current limit progress bar
 */
function SpringOutletPad({
  item,
  label,
  stateLabel,
  isDark,
  cardBg,
  borderColor,
  bodyColor,
  rowDirection,
  alignStart,
  isRTL,
  reduceMotion,
  onPress,
}: {
  item: PlaygroundOutlet;
  label: string;
  stateLabel: string;
  isDark: boolean;
  cardBg: string;
  borderColor: string;
  bodyColor: string;
  rowDirection: 'row' | 'row-reverse';
  alignStart: 'flex-start' | 'flex-end';
  isRTL: boolean;
  reduceMotion: boolean;
  onPress: () => void;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePress = () => {
    if (!reduceMotion) {
      scale.set(
        withSequence(
          withSpring(0.95, { damping: 14, stiffness: 320 }),
          withSpring(1, { damping: 13, stiffness: 250 })
        )
      );
    }
    onPress();
  };

  const watts = item.isOn ? Math.round(item.ampsWhenOn * 220) : 0;
  const loadPct = item.isOn
    ? Math.min(100, Math.max(8, Math.round((item.ampsWhenOn / PORT_LIMIT_AMPS) * 100)))
    : 0;
  const glowGradId = `onbGlow_${item.id}`;

  return (
    <Animated.View style={[styles.outletPadOuter, animatedStyle]}>
      <Pressable
        onPress={handlePress}
        unstable_pressDelay={0}
        accessibilityRole="switch"
        accessibilityLabel={`${label} 0${item.channelNumber}`}
        accessibilityState={{ checked: item.isOn }}
        style={[
          styles.outletPad,
          {
            backgroundColor: item.isOn
              ? isDark
                ? '#151923'
                : '#FFFFFF'
              : isDark
                ? DARK_CARD_BG
                : cardBg,
            borderColor: item.isOn
              ? `${item.color}66`
              : isDark
                ? 'rgba(255, 255, 255, 0.08)'
                : borderColor,
          },
        ]}
      >
        {/* Top Row: 3D Appliance Showcase with Localized Backlight + Glowing Circular Power Button */}
        <View style={[styles.outletPadTop, { flexDirection: rowDirection }]}>
          <View style={styles.outlet3DStage} pointerEvents="none">
            {item.isOn ? (
              <View style={styles.outletLocalizedGlow} pointerEvents="none">
                <Svg width={72} height={72} viewBox="0 0 72 72">
                  <Defs>
                    <RadialGradient id={glowGradId} cx="50%" cy="50%" r="50%">
                      <Stop
                        offset="0%"
                        stopColor={item.color}
                        stopOpacity="0.42"
                      />
                      <Stop
                        offset="50%"
                        stopColor={item.color}
                        stopOpacity="0.14"
                      />
                      <Stop
                        offset="100%"
                        stopColor={item.color}
                        stopOpacity="0"
                      />
                    </RadialGradient>
                  </Defs>
                  <Rect
                    x="0"
                    y="0"
                    width="72"
                    height="72"
                    fill={`url(#${glowGradId})`}
                  />
                </Svg>
              </View>
            ) : null}
            <View style={!item.isOn ? styles.outlet3DDimmed : undefined}>
              <ApplianceIcon
                name={item.icon}
                size={46}
                isOn={item.isOn}
                accentColor={item.color}
                instanceId={`onb3d_${item.id}`}
              />
            </View>
          </View>

          <View
            style={[
              styles.outletPowerCap,
              {
                backgroundColor: item.isOn
                  ? item.color
                  : isDark
                    ? '#1B202E'
                    : 'rgba(15,23,42,0.06)',
                borderColor: item.isOn
                  ? `${item.color}CC`
                  : isDark
                    ? 'rgba(255,255,255,0.12)'
                    : borderColor,
              },
            ]}
          >
            <Power
              size={15}
              color={item.isOn ? '#090D16' : isDark ? '#94A3B8' : '#475569'}
              strokeWidth={2.4}
            />
          </View>
        </View>

        {/* Middle Row: Full-Width Appliance Name + Unclipped Status Pill */}
        <View style={[styles.outletIdentityBlock, { alignItems: alignStart }]}>
          <Typography
            variant="subheadline"
            tone={item.isOn ? 'primary' : 'secondary'}
            numberOfLines={1}
            align={isRTL ? 'right' : 'left'}
            style={styles.outletNameText}
          >
            {label}
          </Typography>

          <View
            style={[
              styles.outletStateBadge,
              {
                alignSelf: isRTL ? 'flex-end' : 'flex-start',
                backgroundColor: item.isOn
                  ? `${item.color}22`
                  : isDark
                    ? 'rgba(255,255,255,0.07)'
                    : 'rgba(15,23,42,0.06)',
                borderColor: item.isOn ? `${item.color}48` : 'transparent',
              },
            ]}
          >
            <Typography
              variant="caption"
              color={item.isOn ? item.color : bodyColor}
              allowFontScaling={false}
              numberOfLines={1}
              ellipsizeMode="clip"
              adjustsFontSizeToFit={false}
              style={[styles.outletStateText, { flexShrink: 0 }]}
            >
              {stateLabel}
            </Typography>
          </View>

          <Typography
            variant="mono"
            color={item.isOn ? item.color : bodyColor}
            allowFontScaling={false}
            numberOfLines={1}
            style={styles.outletMetricText}
          >
            {`\u20660${item.channelNumber} · ${item.isOn ? `${item.ampsWhenOn.toFixed(1)}A · ${watts}W` : '0.0A · 0W'}\u2069`}
          </Typography>
        </View>

        {/* 3px Per-Port 9A Current Limit Bar matching OutletModule.tsx */}
        <View
          style={[
            styles.outletLimitTrack,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(15,23,42,0.08)',
            },
          ]}
        >
          {loadPct > 0 ? (
            <View
              style={[
                styles.outletLimitFill,
                {
                  width: `${loadPct}%`,
                  backgroundColor: item.color,
                },
              ]}
            />
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  inner: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
  },
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  topActions: {
    alignItems: 'center',
    gap: 12,
  },
  langPill: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
  },
  langPillText: {
    fontSize: 12,
  },
  skipText: {
    fontSize: 14,
  },
  progressWrap: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  progressRow: {
    flex: 1,
    gap: 6,
  },
  progressBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  stepCounter: {
    fontSize: 12,
  },
  bodyScroll: {
    flex: 1,
  },
  bodyContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 2,
    paddingBottom: 6,
  },
  stepWrap: {
    gap: 14,
  },
  stepWrapBalanced: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 12,
  },
  headerBlock: {
    gap: 6,
  },
  headerCompact: {
    gap: 4,
  },
  heroStage: {
    height: 174,
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
  },
  heroSvgWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroTopChipsRow: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    justifyContent: 'flex-start',
    alignItems: 'center',
  },
  heroFloatChip: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroChipText: {
    fontSize: 11.5,
  },
  heroCopyBlock: {
    gap: 4,
  },
  heroHeadline: {
    width: '100%',
  },
  heroSubtitle: {
    fontSize: 14.5,
    lineHeight: 21,
    width: '100%',
  },
  bentoContainer: {
    gap: 10,
  },
  bentoRow: {
    gap: 10,
  },
  bentoStatCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
    gap: 10,
  },
  bentoStatTop: {
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bentoIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoBigStat: {
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '700',
  },
  bentoTileTitle: {
    fontSize: 14.5,
    lineHeight: 19,
  },
  bentoTileSub: {
    fontSize: 12,
    lineHeight: 16,
  },
  bentoWideTile: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 12,
  },
  bentoWideIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bentoWideCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  bentoFeatureCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  bentoFeatureIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bentoFeatureTitle: {
    fontSize: 13.5,
    lineHeight: 18,
  },
  bentoFeatureSub: {
    fontSize: 11.5,
    lineHeight: 15.5,
  },
  offlineChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 0,
  },
  offlineChipText: {
    fontSize: 11,
  },
  playgroundDeck: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 12,
    gap: 10,
    overflow: 'hidden',
    position: 'relative',
  },
  deckHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  telemetryReadout: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  telemetryValueRow: {
    alignItems: 'baseline',
    gap: 6,
  },
  telemetryBigAmps: {
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '700',
    writingDirection: 'ltr',
  },
  telemetrySubMeta: {
    fontSize: 12,
    lineHeight: 16,
    writingDirection: 'ltr',
  },
  thermalMetaRow: {
    alignItems: 'center',
    gap: 5,
  },
  thermalText: {
    fontSize: 12,
    writingDirection: 'ltr',
  },
  thermalSeparator: {
    fontSize: 12,
  },
  thermalLabel: {
    fontSize: 12,
  },
  masterPillPressable: {
    flexShrink: 0,
  },
  masterPillGrad: {
    minHeight: 40,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  masterPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  loadBarTrack: {
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
  },
  loadBarFill: {
    height: '100%',
    borderRadius: 2.5,
  },
  outletGrid: {
    gap: 9,
  },
  outletGridRow: {
    gap: 9,
  },
  outletPadOuter: {
    flex: 1,
    minWidth: 0,
  },
  outletPad: {
    minHeight: 116,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: 9,
    justifyContent: 'space-between',
    gap: 6,
    overflow: 'hidden',
  },
  outletPadTop: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  outlet3DStage: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  outletLocalizedGlow: {
    position: 'absolute',
    width: 72,
    height: 72,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlet3DDimmed: {
    opacity: 0.48,
  },
  outletPowerCap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  outletIdentityBlock: {
    gap: 4,
    width: '100%',
  },
  outletNameText: {
    width: '100%',
    fontSize: 13.5,
    lineHeight: 18,
  },
  outletStateBadge: {
    minWidth: 64,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'visible',
  },
  outletStateText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: 2,
    flexShrink: 0,
  },
  outletMetricText: {
    fontSize: 11,
    lineHeight: 15,
    writingDirection: 'ltr',
    fontVariant: ['tabular-nums'],
  },
  outletLimitTrack: {
    width: '100%',
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  outletLimitFill: {
    height: '100%',
    borderRadius: 1.5,
  },
  coachBannerCard: {
    width: '100%',
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  coachHeaderRow: {
    alignItems: 'center',
    gap: 8,
  },
  coachIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  coachBadgePill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    flexShrink: 1,
  },
  coachBadgeText: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '700',
  },
  coachCopyBlock: {
    gap: 3,
    width: '100%',
  },
  coachTitle: {
    fontSize: 14,
    lineHeight: 19,
    width: '100%',
  },
  coachBody: {
    fontSize: 12.5,
    lineHeight: 18,
    width: '100%',
  },
  coachSpecsRow: {
    width: '100%',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingTop: 2,
  },
  coachSpecChip: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  coachSpecDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  coachSpecLabel: {
    fontSize: 11,
    lineHeight: 15,
    flexShrink: 1,
  },
  prefsCard: {
    borderWidth: 1,
    gap: 12,
  },
  prefBlock: {
    gap: 6,
  },
  prefBlockLast: {
    gap: 6,
  },
  prefLabel: {
    width: '100%',
  },
  tipCard: {
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  tipText: {
    fontSize: 13.5,
    lineHeight: 19.5,
  },
  footer: {
    gap: 10,
    paddingTop: 10,
  },
  backBtn: {
    minWidth: 96,
  },
  nextBtn: {
    flex: 1,
  },
  finalCtaBtn: {
    flex: 1,
    height: 56,
    borderWidth: 1,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finalCtaContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  finalCtaLabel: {
    fontWeight: '600',
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
});
