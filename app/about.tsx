import { LinearGradient } from 'expo-linear-gradient';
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
  Wifi,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ElectronovaLogo } from '../components/ui/ElectronovaLogo';
import { PageHeader } from '../components/ui/PageHeader';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { Typography } from '../components/ui/Typography';
import { APP_VERSION } from '../constants/defaults';
import { useHaptics } from '../hooks/useHaptics';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { useTheme } from '../hooks/useTheme';
import { useTranslation } from '../i18n';
import { useDeviceStore } from '../store/useDeviceStore';

const ENGINEER_PORTFOLIO_URL = 'https://mohamedayman-dev.vercel.app/';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function AboutScreen() {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const reduceMotion = useReducedMotion();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();
  const showNotice = useDeviceStore((s) => s.showNotice);

  // 1. Staggered Entrance Choreography (~450ms card + 100ms staggered text)
  const cardEntranceOpacity = useSharedValue(reduceMotion ? 1 : 0);
  const cardEntranceTranslateY = useSharedValue(reduceMotion ? 0 : 18);
  const cardEntranceScale = useSharedValue(reduceMotion ? 1 : 0.97);
  const textStaggerOpacity = useSharedValue(reduceMotion ? 1 : 0);
  const textStaggerTranslateY = useSharedValue(reduceMotion ? 0 : 8);

  // 2. Floating Logo & Ambient Electric Aura (#3B82F6 / #8B5CF6)
  const auraScale = useSharedValue(0.95);
  const auraOpacity = useSharedValue(0.45);
  const logoFloatY = useSharedValue(0);

  // 3. Periodic Diagonal Glass Shimmer (~4500ms loop)
  const shimmerX = useSharedValue(-280);

  // 4. Interactive Spring Press Feedback
  const pressScale = useSharedValue(1);
  const pressGlowBoost = useSharedValue(0);

  useEffect(() => {
    const easeOutCubic = Easing.out(Easing.cubic);
    const easeInOutSin = Easing.inOut(Easing.sin);

    if (reduceMotion) {
      cardEntranceOpacity.value = 1;
      cardEntranceTranslateY.value = 0;
      cardEntranceScale.value = 1;
      textStaggerOpacity.value = 1;
      textStaggerTranslateY.value = 0;
      auraScale.value = 1;
      auraOpacity.value = 0.5;
      logoFloatY.value = 0;
      shimmerX.value = -280;
      return;
    }

    // Staggered mount entrance
    cardEntranceOpacity.value = withTiming(1, {
      duration: 450,
      easing: easeOutCubic,
    });
    cardEntranceTranslateY.value = withTiming(0, {
      duration: 450,
      easing: easeOutCubic,
    });
    cardEntranceScale.value = withTiming(1, {
      duration: 450,
      easing: easeOutCubic,
    });

    textStaggerOpacity.value = withDelay(
      100,
      withTiming(1, { duration: 380, easing: easeOutCubic })
    );
    textStaggerTranslateY.value = withDelay(
      100,
      withTiming(0, { duration: 380, easing: easeOutCubic })
    );

    // Breathing electric aura loop (scale: 0.95 <-> 1.08, opacity: 0.35 <-> 0.7, 2800ms)
    auraScale.value = 0.95;
    auraScale.value = withRepeat(
      withSequence(
        withTiming(1.08, { duration: 2800, easing: easeInOutSin }),
        withTiming(0.95, { duration: 2800, easing: easeInOutSin })
      ),
      -1,
      false
    );
    auraOpacity.value = 0.35;
    auraOpacity.value = withRepeat(
      withSequence(
        withTiming(0.7, { duration: 2800, easing: easeInOutSin }),
        withTiming(0.35, { duration: 2800, easing: easeInOutSin })
      ),
      -1,
      false
    );

    // Floating EN logo loop (translateY: -4 <-> 4, 3200ms)
    logoFloatY.value = -4;
    logoFloatY.value = withRepeat(
      withSequence(
        withTiming(4, { duration: 3200, easing: easeInOutSin }),
        withTiming(-4, { duration: 3200, easing: easeInOutSin })
      ),
      -1,
      false
    );

    // Periodic diagonal glass shimmer every ~4.5s (1350ms sweep + 3150ms pause)
    shimmerX.value = -280;
    shimmerX.value = withRepeat(
      withSequence(
        withTiming(340, { duration: 1350, easing: Easing.inOut(Easing.quad) }),
        withDelay(3150, withTiming(-280, { duration: 0 }))
      ),
      -1,
      false
    );

    return () => {
      cancelAnimation(cardEntranceOpacity);
      cancelAnimation(cardEntranceTranslateY);
      cancelAnimation(cardEntranceScale);
      cancelAnimation(textStaggerOpacity);
      cancelAnimation(textStaggerTranslateY);
      cancelAnimation(auraScale);
      cancelAnimation(auraOpacity);
      cancelAnimation(logoFloatY);
      cancelAnimation(shimmerX);
    };
  }, [
    auraOpacity,
    auraScale,
    cardEntranceOpacity,
    cardEntranceScale,
    cardEntranceTranslateY,
    logoFloatY,
    reduceMotion,
    shimmerX,
    textStaggerOpacity,
    textStaggerTranslateY,
  ]);

  const heroCardAnimatedStyle = useAnimatedStyle(() => ({
    opacity: cardEntranceOpacity.value,
    transform: [
      { translateY: cardEntranceTranslateY.value },
      { scale: cardEntranceScale.value * pressScale.value },
    ],
  }));

  const auraAnimatedStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, auraOpacity.value + pressGlowBoost.value),
    transform: [{ scale: auraScale.value + pressGlowBoost.value * 0.14 }],
  }));

  const floatingLogoAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: logoFloatY.value }],
  }));

  const staggeredTextAnimatedStyle = useAnimatedStyle(() => ({
    opacity: textStaggerOpacity.value,
    transform: [{ translateY: textStaggerTranslateY.value }],
  }));

  const shimmerAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shimmerX.value }, { rotate: '24deg' }],
  }));

  const BackIcon = isRTL ? ArrowRight : ArrowLeft;
  const specValueAlign = isRTL ? 'left' : 'right';

  const unifiedCardSurfaceStyle = {
    backgroundColor: theme.isDark ? '#121318' : theme.colors.surface,
    borderColor: theme.isDark
      ? 'rgba(255, 255, 255, 0.04)'
      : theme.colors.borderSubtle,
  };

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
      {/* Clean, Minimal Top Header: Back Button + Single Version Pill */}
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
              backgroundColor: theme.isDark ? '#121318' : theme.colors.surface,
              borderColor: theme.isDark
                ? 'rgba(255, 255, 255, 0.06)'
                : theme.colors.borderDefault,
            },
          ]}
        >
          <BackIcon size={18} color={theme.colors.textPrimary} />
        </Pressable>
        <Badge
          label={t('settings:about.versionBadge', { version: APP_VERSION })}
          tone="neutral"
          showDot
        />
      </View>

      <PageHeader
        title={t('settings:about.title')}
        subtitle={t('settings:about.heroTitle')}
      />

      {/* Flagship ElectroNova Hero Brand Card with 60fps Entrance, Floating Aura & Diagonal Glass Shimmer */}
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel="ElectroNova — Engineering The Next Generation"
        onPressIn={() => {
          haptics.triggerSelection();
          if (!reduceMotion) {
            pressScale.value = withSpring(0.985, {
              damping: 16,
              stiffness: 260,
            });
          }
          pressGlowBoost.value = withTiming(0.25, { duration: 150 });
        }}
        onPressOut={() => {
          if (!reduceMotion) {
            pressScale.value = withSpring(1, {
              damping: 14,
              stiffness: 220,
            });
          }
          pressGlowBoost.value = withTiming(0, { duration: 260 });
        }}
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.isDark ? '#121318' : theme.colors.surface,
            borderColor: theme.isDark
              ? 'rgba(96, 165, 250, 0.35)'
              : theme.colors.borderSubtle,
          },
          heroCardAnimatedStyle,
        ]}
      >
        <LinearGradient
          colors={
            theme.isDark
              ? [
                  'rgba(59, 130, 246, 0.28)',
                  'rgba(139, 92, 246, 0.16)',
                  'rgba(18, 19, 24, 0)',
                ]
              : [
                  `${theme.colors.accent}2E`,
                  `${theme.colors.accent}12`,
                  `${theme.colors.accent}00`,
                ]
          }
          locations={[0, 0.52, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {/* Periodic Diagonal Glass Shimmer Overlay */}
        {!reduceMotion ? (
          <View style={styles.shimmerClipOverlay} pointerEvents="none">
            <Animated.View
              style={[styles.shimmerStreakWrap, shimmerAnimatedStyle]}
            >
              <LinearGradient
                colors={[
                  'rgba(255, 255, 255, 0)',
                  'rgba(255, 255, 255, 0.08)',
                  'rgba(255, 255, 255, 0)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </View>
        ) : null}

        <ElectronovaLogo
          variant="hero"
          size="md"
          seamlessFrame
          frameBorderColor="rgba(96, 165, 250, 0.35)"
          frameWrapper={(frameNode) => (
            <View style={styles.logoAuraContainer}>
              <Animated.View
                pointerEvents="none"
                style={[styles.logoElectricAura, auraAnimatedStyle]}
              >
                <Svg width="196" height="196" viewBox="0 0 196 196">
                  <Defs>
                    <RadialGradient
                      id="aboutHeroElectricAura"
                      cx="50%"
                      cy="50%"
                      r="50%"
                    >
                      <Stop
                        offset="0%"
                        stopColor="#3B82F6"
                        stopOpacity="0.52"
                      />
                      <Stop
                        offset="52%"
                        stopColor="#8B5CF6"
                        stopOpacity="0.28"
                      />
                      <Stop
                        offset="100%"
                        stopColor="#121318"
                        stopOpacity="0"
                      />
                    </RadialGradient>
                  </Defs>
                  <Circle
                    cx="98"
                    cy="98"
                    r="94"
                    fill="url(#aboutHeroElectricAura)"
                  />
                </Svg>
              </Animated.View>
              <Animated.View style={floatingLogoAnimatedStyle}>
                {frameNode}
              </Animated.View>
            </View>
          )}
          wordmarkWrapper={(wordmarkNode) => (
            <Animated.View
              style={[styles.fullWidth, staggeredTextAnimatedStyle]}
            >
              {wordmarkNode}
            </Animated.View>
          )}
        />

        <Animated.View
          style={[styles.heroCopyWrap, staggeredTextAnimatedStyle]}
        >
          <Typography
            variant="body"
            tone="secondary"
            align="center"
            style={styles.heroCopy}
          >
            {t('settings:about.heroCopy')}
          </Typography>
        </Animated.View>
      </AnimatedPressable>

      {/* Section 1: About ElectroNova Company & Core Feature Pillars */}
      <View style={[styles.sectionHeaderWrap, { alignItems: alignStart }]}>
        <Typography variant="sectionTitle" style={styles.fullWidth}>
          {t('settings:about.companySectionTitle')}
        </Typography>
      </View>

      <View style={styles.cardStack}>
        {/* Company Intro Card (Unified Borderless Surface, No Cluttered Pill Badge) */}
        <View style={[styles.unifiedCard, unifiedCardSurfaceStyle]}>
          <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: theme.colors.accentMuted },
              ]}
            >
              <Cpu size={20} color={theme.colors.accent} />
            </View>
            <View style={styles.pillarText}>
              <Typography variant="headline" numberOfLines={2}>
                {t('settings:about.companyTitle')}
              </Typography>
              <Typography variant="body" tone="secondary">
                {t('settings:about.companyDescription')}
              </Typography>
            </View>
          </View>
        </View>

        {/* Pillar 1: Remote Control from Anywhere (Differentiated by Vibrant Cyan/Blue Icon Tile) */}
        <View style={[styles.unifiedCard, unifiedCardSurfaceStyle]}>
          <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: 'rgba(41, 151, 255, 0.16)' },
              ]}
            >
              <Wifi size={20} color="#38BDF8" />
            </View>
            <View style={styles.pillarText}>
              <Typography variant="headline" numberOfLines={2}>
                {t('settings:about.remoteTitle')}
              </Typography>
              <Typography variant="body" tone="secondary">
                {t('settings:about.remoteDesc')}
              </Typography>
            </View>
          </View>
        </View>

        {/* Pillar 2: Electrical Safety First */}
        <View style={[styles.unifiedCard, unifiedCardSurfaceStyle]}>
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
        </View>

        {/* Pillar 3: Protected Ownership & Privacy */}
        <View style={[styles.unifiedCard, unifiedCardSurfaceStyle]}>
          <View style={[styles.pillarRow, { flexDirection: rowDirection }]}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: 'rgba(41, 151, 255, 0.14)' },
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
        </View>

        {/* Pillar 4: Seamless Arabic & English Experience */}
        <View style={[styles.unifiedCard, unifiedCardSurfaceStyle]}>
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
        </View>
      </View>

      {/* Section 2: Specifications & Engineering Certification */}
      <View style={[styles.sectionHeaderWrap, { alignItems: alignStart }]}>
        <Typography variant="sectionTitle" style={styles.fullWidth}>
          {t('settings:about.specsCardTitle')}
        </Typography>
      </View>

      <View style={[styles.unifiedCard, styles.specsCard, unifiedCardSurfaceStyle]}>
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
            {t('settings:about.specModelValue')}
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
            {t('settings:about.specFirmwareValue')}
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
        <View style={[styles.specRow, { flexDirection: rowDirection }]}>
          <Typography
            variant="small"
            tone="secondary"
            style={styles.specLabel}
          >
            {t('settings:settings.activeTransport')}
          </Typography>
          <Typography
            variant="small"
            tone="accent"
            align={specValueAlign}
            style={styles.specValue}
          >
            {t('settings:about.specTransportValue')}
          </Typography>
        </View>
      </View>

      {/* Section 3: Designed & Developed By (Compact & Unified Borderless Surface) */}
      <View style={[styles.sectionHeaderWrap, { alignItems: alignStart }]}>
        <Typography variant="sectionTitle" style={styles.fullWidth}>
          {t('settings:about.developerSectionTitle')}
        </Typography>
      </View>

      <View
        style={[
          styles.unifiedCard,
          styles.developerCard,
          unifiedCardSurfaceStyle,
        ]}
      >
        <View
          style={[styles.developerHeaderRow, { flexDirection: rowDirection }]}
        >
          <View
            style={[
              styles.developerIconBadge,
              { backgroundColor: theme.colors.accentMuted },
            ]}
          >
            <Code2 size={18} color={theme.colors.accent} />
          </View>
          <View style={[styles.developerTextCol, { alignItems: alignStart }]}>
            <Typography
              variant="subheadline"
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              allowFontScaling={false}
              style={styles.developerName}
            >
              {t('settings:about.developerCreditTitle')}
            </Typography>
            <Typography
              variant="caption"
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
          size="sm"
          fullWidth
          icon={<ExternalLink size={14} color={theme.colors.onAccent} />}
          onPress={() => {
            void handleOpenPortfolio();
          }}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullWidth: {
    width: '100%',
  },
  heroCard: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 22,
    alignItems: 'center',
    gap: 10,
  },
  shimmerClipOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shimmerStreakWrap: {
    position: 'absolute',
    width: 96,
    height: 440,
  },
  logoAuraContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  logoElectricAura: {
    position: 'absolute',
    width: 196,
    height: 196,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCopyWrap: {
    width: '100%',
    alignItems: 'center',
  },
  heroCopy: {
    maxWidth: 420,
    lineHeight: 22,
  },
  sectionHeaderWrap: {
    width: '100%',
    marginTop: 24,
    marginBottom: 12,
  },
  cardStack: {
    gap: 14,
  },
  unifiedCard: {
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 16,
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
    flexShrink: 0,
  },
  pillarText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  specsCard: {
    gap: 12,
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
    marginBottom: 20,
    gap: 12,
  },
  developerHeaderRow: {
    alignItems: 'center',
    gap: 12,
  },
  developerIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  developerTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  developerName: {
    width: '100%',
    fontSize: 16,
    lineHeight: 22,
  },
});