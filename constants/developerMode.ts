export type AppRuntimeEnvironment = 'development' | 'preview' | 'production';

export const DEVELOPER_MODE_UNLOCK_TAPS = 5;

let appEnvOverride: AppRuntimeEnvironment | null = null;

/**
 * Allows automated tests to deterministically simulate `'production'` vs
 * `'development'` runtime profiles without mutating global environment vars.
 */
export function setAppEnvironmentOverride(
  env?: AppRuntimeEnvironment | null
): void {
  appEnvOverride = env ?? null;
}

/**
 * Resolves the current runtime profile.
 * Treats `EXPO_PUBLIC_APP_ENV === 'production'` or React Native release bundles
 * (`__DEV__ === false` without an explicit development env override) as `'production'`.
 */
export function resolveAppEnvironment(): AppRuntimeEnvironment {
  if (appEnvOverride) {
    return appEnvOverride;
  }

  const rawEnv = (process.env.EXPO_PUBLIC_APP_ENV ?? '').trim().toLowerCase();
  if (rawEnv === 'production' || rawEnv === 'prod' || rawEnv === 'release') {
    return 'production';
  }
  if (rawEnv === 'preview' || rawEnv === 'staging') {
    return 'preview';
  }
  if (rawEnv === 'development' || rawEnv === 'dev') {
    return 'development';
  }

  const devGlobal = (globalThis as { __DEV__?: boolean }).__DEV__;
  if (devGlobal === false) {
    return 'production';
  }

  return 'development';
}

/**
 * Returns true when running in a production / presentation release build.
 */
export function isProductionEnvironment(): boolean {
  return resolveAppEnvironment() === 'production';
}

/**
 * Returns true when Demo / Simulation controls, mock device IDs (`EN-ESP32-S4-8A4F`),
 * simulated telemetry/logs, and diagnostic tools should be active & visible.
 * Always false by default until Developer Mode is explicitly enabled.
 */
export function isDeveloperModeEnabled(developerMode: boolean): boolean {
  return Boolean(developerMode);
}

/**
 * Returns true ONLY when BOTH Developer Mode AND explicit Demo / Simulation Mode
 * (`isDemoMode && transportEnvironment === 'mock'`) are active.
 * Used by the 4-step ESP32 pairing wizard (`Esp32PairingModal`) and setup cards so
 * simulated ESP32 discovery (`EN-ESP32-S4-8A4F`) and mock Wi-Fi scans remain strictly
 * hidden whenever Demo Mode is off—even if Developer Mode itself is unlocked.
 */
export function canExposePairingSimulation(params: {
  developerMode: boolean;
  isDemoMode: boolean;
  transportEnvironment: 'mock' | 'hardware';
}): boolean {
  return Boolean(
    params.developerMode &&
      params.isDemoMode &&
      params.transportEnvironment === 'mock'
  );
}

/**
 * Returns true when the Developer Mode settings section itself is visible in Settings:
 * - Visible in non-production (`development` / `preview`) builds so engineers can toggle it.
 * - Hidden in `'production'` builds until unlocked via the 5-tap version gesture
 *   (`developerModeUnlocked`) or while `developerMode` is currently active.
 */
export function shouldShowDeveloperSettingsSection(params: {
  developerMode: boolean;
  developerModeUnlocked?: boolean;
}): boolean {
  if (params.developerMode || params.developerModeUnlocked) {
    return true;
  }
  return !isProductionEnvironment();
}
