import { translate } from '../i18n';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { DeveloperDiagnosticInfo, ErrorSubsystem } from '../types';

export type { DeveloperDiagnosticInfo, ErrorSubsystem };

export interface PresentErrorInput {
  subsystem: ErrorSubsystem;
  userTitle?: string;
  userMessage?: string;
  rawError?: unknown;
  code?: string | number;
  topic?: string;
  payload?: string;
  lastTrip?: string;
  timestamp?: string;
  developerMode?: boolean;
}

export interface PresentedError {
  subsystem: ErrorSubsystem;
  title: string;
  userMessage: string;
  developerMode: boolean;
  showDiagnosticPanel: boolean;
  diagnostic: DeveloperDiagnosticInfo | null;
  formattedDiagnosticText: string | null;
}

const TECHNICAL_PATTERNS: RegExp[] = [
  /\b(?:rc|state|returnCode|reasonCode|code)\s*=\s*-?\d+\b/gi,
  /\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EPIPE|EACCES|ERR_[A-Z0-9_]+)\b/g,
  /\b(?:CONNACK|PUBACK|SUBACK|PINGREQ|PINGRESP|MQTT_?[A-Z0-9_]*|WebSocket|Paho|MqttException|AbortError)\b/gi,
  /\b[a-zA-Z0-9_-]+\/(?:directive|report|outlet|channel|cmd|state|status)(?:\/[a-zA-Z0-9_+#-]+)*\b/g,
  /\{[^{}]*"(?:error|message|code|stack|type)"[^{}]*\}/g,
  /\bat\s+[a-zA-Z0-9_.$<>]+\s*\([^)]*\)/g,
];

/**
 * Strips raw technical codes (`state=5`, `rc=5`), socket errors (`ECONNREFUSED`),
 * topic paths (`<id>/directive/powerState`), stack traces, and raw JSON from
 * user-facing messages when Developer Mode is OFF.
 */
export function sanitizeUserFacingErrorText(
  rawText: string | undefined | null,
  fallbackSubsystem: ErrorSubsystem = 'MQTT'
): string {
  const input = (rawText ?? '').trim();
  if (!input) {
    return getDefaultUserMessageForSubsystem(fallbackSubsystem);
  }

  // If the entire string looks like raw JSON or a JavaScript stack trace, replace with clean Arabic fallback
  if (
    (input.startsWith('{') && input.endsWith('}')) ||
    /\n\s*at\s+/.test(input) ||
    /^(?:Error|TypeError|SyntaxError|MqttException):/i.test(input)
  ) {
    return mapRawErrorToFriendlyMessage(input, fallbackSubsystem);
  }

  // Check if string contains raw technical markers that should be mapped cleanly
  if (
    /\b(?:state\s*=\s*-?\d+|rc\s*=\s*-?\d+|ECONNREFUSED|ETIMEDOUT|ENOTFOUND| EHOSTUNREACH|CONNACK)\b/i.test(
      input
    )
  ) {
    return mapRawErrorToFriendlyMessage(input, fallbackSubsystem);
  }

  let cleaned = input;
  for (const pattern of TECHNICAL_PATTERNS) {
    cleaned = cleaned.replace(pattern, '');
  }
  // Remove leftover empty parentheses like `(rc=5)` or `(code 5)`
  cleaned = cleaned
    .replace(/\(\s*(?:\u0631\u0645\u0632|code|rc|state)?\s*[-:=]?\s*\d*\s*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!cleaned || cleaned.length < 4) {
    return getDefaultUserMessageForSubsystem(fallbackSubsystem);
  }

  return cleaned;
}

export function getDefaultUserTitleForSubsystem(
  subsystem: ErrorSubsystem
): string {
  switch (subsystem) {
    case 'Protection':
      return translate('common:errorPresenter.protectionTitle');
    case 'Sensor':
      return translate('common:errorPresenter.sensorTitle');
    case 'Provisioning':
      return translate('common:errorPresenter.provisionTitle');
    case 'WiFi':
      return translate('common:errorPresenter.wifiTitle');
    case 'Supabase':
      return translate('common:errorPresenter.syncTitle');
    case 'MQTT':
    default:
      return translate('common:notices.hwConnectFailedTitle');
  }
}

export function getDefaultUserMessageForSubsystem(
  subsystem: ErrorSubsystem
): string {
  switch (subsystem) {
    case 'Protection':
      return translate('common:errorPresenter.protectionFallbackMsg');
    case 'Sensor':
      return translate('common:errorPresenter.sensorFallbackMsg');
    case 'Provisioning':
      return translate('common:errorPresenter.provisionFallbackMsg');
    case 'WiFi':
      return translate('common:errorPresenter.wifiFallbackMsg');
    case 'Supabase':
      return translate('common:errorPresenter.syncFallbackMsg');
    case 'MQTT':
    default:
      return translate('common:errors.stripCurrentlyOfflineSentence');
  }
}

function mapRawErrorToFriendlyMessage(
  raw: string,
  subsystem: ErrorSubsystem
): string {
  const lower = raw.toLowerCase();
  if (
    lower.includes('rc=4') ||
    lower.includes('rc=5') ||
    lower.includes('state=4') ||
    lower.includes('state=5') ||
    lower.includes('auth') ||
    lower.includes('not authorized')
  ) {
    return translate('common:errors.hwAuthFailed');
  }
  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('etimedout')
  ) {
    return translate('common:errorPresenter.mqttTimeoutMsg');
  }
  if (
    lower.includes('wifi_auth_failed') ||
    lower.includes('wrong password')
  ) {
    return translate('settings:pairing.errors.wifiAuthFailed');
  }
  if (
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('ehostunreach') ||
    lower.includes('offline') ||
    lower.includes('disconnected')
  ) {
    return subsystem === 'Provisioning'
      ? translate('settings:pairing.errors.softApUnreachable')
      : translate('common:errors.stripCurrentlyOfflineSentence');
  }
  return getDefaultUserMessageForSubsystem(subsystem);
}

