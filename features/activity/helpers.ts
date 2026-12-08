import { translate } from '../../i18n';
import type { ActivityEvent, ActivityEventSource, AppLanguage } from '../../types';
import { formatDateGroupLabel } from '../../utils/format';
import { localizeDisplayText } from '../../utils/localizeDisplayText';

export type ActivityFilter = 'all' | ActivityEventSource;
export type ActivityCategory = 'control' | 'protection' | 'system';
export type ActivityCategoryFilter = 'all' | 'control' | 'protection';

export interface ActivitySection {
  title: string;
  data: ActivityEvent[];
}

export interface ActivityCategoryBadge {
  category: ActivityCategory;
  label: string;
  tone: 'accent' | 'error' | 'online' | 'neutral';
}

const ROUTINE_SYNC_NOISE_EN_RE =
  /All 4 outlets confirmed up to date|All four outlets verified/i;

const PROTECTION_EVENT_EN_RE =
  /65°C|14A|9A|OVERHEAT|OVERLOAD|OVERCURRENT|Thermal|Overload|Overcurrent|Trip|Unlock/i;

/**
 * Returns true for routine periodic STATUS / heartbeat poll confirmations
 * that should never flood the user-facing activity timeline.
 */
export function isRoutineSyncNoiseEvent(event: ActivityEvent): boolean {
  if (event.type === 'sync') return true;
  const title = event.title ?? '';
  const desc = event.description ?? '';
  const arSyncDesc = translate(
    'dashboard:activity.events.syncSuccessDesc',
    undefined,
    'ar'
  );
  const arSyncTitle = translate(
    'dashboard:activity.events.syncSuccessTitle',
    undefined,
    'ar'
  );
  return (
    ROUTINE_SYNC_NOISE_EN_RE.test(title) ||
    ROUTINE_SYNC_NOISE_EN_RE.test(desc) ||
    (arSyncDesc.length > 0 && desc.includes(arSyncDesc.replace(/\.$/, ''))) ||
    (arSyncTitle.length > 0 && title === arSyncTitle && desc === arSyncDesc)
  );
}

/**
 * Classifies an activity event into a user-friendly category pill:
 * - `protection`: thermal cutout, 14A overload, 9A port overcurrent trip, or protection unlock
 * - `control`: outlet/master power switch, quick scene, routine, voice/touch toggle, or rename
 * - `system`: connectivity online/offline changes and other system transitions
 */
export function classifyActivityEventCategory(
  event: ActivityEvent
): ActivityCategory {
  if (
    event.type === 'protection_trip' ||
    event.type === 'protection_unlock'
  ) {
    return 'protection';
  }
  if (event.type === 'command_failed') {
    const combined = `${event.title ?? ''} ${event.description ?? ''}`;
    const arThermalTitle = translate(
      'dashboard:liveTelemetry.thermalEmergencyTitle',
      undefined,
      'ar'
    );
    const arUnlockedTitle = translate(
      'dashboard:totalCurrent.unlockedNoticeTitle',
      undefined,
      'ar'
    );
    if (
      PROTECTION_EVENT_EN_RE.test(combined) ||
      (arThermalTitle.length > 0 && combined.includes(arThermalTitle)) ||
      (arUnlockedTitle.length > 0 && combined.includes(arUnlockedTitle))
    ) {
      return 'protection';
    }
  }
  if (
    event.type === 'outlet_on' ||
    event.type === 'outlet_off' ||
    event.type === 'master_on' ||
    event.type === 'master_off' ||
    event.type === 'customization' ||
    event.type === 'command_failed'
  ) {
    return 'control';
  }
  return 'system';
}

/**
 * Resolves the user-facing category pill for an activity card
 * (localized Control / Protection / System labels from dashboard.json),
 * replacing internal developer badges such as Live Hardware.
 */
export function getActivityCategoryBadge(
  event: ActivityEvent,
  lang?: AppLanguage
): ActivityCategoryBadge {
  const category = classifyActivityEventCategory(event);
  if (category === 'protection') {
    return {
      category,
      label: translate('dashboard:activity.badgeProtection', undefined, lang),
      tone: event.type === 'protection_unlock' ? 'online' : 'error',
    };
  }
  if (category === 'control') {
    return {
      category,
      label: translate('dashboard:activity.badgeControl', undefined, lang),
      tone: event.outcome === 'failure' ? 'error' : 'accent',
    };
  }
  return {
    category,
    label: translate('dashboard:activity.badgeSystem', undefined, lang),
    tone: event.outcome === 'failure' ? 'error' : 'neutral',
  };
}

export function filterActivityEvents(
  events: ActivityEvent[],
  filter: ActivityFilter
): ActivityEvent[] {
  const meaningful = events.filter((e) => !isRoutineSyncNoiseEvent(e));
  if (filter === 'all') return meaningful;
  return meaningful.filter((e) => e.source === filter);
}

export function filterMeaningfulActivityEvents(
  events: ActivityEvent[],
  options?: {
    sourceFilter?: ActivityFilter;
    categoryFilter?: ActivityCategoryFilter;
  }
): ActivityEvent[] {
  const bySource = filterActivityEvents(
    events,
    options?.sourceFilter ?? 'all'
  );
  const categoryFilter = options?.categoryFilter ?? 'all';
  if (categoryFilter === 'all') return bySource;
  return bySource.filter(
    (e) => classifyActivityEventCategory(e) === categoryFilter
  );
}

