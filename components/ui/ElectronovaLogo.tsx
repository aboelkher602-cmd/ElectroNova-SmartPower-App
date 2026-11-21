import React from 'react';
import {
  Image,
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

// eslint-disable-next-line @typescript-eslint/no-require-imports
const ELECTRONOVA_IMAGE = require('../../assets/electronova-logo.jpg');

export interface ElectronovaLogoProps {
  /**
   * - 'hero': Official Electronova logo artwork + split ELECTRO/NOVA wordmark + tagline
   * - 'badge': Compact horizontal EN emblem + ELECTRONOVA wordmark
   * - 'emblem': Precision vector EN orbital emblem (used in Empty States)
   */
  variant?: 'hero' | 'badge' | 'emblem';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  /** Render the crisp high-DPI vector EN emblem on pure Obsidian canvas */
  useVectorMark?: boolean;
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
          <View
            {...getWebDirProp('ltr')}
            style={[styles.wordmarkInline, getNativeDirectionStyle('ltr')]}
          >
            <Typography
              variant="mono"
              color={theme.isDark ? '#FFFFFF' : '#0A1224'}
              style={[styles.badgeWordElectro, { fontSize: wordFontSize }]}
            >
              ELECTRO
            </Typography>
            <Typography
              variant="mono"
              color={theme.colors.electricBlue}
              style={[styles.badgeWordNova, { fontSize: wordFontSize }]}
            >
              NOVA
            </Typography>
          </View>
          {showTagline ? (
            <Typography
              variant="mono"
              color={theme.colors.textTertiary}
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
  const imgSize = size === 'sm' ? 96 : size === 'lg' ? 160 : 132;
  const frameRadius = Math.round(imgSize * 0.24);

  return (
    <View style={[styles.heroContainer, style]}>
      <View
        style={[
          styles.heroFrame,
          {
            width: imgSize,
            height: imgSize,
            borderRadius: frameRadius,
            backgroundColor: '#07090E',
            borderColor: 'rgba(56, 189, 248, 0.35)',
          },
        ]}
      >
        {useVectorMark ? (
          <ElectronovaVectorMark size={imgSize * 0.72} />
        ) : (
          <Image
            source={ELECTRONOVA_IMAGE}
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

      <View style={styles.heroWordmarkWrap}>
        <Typography
          variant="monoLarge"
          color={theme.isDark ? '#F8FAFC' : '#0A1224'}
          align="center"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={styles.heroWordmark}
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
          style={styles.heroTagline}
        >
          ENGINEERING THE NEXT GENERATION
        </Typography>
      ) : null}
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
    justifyContent: 'center',
  },
  wordmarkInline: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgeWordElectro: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
    writingDirection: 'ltr',
  },
  badgeWordNova: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
    writingDirection: 'ltr',
  },
  badgeTagline: {
    fontSize: 8.5,
    letterSpacing: 1.1,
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
  heroWordmarkWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  heroWordmark: {
    width: '100%',
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 2.2,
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
