import React, { memo, useId } from 'react';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import type { ApplianceIconId } from '../../types';

export interface DeviceIcon3DProps {
  name: ApplianceIconId;
  size?: number;
  isOn?: boolean;
  accentColor?: string;
  instanceId?: string;
}

/**
 * Multi-layered 3D-style hardware illustration for smart power outlets.
 * Renders desaturated dark-metallic hardware when OFF, and illuminates
 * metallic highlights, screens/shades, and radial accent glow when ON.
 */
export const DeviceIcon3D = memo(function DeviceIcon3D({
  name,
  size = 28,
  isOn = false,
  accentColor = '#F59E0B',
  instanceId,
}: DeviceIcon3DProps) {
  const reactId = useId();
  const uid = (instanceId ?? reactId).replace(/[^a-zA-Z0-9_-]/g, '_');

  const metalTop = isOn ? '#6E7891' : '#434B5C';
  const metalMid = isOn ? '#3A4254' : '#282D3A';
  const metalBot = isOn ? '#1D212D' : '#151821';
  const bezelStroke = isOn ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.15)';
  const ledColor = isOn ? accentColor : '#333A4B';

  const stateKey = `${uid}_${isOn ? 'on' : 'off'}`;
  const idGlow = `d3d_glow_${stateKey}`;
  const idMetal = `d3d_metal_${stateKey}`;
  const idMetalH = `d3d_metalh_${stateKey}`;
  const idScreen = `d3d_scr_${stateKey}`;
  const idAccent = `d3d_acc_${stateKey}`;

  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" pointerEvents="none">
      <Defs>
        <RadialGradient id={idGlow} cx="50%" cy="50%" r="50%">
          <Stop
            offset="0%"
            stopColor={accentColor}
            stopOpacity={isOn ? '0.32' : '0'}
          />
          <Stop offset="50%" stopColor={accentColor} stopOpacity={isOn ? '0.10' : '0'} />
          <Stop offset="78%" stopColor={accentColor} stopOpacity="0" />
          <Stop offset="100%" stopColor={accentColor} stopOpacity="0" />
        </RadialGradient>

        <LinearGradient id={idMetal} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0%" stopColor={metalTop} />
          <Stop offset="50%" stopColor={metalMid} />
          <Stop offset="100%" stopColor={metalBot} />
        </LinearGradient>

        <LinearGradient id={idMetalH} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0%" stopColor={metalMid} />
          <Stop offset="45%" stopColor={metalTop} />
          <Stop offset="100%" stopColor={metalBot} />
        </LinearGradient>

        <LinearGradient id={idScreen} x1="0" y1="0" x2="1" y2="1">
          <Stop
            offset="0%"
            stopColor={isOn ? accentColor : '#1C2029'}
            stopOpacity={isOn ? '0.85' : '1'}
          />
          <Stop
            offset="55%"
            stopColor={isOn ? '#1E293B' : '#14171F'}
            stopOpacity="1"
          />
          <Stop
            offset="100%"
            stopColor={isOn ? '#0F172A' : '#0D0F14'}
            stopOpacity="1"
          />
        </LinearGradient>

        <LinearGradient id={idAccent} x1="0" y1="0" x2="0" y2="1">
          <Stop
            offset="0%"
            stopColor={isOn ? '#FFF3D1' : '#3C4352'}
            stopOpacity={isOn ? '0.95' : '1'}
          />
          <Stop
            offset="45%"
            stopColor={isOn ? accentColor : '#282E3A'}
            stopOpacity="1"
          />
          <Stop
            offset="100%"
            stopColor={isOn ? accentColor : '#1A1E26'}
            stopOpacity={isOn ? '0.65' : '1'}
          />
        </LinearGradient>
      </Defs>

      {/* Edge-free ambient radial glow when ON (Rect avoids Android SVG Circle anti-alias ring) */}
      {isOn ? <Rect x="0" y="0" width="48" height="48" fill={`url(#${idGlow})`} /> : null}

      {/* Soft 3D ground contact shadow */}
      <Ellipse cx="24" cy="41.5" rx="13" ry="2.6" fill="rgba(0,0,0,0.45)" />

      {renderDeviceShape(name, {
        isOn,
        accentColor,
        bezelStroke,
        ledColor,
        idMetal,
        idMetalH,
        idScreen,
        idAccent,
      })}
    </Svg>
  );
});

interface ShapeCtx {
  isOn: boolean;
  accentColor: string;
  bezelStroke: string;
  ledColor: string;
  idMetal: string;
  idMetalH: string;
  idScreen: string;
  idAccent: string;
}

