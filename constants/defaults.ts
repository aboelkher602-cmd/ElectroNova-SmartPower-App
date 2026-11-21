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
  name: 'مشترك مكتب الاستوديو',
  room: 'مساحة العمل',
  model: 'SmartPower S4 Matte',
  serialNumber: 'SP4-26A9-0418',
  firmwareVersion: 'v1.4.2 (Mock)',
  hardwareRevision: 'Rev 2.1',
  networkName: 'Studio-5G-Local',
  ipAddress: '192.168.1.42',
  signalStrength: 'Excellent',
  transportMode: 'local-mock',
};

export const DEFAULT_SIMULATION_CONFIG: SimulationConfig = {
  offlineMode: false,
  failNextCommand: false,
  alwaysFailCommands: false,
  latencyMs: 45,
};

export function createInitialOutlets(): Outlet[] {
  const now = Date.now();
  return [
    {
      id: 'outlet-1',
      channelNumber: 1,
      order: 0,
      name: translate('common:defaults.outlet1Name'),
      category: 'Workstation',
      icon: 'monitor',
      accentColor: 'cyan',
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
      name: translate('common:defaults.outlet2Name'),
      category: 'Lighting',
      icon: 'lamp',
      accentColor: 'amber',
      isOn: true,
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
      name: translate('common:defaults.outlet3Name'),
      category: 'Audio',
      icon: 'speaker',
      accentColor: 'emerald',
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
      name: translate('common:defaults.outlet4Name'),
      category: 'Networking',
      icon: 'router',
      accentColor: 'cobalt',
      isOn: true,
      commandStatus: 'idle',
      lastError: null,
      lastChangedAt: new Date(now - 1000 * 60 * 310).toISOString(),
      settings: {
        confirmBeforeOff: true,
        protectedFromMasterOff: true,
        powerRestoreBehavior: 'always-on',
      },
    },
  ];
}

export function createInitialDemoActivityEvents(): ActivityEvent[] {
  const now = Date.now();
  const o1 = translate('common:defaults.outlet1Name');
  const o2 = translate('common:defaults.outlet2Name');
  const o3 = translate('common:defaults.outlet3Name');
  const ch1 = translate('common:channel.code', { number: 1 });
  const ch2 = translate('common:channel.code', { number: 2 });
  const ch3 = translate('common:channel.code', { number: 3 });

  return [
    {
      id: 'demo-evt-1',
      source: 'demo',
      type: 'sync',
      outcome: 'success',
      title: translate('dashboard:activity.events.syncSuccessTitle'),
      description: translate('dashboard:activity.events.syncSuccessDesc'),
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
    {
      id: 'demo-evt-3',
      source: 'demo',
      type: 'outlet_on',
      outcome: 'success',
      title: translate('dashboard:activity.events.outletTurnedOnTitle', {
        name: o2,
      }),
      description: translate('dashboard:activity.events.outletEnergizedDesc', {
        channel: ch2,
      }),
      timestamp: new Date(now - 1000 * 60 * 42).toISOString(),
      outletId: 'outlet-2',
      channelNumber: 2,
    },
    {
      id: 'demo-evt-4',
      source: 'demo',
      type: 'outlet_off',
      outcome: 'success',
      title: translate('dashboard:activity.events.outletTurnedOffTitle', {
        name: o3,
      }),
      description: translate('dashboard:activity.events.outletStandbyDesc', {
        channel: ch3,
      }),
      timestamp: new Date(now - 1000 * 60 * 125).toISOString(),
      outletId: 'outlet-3',
      channelNumber: 3,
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
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    },
    {
      id: 'auto-preview-2',
      name: translate('dashboard:automation.sample2Name'),
      description: translate('dashboard:automation.sample2Desc'),
      isPreview: true,
      enabled: true,
      targetType: 'outlet',
      targetOutletId: 'outlet-2',
      action: 'turn_on',
      time: '18:15',
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    },
    {
      id: 'auto-preview-3',
      name: translate('dashboard:automation.sample3Name'),
      description: translate('dashboard:automation.sample3Desc'),
      isPreview: true,
      enabled: false,
      targetType: 'master',
      action: 'turn_off',
      time: '23:30',
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    },
  ];
}
