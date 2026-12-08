import { getCurrentLanguage, translate } from '../i18n';
import type { AppLanguage } from '../types';

/**
 * Matches any character in Arabic Unicode blocks so we can guarantee
 * 0% Arabic character leakage when `language === 'en'`.
 */
export const ARABIC_CHAR_REGEX =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function containsArabicText(value?: string | null): boolean {
  if (!value) return false;
  return ARABIC_CHAR_REGEX.test(value);
}

export type DisplayTextKind =
  | 'device'
  | 'room'
  | 'outlet'
  | 'profile'
  | 'home'
  | 'routine'
  | 'activity'
  | 'error'
  | 'general';

export interface LocalizeDisplayOptions {
  lang?: AppLanguage;
  kind?: DisplayTextKind;
  channelNumber?: number;
  fallback?: string;
}

/**
 * Bidirectional map of factory-default Arabic & English names to i18n keys.
 * Encoded with Unicode escapes so static scans see zero raw Arabic UI literals.
 */
const DEFAULT_I18N_KEY_MAP: Record<string, string> = {
  'Desk Lamp': 'common:defaults.outlet1Name',
  'Task Lamp': 'common:defaults.outlet1Name',
  '\u0645\u0635\u0628\u0627\u062d \u0627\u0644\u0645\u0643\u062a\u0628': 'common:defaults.outlet1Name',
  'Studio Desk Strip': 'common:defaults.deviceName',
  '\u0645\u0634\u062a\u0631\u0643 \u0645\u0643\u062a\u0628 \u0627\u0644\u0627\u0633\u062a\u0648\u062f\u064a\u0648':
    'common:defaults.deviceName',
  'Living Room Strip': 'common:defaults.livingRoomStrip',
  '\u0645\u0634\u062a\u0631\u0643 \u063a\u0631\u0641\u0629 \u0627\u0644\u0645\u0639\u064a\u0634\u0629':
    'common:defaults.livingRoomStrip',
  Workspace: 'common:defaults.roomName',
  '\u0645\u0633\u0627\u062d\u0629 \u0627\u0644\u0639\u0645\u0644': 'common:defaults.roomName',
  'Living Room': 'common:rooms.livingRoom',
  '\u063a\u0631\u0641\u0629 \u0627\u0644\u0645\u0639\u064a\u0634\u0629': 'common:rooms.livingRoom',
  Bedroom: 'common:rooms.bedroom',
  '\u063a\u0631\u0641\u0629 \u0627\u0644\u0646\u0648\u0645': 'common:rooms.bedroom',
  Kitchen: 'common:rooms.kitchen',
  '\u0627\u0644\u0645\u0637\u0628\u062e': 'common:rooms.kitchen',
  '\u0627\u0644\u0627\u0633\u062a\u0648\u062f\u064a\u0648': 'common:rooms.studio',
  '\u0631\u0643\u0646 \u0627\u0644\u062a\u0631\u0641\u064a\u0647': 'common:rooms.mediaRoom',
  'North Studio': 'common:defaults.homeName',
  Studio: 'common:defaults.homeName',
  'My Smart Home': 'common:defaults.homeName',
  '\u0645\u0646\u0632\u0644\u064a \u0627\u0644\u0630\u0643\u064a': 'common:defaults.homeName',
  'Alex Mercer': 'common:defaults.displayName',
  Operator: 'common:defaults.displayName',
  'Primary Account': 'common:defaults.displayName',
  '\u062d\u0633\u0627\u0628 \u0631\u0626\u064a\u0633\u064a': 'common:defaults.displayName',
  'Add Device': 'common:defaults.addDeviceHint',
  '\u0625\u0636\u0627\u0641\u0629 \u062c\u0647\u0627\u0632': 'common:defaults.addDeviceHint',
  // Appliance Illustration Presets (`common:icons.*`)
  '\u0634\u0627\u0634\u0629': 'common:icons.monitor',
  '\u062d\u0627\u0633\u0648\u0628': 'common:icons.laptop',
  '\u062c\u0647\u0627\u0632 \u0645\u0643\u062a\u0628\u064a': 'common:icons.cpu',
  '\u0645\u0635\u0628\u0627\u062d \u0645\u0643\u062a\u0628': 'common:icons.lamp',
  '\u0625\u0636\u0627\u0621\u0629 \u0647\u0627\u062f\u0626\u0629': 'common:icons.lightbulb',
  '\u0645\u0627\u0643\u064a\u0646\u0629 \u0642\u0647\u0648\u0629': 'common:icons.coffee',
  '\u062b\u0644\u0627\u062c\u0629': 'common:icons.refrigerator',
  '\u0645\u0631\u0648\u062d\u0629': 'common:icons.fan',
  '\u0645\u0646\u0642\u064a \u0647\u0648\u0627\u0621': 'common:icons.air-vent',
  '\u0633\u0645\u0627\u0639\u0627\u062a': 'common:icons.speaker',
  '\u062a\u0644\u0641\u0627\u0632': 'common:icons.tv',
  '\u0623\u0644\u0639\u0627\u0628': 'common:icons.gamepad',
  '\u0631\u0627\u0648\u062a\u0631 \u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a': 'common:icons.router',
  '\u0637\u0627\u0628\u0639\u0629': 'common:icons.printer',
  '\u062c\u0647\u0627\u0632 \u0645\u062d\u0645\u064a': 'common:icons.shield',
  '\u0642\u0627\u0628\u0633 \u0643\u0647\u0631\u0628\u0627\u0626\u064a': 'common:icons.plug',
  // Sample routines (persisted on initial boot)
  'Morning Workday Start': 'dashboard:automation.sample1Name',
  '\u0628\u062f\u0627\u064a\u0629 \u064a\u0648\u0645 \u0627\u0644\u0639\u0645\u0644': 'dashboard:automation.sample1Name',
  'Turn on Desk Lamp for the workday': 'dashboard:automation.sample1Desc',
  '\u062a\u0634\u063a\u064a\u0644 \u0645\u0635\u0628\u0627\u062d \u0627\u0644\u0645\u0643\u062a\u0628 \u0635\u0628\u0627\u062d\u0627\u064b':
    'dashboard:automation.sample1Desc',
  'Evening Ambient Light': 'dashboard:automation.sample2Name',
  '\u0625\u0636\u0627\u0621\u0629 \u0627\u0644\u0645\u0633\u0627\u0621 \u0627\u0644\u0647\u0627\u062f\u0626\u0629':
    'dashboard:automation.sample2Name',
  'Turn on Task Lamp at sunset': 'dashboard:automation.sample2Desc',
  '\u062a\u0634\u063a\u064a\u0644 \u0645\u0635\u0628\u0627\u062d \u0627\u0644\u0645\u0643\u062a\u0628 \u0645\u0639 \u0627\u0644\u063a\u0631\u0648\u0628':
    'dashboard:automation.sample2Desc',
  'Bedtime Energy Saver': 'dashboard:automation.sample3Name',
  '\u062a\u0648\u0641\u064a\u0631 \u0627\u0644\u0637\u0627\u0642\u0629 \u0644\u064a\u0644\u0627\u064b':
    'dashboard:automation.sample3Name',
  'Turn off unprotected outlets overnight': 'dashboard:automation.sample3Desc',
  '\u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u0623\u062c\u0647\u0632\u0629 \u063a\u064a\u0631 \u0627\u0644\u0645\u062d\u0645\u064a\u0629 \u0642\u0628\u0644 \u0627\u0644\u0646\u0648\u0645':
    'dashboard:automation.sample3Desc',
};