export function groupActivityByDate(events: ActivityEvent[]): ActivitySection[] {
  const groups = new Map<string, ActivityEvent[]>();

  for (const event of events) {
    const label = formatDateGroupLabel(event.timestamp);
    const existing = groups.get(label);
    if (existing) {
      existing.push(event);
    } else {
      groups.set(label, [event]);
    }
  }

  return Array.from(groups.entries()).map(([title, data]) => ({
    title,
    data,
  }));
}

export function localizeActivityTitle(
  rawTitle: string,
  lang?: AppLanguage
): string {
  return localizeDisplayText(rawTitle, { lang, kind: 'activity' });
}

/**
 * Translates known legacy/hardcoded English technical error strings
 * (including previously persisted AsyncStorage events) into friendly localized text.
 */
export function localizeActivityDescription(
  rawText: string,
  lang?: AppLanguage
): string {
  if (!rawText) return rawText;

  if (
    /Hardware endpoint is not configured/i.test(rawText) ||
    /Hardware endpoint URL is not configured/i.test(rawText) ||
    /Hardware connection is not configured/i.test(rawText)
  ) {
    return translate('common:errors.hwUnconfigured', undefined, lang);
  }
  if (/Invalid transport endpoint/i.test(rawText)) {
    return translate('common:errors.hwInvalidEndpoint', undefined, lang);
  }
  const connectTimeoutMatch = rawText.match(
    /Connection to .+ timed out after (\d+)ms/i
  );
  if (connectTimeoutMatch) {
    return translate(
      'common:errors.hwConnectTimeout',
      { ms: connectTimeoutMatch[1] },
      lang
    );
  }
  const cmdTimeoutMatch = rawText.match(
    /Hardware did not acknowledge command within (\d+)ms/i
  );
  if (cmdTimeoutMatch) {
    return translate(
      'common:errors.hwTimeout',
      { ms: cmdTimeoutMatch[1] },
      lang
    );
  }
  if (/MQTT broker rejected credentials/i.test(rawText)) {
    return translate('common:errors.hwAuthFailed', undefined, lang);
  }
  const brokerCodeMatch = rawText.match(
    /MQTT broker rejected connection \(code (\d+)\)/i
  );
  if (brokerCodeMatch) {
    return translate(
      'common:errors.hwBrokerRejected',
      { code: brokerCodeMatch[1] },
      lang
    );
  }
  if (/Unable to reach IoT endpoint/i.test(rawText)) {
    return translate('common:errors.hwEndpointUnreachable', undefined, lang);
  }
  if (/Connection closed before handshake completed/i.test(rawText)) {
    return translate('common:errors.hwHandshakeClosed', undefined, lang);
  }
  if (/Lost connection to SmartPower Strip/i.test(rawText)) {
    return translate('common:errors.hwConnectionLost', undefined, lang);
  }
  const reconnectMatch = rawText.match(/Reconnecting \(attempt (\d+)\)/i);
  if (reconnectMatch) {
    return translate(
      'common:errors.hwReconnectingAttempt',
      { attempt: reconnectMatch[1] },
      lang
    );
  }
  if (/Device disconnected before command confirmation/i.test(rawText)) {
    return translate('common:errors.hwDisconnectedBeforeAck', undefined, lang);
  }
  if (
    /SmartPower Strip is disconnected/i.test(rawText) ||
    /Disconnected from SmartPower Strip/i.test(rawText)
  ) {
    return translate('common:errors.hwDisconnected', undefined, lang);
  }
  if (/reported offline/i.test(rawText)) {
    return translate('common:errors.hwReportedOffline', undefined, lang);
  }
  if (/Unable to establish secure connection/i.test(rawText)) {
    return translate('common:errors.hwConnectFailed', undefined, lang);
  }
  if (/Smartnest Username is required/i.test(rawText)) {
    return translate(
      'common:errors.smartnestUsernameRequired',
      undefined,
      lang
    );
  }
  if (/Smartnest API Key is required/i.test(rawText)) {
    return translate('common:errors.smartnestApiKeyRequired', undefined, lang);
  }
  if (/At least one Smartnest Outlet Device ID/i.test(rawText)) {
    return translate('common:errors.smartnestOutletRequired', undefined, lang);
  }
  if (/Smartnest Device ID is not configured/i.test(rawText)) {
    return translate(
      'common:errors.smartnestOutletUnconfigured',
      undefined,
      lang
    );
  }
  if (/Manual disconnect by user/i.test(rawText)) {
    return translate('common:notices.hwDisconnectedTitle', undefined, lang);
  }
  if (/Switched to Demo Mode/i.test(rawText)) {
    return translate('common:notices.demoModeActiveTitle', undefined, lang);
  }
  if (/Reset to Demo Mode/i.test(rawText)) {
    return translate('common:notices.demoResetTitle', undefined, lang);
  }
  if (
    /Hardware rejected command|Command rejected by SmartPower Strip|relay rejected the command/i.test(
      rawText
    )
  ) {
    return translate('common:errors.hwRejected', undefined, lang);
  }
  if (/Failed to transmit/i.test(rawText)) {
    return translate('common:errors.hwTransmitFailed', undefined, lang);
  }

  return localizeDisplayText(rawText, { lang, kind: 'activity' });
}
