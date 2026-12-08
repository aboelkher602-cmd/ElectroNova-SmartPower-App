import { translate } from '../i18n';
import type {
  ActivityEvent,
  ApplianceCategory,
  ApplianceIconId,
  AutomationRule,
  DeviceInfo,
  Outlet,
  SimulationConfig,
  Weekday,
} from '../types';

export const APP_VERSION = '2.0.0';

export interface ApplianceIconOption {
  id: ApplianceIconId;
  label: string;
  defaultCategory: ApplianceCategory;
}

export const APPLIANCE_ICON_OPTIONS: ApplianceIconOption[] = [
  { id: 'monitor', label: 'Display', defaultCategory: 'Workstation' },
  { id: 'laptop', label: 'Computer', defaultCategory: 'Workstation' },
  { id: 'cpu', label: 'Hardware', defaultCategory: 'Workstation' },
  { id: 'lamp', label: 'Desk Lamp', defaultCategory: 'Lighting' },
  { id: 'lightbulb', label: 'Ambient Light', defaultCategory: 'Lighting' },
  { id: 'coffee', label: 'Espresso', defaultCategory: 'Kitchen' },
  { id: 'refrigerator', label: 'Mini Fridge', defaultCategory: 'Kitchen' },
  { id: 'fan', label: 'Air Fan', defaultCategory: 'Climate' },
  { id: 'air-vent', label: 'Purifier', defaultCategory: 'Climate' },
  { id: 'speaker', label: 'Audio Rig', defaultCategory: 'Audio' },
  { id: 'tv', label: 'Television', defaultCategory: 'Entertainment' },
  { id: 'gamepad', label: 'Console', defaultCategory: 'Entertainment' },
  { id: 'router', label: 'Network Hub', defaultCategory: 'Networking' },
  { id: 'printer', label: 'Printer', defaultCategory: 'Workstation' },
  { id: 'shield', label: 'Protected', defaultCategory: 'General' },
  { id: 'plug', label: 'Universal', defaultCategory: 'General' },
];

export const APPLIANCE_CATEGORIES: ApplianceCategory[] = [
  'Workstation',
  'Lighting',
  'Audio',
  'Networking',
  'Climate',
  'Kitchen',
  'Entertainment',
  'General',
];

export const ALL_WEEKDAYS: Weekday[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
];

export const DEFAULT_DEVICE_INFO: DeviceInfo = {
  id: 'sp-strip-s4-01',
  name: translate('common:defaults.deviceName'),
  room: translate('common:defaults.roomName'),
  model: 'SmartPower S4 Matte',
  serialNumber: 'SP4-26A9-0418',
  firmwareVersion: 'v2.4.0',
  hardwareRevision: 'Rev 2.1',
  networkName: '',
  ipAddress: '',
  signalStrength: 'Offline',
  transportMode: 'hardware-smartnest',
};

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  offlineMode: false,
  failNextCommand: false,
  alwaysFailCommands: false,
  latencyMs: 0,
};

export function createInitialOutlets(): Outlet[] {
  const now = Date.now();
  return [
    {
      id: 'outlet-1',
      channelNumber: 1,
      order: 0,
      isConfigured: true,
      name: translate('common:defaults.outlet1Name'),
      category: 'Lighting',
      icon: 'lamp',
      accentColor: 'amber',
      isOn: true,
      commandStatus: 'idle',
      lastError: null,
      lastChangedAt: new Date(now - 1000 * 60 * 14).toISOString(),
      settings: {
        confirmBeforeOff: false,
        protectedFromMasterOff: false,
        powerRestoreBehavior: 'last-state',
      },
    },
    {
      id: 'outlet-2',
      channelNumber: 2,
      order: 1,
      isConfigured: false,
      name: '',
      category: 'General',
      icon: 'plug',
      accentColor: 'amber',
      isOn: false,
      commandStatus: 'idle',
      lastError: null,
      lastChangedAt: new Date(now - 1000 * 60 * 42).toISOString(),
      settings: {
        confirmBeforeOff: false,
        protectedFromMasterOff: false,
        powerRestoreBehavior: 'always-off',
      },
    },
    {
      id: 'outlet-3',
      channelNumber: 3,
      order: 2,
      isConfigured: false,
      name: '',
      category: 'General',
      icon: 'plug',
      accentColor: 'amber',
      isOn: false,
      commandStatus: 'idle',
      lastError: null,
      lastChangedAt: new Date(now - 1000 * 60 * 125).toISOString(),
      settings: {
        confirmBeforeOff: false,
        protectedFromMasterOff: false,
        powerRestoreBehavior: 'always-off',
      },
    },
    {
      id: 'outlet-4',
      channelNumber: 4,
      order: 3,
      isConfigured: false,
      name: '',
      category: 'General',
      icon: 'plug',
      accentColor: 'amber',
      isOn: false,
      commandStatus: 'idle',
      lastError: null,
      lastChangedAt: new Date(now - 1000 * 60 * 310).toISOString(),
      settings: {
        confirmBeforeOff: false,
        protectedFromMasterOff: false,
        powerRestoreBehavior: 'always-off',
      },
    },
  ];
}

export function createInitialDemoActivityEvents(): ActivityEvent[] {
  const now = Date.now();
  const o1 = translate('common:defaults.outlet1Name');
  const ch1 = translate('common:channel.code', { number: 1 });

  return [
    {
      id: 'demo-evt-1',
      source: 'demo',
      type: 'connection_changed',
      outcome: 'success',
      title: translate('dashboard:activity.events.simOnlineTitle'),
      description: translate('dashboard:activity.events.simOnlineDesc'),
      timestamp: new Date(now - 1000 * 60 * 3).toISOString(),
    },
    {
      id: 'demo-evt-2',
      source: 'demo',
      type: 'outlet_on',
      outcome: 'success',
      title: translate('dashboard:activity.events.outletTurnedOnTitle', {
        name: o1,
      }),
      description: translate('dashboard:activity.events.outletEnergizedDesc', {
        channel: ch1,
      }),
      timestamp: new Date(now - 1000 * 60 * 14).toISOString(),
      outletId: 'outlet-1',
      channelNumber: 1,
    },
  ];
}

export function createInitialPreviewAutomations(): AutomationRule[] {
  return [
    {
      id: 'auto-preview-1',
      name: translate('dashboard:automation.sample1Name'),
      description: translate('dashboard:automation.sample1Desc'),
      isPreview: true,
      enabled: true,
      targetType: 'outlet',
      targetOutletId: 'outlet-1',
      action: 'turn_on',
      time: '08:30',
      days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'],
    },
  ];
}