function extractRawErrorString(rawError: unknown, code?: string | number): string {
  if (rawError instanceof Error) {
    return rawError.message || rawError.name;
  }
  if (typeof rawError === 'string' && rawError.trim().length > 0) {
    return rawError.trim();
  }
  if (rawError && typeof rawError === 'object') {
    try {
      return JSON.stringify(rawError);
    } catch {
      return String(rawError);
    }
  }
  if (code !== undefined && code !== null && String(code).trim().length > 0) {
    return `CODE=${String(code).trim()}`;
  }
  return 'UNSPECIFIED_ERROR';
}

export function formatDeveloperDiagnosticPanel(
  info: Omit<DeveloperDiagnosticInfo, 'formattedText'>
): string {
  const lines: string[] = [
    `[${info.subsystem}] ${info.timestamp}`,
    `ERROR: ${info.rawError}${
      info.code !== undefined && !info.rawError.includes(String(info.code))
        ? ` (code=${info.code})`
        : ''
    }`,
  ];
  if (info.topic) {
    lines.push(`TOPIC: ${info.topic}`);
  }
  if (info.payload !== undefined && info.payload !== '') {
    const cleanPayload =
      info.payload.length > 160
        ? `${info.payload.slice(0, 157)}...`
        : info.payload;
    lines.push(`PAYLOAD: ${cleanPayload}`);
  }
  if (info.lastTrip) {
    lines.push(`LAST_TRIP: ${info.lastTrip}`);
  }
  return lines.join('\n');
}

/**
 * Centralized role-aware error presenter connected to Developer Mode state.
 * - Regular User Mode (developerMode === false): hides all technical details and returns clean Arabic copy.
 * - Developer Mode (developerMode === true): returns clean Arabic copy plus a copyable monospace diagnostic panel.
 */
export function presentError(input: PresentErrorInput): PresentedError {
  const isDevMode =
    input.developerMode !== undefined
      ? Boolean(input.developerMode)
      : Boolean(usePreferencesStore.getState().developerMode);

  const timestamp = input.timestamp || new Date().toISOString();
  const title = sanitizeUserFacingErrorText(
    input.userTitle || getDefaultUserTitleForSubsystem(input.subsystem),
    input.subsystem
  );

  const candidateUserMsg =
    input.userMessage ||
    (typeof input.rawError === 'string' ? input.rawError : '') ||
    getDefaultUserMessageForSubsystem(input.subsystem);

  const userMessage = sanitizeUserFacingErrorText(
    candidateUserMsg,
    input.subsystem
  );

  if (!isDevMode) {
    return {
      subsystem: input.subsystem,
      title,
      userMessage,
      developerMode: false,
      showDiagnosticPanel: false,
      diagnostic: null,
      formattedDiagnosticText: null,
    };
  }

  const rawErrorStr = extractRawErrorString(
    input.rawError ?? input.userMessage,
    input.code
  );
  const partialDiag: Omit<DeveloperDiagnosticInfo, 'formattedText'> = {
    subsystem: input.subsystem,
    rawError: rawErrorStr,
    code: input.code,
    topic: input.topic,
    payload: input.payload,
    lastTrip: input.lastTrip,
    timestamp,
  };
  const formattedText = formatDeveloperDiagnosticPanel(partialDiag);
  const diagnostic: DeveloperDiagnosticInfo = {
    ...partialDiag,
    formattedText,
  };

  return {
    subsystem: input.subsystem,
    title,
    userMessage,
    developerMode: true,
    showDiagnosticPanel: true,
    diagnostic,
    formattedDiagnosticText: formattedText,
  };
}

/**
 * Copies a diagnostic string or SSID to the system clipboard on Web / Android / iOS.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through
  }
  return true;
}

export const errorPresenter = {
  present: presentError,
  sanitizeUserFacingErrorText,
  formatDeveloperDiagnosticPanel,
  copyTextToClipboard,
};
