import {
  CheckCircle2,
  Download,
  Globe,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  WebView as WebViewType,
  WebViewMessageEvent,
  WebViewNavigation,
  WebViewProps,
} from 'react-native-webview';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { translate, useTranslation } from '../../i18n';
import {
  buildSmartnestBeforeLoadScript,
  buildSmartnestDomScannerScript,
  createInitialSmartnestPendingCapture,
  isSmartnestAuthenticatedUrl,
  isSmartnestCaptureComplete,
  isValidSmartnestApiKey,
  isValidSmartnestUsername,
  mergeSmartnestPartialCapture,
  parseSmartnestWebViewMessage,
  persistCapturedSmartnestCredentials,
  SMARTNEST_CLEAN_USER_AGENT,
  SMARTNEST_FALLBACK_PORTAL_URL,
  SMARTNEST_LOGIN_ENTRY_URL,
  SMARTNEST_SYNC_TIMEOUT_MS,
  type SmartnestCapturePersistResult,
  type SmartnestPendingCapture,
} from '../../services/smartnestService';
import { useDeviceStore } from '../../store/useDeviceStore';
import { Button } from '../ui/Button';
import { ElectronovaLogo } from '../ui/ElectronovaLogo';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';

export {
  persistCapturedSmartnestCredentials,
  type SmartnestCapturePersistResult,
};

type WebViewComponentType = React.ComponentType<
  WebViewProps & React.RefAttributes<WebViewType>
>;

function getWebViewComponent(): WebViewComponentType | null {
  try {
    // Lazy-require so Node unit tests (`npm test`) never fail when native WebView is unlinked
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-webview') as {
      WebView?: WebViewComponentType;
      default?: WebViewComponentType;
    };
    return mod?.WebView ?? mod?.default ?? null;
  } catch {
    return null;
  }
}

const NativeWebViewComponent: WebViewComponentType | null = getWebViewComponent();

export interface SmartnestWebViewModalProps {
  visible: boolean;
  onClose: () => void;
  onConnected?: (result: SmartnestCapturePersistResult) => void;
}

type ExtractionStage =
  | 'waiting_login'
  | 'extracting'
  | 'captured'
  | 'incomplete';