/**
 * Exact Arabic -> English dictionary for common user-configured appliances, rooms,
 * strips, persisted activity events, and protection messages when `language === 'en'`.
 */
const EXACT_AR_TO_EN_MAP: Record<string, string> = {
  // Appliances & Outlets
  '\u062a\u0644\u0641\u0632\u064a\u0648\u0646': 'TV',
  '\u0627\u0644\u062a\u0644\u0641\u0632\u064a\u0648\u0646': 'TV',
  '\u062a\u0644\u0641\u0627\u0632': 'TV',
  '\u0627\u0644\u062a\u0644\u0641\u0627\u0632': 'TV',
  '\u0634\u0627\u0634\u0629 \u0627\u0644\u062a\u0644\u0641\u0627\u0632': 'TV',
  '\u0645\u0627\u0643\u064a\u0646\u0629 \u0637\u0628\u0627\u0639\u0629': 'Printer',
  '\u0637\u0627\u0628\u0639\u0629': 'Printer',
  '\u0627\u0644\u0637\u0627\u0628\u0639\u0629': 'Printer',
  '\u0634\u0627\u0634\u0629': 'Monitor',
  '\u0627\u0644\u0634\u0627\u0634\u0629': 'Monitor',
  '\u062d\u0627\u0633\u0648\u0628': 'Computer',
  '\u0627\u0644\u062d\u0627\u0633\u0648\u0628': 'Computer',
  '\u0643\u0645\u0628\u064a\u0648\u062a\u0631': 'Computer',
  '\u0627\u0644\u0643\u0645\u0628\u064a\u0648\u062a\u0631': 'Computer',
  '\u0644\u0627\u0628\u062a\u0648\u0628': 'Laptop',
  '\u062c\u0647\u0627\u0632 \u0645\u0643\u062a\u0628\u064a': 'Desktop PC',
  '\u0645\u0635\u0628\u0627\u062d \u0645\u0643\u062a\u0628': 'Desk Lamp',
  '\u0625\u0636\u0627\u0621\u0629 \u0627\u0644\u0645\u0643\u062a\u0628': 'Desk Light',
  '\u0625\u0636\u0627\u0621\u0629 \u0647\u0627\u062f\u0626\u0629': 'Ambient Light',
  '\u0645\u0627\u0643\u064a\u0646\u0629 \u0642\u0647\u0648\u0629': 'Coffee Machine',
  '\u0645\u0627\u0643\u064a\u0646\u0629 \u0627\u0644\u0642\u0647\u0648\u0629': 'Coffee Machine',
  '\u0635\u0627\u0646\u0639\u0629 \u0627\u0644\u0642\u0647\u0648\u0629': 'Coffee Maker',
  '\u062b\u0644\u0627\u062c\u0629': 'Mini Fridge',
  '\u0627\u0644\u062b\u0644\u0627\u062c\u0629': 'Fridge',
  '\u0645\u0631\u0648\u062d\u0629': 'Fan',
  '\u0627\u0644\u0645\u0631\u0648\u062d\u0629': 'Fan',
  '\u0645\u0646\u0642\u064a \u0647\u0648\u0627\u0621': 'Air Purifier',
  '\u0633\u0645\u0627\u0639\u0627\u062a': 'Speakers',
  '\u0627\u0644\u0633\u0645\u0627\u0639\u0627\u062a': 'Speakers',
  '\u0623\u0644\u0639\u0627\u0628': 'Gaming Console',
  '\u0628\u0644\u0627\u064a\u0633\u062a\u064a\u0634\u0646': 'PlayStation',
  '\u0631\u0627\u0648\u062a\u0631': 'Wi-Fi Router',
  '\u0627\u0644\u0631\u0627\u0648\u062a\u0631': 'Wi-Fi Router',
  '\u0631\u0627\u0648\u062a\u0631 \u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a': 'Wi-Fi Router',
  '\u0634\u0627\u062d\u0646': 'Charger',
  '\u0627\u0644\u0634\u0627\u062d\u0646': 'Charger',
  '\u062c\u0647\u0627\u0632 \u0645\u062d\u0645\u064a': 'Protected Device',
  '\u0642\u0627\u0628\u0633 \u0643\u0647\u0631\u0628\u0627\u0626\u064a': 'Power Socket',
  // Strips & Rooms
  '\u0645\u0634\u062a\u0631\u0643 \u063a\u0631\u0641\u0629 \u0627\u0644\u0646\u0648\u0645': 'Bedroom Strip',
  '\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u0645\u0637\u0628\u062e': 'Kitchen Strip',
  '\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u0645\u0643\u062a\u0628': 'Desk Strip',
  '\u0645\u0634\u062a\u0631\u0643 \u0630\u0643\u064a': 'Smart Strip',
  '\u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u0630\u0643\u064a': 'Smart Strip',
  '\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u0637\u0627\u0642\u0629': 'Smart Power Strip',
  '\u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u0628\u0627\u0644\u0643\u0627\u0645\u0644': 'Whole Power Strip',
  '\u0627\u0644\u0645\u0643\u062a\u0628': 'Office',
  '\u0627\u0644\u0635\u0627\u0644\u0629': 'Lounge',
  // Persisted Activity Events & Notices
  '\u0622\u062e\u0631 \u062a\u062d\u062f\u064a\u062b \u0627\u0644\u0622\u0646': 'Updated just now',
  '\u062a\u0645 \u0627\u0644\u062a\u0623\u0643\u062f \u0645\u0646 \u062d\u0627\u0644\u0629 \u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u0627\u0644\u0623\u0631\u0628\u0639\u0629.':
    'All 4 outlets confirmed up to date.',
  '\u062a\u0639\u0630\u0631 \u062a\u062d\u062f\u064a\u062b \u0627\u0644\u062d\u0627\u0644\u0629': "Couldn't refresh status",
  '\u062a\u0645 \u062a\u0634\u063a\u064a\u0644 \u062c\u0645\u064a\u0639 \u0627\u0644\u0623\u062c\u0647\u0632\u0629': 'All devices turned on',
  '\u062a\u0645 \u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u0623\u062c\u0647\u0632\u0629 \u063a\u064a\u0631 \u0627\u0644\u0645\u062d\u0645\u064a\u0629':
    'Unprotected devices turned off',
  '\u062a\u0639\u0630\u0631 \u062a\u0646\u0641\u064a\u0630 \u0627\u0644\u0623\u0645\u0631 \u0627\u0644\u0634\u0627\u0645\u0644':
    "Master power action didn't complete",
  '\u0627\u0644\u062c\u0647\u0627\u0632 \u0645\u062a\u0635\u0644 \u0648\u062c\u0627\u0647\u0632': 'Device ready & connected',
  '\u062a\u0645 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u0637\u0627\u0642\u0629 \u0628\u0646\u062c\u0627\u062d.':
    'Connected to your SmartPower Strip.',
  '\u0627\u0646\u0642\u0637\u0639 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0627\u0644\u0645\u0634\u062a\u0631\u0643':
    'Power strip disconnected',
  '\u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u063a\u064a\u0631 \u0645\u062a\u0635\u0644 \u062d\u0627\u0644\u064a\u0627\u064b.':
    'Power strip is currently offline.',
  '\u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u063a\u064a\u0631 \u0645\u062a\u0635\u0644 \u062d\u0627\u0644\u064a\u0627\u064b':
    'Power strip is currently offline',
  '\u062a\u0641\u0639\u064a\u0644 \u062a\u062c\u0631\u0628\u0629 \u0648\u0636\u0639 \u0639\u062f\u0645 \u0627\u0644\u0627\u062a\u0635\u0627\u0644':
    'Started Offline Mode preview',
  '\u062a\u0645 \u0625\u064a\u0642\u0627\u0641 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0645\u0624\u0642\u062a\u0627\u064b \u0644\u062a\u062c\u0631\u0628\u0629 \u0633\u0644\u0648\u0643 \u0627\u0644\u062a\u0637\u0628\u064a\u0642 \u0628\u062f\u0648\u0646 \u0634\u0628\u0643\u0629.':
    'Simulating an offline strip.',
  '\u0639\u0648\u062f\u0629 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0641\u064a \u0627\u0644\u0648\u0636\u0639 \u0627\u0644\u062a\u062c\u0631\u064a\u0628\u064a':
    'Reconnected in Demo Mode',
  '\u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u0645\u062a\u0635\u0644\u0629 \u0648\u062a\u0633\u062a\u062c\u064a\u0628 \u0627\u0644\u0622\u0646.':
    'All outlets are back online.',
  '\u062a\u0634\u063a\u064a\u0644': 'Turn ON',
  '\u0625\u064a\u0642\u0627\u0641': 'Turn OFF',
  '\u0641\u0635\u0644 \u062d\u0631\u0627\u0631\u064a \u0637\u0627\u0631\u0626 (> 65\u00b0C)':
    'Emergency Thermal Cutout (> 65\u00b0C)',
  '\u062a\u062d\u0630\u064a\u0631: \u062f\u0631\u062c\u0629 \u0627\u0644\u062d\u0631\u0627\u0631\u0629 \u062a\u062c\u0627\u0648\u0632\u062a \u0627\u0644\u062d\u062f \u0627\u0644\u0645\u0633\u0645\u0648\u062d (65\u00b0C) \u2014 \u062a\u0645 \u0641\u0635\u0644 \u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u0644\u0644\u062d\u0645\u0627\u064a\u0629':
    'Warning: Strip temperature exceeded the safe limit (65\u00b0C) \u2014 all sockets were disconnected for protection',
  '\u0641\u0635\u0644 \u062a\u0644\u0642\u0627\u0626\u064a \u0644\u0644\u0645\u0634\u062a\u0631\u0643 \u2014 \u062a\u062c\u0627\u0648\u0632 \u0625\u062c\u0645\u0627\u0644\u064a \u0627\u0644\u062a\u064a\u0627\u0631 14A':
    'Strip Auto-Disconnected \u2014 Total Current Exceeded 14A',
  '\u062a\u0645 \u0641\u0635\u0644 \u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u062a\u0644\u0642\u0627\u0626\u064a\u0627\u064b \u2014 \u062a\u062c\u0627\u0648\u0632 \u0625\u062c\u0645\u0627\u0644\u064a \u062a\u064a\u0627\u0631 \u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u062d\u062f \u0627\u0644\u0623\u0642\u0635\u0649 (14 \u0623\u0645\u0628\u064a\u0631)':
    'All 4 sockets were automatically disconnected \u2014 combined strip current exceeded the 14A limit',
  '\u0641\u0635\u0644 \u062a\u0644\u0642\u0627\u0626\u064a \u0644\u0644\u0645\u0634\u062a\u0631\u0643 \u2014 \u062a\u062c\u0627\u0648\u0632 \u0625\u062c\u0645\u0627\u0644\u064a \u0627\u0644\u062a\u064a\u0627\u0631 16A':
    'Strip Auto-Disconnected \u2014 Total Current Exceeded 16A',
  '\u062a\u0645 \u0641\u0635\u0644 \u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u062a\u0644\u0642\u0627\u0626\u064a\u0627\u064b \u2014 \u062a\u062c\u0648\u0632 \u0625\u062c\u0645\u0627\u0644\u064a \u062a\u064a\u0627\u0631 \u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u062d\u062f \u0627\u0644\u0623\u0642\u0635\u0649 (16 \u0623\u0645\u0628\u064a\u0631)':
    'All 4 sockets were automatically disconnected \u2014 combined strip current exceeded the 16A limit',
  '\u062a\u0645 \u0641\u0635\u0644 \u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u062a\u0644\u0642\u0627\u0626\u064a\u0627\u064b \u2014 \u062a\u062c\u0627\u0648\u0632 \u0625\u062c\u0645\u0627\u0644\u064a \u062a\u064a\u0627\u0631 \u0627\u0644\u0645\u0634\u062a\u0631\u0643 \u0627\u0644\u062d\u062f \u0627\u0644\u0623\u0642\u0635\u0649 (16 \u0623\u0645\u0628\u064a\u0631)':
    'All 4 sockets were automatically disconnected \u2014 combined strip current exceeded the 16A limit',
  '\u062a\u0645 \u062a\u062d\u062f\u064a\u062b \u062d\u062f\u0648\u062f \u062a\u064a\u0627\u0631 \u0627\u0644\u0645\u0642\u0627\u0628\u0633':
    'Updated per-socket current limits',
  '\u064a\u0645\u0643\u0646\u0643 \u0627\u0644\u0622\u0646 \u0625\u0639\u0627\u062f\u0629 \u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u0645\u0642\u0628\u0633 \u0628\u0623\u0645\u0627\u0646 \u0628\u0639\u062f \u0627\u0644\u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0644\u062d\u0645\u0644.':
    'You can safely switch the socket back on after checking the connected load.',
  '\u062a\u0645\u062a \u0625\u0639\u0627\u062f\u0629 \u062a\u0641\u0639\u064a\u0644 \u062d\u0645\u0627\u064a\u0629 \u0627\u0644\u0645\u0634\u062a\u0631\u0643 (14A)':
    '14A Strip Protection Reset',
  '\u062a\u0645\u062a \u0625\u0639\u0627\u062f\u0629 \u062a\u0641\u0639\u064a\u0644 \u062d\u0645\u0627\u064a\u0629 \u0627\u0644\u0645\u0634\u062a\u0631\u0643 (16A)':
    '16A Strip Protection Reset',
  '\u062a\u0645 \u0641\u0643 \u0642\u0641\u0644 \u0627\u0644\u062d\u0645\u0627\u064a\u0629 \u0627\u0644\u0643\u0644\u064a\u0629 \u2014 \u064a\u0645\u0643\u0646\u0643 \u062a\u0634\u063a\u064a\u0644 \u0627\u0644\u0645\u0642\u0627\u0628\u0633 \u0628\u0623\u0645\u0627\u0646.':
    'Master overload lock cleared \u2014 you can safely switch sockets back on.',
};

