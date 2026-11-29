import { getCurrentLanguage, translate } from '../i18n';
import type { AppLanguage, Outlet } from '../types';

export function formatChannelCode(
  channelNumber: number,
  lang?: AppLanguage
): string {
  return translate('common:channel.code', { number: channelNumber }, lang);
}

export function formatRelativeTime(
  isoTimestamp: string,
  nowMs: number = Date.now(),
  lang?: AppLanguage
): string {
  const target = new Date(isoTimestamp).getTime();
  if (Number.isNaN(target)) {
    return translate('common:time.unknown', undefined, lang);
  }

  const diffSec = Math.max(0, Math.floor((nowMs - target) / 1000));

  if (diffSec < 10) {
    return translate('common:time.justNow', undefined, lang);
  }
  if (diffSec < 60) {
    return translate('common:time.secondsAgo', { count: diffSec }, lang);
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return translate('common:time.minutesAgo', { count: diffMin }, lang);
  }
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) {
    return translate('common:time.hoursAgo', { count: diffHr }, lang);
  }
  const diffDays = Math.floor(diffHr / 24);
  return translate('common:time.daysAgo', { count: diffDays }, lang);
}

export function formatTimeStamp(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }

  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

export function formatDateGroupLabel(
  isoTimestamp: string,
  lang?: AppLanguage
): string {
  const activeLang = lang ?? getCurrentLanguage();
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return translate('common:time.earlier', undefined, activeLang);
  }

  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isToday) {
    return translate('common:time.today', undefined, activeLang);
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) {
    return translate('common:time.yesterday', undefined, activeLang);
  }

  return date.toLocaleDateString(activeLang === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

const DEFAULT_NAME_KEY_MAP: Record<string, string> = {
  'Desk Lamp': 'common:defaults.outlet1Name',
  'Task Lamp': 'common:defaults.outlet1Name',
  'مصباح المكتب': 'common:defaults.outlet1Name',
  'Studio Desk Strip': 'common:defaults.deviceName',
  'مشترك مكتب الاستوديو': 'common:defaults.deviceName',
  Workspace: 'common:defaults.roomName',
  'مساحة العمل': 'common:defaults.roomName',
  'North Studio': 'common:defaults.homeName',
  Studio: 'common:defaults.homeName',
  'My Smart Home': 'common:defaults.homeName',
  'منزلي الذكي': 'common:defaults.homeName',
  'Alex Mercer': 'common:defaults.displayName',
  Operator: 'common:defaults.displayName',
  'Primary Account': 'common:defaults.displayName',
  'حساب رئيسي': 'common:defaults.displayName',
};

/**
 * Returns whether an outlet slot has an assigned/configured device.
 */
export function isOutletConfigured(
  outlet: Pick<Outlet, 'name' | 'isConfigured'>
): boolean {
  return outlet.isConfigured !== false && Boolean(outlet.name?.trim());
}

/**
 * Returns the localized display name for an outlet, falling back dynamically
 * to a localized unassigned-slot label when the outlet is not yet configured.
 */
export function getOutletDisplayName(
  outlet: Pick<Outlet, 'channelNumber' | 'name' | 'isConfigured'>,
  lang?: AppLanguage
): string {
  if (!isOutletConfigured(outlet)) {
    return translate(
      'common:defaults.unassignedOutlet',
      { number: outlet.channelNumber },
      lang
    );
  }
  return localizeDefaultLabel(outlet.name, lang);
}

/**
 * Returns a concise outlet label without repeating the channel number prefix
 * when the channel badge (e.g., "مقبس 02") is already rendered alongside it.
 */
export function getOutletShortName(
  outlet: Pick<Outlet, 'channelNumber' | 'name' | 'isConfigured'>,
  lang?: AppLanguage
): string {
  if (!isOutletConfigured(outlet)) {
    return translate('common:defaults.addDeviceHint', undefined, lang);
  }
  return localizeDefaultLabel(outlet.name, lang);
}

/**
 * If an outlet or device still carries one of the factory-default names,
 * returns its localized equivalent in the active language; if the user
 * entered a custom name, returns the custom name untouched.
 */
export function localizeDefaultLabel(
  rawName: string,
  lang?: AppLanguage
): string {
  if (!rawName) return rawName;
  const normalized = rawName.replace(/\s{2,}/g, ' ').trim();
  if (/^coffee\s+machein$/i.test(normalized)) {
    return 'Coffee Machine';
  }
  const key = DEFAULT_NAME_KEY_MAP[normalized];
  if (!key) return normalized;
  return translate(key, undefined, lang);
}

/**
 * Computes concise avatar initials, keeping Arabic letters space-separated
 * so they do not form awkward ligatures inside circular badges.
 */
export function formatInitials(name: string): string {
  const parts = (name ?? '')
    .trim()
    .split(/\s+/)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return 'S';

  const hasArabic = /[\u0600-\u06FF]/.test(name);
  const chars = parts.slice(0, 2).map((part) => {
    if (hasArabic && part.startsWith('ال') && part.length > 3) {
      return part[2];
    }
    return part[0];
  });

  if (hasArabic) {
    return chars.join(' ');
  }
  return chars.join('').toUpperCase();
}

/**
 * Formats strip name with room label, omitting the parenthesized room suffix
 * when the strip name already contains the room name.
 */
export function formatStripWithRoom(
  rawStripName: string,
  rawRoomName: string,
  lang?: AppLanguage
): string {
  const strip = localizeDefaultLabel(rawStripName, lang).trim();
  const room = localizeDefaultLabel(rawRoomName, lang).trim();
  if (!room) return strip;
  if (!strip) return room;
  if (strip.toLowerCase().includes(room.toLowerCase())) {
    return strip;
  }
  return `${strip} (${room})`;
}

export function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export type TimePeriod = 'AM' | 'PM';

export function parseTimeHHMM(hhmm: string): { hour: number; minute: number } {
  const match = (hhmm ?? '').trim().match(/^(\d{1,2}):(\d{1,2})$/);
  if (!match) return { hour: 8, minute: 30 };
  const h = Math.max(0, Math.min(23, Number(match[1]) || 0));
  const m = Math.max(0, Math.min(59, Number(match[2]) || 0));
  return { hour: h, minute: m };
}

export function formatTimeHHMM(hour: number, minute: number): string {
  const h = ((Math.trunc(hour) % 24) + 24) % 24;
  const m = ((Math.trunc(minute) % 60) + 60) % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function to12HourParts(hhmm: string): {
  hour12: number;
  minute: number;
  period: TimePeriod;
} {
  const { hour, minute } = parseTimeHHMM(hhmm);
  const period: TimePeriod = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return { hour12, minute, period };
}

export function from12HourParts(
  hour12: number,
  minute: number,
  period: TimePeriod
): string {
  const safeH12 =
    hour12 === 0 ? 12 : Math.max(1, Math.min(12, Math.trunc(hour12)));
  const hour24 =
    period === 'AM'
      ? safeH12 === 12
        ? 0
        : safeH12
      : safeH12 === 12
        ? 12
        : safeH12 + 12;
  return formatTimeHHMM(hour24, minute);
}

export function formatTime12Hour(hhmm: string, lang?: AppLanguage): string {
  const activeLang = lang ?? getCurrentLanguage();
  const { hour12, minute, period } = to12HourParts(hhmm);
  const hh = String(hour12).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const suffix =
    activeLang === 'ar' ? (period === 'AM' ? 'ص' : 'م') : period;
  return `${hh}:${mm} ${suffix}`;
}

export function addMinutesToTime(hhmm: string, deltaMinutes: number): string {
  const { hour, minute } = parseTimeHHMM(hhmm);
  const total = (((hour * 60 + minute + deltaMinutes) % 1440) + 1440) % 1440;
  return formatTimeHHMM(Math.floor(total / 60), total % 60);
}

export function computeDurationMinutes(
  startHHMM: string,
  endHHMM: string
): number {
  const s = parseTimeHHMM(startHHMM);
  const e = parseTimeHHMM(endHHMM);
  const startTotal = s.hour * 60 + s.minute;
  const endTotal = e.hour * 60 + e.minute;
  if (endTotal <= startTotal) {
    return 1440 - startTotal + endTotal;
  }
  return endTotal - startTotal;
}

export function formatDurationLabel(
  minutes: number,
  lang?: AppLanguage
): string {
  const safe = Math.max(1, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) {
    return translate('common:time.durationMinutes', { count: mins }, lang);
  }
  if (mins === 0) {
    if (hrs === 2) {
      return translate('common:time.durationTwoHours', undefined, lang);
    }
    return translate('common:time.durationHours', { count: hrs }, lang);
  }
  return translate(
    'common:time.durationHoursMinutes',
    { hours: hrs, minutes: mins },
    lang
  );
}
