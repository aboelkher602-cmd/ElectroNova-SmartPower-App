import React from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Circle, Ellipse, Path, Polygon } from 'react-native-svg';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { getNativeDirectionStyle, getWebDirProp } from '../../utils/direction';
import { Typography } from './Typography';

const ELECTRONOVA_IMAGE = require('../../assets/electronova-logo.jpg');

export interface ElectronovaLogoProps {
  /**
   * - 'hero': Official Electronova logo artwork + split ELECTRO/NOVA wordmark + tagline
   * - 'badge': Compact horizontal EN emblem + ELECTRONOVA wordmark
   * - 'emblem': Precision vector EN orbital emblem (used in Empty States)
   */
  variant?: 'hero' | 'badge' | 'emblem';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showTagline?: boolean;
  /** Render the crisp high-DPI vector EN emblem on pure Obsidian canvas */
  useVectorMark?: boolean;
  /** Soft translucent glass frame that blends seamlessly into gradient hero cards */
  seamlessFrame?: boolean;
  /** Optional explicit border color override for the hero EN frame (e.g., 'rgba(96, 165, 250, 0.35)') */
  frameBorderColor?: string;
  /** Optional wrapper around the square EN logo frame (for floating motion & ambient electric aura) */
  frameWrapper?: (frameNode: React.ReactNode) => React.ReactNode;
  /** Optional wrapper around the ELECTRONOVA wordmark & subtitle (for staggered entrance animation) */
  wordmarkWrapper?: (wordmarkNode: React.ReactNode) => React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * Strategic Electronova Brand Identity Component
 * Tagline: "Engineering The Next Generation"
 */
export function ElectronovaLogo({
  variant = 'hero',
  size = 'md',
  showTagline = true,
  useVectorMark = false,
  seamlessFrame = false,
  frameBorderColor,
  frameWrapper,
  wordmarkWrapper,
  style,
}: ElectronovaLogoProps) {
  const theme = useTheme();
  const { isRTL } = useTranslation();

  if (variant === 'emblem') {
    const dim = size === 'sm' ? 40 : size === 'lg' ? 68 : 52;
    return (
      <View
        style={[
          styles.emblemBox,
          {
            width: dim,
            height: dim,
            borderRadius: dim * 0.3,
            backgroundColor: '#060A14',
            borderColor: theme.colors.electricBlue,
          },
          style,
        ]}
      >
        <ElectronovaVectorMark size={dim * 0.72} />
      </View>
    );
  }

  if (variant === 'badge') {
    const isSmall = size === 'sm';
    const isLarge = size === 'lg';
    const boxSize = isSmall ? 28 : isLarge ? 36 : 34;
    const markSize = isSmall ? 19 : isLarge ? 24 : 22;
    const wordFontSize = isSmall ? 11.5 : isLarge ? 13.5 : 13;

    return (
      <View
        {...getWebDirProp('ltr')}
        style={[
          styles.badgeRow,
          getNativeDirectionStyle('ltr'),
          { flexDirection: isRTL ? 'row-reverse' : 'row' },
          isSmall ? { gap: 7 } : isLarge ? { gap: 8 } : null,
          style,
        ]}
      >
        <View
          style={[
            styles.badgeMark,
            {
              width: boxSize,
              height: boxSize,
              borderRadius: isSmall ? 8 : isLarge ? 12 : 10,
              backgroundColor: '#06070A',
              borderColor: theme.isDark
                ? 'rgba(41, 151, 255, 0.75)'
                : theme.colors.electricBlue,
            },
          ]}
        >
          <ElectronovaVectorMark size={markSize} />
        </View>
        <View style={styles.wordmarkCol}>
          <Text
            allowFontScaling={false}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[
              styles.badgeWordmark,
              {
                fontSize: wordFontSize,
                color: theme.isDark ? '#FFFFFF' : '#0A1224',
              },
            ]}
          >
            ELECTRO
            <Text style={{ color: theme.colors.electricBlue }}>NOVA</Text>
          </Text>
          {showTagline ? (
            <Typography
              variant="mono"
              color={theme.colors.textTertiary}
              allowFontScaling={false}
              numberOfLines={1}
              style={styles.badgeTagline}
            >
              ENGINEERING THE NEXT GENERATION
            </Typography>
          ) : null}
        </View>
      </View>
    );
  }

  // 'hero' variant: seamless Obsidian card + crisp EN emblem + full ELECTRONOVA lockup
  const isCompactHero = size === 'xs';
  const imgSize =
    size === 'xs'
      ? 58
      : size === 'sm'
        ? 96
        : size === 'xl'
          ? 168
          : size === 'lg'
            ? 140
            : 124;
  const frameRadius = Math.round(imgSize * 0.25);

  const resolvedFrameBorder =
    frameBorderColor ??
    (seamlessFrame
      ? theme.isDark
        ? 'rgba(96, 165, 250, 0.35)'
        : theme.colors.borderSubtle
      : 'rgba(96, 165, 250, 0.35)');

