import {
  AirVent,
  Coffee,
  Cpu,
  Fan,
  Gamepad2,
  LampDesk,
  Laptop,
  Lightbulb,
  Monitor,
  PlugZap,
  Printer,
  Refrigerator,
  Router,
  ShieldCheck,
  Speaker,
  Tv,
  type LucideProps,
} from 'lucide-react-native';
import React from 'react';
import type { ApplianceIconId } from '../../types';

const ICON_MAP: Record<ApplianceIconId, React.ComponentType<LucideProps>> = {
  monitor: Monitor,
  lamp: LampDesk,
  coffee: Coffee,
  fan: Fan,
  tv: Tv,
  speaker: Speaker,
  router: Router,
  laptop: Laptop,
  printer: Printer,
  gamepad: Gamepad2,
  plug: PlugZap,
  'air-vent': AirVent,
  refrigerator: Refrigerator,
  cpu: Cpu,
  lightbulb: Lightbulb,
  shield: ShieldCheck,
};

export interface ApplianceIconProps {
  name: ApplianceIconId;
  size?: number;
  color: string;
  strokeWidth?: number;
}

export function ApplianceIcon({
  name,
  size = 20,
  color,
  strokeWidth = 1.9,
}: ApplianceIconProps) {
  const IconComponent = ICON_MAP[name] ?? PlugZap;
  return <IconComponent size={size} color={color} strokeWidth={strokeWidth} />;
}
