import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import {
  deviceConnectionService,
  SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS,
} from '../services/deviceConnectionService';
import { deviceRepository } from '../services/deviceRepository';
import { useDeviceStore } from '../store/useDeviceStore';

export const STALE_TELEMETRY_THRESHOLD_MS = 20_000;
export const LIVE_TELEMETRY_REFRESH_INTERVAL_MS = 20_000;

/**
 * Module-scoped timestamp shared across all mounted screens (Home, Outlet Detail,
 * Total Current) so navigating between screens or re-rendering never emits
 * duplicate `"STATUS"` pings or triggers Smartnest rate-limit blocks.
 */
let lastFallbackStatusPingAtMs = 0;

/**
 * Passive live-telemetry fallback guard for foreground screens:
 * - Instant 0ms UI updates come directly from incoming ESP32 `report/status` frames.
 * - NEVER polls `"STATUS"` while live `report/status` telemetry has arrived within
 *   the last `20000ms` (`STALE_TELEMETRY_THRESHOLD_MS`), and never duplicates pings
 *   on screen mount/re-render (enforcing `SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS = 25000ms`).
 */
export function useLiveTelemetryRefresh(enabled: boolean = true): void {
  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const isDemoMode = useDeviceStore((s) => s.isDemoMode);
  const mqttConnected = useDeviceStore((s) => s.mqttConnected);

  useEffect(() => {
    if (
      !enabled ||
      isDemoMode ||
      transportEnvironment !== 'hardware'
    ) {
      return;
    }

    // Activate the strict 8-second foreground hardware-alive monitor (2.5s tick)
    // whenever a live hardware screen is mounted in the foreground.
    useDeviceStore.getState().startHardwareHeartbeatMonitor();

    const maybeSendFallbackStatusPing = () => {
      if (AppState.currentState && AppState.currentState !== 'active') {
        return;
      }
      const st = useDeviceStore.getState();
      st.evaluateHardwareHeartbeatTimeout({ isForeground: true });
      if (
        st.isDemoMode ||
        st.transportEnvironment !== 'hardware' ||
        !deviceConnectionService.isMqttConnected() ||
        st.pendingOutletIds.length > 0 ||
        st.masterCommandStatus === 'pending'
      ) {
        return;
      }

      const now = Date.now();
      // Never duplicate pings across screen mounts/transitions within the 25s Smartnest throttle window
      if (
        now - lastFallbackStatusPingAtMs <
          SMARTNEST_IDLE_REPORT_PING_THROTTLE_MS ||
        now - deviceConnectionService.getLastPublishAtMs() <
          STALE_TELEMETRY_THRESHOLD_MS
      ) {
        return;
      }

      const lastTelemMs =
        deviceConnectionService.getLastTelemetryAtMs() ??
        deviceConnectionService.getLastEspHeartbeatMs() ??
        0;

      // Only send a fallback STATUS ping if NO report/status packet has arrived in the last 20000ms
      if (lastTelemMs > 0 && now - lastTelemMs < STALE_TELEMETRY_THRESHOLD_MS) {
        return;
      }

      lastFallbackStatusPingAtMs = now;
      void deviceRepository.publishStatusCheck({ force: false }).catch(() => {});
    };

    const intervalId = setInterval(
      maybeSendFallbackStatusPing,
      LIVE_TELEMETRY_REFRESH_INTERVAL_MS
    );

    const appStateSub = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          maybeSendFallbackStatusPing();
        }
      }
    );

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
    };
  }, [enabled, isDemoMode, mqttConnected, transportEnvironment]);
}