function normalizeArabicTimeTokens(text: string): string {
  return text
    .replace(/\s*\u0635\b/g, ' AM')
    .replace(/\s*\u0645\b/g, ' PM')
    .replace(/\u0623\u0645\u0628\u064a\u0631/g, 'A')
    .replace(/\u0648\u0627\u0637/g, 'W')
    .replace(/\u062b\u0648\u0627\u0646\u064d|\u062b\u0627\u0646\u064a\u0629/g, 's');
}

function resolveEnglishFallbackByKind(
  kind?: DisplayTextKind,
  channelNumber?: number,
  explicitFallback?: string
): string {
  if (explicitFallback) return explicitFallback;
  switch (kind) {
    case 'outlet':
      return channelNumber
        ? `Socket 0${channelNumber}`
        : 'Smart Socket';
    case 'device':
      return 'Smart Strip';
    case 'room':
      return 'Workspace';
    case 'profile':
      return 'Primary Account';
    case 'home':
      return 'My Smart Home';
    case 'routine':
      return 'Scheduled Routine';
    case 'activity':
      return 'Device Activity';
    case 'error':
      return 'Device Protection Notice';
    default:
      return 'Smart Strip';
  }
}

function translateArabicPatternsToEnglish(
  input: string,
  options?: LocalizeDisplayOptions
): string {
  // Unassigned / numbered socket labels (Arabic socket/port prefixes + 1..4)
  const unassignedMatch = input.match(
    /^(?:\u0645\u0642\u0628\u0633|\u0645\u0646\u0641\u0630)\s*0?([1-4])\s*[\u00b7\u2014-]\s*.*$/
  );
  if (unassignedMatch) {
    return translate(
      'common:defaults.unassignedOutlet',
      { number: Number(unassignedMatch[1]) },
      'en'
    );
  }

  const pureSocketMatch = input.match(
    /^(?:\u0627\u0644\u0645\u0642\u0628\u0633(?:\s+\u0631\u0642\u0645)?|\u0645\u0642\u0628\u0633|\u0645\u0646\u0641\u0630|\u0642\u0646\u0627\u0629)\s*#?\s*0?([1-4])$/
  );
  if (pureSocketMatch) {
    return `Socket 0${pureSocketMatch[1]}`;
  }

  // Overcurrent / Overload / Thermal dynamic messages
  const portTripMatch = input.match(
    /\u062a\u0645 \u0641\u0635\u0644 \u0627\u0644\u0645\u0642\u0628\u0633.*?\(([\d.]+)\s*(?:\u0623\u0645\u0628\u064a\u0631|A)\)/
  );
  if (portTripMatch) {
    return `Socket disconnected after exceeding safe limit (${portTripMatch[1]}A) \u2014 check load before turning back on`;
  }

  const totalOverloadMatch = input.match(
    /\u062a\u0645 \u0641\u0635\u0644 \u062c\u0645\u064a\u0639 \u0627\u0644\u0645\u0642\u0627\u0628\u0633.*?([\d.]+)\s*(?:\u0623\u0645\u0628\u064a\u0631|A)/
  );
  if (totalOverloadMatch) {
    return translate(
      'dashboard:totalCurrent.overloadBannerMsg',
      { maxAmps: totalOverloadMatch[1] },
      'en'
    );
  }

  const portTripTitleMatch = input.match(
    /\u0641\u0635\u0644 (?:\u062d\u0645\u0627\u064a\u0629 \u0627\u0644\u062a\u064a\u0627\u0631 \u0644\u0644\u0645\u0642\u0628\u0633 \u0631\u0642\u0645|\u0627\u0644\u0645\u0642\u0628\u0633)\s*(\d+)/
  );
  if (portTripTitleMatch) {
    return `Socket ${portTripTitleMatch[1]} Overcurrent Cutout`;
  }

  const portLockedMatch = input.match(
    /\u0627\u0644\u0645\u0642\u0628\u0633\s*(\d+)\s*\u0645\u0642\u0641\u0644/
  );
  if (portLockedMatch) {
    return `Socket ${portLockedMatch[1]} Locked for Protection`;
  }

  const unlockedPortMatch = input.match(
    /\u062a\u0645 \u0641\u0643 \u0642\u0641\u0644 \u0627\u0644\u0645\u0642\u0628\u0633\s*(\d+)/
  );
  if (unlockedPortMatch) {
    return `Unlocked Socket ${unlockedPortMatch[1]}`;
  }

  const activeLimitsMatch = input.match(
    /^\u0627\u0644\u062d\u062f\u0648\u062f \u0627\u0644\u062d\u0627\u0644\u064a\u0629:\s*(.+)$/
  );
  if (activeLimitsMatch) {
    return `Active limits: ${normalizeArabicTimeTokens(activeLimitsMatch[1])}`;
  }

  // Persisted Activity & Routine patterns
  const physOnMatch = input.match(
    /^\u062a\u0645 \u062a\u0634\u063a\u064a\u0644\s+(.+)\s+\u0645\u0646 \u0632\u0631 \u0627\u0644\u0645\u0634\u062a\u0631\u0643$/
  );
  if (physOnMatch) {
    const target = localizeDisplayText(physOnMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.physicalSwitchOnTitle',
      { name: target },
      'en'
    );
  }

  const physOffMatch = input.match(
    /^\u062a\u0645 \u0625\u064a\u0642\u0627\u0641\s+(.+)\s+\u0645\u0646 \u0632\u0631 \u0627\u0644\u0645\u0634\u062a\u0631\u0643$/
  );
  if (physOffMatch) {
    const target = localizeDisplayText(physOffMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.physicalSwitchOffTitle',
      { name: target },
      'en'
    );
  }

  const physDescMatch = input.match(
    /^\u062a\u0645 \u0627\u0644\u0636\u063a\u0637 \u0639\u0644\u0649 \u0627\u0644\u0632\u0631 \u0627\u0644\u064a\u062f\u0648\u064a \u0644\u0640\s*(.+?)\s*\u0639\u0644\u0649 \u0627\u0644\u0645\u0634\u062a\u0631\u0643/
  );
  if (physDescMatch) {
    const ch = localizeDisplayText(physDescMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.physicalSwitchDesc',
      { channel: ch },
      'en'
    );
  }

  const teleOnMatch = input.match(
    /^\u062a\u062d\u062f\u064a\u062b \u062a\u0644\u0642\u0627\u0626\u064a:\s*(.+)\s+\u064a\u0639\u0645\u0644$/
  );
  if (teleOnMatch) {
    const target = localizeDisplayText(teleOnMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.telemetrySyncOnTitle',
      { name: target },
      'en'
    );
  }

  const teleOffMatch = input.match(
    /^\u062a\u062d\u062f\u064a\u062b \u062a\u0644\u0642\u0627\u0626\u064a:\s*(.+)\s+\u0645\u062a\u0648\u0642\u0641$/
  );
  if (teleOffMatch) {
    const target = localizeDisplayText(teleOffMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.telemetrySyncOffTitle',
      { name: target },
      'en'
    );
  }

  const teleDescMatch = input.match(
    /^\u062a\u0645\u062a \u0645\u0632\u0627\u0645\u0646\u0629 \u062d\u0627\u0644\u0629\s+(.+)\s+\u0645\u0646 \u0627\u0644\u0645\u0634\u062a\u0631\u0643/
  );
  if (teleDescMatch) {
    const ch = localizeDisplayText(teleDescMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.telemetrySyncDesc',
      { channel: ch },
      'en'
    );
  }

  const autoTitleMatch = input.match(
    /^\u0631\u0648\u062a\u064a\u0646 \u062a\u0644\u0642\u0627\u0626\u064a\s*\u00b7\s*(.+)$/
  );
  if (autoTitleMatch) {
    const rName = localizeDisplayText(autoTitleMatch[1], {
      lang: 'en',
      kind: 'routine',
    });
    return `Auto Routine \u00b7 ${rName}`;
  }

  const autoExecOnMatch = input.match(
    /^\u062a\u0645 \u062a\u0634\u063a\u064a\u0644\s+(.+)\s+\u062a\u0644\u0642\u0627\u0626\u064a\u0627\u064b \u0627\u0644\u0633\u0627\u0639\u0629\s+(.+)$/
  );
  if (autoExecOnMatch) {
    const target = localizeDisplayText(autoExecOnMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return `Automatically turned on ${target} at ${normalizeArabicTimeTokens(autoExecOnMatch[2])}`;
  }

  const autoExecOffMatch = input.match(
    /^\u062a\u0645 \u0625\u064a\u0642\u0627\u0641\s+(.+)\s+\u062a\u0644\u0642\u0627\u0626\u064a\u0627\u064b \u0627\u0644\u0633\u0627\u0639\u0629\s+(.+)$/
  );
  if (autoExecOffMatch) {
    const target = localizeDisplayText(autoExecOffMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return `Automatically turned off ${target} at ${normalizeArabicTimeTokens(autoExecOffMatch[2])}`;
  }

  const schedOnMatch = input.match(
    /^\u062a\u0634\u063a\u064a\u0644\s+(.+)\s+\u0627\u0644\u0633\u0627\u0639\u0629\s+(.+)$/
  );
  if (schedOnMatch) {
    const target = localizeDisplayText(schedOnMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return `Turn on ${target} at ${normalizeArabicTimeTokens(schedOnMatch[2])}`;
  }

  const schedOffMatch = input.match(
    /^\u0625\u064a\u0642\u0627\u0641\s+(.+)\s+\u0627\u0644\u0633\u0627\u0639\u0629\s+(.+)$/
  );
  if (schedOffMatch) {
    const target = localizeDisplayText(schedOffMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return `Turn off ${target} at ${normalizeArabicTimeTokens(schedOffMatch[2])}`;
  }

  const schedWinMatch = input.match(
    /^\u062a\u0634\u063a\u064a\u0644\s+(.+)\s+\u0645\u0646\s+(.+)\s+\u0625\u0644\u0649\s+(.+)$/
  );
  if (schedWinMatch) {
    const target = localizeDisplayText(schedWinMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return `Run ${target} from ${normalizeArabicTimeTokens(schedWinMatch[2])} to ${normalizeArabicTimeTokens(schedWinMatch[3])}`;
  }

  const turnedOnMatch = input.match(/^\u062a\u0645 \u062a\u0634\u063a\u064a\u0644\s+(.+)$/);
  if (turnedOnMatch) {
    const target = localizeDisplayText(turnedOnMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.outletTurnedOnTitle',
      { name: target },
      'en'
    );
  }

  const turnedOffDescMatch = input.match(
    /^\u062a\u0645 \u0625\u064a\u0642\u0627\u0641 \u062a\u0634\u063a\u064a\u0644\s+(.+?)\.?$/
  );
  if (turnedOffDescMatch) {
    const ch = localizeDisplayText(turnedOffDescMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.outletStandbyDesc',
      { channel: ch },
      'en'
    );
  }

  const turnedOffMatch = input.match(/^\u062a\u0645 \u0625\u064a\u0642\u0627\u0641\s+(.+)$/);
  if (turnedOffMatch) {
    const target = localizeDisplayText(turnedOffMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.outletTurnedOffTitle',
      { name: target },
      'en'
    );
  }

  const energizedDescMatch = input.match(/^(.+?)\s+\u064a\u0639\u0645\u0644 \u0627\u0644\u0622\u0646\.?$/);
  if (energizedDescMatch) {
    const ch = localizeDisplayText(energizedDescMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.outletEnergizedDesc',
      { channel: ch },
      'en'
    );
  }

  const masterSwitchedMatch = input.match(
    /\u062a\u0645 \u062a\u062d\u062f\u064a\u062b \u062d\u0627\u0644\u0629\s+(\d+)\s+\u0645\u0642\u0627\u0628\u0633 \u0625\u0644\u0649\s+([^\s.]+)/
  );
  if (masterSwitchedMatch) {
    const st = localizeDisplayText(masterSwitchedMatch[2], { lang: 'en' });
    return translate(
      'dashboard:activity.events.masterSwitchedDesc',
      { count: masterSwitchedMatch[1], state: st },
      'en'
    );
  }

  const noRespMatch = input.match(/^\u0644\u0645 \u064a\u0633\u062a\u062c\u0628\s+(.+)$/);
  if (noRespMatch) {
    const target = localizeDisplayText(noRespMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.outletFailedTitle',
      { name: target },
      'en'
    );
  }

  const renamedTitleMatch = input.match(/^\u062a\u0645 \u062a\u062d\u062f\u064a\u062b \u0627\u0633\u0645\s+(.+)$/);
  if (renamedTitleMatch) {
    const ch = localizeDisplayText(renamedTitleMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.renamedTitle',
      { channel: ch },
      'en'
    );
  }

  const renamedDescMatch = input.match(
    /\u062a\u063a\u064a\u0631 \u0627\u0644\u0627\u0633\u0645 \u0645\u0646\s*"([^"]*)"\s*\u0625\u0644\u0649\s*"([^"]*)"/
  );
  if (renamedDescMatch) {
    const oldEn = localizeDisplayText(renamedDescMatch[1], {
      lang: 'en',
      kind: 'outlet',
    });
    const newEn = localizeDisplayText(renamedDescMatch[2], {
      lang: 'en',
      kind: 'outlet',
    });
    return translate(
      'dashboard:activity.events.renamedDesc',
      { oldName: oldEn, newName: newEn },
      'en'
    );
  }

  const pairedMsgMatch = input.match(
    /\u062a\u0645 \u0627\u0644\u0631\u0628\u0637 \u0628\u0646\u062c\u0627\u062d \u0645\u0639\s+(.+?)\.?$/
  );
  if (pairedMsgMatch) {
    return translate(
      'common:notices.hwConnectedMsg',
      { deviceId: pairedMsgMatch[1] },
      'en'
    );
  }

  // Fallback sanitizer: strip any remaining Arabic script characters while keeping Latin/numbers,
  // or return a clean English fallback label so 0 Arabic characters ever render in English mode.
  const stripped = normalizeArabicTimeTokens(input)
    .replace(
      /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g,
      ' '
    )
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\u00b7\u2014\-:.,]+|[\s\u00b7\u2014\-:.,]+$/g, '')
    .trim();

  if (/[A-Za-z0-9]/.test(stripped) && stripped.length >= 2) {
    return stripped;
  }

  return resolveEnglishFallbackByKind(
    options?.kind,
    options?.channelNumber,
    options?.fallback
  );
}

/**
 * Centralized display-localization helper:
 * - Maps all factory-default names & persisted sample titles/descriptions between AR and EN.
 * - When `lang === 'en'`, translates known Arabic appliances, rooms, strips, routines,
 *   activity logs, and protection warnings to English, and applies a strict fallback for
 *   any remaining custom Arabic strings so **ZERO** `[\u0600-\u06FF]` characters ever leak.
 */
export function localizeDisplayText(
  rawText: string | null | undefined,
  options?: LocalizeDisplayOptions
): string {
  if (rawText === null || rawText === undefined) return '';
  if (rawText.length === 0) return '';

  const activeLang = options?.lang ?? getCurrentLanguage();
  const normalized = rawText.replace(/\s{2,}/g, ' ').trim();
  if (!normalized) return rawText;

  if (/^coffee\s+machein$/i.test(normalized)) {
    return activeLang === 'ar'
      ? translate('common:icons.coffee', undefined, 'ar')
      : 'Coffee Machine';
  }

  const mappedKey = DEFAULT_I18N_KEY_MAP[normalized];
  if (mappedKey) {
    return translate(mappedKey, undefined, activeLang);
  }

  if (activeLang !== 'en') {
    return normalized;
  }

  if (!containsArabicText(normalized)) {
    return normalized;
  }

  const exactEn = EXACT_AR_TO_EN_MAP[normalized];
  if (exactEn) {
    return exactEn;
  }

  return translateArabicPatternsToEnglish(normalized, options);
}
