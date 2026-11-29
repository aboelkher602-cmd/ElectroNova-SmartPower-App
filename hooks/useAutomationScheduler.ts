import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useActivityStore } from '../store/useActivityStore';
import { useAutomationStore } from '../store/useAutomationStore';
import { useDeviceStore } from '../store/useDeviceStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { AutomationRule, Weekday } from '../types';
import { formatTime12Hour, getOutletDisplayName } from '../utils/format';

export const SCHEDULER_POLL_INTERVAL_MS = 5000;

const WEEKDAY_BY_JS_DAY: readonly Weekday[] = [
  'Sun',
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
] as const;

const MAX_TRIGGER_CACHE_ENTRIES = 200;

/**
 * Module-scoped trigger map (`triggerKey -> "YYYY-MM-DD HH:MM"`) so each
 * scheduled routine fires at most once per minute across re-renders.
 */
const sharedLastTriggeredMap = new Map<string, string>();

export interface DueAutomationTrigger {
  rule: AutomationRule;
  targetState: boolean;
  triggerKey: string;
  minuteKey: string;
  phase: 'single' | 'window_start' | 'window_end';
}

export function formatLocalHHMM(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatLocalDateMinuteKey(date: Date): string {
  const yyyy = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mo}-${dd} ${formatLocalHHMM(date)}`;
}

export function isRuleScheduledForWeekday(
  rule: AutomationRule,
  weekday: Weekday
): boolean {
  // Empty `days` represents a one-time ("مرة واحدة") routine — eligible today
  if (!Array.isArray(rule.days) || rule.days.length === 0) {
    return true;
  }
  return rule.days.includes(weekday);
}

/**
 * Pure evaluator returning all enabled routines due at `now` that have not
 * already fired during this `YYYY-MM-DD HH:MM` minute.
 */
export function evaluateDueAutomationTriggers(
  rules: AutomationRule[],
  now: Date,
  lastTriggeredMap: Map<string, string>
): DueAutomationTrigger[] {
  const hhmm = formatLocalHHMM(now);
  const minuteKey = formatLocalDateMinuteKey(now);
  const todayIdx = now.getDay();
  const todayWeekday = WEEKDAY_BY_JS_DAY[todayIdx];
  const yesterdayWeekday = WEEKDAY_BY_JS_DAY[(todayIdx + 6) % 7];

  const due: DueAutomationTrigger[] = [];

  for (const rule of rules) {
    if (!rule.enabled) continue;

    if (rule.action === 'time_window') {
      const startKey = `${rule.id}:start`;
      if (
        rule.time === hhmm &&
        isRuleScheduledForWeekday(rule, todayWeekday) &&
        lastTriggeredMap.get(startKey) !== minuteKey
      ) {
        due.push({
          rule,
          targetState: true,
          triggerKey: startKey,
          minuteKey,
          phase: 'window_start',
        });
      }

      if (rule.endTime && rule.endTime === hhmm) {
        const endKey = `${rule.id}:end`;
        // If window crosses midnight (e.g., 23:00 -> 01:00), match yesterday's weekday
        const crossesMidnight = rule.endTime < rule.time;
        const effectiveWeekday = crossesMidnight ? yesterdayWeekday : todayWeekday;
        if (
          isRuleScheduledForWeekday(rule, effectiveWeekday) &&
          lastTriggeredMap.get(endKey) !== minuteKey
        ) {
          due.push({
            rule,
            targetState: false,
            triggerKey: endKey,
            minuteKey,
            phase: 'window_end',
          });
        }
      }
      continue;
    }

    if (
      rule.time === hhmm &&
      isRuleScheduledForWeekday(rule, todayWeekday) &&
      lastTriggeredMap.get(rule.id) !== minuteKey
    ) {
      due.push({
        rule,
        targetState: rule.action === 'turn_on',
        triggerKey: rule.id,
        minuteKey,
        phase: 'single',
      });
    }
  }

  return due;
}

function pruneLastTriggeredMap(map: Map<string, string>): void {
  while (map.size > MAX_TRIGGER_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

/**
 * Checks all enabled routines against `now`, executes due outlet/master
 * commands through `useDeviceStore`, records the execution in `useActivityStore`,
 * and automatically disables one-time (`days.length === 0`) routines after firing.
 */
export async function runDueAutomations(
  now: Date = new Date(),
  lastTriggeredMap: Map<string, string> = sharedLastTriggeredMap
): Promise<DueAutomationTrigger[]> {
  const automationStore = useAutomationStore.getState();
  const dueTriggers = evaluateDueAutomationTriggers(
    automationStore.rules,
    now,
    lastTriggeredMap
  );

  if (dueTriggers.length === 0) {
    return [];
  }

  // Mark triggered immediately before awaiting async commands to prevent double-fires
  for (const trigger of dueTriggers) {
    lastTriggeredMap.set(trigger.triggerKey, trigger.minuteKey);
  }
  pruneLastTriggeredMap(lastTriggeredMap);

  const lang = usePreferencesStore.getState().language;
  const isAr = lang === 'ar';

  for (const trigger of dueTriggers) {
    const { rule, targetState, phase } = trigger;
    const deviceState = useDeviceStore.getState();
    const activitySource =
      deviceState.transportEnvironment === 'mock' ? 'demo' : 'hardware';
    const scheduledHHMM =
      phase === 'window_end' && rule.endTime ? rule.endTime : rule.time;
    const formattedTime = formatTime12Hour(scheduledHHMM, lang);

    try {
      if (rule.targetType === 'master') {
        const res = await deviceState.setMasterPower(targetState, {
          overrideProtected: false,
        });

        useActivityStore.getState().recordEvent({
          source: activitySource,
          type: targetState ? 'master_on' : 'master_off',
          outcome: res.ok ? 'success' : 'failure',
          title: isAr
            ? `روتين تلقائي · ${rule.name}`
            : `Auto Routine · ${rule.name}`,
          description: res.ok
            ? isAr
              ? targetState
                ? `تم تشغيل المشترك بالكامل تلقائياً الساعة ${formattedTime}`
                : `تم إيقاف المقابس غير المحمية تلقائياً الساعة ${formattedTime}`
              : targetState
                ? `Automatically powered on all outlets at ${formattedTime}`
                : `Automatically turned off unprotected outlets at ${formattedTime}`
            : (res.errorMessage ??
              (isAr
                ? `تعذر تنفيذ الروتين التلقائي الساعة ${formattedTime}`
                : `Failed to execute scheduled routine at ${formattedTime}`)),
        });
      } else if (rule.targetOutletId) {
        const targetOutlet = deviceState.outlets.find(
          (o) => o.id === rule.targetOutletId
        );
        const outletDisplayName = targetOutlet
          ? getOutletDisplayName(targetOutlet, lang)
          : isAr
            ? 'المقبس'
            : 'Outlet';

        const res = await deviceState.toggleOutlet(
          rule.targetOutletId,
          targetState
        );

        useActivityStore.getState().recordEvent({
          source: activitySource,
          type: targetState ? 'outlet_on' : 'outlet_off',
          outcome: res.ok ? 'success' : 'failure',
          title: isAr
            ? `روتين تلقائي · ${rule.name}`
            : `Auto Routine · ${rule.name}`,
          description: res.ok
            ? isAr
              ? targetState
                ? `تم تشغيل ${outletDisplayName} تلقائياً الساعة ${formattedTime}`
                : `تم إيقاف ${outletDisplayName} تلقائياً الساعة ${formattedTime}`
              : targetState
                ? `Automatically turned on ${outletDisplayName} at ${formattedTime}`
                : `Automatically turned off ${outletDisplayName} at ${formattedTime}`
            : (res.errorMessage ??
              (isAr
                ? `تعذر تنفيذ الروتين على ${outletDisplayName}`
                : `Failed to execute routine on ${outletDisplayName}`)),
          outletId: targetOutlet?.id ?? rule.targetOutletId,
          channelNumber: targetOutlet?.channelNumber,
        });
      }

      // Automatically disable one-time ("مرة واحدة") routines once finished
      const isOneTime = !Array.isArray(rule.days) || rule.days.length === 0;
      const shouldDisableOneTime =
        isOneTime &&
        (phase === 'single' ||
          phase === 'window_end' ||
          (phase === 'window_start' && !rule.endTime));

      if (shouldDisableOneTime) {
        useAutomationStore.getState().setRuleEnabled(rule.id, false);
      }
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.info('[AutomationScheduler] Failed running routine:', rule.id, err);
      }
    }
  }

  return dueTriggers;
}

/**
 * Lightweight global routine scheduler mounted in `app/_layout.tsx`.
 * Polls enabled routines every 5 seconds and on app foreground resume.
 */
export function useAutomationScheduler(enabled: boolean = true): void {
  useEffect(() => {
    if (!enabled) return;

    void runDueAutomations();

    const intervalId = setInterval(() => {
      void runDueAutomations();
    }, SCHEDULER_POLL_INTERVAL_MS);

    const appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          void runDueAutomations();
        }
      }
    );

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
    };
  }, [enabled]);
}
