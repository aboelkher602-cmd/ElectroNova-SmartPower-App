import React, { memo } from 'react';
import type { ApplianceIconId } from '../../types';
import { DeviceIcon3D } from '../illustrations/DeviceIcon3D';

export interface ApplianceIconProps {
  name: ApplianceIconId;
  size?: number;
  color?: string;
  accentColor?: string;
  isOn?: boolean;
  strokeWidth?: number;
  instanceId?: string;
}

/**
 * Memoized 3D hardware appliance illustration wrapper.
 */
export const ApplianceIcon = memo(function ApplianceIcon({
  name,
  size = 28,
  color = '#F59E0B',
  accentColor,
  isOn = true,
  instanceId,
}: ApplianceIconProps) {
  return (
    <DeviceIcon3D
      name={name}
      size={size}
      isOn={isOn}
      accentColor={accentColor ?? color}
      instanceId={instanceId}
    />
  );
});