  const frameElement = (
    <View
      style={[
        styles.heroFrame,
        isCompactHero ? { marginBottom: 0 } : null,
        {
          width: imgSize,
          height: imgSize,
          borderRadius: frameRadius,
          backgroundColor: seamlessFrame
            ? theme.isDark
              ? 'rgba(10, 12, 18, 0.35)'
              : 'rgba(255, 255, 255, 0.65)'
            : '#07101F',
          borderColor: resolvedFrameBorder,
        },
      ]}
    >
      {useVectorMark ? (
        <ElectronovaVectorMark size={imgSize * 0.72} />
      ) : (
        <Image
          source={ELECTRONOVA_IMAGE}
          fadeDuration={0}
          style={{
            width: '100%',
            height: '100%',
            borderRadius: Math.max(0, frameRadius - 1),
          }}
          resizeMode="cover"
          accessibilityLabel="Electronova — Engineering The Next Generation"
        />
      )}
    </View>
  );

  const wordmarkBlock = (
    <View
      style={[
        styles.heroTextStack,
        isCompactHero ? { gap: 3 } : null,
      ]}
    >
      <View style={styles.heroWordmarkWrap}>
        <Typography
          variant="monoLarge"
          color={theme.isDark ? '#F8FAFC' : '#0A1224'}
          align="center"
          numberOfLines={1}
          adjustsFontSizeToFit
          allowFontScaling={false}
          style={[
            styles.heroWordmark,
            isCompactHero ? { fontSize: 17, lineHeight: 21 } : null,
          ]}
        >
          ELECTRO
          <Text style={{ color: theme.colors.electricBlue }}>NOVA</Text>
        </Typography>
      </View>

      {showTagline ? (
        <Typography
          variant="mono"
          color={theme.colors.textSecondary}
          align="center"
          numberOfLines={1}
          adjustsFontSizeToFit
          allowFontScaling={false}
          style={[
            styles.heroTagline,
            isCompactHero ? { fontSize: 9, letterSpacing: 1.2 } : null,
          ]}
        >
          ENGINEERING THE NEXT GENERATION
        </Typography>
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        styles.heroContainer,
        isCompactHero ? { gap: 6 } : null,
        style,
      ]}
    >
      {frameWrapper ? frameWrapper(frameElement) : frameElement}
      {wordmarkWrapper ? wordmarkWrapper(wordmarkBlock) : wordmarkBlock}
    </View>
  );
}

/**
 * Vector reproduction of the Electronova EN monogram with the tilted Electric Blue electron orbit
 */
function ElectronovaVectorMark({ size = 36 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      {/* Three angled Metallic Silver E bars */}
      <Polygon points="14,19 30,19 27,25 11,25" fill="#DCE4F0" />
      <Polygon points="12,29 28,29 25,35 9,35" fill="#B8C7DC" />
      <Polygon points="10,39 26,39 23,45 7,45" fill="#94A7C4" />

      {/* Metallic Silver N */}
      <Path
        d="M 32 45 L 32 19 L 37 19 L 47 35 L 47 19 L 53 19 L 53 45 L 48 45 L 38 29 L 38 45 Z"
        fill="#CBD5E1"
      />

      {/* Tilted Electric Blue Orbital Arc */}
      <Ellipse
        cx="32"
        cy="32"
        rx="26"
        ry="12"
        transform="rotate(-26 32 32)"
        fill="none"
        stroke="#2997FF"
        strokeWidth="2.6"
      />

      {/* Glowing Electron Particle at Upper-Right Apex */}
      <Circle cx="52" cy="20" r="3.6" fill="#00E5FF" />
      <Circle cx="52" cy="20" r="1.8" fill="#FFFFFF" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  emblemBox: {
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  badgeMark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmarkCol: {
    flexShrink: 0,
    justifyContent: 'center',
  },
  badgeWordmark: {
    fontFamily:
      Platform.OS === 'web'
        ? '"IBM Plex Sans Arabic", sans-serif'
        : 'IBMPlexSansArabic_700Bold',
    fontSize: 13,
    lineHeight: 18,
    ...(Platform.OS === 'web' ? { fontWeight: '700' as const } : {}),
    ...(Platform.OS === 'android' ? { includeFontPadding: false } : {}),
    letterSpacing: Platform.OS === 'android' ? 0.5 : 1.0,
    textAlign: 'left',
    writingDirection: 'ltr',
  },
  badgeTagline: {
    fontSize: 8.5,
    letterSpacing: Platform.OS === 'android' ? 0.4 : 1.1,
    marginTop: 1,
  },
  heroContainer: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 16,
  },
  heroFrame: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 4,
  },
  heroTextStack: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroWordmarkWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  heroWordmark: {
    width: '100%',
    fontSize: 20,
    ...(Platform.OS === 'web' ? { fontWeight: '700' as const } : {}),
    letterSpacing: Platform.OS === 'android' ? 1.2 : 2.2,
    textAlign: 'center',
    writingDirection: 'ltr',
  },
  heroTagline: {
    width: '100%',
    fontSize: 10,
    letterSpacing: 1.6,
    textAlign: 'center',
    paddingHorizontal: 24,
  },
});