function renderDeviceShape(name: ApplianceIconId, ctx: ShapeCtx) {
  const {
    isOn,
    accentColor,
    bezelStroke,
    ledColor,
    idMetal,
    idMetalH,
    idScreen,
    idAccent,
  } = ctx;

  switch (name) {
    case 'lamp':
    case 'lightbulb':
      return (
        <>
          {/* Warm downward light cone when ON */}
          {isOn ? (
            <Path
              d="M17 20 L31 20 L37 39 L11 39 Z"
              fill={accentColor}
              opacity={0.14}
            />
          ) : null}
          {/* Weighted metallic base */}
          <Ellipse
            cx="24"
            cy="39.5"
            rx="9.5"
            ry="2.8"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="0.9"
          />
          <Ellipse cx="24" cy="38.7" rx="5.5" ry="1.3" fill={bezelStroke} opacity={0.35} />
          {/* Articulated metallic stem & elbow */}
          <Path
            d="M24 38.5 L29 27 L24.5 16"
            stroke={`url(#${idMetalH})`}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <Circle cx="29" cy="27" r="2" fill={`url(#${idMetal})`} stroke={bezelStroke} strokeWidth="0.8" />
          {/* Lamp shade */}
          <Path
            d="M16.5 11.5 C16.5 9.5, 31.5 9.5, 31.5 11.5 L34.5 20.5 L13.5 20.5 Z"
            fill={`url(#${idAccent})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          {/* Top metallic cap */}
          <Rect
            x="21.5"
            y="8"
            width="5"
            height="3"
            rx="1.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="0.8"
          />
          {/* Glowing bulb rim */}
          <Ellipse
            cx="24"
            cy="20.5"
            rx="9.5"
            ry="2"
            fill={isOn ? '#FFF7DC' : '#1A1E26'}
            opacity={isOn ? 0.92 : 0.85}
          />
        </>
      );

    case 'monitor':
    case 'laptop':
      return (
        <>
          {/* Aluminum stand neck & foot */}
          <Path
            d="M20.5 34 L27.5 34 L28.5 39 L19.5 39 Z"
            fill={`url(#${idMetal})`}
          />
          <Rect
            x="15"
            y="38.5"
            width="18"
            height="2.6"
            rx="1.3"
            fill={`url(#${idMetalH})`}
            stroke={bezelStroke}
            strokeWidth="0.7"
          />
          {/* Display chassis */}
          <Rect
            x="7"
            y="10"
            width="34"
            height="24"
            rx="3.2"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          {/* Illuminated glass screen */}
          <Rect
            x="9.2"
            y="12"
            width="29.6"
            height="18.8"
            rx="1.6"
            fill={`url(#${idScreen})`}
          />
          {/* Subtle glass reflection sheen */}
          <Path
            d="M10 12.8 L22 12.8 L14 29 L10 29 Z"
            fill="rgba(255,255,255,0.09)"
          />
          {/* Chin status LED */}
          <Circle cx="24" cy="32.2" r="1" fill={ledColor} />
        </>
      );

    case 'speaker':
      return (
        <>
          {/* 3D matte speaker cabinet */}
          <Rect
            x="12"
            y="7.5"
            width="24"
            height="33"
            rx="4.2"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          {/* Inner chamfered baffle */}
          <Rect
            x="14.5"
            y="10"
            width="19"
            height="28"
            rx="2.6"
            fill="#12151C"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="0.7"
          />
          {/* Tweeter dome */}
          <Circle
            cx="24"
            cy="15.5"
            r="3.2"
            fill={`url(#${idMetalH})`}
            stroke={bezelStroke}
            strokeWidth="0.8"
          />
          <Circle cx="24" cy="15.5" r="1.2" fill={isOn ? accentColor : '#1D222C'} />
          {/* Woofer surround & metallic cone */}
          <Circle
            cx="24"
            cy="28"
            r="7.4"
            fill="#181C24"
            stroke={isOn ? accentColor : 'rgba(255,255,255,0.14)'}
            strokeOpacity={isOn ? 0.65 : 1}
            strokeWidth="1.2"
          />
          <Circle cx="24" cy="28" r="5.2" fill={`url(#${idMetal})`} />
          {/* Metallic dust cap */}
          <Circle
            cx="24"
            cy="28"
            r="2.2"
            fill={isOn ? accentColor : '#2E3440'}
            opacity={isOn ? 0.85 : 1}
          />
        </>
      );

    case 'coffee':
      return (
        <>
          {/* Brushed steel machine body */}
          <Path
            d="M12 10 C12 8.6, 13.2 7.5, 14.6 7.5 L33.4 7.5 C34.8 7.5, 36 8.6, 36 10 L36 39.5 C36 40.3, 35.3 41, 34.5 41 L13.5 41 C12.7 41, 12 40.3, 12 39.5 Z"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          {/* Upper brew head overhang */}
          <Rect
            x="12"
            y="7.5"
            width="24"
            height="9"
            rx="2.5"
            fill={`url(#${idMetalH})`}
            stroke={bezelStroke}
            strokeWidth="0.9"
          />
          {/* Recessed brew bay */}
          <Rect x="15" y="16.5" width="18" height="19.5" rx="2" fill="#0D0F14" />
          {/* Carafe handle */}
          <Path
            d="M30.5 23.5 C33.2 23.5, 33.2 31.5, 30.5 31.5"
            stroke={`url(#${idMetalH})`}
            strokeWidth="1.8"
            fill="none"
          />
          {/* Glass carafe */}
          <Path
            d="M17.5 22 L30.5 22 L31.2 33.5 C31.2 34.6, 30.3 35.5, 29.2 35.5 L18.8 35.5 C17.7 35.5, 16.8 34.6, 16.8 33.5 Z"
            fill="#1D222C"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="0.8"
          />
          {/* Warm coffee liquid */}
          <Path
            d="M17.4 27.5 L30.6 27.5 L30.9 33.5 C30.9 34.3, 30.2 35, 29.3 35 L18.7 35 C17.8 35, 17.1 34.3, 17.1 33.5 Z"
            fill={isOn ? accentColor : '#2B221D'}
            opacity={isOn ? 0.72 : 0.8}
          />
          {/* Status LED on brew head */}
          <Circle cx="24" cy="12" r="1.6" fill={ledColor} />
          {/* Subtle drip tray grate */}
          <Rect x="14.5" y="36.5" width="19" height="2.4" rx="1" fill={`url(#${idMetalH})`} />
        </>
      );

    case 'router':
      return (
        <>
          {/* Dual metallic antennas */}
          <Line
            x1="15"
            y1="24"
            x2="12"
            y2="10"
            stroke={`url(#${idMetalH})`}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <Line
            x1="33"
            y1="24"
            x2="36"
            y2="10"
            stroke={`url(#${idMetalH})`}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <Circle cx="12" cy="10" r="1.5" fill={isOn ? accentColor : '#475569'} />
          <Circle cx="36" cy="10" r="1.5" fill={isOn ? accentColor : '#475569'} />
          {/* Router body */}
          <Rect
            x="8"
            y="24"
            width="32"
            height="13.5"
            rx="3.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          {/* Front LED strip */}
          <Rect x="11.5" y="29" width="25" height="3.6" rx="1.8" fill="#0B0D12" />
          <Circle cx="15" cy="30.8" r="1.1" fill={ledColor} />
          <Circle cx="19.5" cy="30.8" r="1.1" fill={ledColor} />
          <Circle cx="24" cy="30.8" r="1.1" fill={ledColor} />
          <Circle cx="32.5" cy="30.8" r="1.1" fill={isOn ? '#10B981' : '#2E3440'} />
        </>
      );

    case 'tv':
      return (
        <>
          {/* Dual metallic feet */}
          <Line x1="15" y1="34" x2="12.5" y2="39.5" stroke={`url(#${idMetalH})`} strokeWidth="2.2" strokeLinecap="round" />
          <Line x1="33" y1="34" x2="35.5" y2="39.5" stroke={`url(#${idMetalH})`} strokeWidth="2.2" strokeLinecap="round" />
          {/* Widescreen bezel */}
          <Rect
            x="6"
            y="12"
            width="36"
            height="22"
            rx="2.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          <Rect x="7.8" y="13.8" width="32.4" height="18.4" rx="1.2" fill={`url(#${idScreen})`} />
          <Path d="M8.5 14.5 L20 14.5 L12 31 L8.5 31 Z" fill="rgba(255,255,255,0.08)" />
          <Circle cx="24" cy="33.1" r="0.9" fill={ledColor} />
        </>
      );

    case 'fan':
    case 'air-vent':
      return (
        <>
          {/* Stand & base */}
          <Rect x="22" y="29" width="4" height="9" rx="1.5" fill={`url(#${idMetalH})`} />
          <Ellipse
            cx="24"
            cy="39"
            rx="9"
            ry="2.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="0.9"
          />
          {/* Circular fan shroud */}
          <Circle
            cx="24"
            cy="20.5"
            r="12"
            fill="#12151C"
            stroke={isOn ? accentColor : bezelStroke}
            strokeOpacity={isOn ? 0.7 : 1}
            strokeWidth="1.4"
          />
          {/* Sculpted blades */}
          <Path
            d="M24 20.5 C21 15, 24 10.5, 27.5 12 C29.5 13.5, 27 18, 24 20.5 Z"
            fill={`url(#${idMetalH})`}
          />
          <Path
            d="M24 20.5 C29.5 18.5, 33.5 22, 31.5 25.5 C29.5 27.5, 26 24.5, 24 20.5 Z"
            fill={`url(#${idMetalH})`}
          />
          <Path
            d="M24 20.5 C20 25, 15.5 24, 16 20 C16.5 17, 21 18.5, 24 20.5 Z"
            fill={`url(#${idMetalH})`}
          />
          {/* Center hub */}
          <Circle cx="24" cy="20.5" r="2.8" fill={`url(#${idAccent})`} stroke={bezelStroke} strokeWidth="0.8" />
        </>
      );

    case 'refrigerator':
      return (
        <>
          <Rect
            x="13"
            y="8"
            width="22"
            height="32"
            rx="3.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          <Line x1="13.5" y1="21" x2="34.5" y2="21" stroke="#0B0D12" strokeWidth="1.4" />
          <Rect x="16" y="13" width="2" height="5" rx="1" fill={bezelStroke} />
          <Rect x="16" y="24" width="2" height="8" rx="1" fill={bezelStroke} />
          <Circle cx="30.5" cy="12" r="1.3" fill={ledColor} />
        </>
      );

    case 'gamepad':
      return (
        <>
          <Path
            d="M13 17.5 C10 17.5, 8 21, 7.5 28.5 C7.2 32.5, 10.5 34.5, 13.5 31.5 L17 27.5 L31 27.5 L34.5 31.5 C37.5 34.5, 40.8 32.5, 40.5 28.5 C40 21, 38 17.5, 35 17.5 Z"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          <Rect x="13.5" y="21" width="5" height="1.8" rx="0.9" fill={bezelStroke} />
          <Rect x="15.1" y="19.4" width="1.8" height="5" rx="0.9" fill={bezelStroke} />
          <Circle cx="32.5" cy="20.5" r="1.4" fill={ledColor} />
          <Circle cx="35" cy="23" r="1.4" fill={isOn ? '#10B981' : '#2E3440'} />
          <Circle cx="24" cy="22.5" r="1.6" fill={ledColor} />
        </>
      );

    case 'printer':
      return (
        <>
          <Rect
            x="14"
            y="9"
            width="20"
            height="9"
            rx="1.5"
            fill="#CBD5E1"
            opacity={isOn ? 0.9 : 0.45}
          />
          <Rect
            x="8.5"
            y="16.5"
            width="31"
            height="16.5"
            rx="3.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          <Rect x="14" y="27" width="20" height="11" rx="1.5" fill="#0F1218" stroke={bezelStroke} strokeWidth="0.7" />
          <Circle cx="34.5" cy="21" r="1.4" fill={ledColor} />
        </>
      );

    case 'cpu':
      return (
        <>
          <Rect
            x="13"
            y="8.5"
            width="22"
            height="31"
            rx="3.5"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          <Rect x="16.5" y="12.5" width="15" height="3" rx="1.2" fill="#0B0D12" />
          <Rect x="16.5" y="17.5" width="15" height="3" rx="1.2" fill="#0B0D12" />
          <Circle cx="24" cy="31" r="4" fill="#12151C" stroke={ledColor} strokeWidth="1.5" />
          <Circle cx="24" cy="31" r="1.4" fill={ledColor} />
        </>
      );

    case 'shield':
      return (
        <>
          <Path
            d="M24 8.5 L37 13.5 L37 23.5 C37 31.5, 31 36.8, 24 39.5 C17 36.8, 11 31.5, 11 23.5 L11 13.5 Z"
            fill={`url(#${idMetal})`}
            stroke={isOn ? accentColor : bezelStroke}
            strokeWidth="1.2"
          />
          <Path
            d="M19 24 L22.5 27.5 L30 19.5"
            stroke={isOn ? accentColor : '#64748B'}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      );

    case 'plug':
    default:
      return (
        <>
          {/* Machined smart plug body */}
          <Rect
            x="13"
            y="14"
            width="22"
            height="22"
            rx="6"
            fill={`url(#${idMetal})`}
            stroke={bezelStroke}
            strokeWidth="1"
          />
          {/* Prongs */}
          <Rect x="18" y="8.5" width="3" height="6" rx="1.2" fill={`url(#${idMetalH})`} />
          <Rect x="27" y="8.5" width="3" height="6" rx="1.2" fill={`url(#${idMetalH})`} />
          {/* Glowing center button */}
          <Circle
            cx="24"
            cy="25"
            r="5.5"
            fill="#12151C"
            stroke={ledColor}
            strokeWidth="1.5"
          />
          <Circle cx="24" cy="25" r="2.2" fill={ledColor} />
        </>
      );
  }
}