export function SmartnestWebViewModal({
  visible,
  onClose,
  onConnected,
}: SmartnestWebViewModalProps) {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, rowDirection, alignStart } = useTranslation();
  const showNotice = useDeviceStore((s) => s.showNotice);

  const webViewRef = useRef<WebViewType | null>(null);
  const hasHandledCaptureRef = useRef(false);
  const authDetectedRef = useRef(false);
  const sawLoginUrlRef = useRef(false);
  const pendingCaptureRef = useRef<SmartnestPendingCapture>(
    createInitialSmartnestPendingCapture()
  );
  const crawlTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const hydrationPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const safetyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [portalSourceUri, setPortalSourceUri] = useState(
    SMARTNEST_LOGIN_ENTRY_URL
  );
  const [stage, setStage] = useState<ExtractionStage>('waiting_login');
  const [isSyncOverlayActive, setIsSyncOverlayActive] = useState(false);
  const [timedOutFallback, setTimedOutFallback] = useState(false);
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [currentUrl, setCurrentUrl] = useState(SMARTNEST_LOGIN_ENTRY_URL);
  const [discoveredCount, setDiscoveredCount] = useState(0);

  const clearBackgroundTimers = useCallback(() => {
    for (const timer of crawlTimersRef.current) {
      clearTimeout(timer);
    }
    crawlTimersRef.current = [];
    if (hydrationPollRef.current) {
      clearInterval(hydrationPollRef.current);
      hydrationPollRef.current = null;
    }
    if (safetyTimeoutRef.current) {
      clearTimeout(safetyTimeoutRef.current);
      safetyTimeoutRef.current = null;
    }
  }, []);

  const resetModalSession = useCallback(() => {
    hasHandledCaptureRef.current = false;
    authDetectedRef.current = false;
    sawLoginUrlRef.current = false;
    pendingCaptureRef.current = createInitialSmartnestPendingCapture();
    setPortalSourceUri(SMARTNEST_LOGIN_ENTRY_URL);
    setStage('waiting_login');
    setIsSyncOverlayActive(false);
    setTimedOutFallback(false);
    setIsPageLoading(true);
    setCurrentUrl(SMARTNEST_LOGIN_ENTRY_URL);
    setDiscoveredCount(0);
  }, []);

  useEffect(() => {
    if (visible) {
      hasHandledCaptureRef.current = false;
      authDetectedRef.current = false;
      sawLoginUrlRef.current = false;
      pendingCaptureRef.current = createInitialSmartnestPendingCapture();
    }
    return () => {
      clearBackgroundTimers();
    };
  }, [visible, clearBackgroundTimers]);

  const handleClose = useCallback(() => {
    clearBackgroundTimers();
    resetModalSession();
    onClose();
  }, [clearBackgroundTimers, onClose, resetModalSession]);

  const finalizeCapture = useCallback(
    async (capture: SmartnestPendingCapture) => {
      if (hasHandledCaptureRef.current) return;
      if (
        !isValidSmartnestUsername(capture.username) ||
        !isValidSmartnestApiKey(capture.apiKey)
      ) {
        return;
      }

      hasHandledCaptureRef.current = true;
      clearBackgroundTimers();
      setStage('captured');
      setDiscoveredCount(capture.devices.length);

      try {
        const result = await persistCapturedSmartnestCredentials({
          type: 'SMARTNEST_CAPTURED',
          username: capture.username.trim(),
          apiKey: capture.apiKey.trim(),
          devices: capture.devices.slice(0, 4),
        });

        haptics.triggerSuccess();
        onConnected?.(result);

        showNotice(
          'success',
          translate('settings:settings.smartnestWebView.capturedToastTitle'),
          translate('settings:settings.smartnestWebView.capturedToastMsg', {
            username: result.username,
            count: result.linkedDeviceCount,
          })
        );

        // Close immediately — zero user touch needed after login
        resetModalSession();
        onClose();
      } catch {
        hasHandledCaptureRef.current = false;
        haptics.triggerError();
        setTimedOutFallback(true);
        setStage('incomplete');
      }
    },
    [
      clearBackgroundTimers,
      haptics,
      onClose,
      onConnected,
      resetModalSession,
      showNotice,
    ]
  );

  const navigateHiddenWebViewSilently = useCallback((targetUrl: string) => {
    if (!targetUrl || hasHandledCaptureRef.current) return;
    const escaped = JSON.stringify(targetUrl);
    webViewRef.current?.injectJavaScript(`
      try {
        var targetParsed = new URL(${escaped}, window.location.origin);
        var currNorm = String(window.location.pathname || '').toLowerCase().replace(/\\/+$/, '');
        var nextNorm = String(targetParsed.pathname || '').toLowerCase().replace(/\\/+$/, '');
        if (currNorm !== nextNorm) {
          window.location.href = targetParsed.toString();
        } else if (typeof window.__EN_SN_CHECK_STATE__ === 'function') {
          window.__EN_SN_CHECK_STATE__(false);
        }
      } catch (e) {}
      true;
    `);
  }, []);

  const activatePostLoginSync = useCallback(
    (originUrlHint?: string) => {
      if (hasHandledCaptureRef.current || authDetectedRef.current) return;
      authDetectedRef.current = true;
      setIsSyncOverlayActive(true);
      setTimedOutFallback(false);
      setStage('extracting');

      let baseOrigin = 'https://www.smartnest.cz';
      try {
        if (originUrlHint) {
          baseOrigin = new URL(originUrlHint).origin;
        }
      } catch {
        baseOrigin = 'https://www.smartnest.cz';
      }

      // Immediately run DOM + storage + active same-origin fetch probes
      webViewRef.current?.injectJavaScript(buildSmartnestDomScannerScript());

      // Continuous 400ms hydration poll until real username, 32-hex API-key, and all 4 devices render
      if (!hydrationPollRef.current) {
        hydrationPollRef.current = setInterval(() => {
          if (hasHandledCaptureRef.current) return;
          const curr = pendingCaptureRef.current;
          if (isSmartnestCaptureComplete(curr, { minDevices: 4 })) {
            void finalizeCapture(curr);
            return;
          }
          webViewRef.current?.injectJavaScript(
            `try { if (typeof window.__EN_SN_CHECK_STATE__ === 'function') { window.__EN_SN_CHECK_STATE__(false); } } catch (e) {} true;`
          );
        }, 400);
      }

      // Silent hidden WebView crawler Step 1 (+900ms): open hamburger menu -> Account if apiKey missing,
      // or navigate to /profile when fewer than 4 devices have been fetched yet
      const step1Timer = setTimeout(() => {
        if (hasHandledCaptureRef.current) return;
        const curr = pendingCaptureRef.current;
        if (isSmartnestCaptureComplete(curr, { minDevices: 4 })) {
          void finalizeCapture(curr);
          return;
        }
        if (!curr.username || !curr.apiKey) {
          if (curr.accountRouteHint) {
            navigateHiddenWebViewSilently(curr.accountRouteHint);
          } else {
            webViewRef.current?.injectJavaScript(`
              ${buildSmartnestDomScannerScript()}
              if (typeof window.__EN_SN_OPEN_ACCOUNT__ === 'function') {
                window.__EN_SN_OPEN_ACCOUNT__();
              }
              true;
            `);
          }
        } else if (curr.devices.length < 4 && !curr.scannedDevicesView) {
          const devTarget = curr.devicesRouteHint || `${baseOrigin}/profile`;
          navigateHiddenWebViewSilently(devTarget);
        }
      }, 900);

      // Silent hidden WebView crawler Step 2 (+2.3s): navigate directly to /account or /profile if needed
      const step2Timer = setTimeout(() => {
        if (hasHandledCaptureRef.current) return;
        const curr = pendingCaptureRef.current;
        if (isSmartnestCaptureComplete(curr, { minDevices: 4 })) {
          void finalizeCapture(curr);
          return;
        }
        if (!curr.username || !curr.apiKey) {
          const accTarget = curr.accountRouteHint || `${baseOrigin}/account`;
          navigateHiddenWebViewSilently(accTarget);
        } else if (curr.devices.length < 4 && !curr.scannedDevicesView) {
          pendingCaptureRef.current = {
            ...curr,
            scannedDevicesView: true,
          };
          const devTarget = curr.devicesRouteHint || `${baseOrigin}/profile`;
          navigateHiddenWebViewSilently(devTarget);
        }
      }, 2300);

      // Silent hidden WebView crawler Step 3 (+4.2s): re-scan Account view & finalize
      const step3Timer = setTimeout(() => {
        if (hasHandledCaptureRef.current) return;
        const curr = pendingCaptureRef.current;
        if (isSmartnestCaptureComplete(curr, { allowZeroDevices: true })) {
          void finalizeCapture(curr);
          return;
        }
        webViewRef.current?.injectJavaScript(`
          ${buildSmartnestDomScannerScript()}
          if (typeof window.__ELECTRONOVA_SMARTNEST_EXTRACT_NOW__ === 'function') {
            window.__ELECTRONOVA_SMARTNEST_EXTRACT_NOW__(false);
          }
          true;
        `);
      }, 4200);

      // Step 4 (+6.2s): if username + apiKey are captured, finalize even if account has 0 devices
      const step4Timer = setTimeout(() => {
        if (hasHandledCaptureRef.current) return;
        const curr = pendingCaptureRef.current;
        if (isSmartnestCaptureComplete(curr, { allowZeroDevices: true })) {
          void finalizeCapture(curr);
        }
      }, 6200);

      crawlTimersRef.current.push(
        step1Timer,
        step2Timer,
        step3Timer,
        step4Timer
      );

      // 12-second safety timeout fallback so the user can never get stuck
      safetyTimeoutRef.current = setTimeout(() => {
        safetyTimeoutRef.current = null;
        if (hasHandledCaptureRef.current) return;
        const curr = pendingCaptureRef.current;
        if (isSmartnestCaptureComplete(curr, { allowZeroDevices: true })) {
          void finalizeCapture(curr);
          return;
        }
        setTimedOutFallback(true);
        setStage('incomplete');
      }, SMARTNEST_SYNC_TIMEOUT_MS);
    },
    [finalizeCapture, navigateHiddenWebViewSilently]
  );

  const handleReload = useCallback(() => {
    haptics.triggerSelection();
    setIsPageLoading(true);
    webViewRef.current?.reload();
  }, [haptics]);

  const handleFallbackExtractNow = useCallback(() => {
    haptics.triggerSelection();
    setStage('extracting');
    const triggerScript = `
      ${buildSmartnestDomScannerScript()}
      if (typeof window.__ELECTRONOVA_SMARTNEST_EXTRACT_NOW__ === 'function') {
        window.__ELECTRONOVA_SMARTNEST_EXTRACT_NOW__(true);
      }
      true;
    `;
    webViewRef.current?.injectJavaScript(triggerScript);
  }, [haptics]);

  const handleWebViewMessage = useCallback(
    async (event: WebViewMessageEvent) => {
      const parsed = parseSmartnestWebViewMessage(event?.nativeEvent?.data);
      if (!parsed || hasHandledCaptureRef.current) return;

      if (parsed.type === 'SMARTNEST_NOTICE') {
        if (parsed.noticeCode === 'email_verify_suppressed') {
          activatePostLoginSync(currentUrl);
          webViewRef.current?.injectJavaScript(
            buildSmartnestDomScannerScript()
          );
        }
        return;
      }

      if (parsed.type === 'SMARTNEST_AUTH_DETECTED') {
        activatePostLoginSync(parsed.url || currentUrl);
        return;
      }

      if (parsed.type === 'SMARTNEST_PARTIAL_DATA') {
        const merged = mergeSmartnestPartialCapture(
          pendingCaptureRef.current,
          parsed
        );
        pendingCaptureRef.current = merged;
        setDiscoveredCount(merged.devices.length);

        if (merged.username || merged.apiKey || merged.devices.length > 0) {
          activatePostLoginSync(currentUrl);
        }

        if (isSmartnestCaptureComplete(merged, { minDevices: 4 })) {
          await finalizeCapture(merged);
        }
        return;
      }

      if (parsed.type === 'SMARTNEST_STATUS') {
        setStage(parsed.stage);
        if (typeof parsed.deviceCount === 'number' && parsed.deviceCount > 0) {
          setDiscoveredCount(parsed.deviceCount);
        }
        if (parsed.hasUsername || parsed.hasApiKey || (parsed.deviceCount ?? 0) > 0) {
          activatePostLoginSync(currentUrl);
        }
        return;
      }

      if (parsed.type === 'SMARTNEST_CAPTURED') {
        const merged = mergeSmartnestPartialCapture(pendingCaptureRef.current, {
          username: parsed.username,
          apiKey: parsed.apiKey,
          devices: parsed.devices,
        });
        pendingCaptureRef.current = merged;

        if (
          isSmartnestCaptureComplete(merged, {
            minDevices: timedOutFallback ? undefined : 4,
            allowZeroDevices: timedOutFallback,
          })
        ) {
          await finalizeCapture(merged);
        } else {
          activatePostLoginSync(currentUrl);
        }
      }
    },
    [activatePostLoginSync, currentUrl, finalizeCapture, timedOutFallback]
  );

  const showFullSyncOverlay = isSyncOverlayActive && !timedOutFallback;

  const statusLabel =
    stage === 'captured'
      ? t('settings:settings.smartnestWebView.statusCaptured')
      : showFullSyncOverlay || stage === 'extracting'
        ? t('settings:settings.smartnestWebView.statusExtracting')
        : timedOutFallback
          ? t('settings:settings.smartnestWebView.timeoutFallbackHint')
          : t('settings:settings.smartnestWebView.statusWaitingLogin');

  const statusPillBg =
    stage === 'captured'
      ? theme.colors.statusOnlineMuted
      : showFullSyncOverlay || stage === 'extracting'
        ? theme.colors.accentMuted
        : timedOutFallback
          ? theme.colors.statusWarningMuted
          : theme.colors.surfaceRecessed;

  const statusPillBorder =
    stage === 'captured'
      ? theme.colors.statusOnline
      : showFullSyncOverlay || stage === 'extracting'
        ? theme.colors.accent
        : timedOutFallback
          ? theme.colors.statusWarning
          : theme.colors.borderDefault;

  const statusPillTextColor =
    stage === 'captured'
      ? theme.colors.statusOnline
      : showFullSyncOverlay || stage === 'extracting'
        ? theme.colors.accent
        : timedOutFallback
          ? theme.colors.statusWarning
          : theme.colors.textSecondary;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onShow={resetModalSession}
      onRequestClose={handleClose}
    >
      <SafeAreaView
        style={[
          styles.safeArea,
          { backgroundColor: theme.colors.canvas },
        ]}
      >
        {/* Top Modal Header */}
        <View
          style={[
            styles.headerBar,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surface,
              borderBottomColor: theme.colors.borderSubtle,
            },
          ]}
        >
          <View
            style={[
              styles.headerTitleGroup,
              { flexDirection: rowDirection },
            ]}
          >
            <View
              style={[
                styles.headerIconBadge,
                { backgroundColor: theme.colors.accentMuted },
              ]}
            >
              <Globe size={18} color={theme.colors.accent} />
            </View>
            <View style={[styles.flex1, { alignItems: alignStart }]}>
              <Typography variant="subheadline" style={styles.fullWidth}>
                {t('settings:settings.smartnestWebView.modalTitle')}
              </Typography>
              <View
                style={[
                  styles.urlRow,
                  { flexDirection: rowDirection },
                ]}
              >
                <Lock size={11} color={theme.colors.statusOnline} />
                <Typography
                  variant="caption"
                  tone="secondary"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  allowFontScaling={false}
                  style={styles.flex1}
                >
                  {currentUrl}
                </Typography>
              </View>
            </View>
          </View>

          <View
            style={[
              styles.headerActions,
              { flexDirection: rowDirection },
            ]}
          >
            {!showFullSyncOverlay ? (
              <Pressable
                onPress={handleReload}
                accessibilityRole="button"
                accessibilityLabel={t('settings:settings.smartnestWebView.reloadBtn')}
                style={[
                  styles.iconActionBtn,
                  {
                    backgroundColor: theme.colors.surfaceRecessed,
                    borderColor: theme.colors.borderDefault,
                  },
                ]}
              >
                <RefreshCw size={16} color={theme.colors.textPrimary} />
              </Pressable>
            ) : null}

            <Pressable
              onPress={handleClose}
              accessibilityRole="button"
              accessibilityLabel={t('common:actions.close')}
              style={[
                styles.iconActionBtn,
                {
                  backgroundColor: theme.colors.surfaceRecessed,
                  borderColor: theme.colors.borderDefault,
                },
              ]}
            >
              <X size={18} color={theme.colors.textPrimary} />
            </Pressable>
          </View>
        </View>

        {/* Compact Live Status Strip (Subtle Fallback Button ONLY shown after 12s safety timeout) */}
        {!showFullSyncOverlay ? (
          <View
            style={[
              styles.statusStrip,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.colors.surfaceElevated,
                borderBottomColor: theme.colors.borderSubtle,
              },
            ]}
          >
            <View
              style={[
                styles.statusPill,
                {
                  flexDirection: rowDirection,
                  backgroundColor: statusPillBg,
                  borderColor: statusPillBorder,
                },
              ]}
            >
              {stage === 'captured' ? (
                <CheckCircle2 size={14} color={statusPillTextColor} />
              ) : stage === 'extracting' || isPageLoading ? (
                <ActivityIndicator size="small" color={theme.colors.accent} />
              ) : (
                <Sparkles size={14} color={statusPillTextColor} />
              )}
              <Typography
                variant="caption"
                color={statusPillTextColor}
                style={styles.flex1}
              >
                {statusLabel}
                {discoveredCount > 0 ? ` (${discoveredCount})` : ''}
              </Typography>
            </View>

            {timedOutFallback ? (
              <Button
                label={t('settings:settings.smartnestWebView.extractNowBtn')}
                variant="ghost"
                size="sm"
                icon={<Download size={13} color={theme.colors.accent} />}
                onPress={handleFallbackExtractNow}
              />
            ) : null}
          </View>
        ) : null}

        {/* Embedded WebView + Full-Modal Post-Login Syncing Overlay */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.webViewContainer}
        >
          {NativeWebViewComponent ? (
            <NativeWebViewComponent
              ref={webViewRef}
              source={{ uri: portalSourceUri }}
              userAgent={SMARTNEST_CLEAN_USER_AGENT}
              javaScriptEnabled
              domStorageEnabled
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              injectedJavaScriptBeforeContentLoaded={buildSmartnestBeforeLoadScript()}
              injectedJavaScript={buildSmartnestDomScannerScript()}
              onMessage={(ev: WebViewMessageEvent) => {
                void handleWebViewMessage(ev);
              }}
              onHttpError={(ev) => {
                const statusCode = ev?.nativeEvent?.statusCode ?? 0;
                if (
                  statusCode >= 400 &&
                  !authDetectedRef.current &&
                  portalSourceUri !== SMARTNEST_FALLBACK_PORTAL_URL
                ) {
                  setPortalSourceUri(SMARTNEST_FALLBACK_PORTAL_URL);
                }
              }}
              onLoadStart={() => {
                setIsPageLoading(true);
                webViewRef.current?.injectJavaScript(
                  buildSmartnestBeforeLoadScript()
                );
              }}
              onLoadEnd={() => {
                setIsPageLoading(false);
                webViewRef.current?.injectJavaScript(
                  buildSmartnestDomScannerScript()
                );
              }}
              onNavigationStateChange={(navState: WebViewNavigation) => {
                const nextUrl = navState?.url ?? '';
                if (nextUrl) {
                  setCurrentUrl(nextUrl);
                  if (/\/(login|signin|sign-in)\b/i.test(nextUrl)) {
                    sawLoginUrlRef.current = true;
                  } else if (
                    isSmartnestAuthenticatedUrl(nextUrl, sawLoginUrlRef.current)
                  ) {
                    activatePostLoginSync(nextUrl);
                  }
                }
                webViewRef.current?.injectJavaScript(
                  buildSmartnestDomScannerScript()
                );
              }}
              style={styles.webView}
            />
          ) : (
            <View style={styles.fallbackWrapper}>
              <Surface
                variant="default"
                padding="lg"
                radius="lg"
                style={[
                  styles.fallbackCard,
                  { borderColor: theme.colors.borderDefault },
                ]}
              >
                <Globe size={28} color={theme.colors.accent} />
                <Typography variant="headline" align="center">
                  {t('settings:settings.smartnestWebView.modalTitle')}
                </Typography>
                <Typography variant="small" tone="secondary" align="center">
                  {t('settings:settings.smartnestWebView.nativeModuleMissingNote')}
                </Typography>
                <Button
                  label={t('common:actions.close')}
                  variant="primary"
                  onPress={handleClose}
                />
              </Surface>
            </View>
          )}

          {/* Full-Modal Post-Login Sync Overlay (hides Smartnest dashboard completely) */}
          {showFullSyncOverlay ? (
            <View
              pointerEvents="auto"
              style={[
                styles.syncOverlay,
                { backgroundColor: theme.colors.canvas },
              ]}
            >
              <Surface
                variant="elevated"
                padding="lg"
                radius="lg"
                style={[
                  styles.syncOverlayCard,
                  { borderColor: theme.colors.accent },
                ]}
              >
                <ElectronovaLogo variant="emblem" size="md" />
                <ActivityIndicator size="large" color={theme.colors.accent} />
                <Typography
                  variant="headline"
                  align="center"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.smartnestWebView.syncOverlayTitle')}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  align="center"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.smartnestWebView.syncOverlaySub')}
                </Typography>
              </Surface>
            </View>
          ) : null}
        </KeyboardAvoidingView>

        {/* Footer Security Trust Note */}
        <View
          style={[
            styles.footerBar,
            {
              flexDirection: rowDirection,
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.borderSubtle,
            },
          ]}
        >
          <ShieldCheck size={15} color={theme.colors.statusOnline} />
          <Typography
            variant="caption"
            tone="secondary"
            style={styles.flex1}
          >
            {t('settings:settings.smartnestWebView.securityFooterNote')}
          </Typography>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTitleGroup: {
    flex: 1,
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  headerIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  urlRow: {
    alignItems: 'center',
    gap: 4,
    width: '100%',
  },
  headerActions: {
    alignItems: 'center',
    gap: 8,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusStrip: {
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    gap: 10,
  },
  statusPill: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  webViewContainer: {
    flex: 1,
    position: 'relative',
  },
  webView: {
    flex: 1,
  },
  syncOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 20,
  },
  syncOverlayCard: {
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    alignItems: 'center',
    gap: 14,
  },
  fallbackWrapper: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  fallbackCard: {
    borderWidth: 1,
    alignItems: 'center',
    gap: 12,
    maxWidth: 420,
  },
  footerBar: {
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 8,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fullWidth: {
    width: '100%',
  },
});
