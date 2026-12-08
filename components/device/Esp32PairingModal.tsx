import { useRouter } from 'expo-router';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Edit3,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Radio,
  RefreshCw,
  Router,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { canExposePairingSimulation } from '../../constants/developerMode';
import {
  getOrCreateSmartnestMqttClientId,
  getPrimarySmartnestDeviceId,
  resolveDynamicSmartnestOutletMap,
  SMARTNEST_DEFAULT_ENDPOINT,
} from '../../constants/smartnest';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import {
  buildSmartnestConnectionConfig,
  credentialStorage,
  resolveSmartnestCredentialsWithDefaults,
} from '../../services/credentialStorage';
import { deviceConnectionService } from '../../services/deviceConnectionService';
import {
  claimDevice,
  normalizeClaimedDeviceRow,
  type ClaimedDevice,
} from '../../services/deviceRegistryService';
import {
  bindToSoftApWifi,
  buildEsp32ProvisionPayload,
  createSimulatedEsp32Info,
  discoverEsp32SoftAp,
  getSimulatedWifiNetworks,
  normalizeAndSortWifiNetworks,
  normalizeSmartnestDeviceIdsTuple,
  provisionEsp32SoftAp,
  provisionEsp32Wifi,
  resolveEffectiveSmartnestProvisionBundle,
  resolveStoredSmartnestProvisionBundle,
  scanEsp32WifiNetworks,
  unbindNetwork,
  validateEsp32DiscoveryInfo,
  type Esp32ProvisionRequestBody,
  type Esp32ScannedWifiNetwork,
  type Esp32SmartnestProvisionBundle,
  type Esp32SoftApDeviceInfo,
} from '../../services/esp32ProvisioningService';
import {
  ANDROID_INTERNET_PANEL_ACTION,
  AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
  autoReconnectToHomeWifiAfterProvision,
  checkPhoneInternetReachability,
  openAndroidInternetConnectivityPanel,
  subscribeToPhoneNetworkMonitor,
} from '../../services/wifiReconnectService';
import { useAuthStore } from '../../store/authStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import {
  copyTextToClipboard,
  presentError,
  type DeveloperDiagnosticInfo,
} from '../../utils/errorPresenter';
import { safeNavigate } from '../../utils/safeNavigate';
import { Badge } from '../ui/Badge';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Surface } from '../ui/Surface';
import { Typography } from '../ui/Typography';
import {
  SmartnestWebViewModal,
  type SmartnestCapturePersistResult,
} from './SmartnestWebViewModal';

export {
  ANDROID_INTERNET_PANEL_ACTION,
  AUTO_RECONNECT_PROGRESS_MESSAGE_AR,
  autoReconnectToHomeWifiAfterProvision,
  bindToSoftApWifi,
  buildEsp32ProvisionPayload,
  createSimulatedEsp32Info,
  discoverEsp32SoftAp,
  getSimulatedWifiNetworks,
  normalizeAndSortWifiNetworks,
  normalizeSmartnestDeviceIdsTuple,
  openAndroidInternetConnectivityPanel,
  provisionEsp32SoftAp,
  provisionEsp32Wifi,
  resolveEffectiveSmartnestProvisionBundle,
  resolveStoredSmartnestProvisionBundle,
  scanEsp32WifiNetworks,
  unbindNetwork,
  validateEsp32DiscoveryInfo,
  type Esp32ProvisionRequestBody,
  type Esp32ScannedWifiNetwork,
  type Esp32SmartnestProvisionBundle,
  type Esp32SoftApDeviceInfo,
};

export interface Esp32PairingModalProps {
  visible: boolean;
  onClose: () => void;
  onPairedSuccess?: (device: ClaimedDevice) => void;
}

type PairingStep = 1 | 2 | 3 | 4;

export function Esp32PairingModal({
  visible,
  onClose,
  onPairedSuccess,
}: Esp32PairingModalProps) {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection, alignStart, textAlign } = useTranslation();

  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authUserId = useAuthStore((s) => s.user?.id);
  const isSigningIn = useAuthStore((s) => s.isLoading);
  const signInWithGoogle = useAuthStore((s) => s.signInWithGoogle);

  const pairSmartnestDevice = useDeviceStore((s) => s.pairSmartnestDevice);
  const showNotice = useDeviceStore((s) => s.showNotice);
  const isDemoMode = useDeviceStore((s) => s.isDemoMode);
  const espOnline = useDeviceStore((s) => s.espOnline);
  const mqttConnected = useDeviceStore((s) => s.mqttConnected);
  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const developerMode = usePreferencesStore((s) => s.developerMode);

  const allowPairingSimulation = canExposePairingSimulation({
    developerMode,
    isDemoMode,
    transportEnvironment,
  });

  const [step, setStep] = useState<PairingStep>(1);
  const [smartnestModalOpen, setSmartnestModalOpen] = useState(false);
  const [smartnestBundle, setSmartnestBundle] =
    useState<Esp32SmartnestProvisionBundle | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [discoveredInfo, setDiscoveredInfo] =
    useState<Esp32SoftApDeviceInfo | null>(null);
  const activeDiscoveredInfo =
    discoveredInfo?.isSimulated && !allowPairingSimulation
      ? null
      : discoveredInfo;
  const [blockedByClaimGuard, setBlockedByClaimGuard] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [stepDiagnostic, setStepDiagnostic] =
    useState<DeveloperDiagnosticInfo | null>(null);
  const [diagCopied, setDiagCopied] = useState(false);

  // Step 3 Wi-Fi scanning, provisioning & Requirement 5 Auto-Reconnect state
  const [scannedNetworks, setScannedNetworks] = useState<
    Esp32ScannedWifiNetwork[]
  >([]);
  const [isScanningWifi, setIsScanningWifi] = useState(false);
  const [manualSsidMode, setManualSsidMode] = useState(false);
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [customStripName, setCustomStripName] = useState('');
  const [isProvisioning, setIsProvisioning] = useState(false);
  const [isAutoReconnectingWifi, setIsAutoReconnectingWifi] = useState(false);
  const [autoReconnectMessage, setAutoReconnectMessage] = useState<string>(
    AUTO_RECONNECT_PROGRESS_MESSAGE_AR
  );
  const [autoReconnectElapsedSec, setAutoReconnectElapsedSec] = useState(0);
  const [requiresWifiPanelFallback, setRequiresWifiPanelFallback] =
    useState(false);
  const [espVerifiedAfterProvision, setEspVerifiedAfterProvision] =
    useState(false);
  const [provisionDone, setProvisionDone] = useState(false);
  const passwordInputRef =
    useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const sheetScrollRef =
    useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const sheetScrollOffsetRef = useRef(0);
  const ssidFieldWrapRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const passwordFieldWrapRef =
    useRef<React.ComponentRef<typeof View> | null>(null);
  const stripNameFieldWrapRef =
    useRef<React.ComponentRef<typeof View> | null>(null);
  const activeFocusedWrapRef = useRef<
    React.RefObject<React.ComponentRef<typeof View> | null> | null
  >(null);

  const scrollFieldAboveKeyboard = useCallback(
    (
      fieldRef: React.RefObject<React.ComponentRef<typeof View> | null>,
      kbHeightHint = 300
    ) => {
      const node = fieldRef.current;
      if (!node || typeof node.measureInWindow !== 'function') {
        return;
      }
      node.measureInWindow(
        (_x: number, fieldY: number, _w: number, fieldHeight: number) => {
          if (!Number.isFinite(fieldY) || fieldHeight <= 0) return;
          const winHeight = Dimensions.get('window').height;
          const safeBottomY = winHeight - Math.max(kbHeightHint, 260) - 44;
          const fieldBottomY = fieldY + fieldHeight;
          if (fieldBottomY > safeBottomY) {
            const delta = fieldBottomY - safeBottomY + 28;
            sheetScrollRef.current?.scrollTo({
              y: Math.max(0, sheetScrollOffsetRef.current + delta),
              animated: true,
            });
          }
        }
      );
    },
    []
  );

  const handleStep3InputFocus = useCallback(
    (fieldRef: React.RefObject<React.ComponentRef<typeof View> | null>) => {
      activeFocusedWrapRef.current = fieldRef;
      setTimeout(() => {
        scrollFieldAboveKeyboard(fieldRef, 300);
      }, 120);
      setTimeout(() => {
        scrollFieldAboveKeyboard(fieldRef, 320);
      }, 300);
    },
    [scrollFieldAboveKeyboard]
  );

  useEffect(() => {
    if (!visible) {
      activeFocusedWrapRef.current = null;
      return;
    }
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvent, (evt) => {
      const kbHeight = evt?.endCoordinates?.height ?? 300;
      const focusedRef = activeFocusedWrapRef.current;
      if (focusedRef) {
        setTimeout(() => {
          scrollFieldAboveKeyboard(focusedRef, kbHeight);
        }, 60);
      }
    });
    return () => {
      sub.remove();
    };
  }, [visible, scrollFieldAboveKeyboard]);

  // Step 4 Claim & Go Live state
  const [isClaiming, setIsClaiming] = useState(false);
  const completingStep4Ref = useRef(false);
  const pendingUnconfirmedDropRef = useRef(false);
  const loggedModalOpenRef = useRef(false);

  const bundleTupleToOutletMap = useCallback(
    (bundle?: Esp32SmartnestProvisionBundle | null) =>
      resolveDynamicSmartnestOutletMap({
        userInput: bundle?.deviceIds,
        runtimeState: useDeviceStore.getState().smartnestOutletDeviceIds,
        allowInitialDefaultFallback:
          !credentialStorage.wasCredentialsExplicitlyCleared(),
      }),
    []
  );

  const stageSmartnestConfigForProvisioning = useCallback(
    async (
      bundle: Esp32SmartnestProvisionBundle | null,
      hardwareDeviceId?: string
    ) => {
      const existingConfig = await credentialStorage.getConnectionConfig();
      const existingCreds = await credentialStorage.getCredentials();
      const hasPersistedCreds = await credentialStorage.hasPersistedCredentials();
      const allowFallbackDefaults =
        !credentialStorage.wasCredentialsExplicitlyCleared();

      const resolvedOutletMap = resolveDynamicSmartnestOutletMap({
        persistedStorage: existingConfig.smartnestOutletDeviceIds,
        runtimeState: useDeviceStore.getState().smartnestOutletDeviceIds,
        discoveredDeviceIds: bundle?.deviceIds,
        allowInitialDefaultFallback: allowFallbackDefaults,
      });

      const stagedConfig = buildSmartnestConnectionConfig({
        deviceId:
          getPrimarySmartnestDeviceId(resolvedOutletMap) ??
          hardwareDeviceId ??
          existingConfig.deviceId,
        smartnestOutletDeviceIds: resolvedOutletMap,
        endpointUrlOverride:
          existingConfig.protocol === 'smartnest' &&
          existingConfig.endpointUrl.trim()
            ? existingConfig.endpointUrl.trim()
            : SMARTNEST_DEFAULT_ENDPOINT,
        useDefaultOutletIdsWhenEmpty: allowFallbackDefaults,
      });

      await credentialStorage.saveConnectionConfig(stagedConfig);

      const effectiveCreds = resolveSmartnestCredentialsWithDefaults(
        existingCreds.username && existingCreds.passwordOrToken
          ? existingCreds
          : bundle
            ? {
                username: bundle.username,
                passwordOrToken: bundle.apiKey,
              }
            : undefined,
        { allowFallbackDefaults: true }
      );

      if (effectiveCreds.username && effectiveCreds.passwordOrToken) {
        await credentialStorage.saveCredentials(effectiveCreds, {
          rememberOnDevice: hasPersistedCreds || true,
        });
      }

      return { stagedConfig, effectiveCreds, resolvedOutletMap };
    },
    []
  );

  const refreshSmartnestLinkStatus = useCallback(async () => {
    const bundle = await resolveEffectiveSmartnestProvisionBundle(
      discoveredInfo?.deviceId,
      discoveredInfo?.smartnestDeviceIds,
      useDeviceStore.getState().smartnestOutletDeviceIds
    );
    setSmartnestBundle(bundle);
  }, [discoveredInfo?.deviceId, discoveredInfo?.smartnestDeviceIds]);

  useEffect(() => {
    if (!visible) {
      loggedModalOpenRef.current = false;
      return;
    }
    if (!loggedModalOpenRef.current) {
      loggedModalOpenRef.current = true;
      deviceConnectionService.logDiagnostic(
        'CONN',
        `[PAIRING STEP 1/4] Opened ESP32 provisioning wizard (clientId=${getOrCreateSmartnestMqttClientId()})`
      );
    }
    let cancelled = false;
    void resolveEffectiveSmartnestProvisionBundle(
      discoveredInfo?.deviceId,
      discoveredInfo?.smartnestDeviceIds,
      useDeviceStore.getState().smartnestOutletDeviceIds
    ).then((bundle) => {
      if (!cancelled) {
        setSmartnestBundle(bundle);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    visible,
    step,
    discoveredInfo?.deviceId,
    discoveredInfo?.smartnestDeviceIds,
  ]);

  const handleSmartnestConnected = useCallback(
    (result: SmartnestCapturePersistResult) => {
      setSmartnestBundle({
        username: result.username,
        apiKey: result.apiKey,
        deviceIds: normalizeSmartnestDeviceIdsTuple(
          result.config.smartnestOutletDeviceIds,
          discoveredInfo?.deviceId
        ),
      });
      void refreshSmartnestLinkStatus();
    },
    [discoveredInfo?.deviceId, refreshSmartnestLinkStatus]
  );

  const resetWizardState = () => {
    setStep(1);
    setSmartnestModalOpen(false);
    setIsScanning(false);
    setDiscoveredInfo(null);
    setBlockedByClaimGuard(false);
    setStepError(null);
    setStepDiagnostic(null);
    setDiagCopied(false);
    setScannedNetworks([]);
    setIsScanningWifi(false);
    setManualSsidMode(false);
    setWifiSsid('');
    setWifiPassword('');
    setShowPassword(false);
    setCustomStripName('');
    setIsProvisioning(false);
    setIsAutoReconnectingWifi(false);
    setAutoReconnectMessage(AUTO_RECONNECT_PROGRESS_MESSAGE_AR);
    setAutoReconnectElapsedSec(0);
    setRequiresWifiPanelFallback(false);
    setEspVerifiedAfterProvision(false);
    setIsClaiming(false);
    completingStep4Ref.current = false;
    pendingUnconfirmedDropRef.current = false;
  };

  const handleClose = () => {
    resetWizardState();
    onClose();
  };

  const handleScanWifiNetworks = useCallback(async () => {
    setIsScanningWifi(true);
    try {
      const scanRes = await scanEsp32WifiNetworks({
        isSimulated: Boolean(
          allowPairingSimulation && activeDiscoveredInfo?.isSimulated
        ),
      });
      if (scanRes.ok && scanRes.networks.length > 0) {
        setScannedNetworks(scanRes.networks);
      } else {
        setScannedNetworks([]);
        setManualSsidMode(true);
      }
    } finally {
      setIsScanningWifi(false);
    }
  }, [allowPairingSimulation, activeDiscoveredInfo?.isSimulated]);

  const handleScanSoftAp = async () => {
    haptics.triggerSelection();
    setIsScanning(true);
    setStepError(null);
    setStepDiagnostic(null);
    setBlockedByClaimGuard(false);
    setDiscoveredInfo(null);

    try {
      const res = await discoverEsp32SoftAp({
        inspectPhoneNetwork: checkPhoneInternetReachability,
      });
      if (res.info) {
        setDiscoveredInfo(res.info);
      }
      if (!res.ok) {
        haptics.triggerError();
        setBlockedByClaimGuard(res.blockedByClaimGuard);
        const failCode = res.blockedByClaimGuard
          ? 'ALREADY_CLAIMED_ON_HARDWARE'
          : res.possibleMobileDataRouting
            ? 'SOFTAP_MOBILE_DATA_ROUTING'
            : 'SOFTAP_UNREACHABLE';
        deviceConnectionService.logDiagnostic(
          'DROP',
          `[PAIRING STEP 2/4] ESP32 discovery failed (${failCode}): ${res.errorMessage ?? 'GET http://192.168.4.1/info unreachable'}`
        );
        const presented = presentError({
          subsystem: 'Provisioning',
          userMessage:
            res.errorMessage ??
            t(
              res.possibleMobileDataRouting
                ? 'settings:pairing.errors.softApMobileDataHint'
                : allowPairingSimulation
                  ? 'settings:pairing.errors.softApUnreachableDev'
                  : 'settings:pairing.errors.softApUnreachable'
            ),
          rawError: res.errorMessage ?? 'GET http://192.168.4.1/info unreachable',
          code: failCode,
          topic: 'http://192.168.4.1/info',
          developerMode,
        });
        setStepError(presented.userMessage);
        setStepDiagnostic(presented.diagnostic);
        return;
      }
      deviceConnectionService.logDiagnostic(
        'CONN',
        `[PAIRING STEP 2/4] Discovered ESP32 deviceId=${res.info?.deviceId ?? 'unknown'} fw=${res.info?.firmwareVersion ?? 'unknown'} mac=${res.info?.mac ?? 'unknown'}`
      );
      haptics.triggerSuccess();
    } finally {
      setIsScanning(false);
    }
  };

  const handleSimulateDiscovery = (simulateClaimed = false) => {
    if (!allowPairingSimulation) {
      return;
    }
    haptics.triggerSelection();
    setStepError(null);
    const simResult = createSimulatedEsp32Info({
      isClaimed: simulateClaimed,
    });
    setDiscoveredInfo(simResult.info ?? null);
    setBlockedByClaimGuard(simResult.blockedByClaimGuard);

    if (!simResult.allowed) {
      haptics.triggerError();
      setStepError(
        simResult.warningMessage ??
          t('settings:pairing.step2.alreadyClaimedHardwareWarning')
      );
      return;
    }

    haptics.triggerSuccess();
  };

  const handleSelectScannedNetwork = (network: Esp32ScannedWifiNetwork) => {
    haptics.triggerSelection();
    setWifiSsid(network.ssid);
    setStepError(null);
    if (network.secure) {
      setTimeout(() => {
        passwordInputRef.current?.focus();
      }, 60);
    }
  };

  const handleProvisionWifi = async () => {
    const trimmedSsid = wifiSsid.trim();
    if (!trimmedSsid) {
      haptics.triggerError();
      setStepError(t('settings:pairing.errors.ssidRequired'));
      setStepDiagnostic(null);
      return;
    }

    haptics.triggerSelection();
    setIsProvisioning(true);
    setStepError(null);
    setStepDiagnostic(null);
    setRequiresWifiPanelFallback(false);

    const isSim = Boolean(
      allowPairingSimulation && activeDiscoveredInfo?.isSimulated
    );

    try {
      // Always freshly resolve dynamic Smartnest credentials + 4 outlet Device IDs
      // (user input / SecureStore / active runtime store / ESP32 /info) BEFORE POST /provision
      // so the ESP32 receives complete credentials before switching channels & rebooting.
      const freshlyResolvedBundle =
        await resolveEffectiveSmartnestProvisionBundle(
          activeDiscoveredInfo?.deviceId,
          activeDiscoveredInfo?.smartnestDeviceIds,
          useDeviceStore.getState().smartnestOutletDeviceIds
        );
      const effectiveBundle = freshlyResolvedBundle ?? smartnestBundle;
      if (effectiveBundle) {
        setSmartnestBundle(effectiveBundle);
      }
      const activeClientId = getOrCreateSmartnestMqttClientId();

      deviceConnectionService.logDiagnostic(
        'CONN',
        `[PAIRING STEP 3/4] Sending POST http://192.168.4.1/provision (ssid="${trimmedSsid}", hasSmartnest=${Boolean(effectiveBundle?.username && effectiveBundle?.apiKey)}, outlets=${effectiveBundle ? effectiveBundle.deviceIds.filter((id) => id.trim().length > 0).length : 0}, clientId=${activeClientId})`
      );

      const res = await provisionEsp32Wifi({
        ssid: trimmedSsid,
        password: wifiPassword,
        smartnest: effectiveBundle,
        fallbackDeviceId: activeDiscoveredInfo?.deviceId,
        isSimulated: isSim,
        wasSoftApVerifiedInSession: Boolean(activeDiscoveredInfo),
        verifyTransitionOnDrop: true,
      });

      if (!res.ok) {
        haptics.triggerError();
        deviceConnectionService.logDiagnostic(
          'DROP',
          `[PAIRING STEP 3/4] POST /provision rejected (${res.errorCode ?? 'PROVISION_FAILED'}): ${res.errorMessage ?? 'failed'}`
        );
        const presented = presentError({
          subsystem: res.errorCode === 'WIFI_AUTH_FAILED' ? 'WiFi' : 'Provisioning',
          userMessage:
            res.errorMessage ?? t('settings:pairing.errors.provisionFailed'),
          rawError: res.errorMessage ?? `POST /provision failed (${res.errorCode})`,
          code: res.errorCode ?? 'PROVISION_FAILED',
          topic: 'http://192.168.4.1/provision',
          payload: JSON.stringify({ ssid: trimmedSsid }),
          developerMode,
        });
        setStepError(presented.userMessage);
        setStepDiagnostic(presented.diagnostic);
        return;
      }

      if (res.connectionDroppedDuringTransition) {
        deviceConnectionService.logDiagnostic(
          'CONN',
          `[PAIRING STEP 3/4] SoftAP HTTP connection dropped during ESP32 Wi-Fi switch/reboot (handlePostProvision) — verifying online state on Smartnest`
        );
      } else {
        deviceConnectionService.logDiagnostic(
          'CONN',
          `[PAIRING STEP 3/4] POST /provision acknowledged (200 OK) — switching phone back to home Wi-Fi`
        );
      }

      const { resolvedOutletMap } = await stageSmartnestConfigForProvisioning(
        effectiveBundle,
        activeDiscoveredInfo?.deviceId
      );

      // Requirement 5: Immediately after /provision succeeds (or transitions into STA reboot),
      // unbind SoftAP, programmatically reconnect to home Wi-Fi, poll NetInfo + internet,
      // and connect MQTT to Smartnest.
      setIsProvisioning(false);
      setIsAutoReconnectingWifi(true);
      setAutoReconnectMessage(AUTO_RECONNECT_PROGRESS_MESSAGE_AR);
      setAutoReconnectElapsedSec(0);

      const reconnectOutcome = await autoReconnectToHomeWifiAfterProvision({
        ssid: trimmedSsid,
        password: wifiPassword,
        deviceId: activeDiscoveredInfo?.deviceId,
        isSimulated: isSim,
        onProgress: (prog) => {
          setAutoReconnectMessage(prog.messageAr);
          setAutoReconnectElapsedSec(Math.floor(prog.elapsedMs / 1000));
        },
      });

      setIsAutoReconnectingWifi(false);

      if (reconnectOutcome.requiresManualPanelFallback) {
        pendingUnconfirmedDropRef.current = Boolean(
          res.connectionDroppedDuringTransition
        );
        setRequiresWifiPanelFallback(true);
        const presented = presentError({
          subsystem: 'WiFi',
          userMessage:
            reconnectOutcome.errorMessage ??
            t('common:pairing.autoReconnectTimeout15s'),
          rawError: `Android silent Wi-Fi switch timed out after ${reconnectOutcome.elapsedMs}ms for SSID="${trimmedSsid}"`,
          code: 'WIFI_AUTO_RECONNECT_TIMEOUT',
          payload: `SSID=${trimmedSsid}`,
          developerMode,
        });
        setStepError(presented.userMessage);
        setStepDiagnostic(presented.diagnostic);
        return;
      }

      const liveEspOnline =
        reconnectOutcome.espVerifiedOnline ||
        useDeviceStore.getState().espOnline;

      // If /provision dropped without HTTP 200 AND neither MQTT connected nor ESP32 came online,
      // surface a genuine PROVISION_FAILED error. If internet + MQTT connected cleanly, proceed
      // to Step 4 where the live ESP32 online watcher auto-completes as soon as DHCP + MQTT settle.
      if (
        res.connectionDroppedDuringTransition &&
        !liveEspOnline &&
        !reconnectOutcome.mqttConnected
      ) {
        haptics.triggerError();
        deviceConnectionService.logDiagnostic(
          'DROP',
          `[PAIRING STEP 3/4] Unconfirmed /provision drop did not appear online on Smartnest — surfacing PROVISION_FAILED`
        );
        const presented = presentError({
          subsystem: 'Provisioning',
          userMessage: t('settings:pairing.errors.softApUnreachable'),
          rawError:
            'POST /provision dropped and neither MQTT nor ESP32 came online on Smartnest within verification window',
          code: 'PROVISION_FAILED',
          topic: 'http://192.168.4.1/provision',
          payload: JSON.stringify({ ssid: trimmedSsid }),
          developerMode,
        });
        setStepError(presented.userMessage);
        setStepDiagnostic(presented.diagnostic);
        return;
      }

      pendingUnconfirmedDropRef.current = false;
      setEspVerifiedAfterProvision(liveEspOnline);

      if (activeDiscoveredInfo && !isSim && !reconnectOutcome.mqttConnected) {
        void pairSmartnestDevice({
          deviceId: activeDiscoveredInfo.deviceId,
          name: customStripName.trim() || undefined,
          firmwareVersion: activeDiscoveredInfo.firmwareVersion,
          smartnestOutletDeviceIds: resolvedOutletMap,
        }).catch(() => {});
      }

      deviceConnectionService.logDiagnostic(
        'CONN',
        `[PAIRING STEP 3->4] Advancing to Step 4/4 (internetRestored=${reconnectOutcome.internetRestored}, mqttConnected=${reconnectOutcome.mqttConnected}, espVerifiedOnline=${liveEspOnline}, clientId=${activeClientId})`
      );
      haptics.triggerSuccess();
      setStep(4);
    } finally {
      setIsProvisioning(false);
      setIsAutoReconnectingWifi(false);
    }
  };

  const handleOpenAndroidWifiPanel = async () => {
    haptics.triggerSelection();
    await openAndroidInternetConnectivityPanel(wifiSsid.trim());
  };

  const handleClaimAndGoLive = useCallback(
    async (options?: { autoTriggered?: boolean }) => {
      if (
        !activeDiscoveredInfo ||
        blockedByClaimGuard ||
        activeDiscoveredInfo.isClaimed ||
        completingStep4Ref.current
      ) {
        return;
      }

      completingStep4Ref.current = true;
      if (!options?.autoTriggered) {
        haptics.triggerSelection();
      }
      setIsClaiming(true);
      setStepError(null);
      setStepDiagnostic(null);

      try {
        const effectiveBundle =
          smartnestBundle ??
          (await resolveEffectiveSmartnestProvisionBundle(
            activeDiscoveredInfo.deviceId,
            activeDiscoveredInfo.smartnestDeviceIds,
            useDeviceStore.getState().smartnestOutletDeviceIds
          ));
        const { resolvedOutletMap } = await stageSmartnestConfigForProvisioning(
          effectiveBundle,
          activeDiscoveredInfo.deviceId
        );

        let finalClaimedDevice: ClaimedDevice | null = null;
        let claimStatus: 'claimed' | 'already_owned' | 'local_only' =
          'local_only';

        if (isAuthenticated) {
          const claimRes = await claimDevice({
            deviceId: activeDiscoveredInfo.deviceId,
            name: customStripName.trim() || undefined,
            firmwareVersion: activeDiscoveredInfo.firmwareVersion,
          });

          if (!claimRes.ok || !claimRes.device) {
            if (claimRes.status === 'already_claimed_by_other') {
              haptics.triggerError();
              setBlockedByClaimGuard(true);
              deviceConnectionService.logDiagnostic(
                'DROP',
                `[PAIRING STEP 4/4] Blocked by cloud anti-duplicate claim guard for deviceId=${activeDiscoveredInfo.deviceId}`
              );
              const presented = presentError({
                subsystem: 'Supabase',
                userMessage:
                  claimRes.errorMessage ??
                  t('settings:pairing.errors.claimFailed'),
                rawError:
                  claimRes.errorMessage ??
                  `Supabase claim failed (${claimRes.errorCode})`,
                code: claimRes.errorCode ?? claimRes.status,
                payload: activeDiscoveredInfo.deviceId,
                developerMode,
              });
              setStepError(presented.userMessage);
              setStepDiagnostic(presented.diagnostic);
              return;
            }

            if (!options?.autoTriggered) {
              haptics.triggerError();
              const presented = presentError({
                subsystem: 'Supabase',
                userMessage:
                  claimRes.errorMessage ??
                  t('settings:pairing.errors.claimFailed'),
                rawError:
                  claimRes.errorMessage ??
                  `Supabase claim failed (${claimRes.errorCode})`,
                code: claimRes.errorCode ?? claimRes.status,
                payload: activeDiscoveredInfo.deviceId,
                developerMode,
              });
              setStepError(presented.userMessage);
              setStepDiagnostic(presented.diagnostic);
              return;
            }
          } else {
            finalClaimedDevice = claimRes.device;
            claimStatus =
              claimRes.status === 'already_owned' ? 'already_owned' : 'claimed';
          }
        }

        if (!finalClaimedDevice) {
          finalClaimedDevice = normalizeClaimedDeviceRow({
            device_id: activeDiscoveredInfo.deviceId,
            owner_user_id: authUserId?.trim() || 'guest',
            name: customStripName.trim() || t('common:defaults.deviceName'),
            firmware_version: activeDiscoveredInfo.firmwareVersion,
            claimed_at: new Date().toISOString(),
          });
        }

        await pairSmartnestDevice({
          deviceId: finalClaimedDevice.deviceId,
          name: customStripName.trim() || finalClaimedDevice.name,
          firmwareVersion: finalClaimedDevice.firmwareVersion,
          smartnestOutletDeviceIds: resolvedOutletMap,
        });

        const primaryId =
          getPrimarySmartnestDeviceId(resolvedOutletMap) ??
          finalClaimedDevice.deviceId;
        deviceConnectionService.logDiagnostic(
          'CONN',
          `[PAIRING STEP 4/4 COMPLETE] Provisioning finished (${options?.autoTriggered ? 'auto-verified online' : 'manual confirm'}) — primaryDeviceId=${primaryId} fw=${finalClaimedDevice.firmwareVersion} clientId=${getOrCreateSmartnestMqttClientId()}, transitioning to active strip view`
        );

        haptics.triggerSuccess();
        showNotice(
          'success',
          t('settings:pairing.step4.successTitle'),
          claimStatus === 'already_owned'
            ? t('settings:pairing.step4.alreadyOwnedNotice')
            : t('common:notices.hwConnectedMsg', {
                deviceId: primaryId,
              })
        );

        onPairedSuccess?.(finalClaimedDevice);
        resetWizardState();
        onClose();
        safeNavigate(router, '/(tabs)');
      } finally {
        completingStep4Ref.current = false;
        setIsClaiming(false);
      }
    },
    [
      activeDiscoveredInfo,
      authUserId,
      blockedByClaimGuard,
      customStripName,
      developerMode,
      haptics,
      isAuthenticated,
      onClose,
      onPairedSuccess,
      pairSmartnestDevice,
      router,
      showNotice,
      smartnestBundle,
      stageSmartnestConfigForProvisioning,
      t,
    ]
  );

  // If Android OS blocked silent Wi-Fi switching on Step 3 (`requiresWifiPanelFallback`),
  // watch phone network state and advance to Step 4 automatically once home internet returns.
  useEffect(() => {
    if (!visible || step !== 3 || !requiresWifiPanelFallback) {
      return;
    }
    let cancelled = false;
    const unsub = subscribeToPhoneNetworkMonitor((netState) => {
      if (cancelled || !netState.isConnected || !netState.isInternetReachable) {
        return;
      }
      void (async () => {
        const effectiveBundle =
          smartnestBundle ??
          (await resolveEffectiveSmartnestProvisionBundle(
            activeDiscoveredInfo?.deviceId,
            activeDiscoveredInfo?.smartnestDeviceIds,
            useDeviceStore.getState().smartnestOutletDeviceIds
          ));
        const { resolvedOutletMap } = await stageSmartnestConfigForProvisioning(
          effectiveBundle,
          activeDiscoveredInfo?.deviceId
        );
        if (cancelled) return;
        if (activeDiscoveredInfo) {
          await pairSmartnestDevice({
            deviceId: activeDiscoveredInfo.deviceId,
            name: customStripName.trim() || undefined,
            firmwareVersion: activeDiscoveredInfo.firmwareVersion,
            smartnestOutletDeviceIds: resolvedOutletMap,
          }).catch(() => {});
        }
        if (cancelled) return;

        // If /provision was an unconfirmed SoftAP drop, wait briefly to ensure ESP32 actually comes online
        if (pendingUnconfirmedDropRef.current) {
          const waitStart = Date.now();
          while (!cancelled && Date.now() - waitStart < 8000) {
            if (useDeviceStore.getState().espOnline) break;
            await new Promise((r) => setTimeout(r, 250));
          }
          if (cancelled) return;
          if (!useDeviceStore.getState().espOnline) {
            pendingUnconfirmedDropRef.current = false;
            setRequiresWifiPanelFallback(false);
            setStepError(t('settings:pairing.errors.provisionFailed'));
            deviceConnectionService.logDiagnostic(
              'DROP',
              `[PAIRING STEP 3/4] Phone reconnected via panel, but unconfirmed /provision drop never came online on Smartnest`
            );
            return;
          }
        }

        pendingUnconfirmedDropRef.current = false;
        setRequiresWifiPanelFallback(false);
        setStepError(null);
        setStepDiagnostic(null);
        setEspVerifiedAfterProvision(useDeviceStore.getState().espOnline);
        deviceConnectionService.logDiagnostic(
          'CONN',
          `[PAIRING STEP 3->4] Phone internet restored via Wi-Fi panel — advancing to Step 4/4`
        );
        setStep(4);
      })();
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [
    activeDiscoveredInfo,
    customStripName,
    pairSmartnestDevice,
    requiresWifiPanelFallback,
    smartnestBundle,
    stageSmartnestConfigForProvisioning,
    step,
    t,
    visible,
  ]);

  // Step 4 Auto-Completion: as soon as the ESP32 is verified online on Smartnest
  // (`espVerifiedAfterProvision` or live `espOnline` via `online: true` / `report/status` / `powerState`,
  // or simulated pairing), finish Step 4 smoothly and transition into the active strip view!
  useEffect(() => {
    const isSimulatedSession = Boolean(
      allowPairingSimulation && activeDiscoveredInfo?.isSimulated
    );
    const isLiveReadyOnSmartnest =
      espVerifiedAfterProvision ||
      (mqttConnected && espOnline) ||
      espOnline ||
      isSimulatedSession;

    if (
      !visible ||
      step !== 4 ||
      !activeDiscoveredInfo ||
      blockedByClaimGuard ||
      activeDiscoveredInfo.isClaimed ||
      !isLiveReadyOnSmartnest ||
      completingStep4Ref.current
    ) {
      return;
    }

    const timer = setTimeout(() => {
      void handleClaimAndGoLive({ autoTriggered: true });
    }, 550);

    return () => {
      clearTimeout(timer);
    };
  }, [
    activeDiscoveredInfo,
    allowPairingSimulation,
    blockedByClaimGuard,
    espOnline,
    espVerifiedAfterProvision,
    handleClaimAndGoLive,
    mqttConnected,
    step,
    visible,
  ]);

  const getSignalTier = (rssi: number) => {
    if (rssi >= -60) {
      return {
        label: t('settings:pairing.step3.signalStrong'),
        color: theme.colors.statusOnline,
      };
    }
    if (rssi >= -72) {
      return {
        label: t('settings:pairing.step3.signalMedium'),
        color: theme.colors.energyGold,
      };
    }
    return {
      label: t('settings:pairing.step3.signalWeak'),
      color: theme.colors.textSecondary,
    };
  };

  const NextArrow = isRTL ? ArrowLeft : ArrowRight;
  const canProceedFromStep2 =
    Boolean(activeDiscoveredInfo) &&
    !blockedByClaimGuard &&
    !activeDiscoveredInfo?.isClaimed;

  const smartnestLinkedCount = smartnestBundle
    ? smartnestBundle.deviceIds.filter((id) => id.trim().length > 0).length
    : 0;

  const renderStep4SmartnestCard = () => {
    const isLinked = Boolean(smartnestBundle);
    return (
      <Surface
        variant="default"
        padding="md"
        radius="lg"
        style={[
          styles.smartnestCard,
          {
            borderColor: isLinked
              ? theme.colors.statusOnline
              : theme.colors.accent,
          },
        ]}
      >
        <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
          <View
            style={[
              styles.iconTitleRow,
              { flexDirection: rowDirection, flex: 1, minWidth: 0 },
            ]}
          >
            <Globe
              size={17}
              color={
                isLinked ? theme.colors.statusOnline : theme.colors.accent
              }
            />
            <Typography variant="subheadline" style={styles.flex1}>
              {t('settings:pairing.smartnest.cardTitle')}
            </Typography>
          </View>
          <Badge
            label={
              isLinked
                ? t('settings:pairing.smartnest.linkedBadge')
                : t('settings:pairing.smartnest.unlinkedBadge')
            }
            tone={isLinked ? 'online' : 'warning'}
            showDot
          />
        </View>

        <Typography variant="small" tone="secondary" style={styles.fullWidth}>
          {isLinked
            ? t('settings:pairing.smartnest.linkedDesc', {
                username: smartnestBundle?.username ?? '',
                count: smartnestLinkedCount,
              })
            : t('settings:pairing.smartnest.unlinkedDesc')}
        </Typography>

        <Button
          label={
            isLinked
              ? t('settings:pairing.smartnest.relinkBtn')
              : t('settings:pairing.smartnest.linkNowBtn')
          }
          variant={isLinked ? 'secondary' : 'primary'}
          size="sm"
          fullWidth
          icon={
            <Globe
              size={14}
              color={isLinked ? theme.colors.accent : theme.colors.onAccent}
            />
          }
          onPress={() => {
            haptics.triggerSelection();
            setSmartnestModalOpen(true);
          }}
        />
      </Surface>
    );
  };

  const renderStep3ReadOnlySmartnestPill = () => {
    const isLinked = Boolean(smartnestBundle);
    return (
      <View
        style={[
          styles.readOnlyStatusPill,
          {
            flexDirection: rowDirection,
            backgroundColor: isLinked
              ? theme.colors.statusOnlineMuted
              : theme.colors.surfaceRecessed,
            borderColor: isLinked
              ? theme.colors.statusOnline
              : theme.colors.borderDefault,
          },
        ]}
      >
        {isLinked ? (
          <CheckCircle2 size={14} color={theme.colors.statusOnline} />
        ) : (
          <Globe size={14} color={theme.colors.textSecondary} />
        )}
        <Typography
          variant="caption"
          color={
            isLinked ? theme.colors.statusOnline : theme.colors.textSecondary
          }
          style={styles.flex1}
        >
          {isLinked
            ? t('settings:pairing.smartnest.step3IncludedPill', {
                username: smartnestBundle?.username ?? '',
                count: smartnestLinkedCount,
              })
            : t('settings:pairing.smartnest.step3UnlinkedPill')}
        </Typography>
      </View>
    );
  };

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={handleClose}
        title={t('settings:pairing.modalTitle')}
        subtitle={t('settings:pairing.modalSubtitle')}
        scrollViewRef={sheetScrollRef}
        onScrollOffsetChange={(y) => {
          sheetScrollOffsetRef.current = y;
        }}
      >
        <View style={styles.container}>
          {/* Step Progress Strip */}
          <View style={[styles.stepHeaderRow, { flexDirection: rowDirection }]}>
            <Badge
              label={t(`settings:pairing.step${step}.badge`)}
              tone="accent"
              showDot
            />
            <Typography variant="caption" tone="secondary">
              {t('settings:pairing.stepIndicator', { current: step })}
            </Typography>
          </View>

          <View style={[styles.progressBars, { flexDirection: rowDirection }]}>
            {([1, 2, 3, 4] as const).map((idx) => (
              <View
                key={idx}
                style={[
                  styles.progressSegment,
                  {
                    backgroundColor:
                      idx <= step
                        ? theme.colors.accent
                        : theme.colors.borderDefault,
                  },
                ]}
              />
            ))}
          </View>

          {/* STEP 1: PAIRING MODE (SoftAP Hotspot Instructions) */}
          {step === 1 ? (
            <View style={styles.stepContent}>
              <Surface
              variant="recessed"
              padding="md"
              radius="lg"
              style={[
                styles.heroBox,
                { borderColor: theme.colors.borderDefault },
              ]}
            >
              <View style={[styles.iconTitleRow, { flexDirection: rowDirection }]}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: theme.colors.accentMuted },
                  ]}
                >
                  <Radio size={20} color={theme.colors.accent} />
                </View>
                <Typography variant="headline" style={styles.flex1}>
                  {t('settings:pairing.step1.title')}
                </Typography>
              </View>

              <Typography
                variant="small"
                tone="secondary"
                style={styles.fullWidth}
              >
                {t('settings:pairing.step1.desc')}
              </Typography>

              <Surface
                variant="default"
                padding="sm"
                radius="md"
                style={[
                  styles.ssidCard,
                  {
                    flexDirection: rowDirection,
                    borderColor: theme.colors.accent,
                  },
                ]}
              >
                <Wifi size={18} color={theme.colors.accent} />
                <View style={[styles.flex1, { alignItems: alignStart }]}>
                  <Typography variant="overline" tone="secondary">
                    {t('settings:pairing.step1.hotspotLabel')}
                  </Typography>
                  <Typography variant="mono" color={theme.colors.accent}>
                    {t('settings:pairing.step1.hotspotSsid')}
                  </Typography>
                </View>
              </Surface>

              <View style={styles.checklist}>
                <View
                  style={[styles.checkItem, { flexDirection: rowDirection }]}
                >
                  <CheckCircle2 size={15} color={theme.colors.statusOnline} />
                  <Typography
                    variant="small"
                    tone="primary"
                    style={styles.flex1}
                  >
                    {t('settings:pairing.step1.checklist1')}
                  </Typography>
                </View>
                <View
                  style={[styles.checkItem, { flexDirection: rowDirection }]}
                >
                  <CheckCircle2 size={15} color={theme.colors.statusOnline} />
                  <Typography
                    variant="small"
                    tone="primary"
                    style={styles.flex1}
                  >
                    {t('settings:pairing.step1.checklist2')}
                  </Typography>
                </View>
                <View
                  style={[styles.checkItem, { flexDirection: rowDirection }]}
                >
                  <AlertTriangle size={15} color={theme.colors.statusWarning} />
                  <Typography
                    variant="small"
                    tone="secondary"
                    style={styles.flex1}
                  >
                    {t('settings:pairing.step1.mobileDataTip')}
                  </Typography>
                </View>
              </View>
            </Surface>

            <Button
              label={t('settings:pairing.step1.openWifiBtn')}
              variant="secondary"
              fullWidth
              icon={<Wifi size={16} color={theme.colors.accent} />}
              onPress={() => {
                haptics.triggerSelection();
                void openAndroidInternetConnectivityPanel();
              }}
            />

            <Button
              label={t('settings:pairing.step1.nextBtn')}
              variant="primary"
              fullWidth
              icon={<NextArrow size={16} color={theme.colors.onAccent} />}
              onPress={() => {
                haptics.triggerSelection();
                setStepError(null);
                deviceConnectionService.logDiagnostic(
                  'CONN',
                  `[PAIRING STEP 1->2] User connected to ElectroNova hotspot — entering Strip Discovery`
                );
                setStep(2);
              }}
            />
          </View>
        ) : null}

        {/* STEP 2: DISCOVER & HARDWARE DUPLICATE GUARD */}
        {step === 2 ? (
          <View style={styles.stepContent}>
            <Surface
              variant="recessed"
              padding="md"
              radius="lg"
              style={[
                styles.heroBox,
                { borderColor: theme.colors.borderDefault },
              ]}
            >
              <View style={[styles.iconTitleRow, { flexDirection: rowDirection }]}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: theme.colors.accentMuted },
                  ]}
                >
                  <Cpu size={20} color={theme.colors.accent} />
                </View>
                <Typography variant="headline" style={styles.flex1}>
                  {t('settings:pairing.step2.title')}
                </Typography>
              </View>

              <Typography
                variant="small"
                tone="secondary"
                style={styles.fullWidth}
              >
                {t('settings:pairing.step2.desc')}
              </Typography>

              <Button
                label={
                  isScanning
                    ? t('settings:pairing.step2.scanningBtn')
                    : t('settings:pairing.step2.scanBtn')
                }
                variant="primary"
                loading={isScanning}
                fullWidth
                icon={<Wifi size={16} color={theme.colors.onAccent} />}
                onPress={() => {
                  void handleScanSoftAp();
                }}
              />

              {allowPairingSimulation ? (
                <Button
                  label={t('settings:pairing.step2.simulateBtn')}
                  variant="secondary"
                  size="sm"
                  fullWidth
                  icon={<Sparkles size={14} color={theme.colors.accent} />}
                  onPress={() => handleSimulateDiscovery(false)}
                />
              ) : null}
            </Surface>

            {/* Discovered Device Card */}
            {activeDiscoveredInfo ? (
              <Surface
                variant="default"
                padding="md"
                radius="lg"
                style={[
                  styles.discoveredCard,
                  {
                    borderColor: activeDiscoveredInfo.isClaimed
                      ? theme.colors.statusError
                      : theme.colors.statusOnline,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <ShieldCheck
                    size={18}
                    color={
                      activeDiscoveredInfo.isClaimed
                        ? theme.colors.statusError
                        : theme.colors.statusOnline
                    }
                  />
                  <Typography variant="subheadline" style={styles.flex1}>
                    {t('settings:pairing.step2.discoveredTitle')}
                  </Typography>
                </View>

                <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                  <Typography variant="small" tone="secondary">
                    {t('settings:pairing.step2.deviceIdLabel')}
                  </Typography>
                  <Typography variant="mono" tone="primary">
                    {activeDiscoveredInfo.deviceId}
                  </Typography>
                </View>

                <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                  <Typography variant="small" tone="secondary">
                    {t('settings:pairing.step2.macLabel')}
                  </Typography>
                  <Typography variant="mono" tone="secondary">
                    {activeDiscoveredInfo.mac}
                  </Typography>
                </View>

                <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                  <Typography variant="small" tone="secondary">
                    {t('settings:pairing.step2.firmwareLabel')}
                  </Typography>
                  <Typography variant="mono" tone="secondary">
                    {activeDiscoveredInfo.firmwareVersion}
                  </Typography>
                </View>

                <View style={[styles.metaRow, { flexDirection: rowDirection }]}>
                  <Typography variant="small" tone="secondary">
                    {t('settings:pairing.step2.claimStateLabel')}
                  </Typography>
                  <Badge
                    label={
                      activeDiscoveredInfo.isClaimed
                        ? t('settings:pairing.step2.claimedBadge')
                        : t('settings:pairing.step2.unclaimedBadge')
                    }
                    tone={activeDiscoveredInfo.isClaimed ? 'error' : 'online'}
                    showDot
                  />
                </View>
              </Surface>
            ) : null}

            {/* Duplicate Claim Warning / Error Banner */}
            {stepError ? (
              <Surface
                variant="default"
                padding="md"
                radius="md"
                style={[
                  styles.warningBox,
                  {
                    borderColor: theme.colors.statusError,
                    backgroundColor: theme.colors.statusErrorMuted,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <AlertTriangle size={18} color={theme.colors.statusError} />
                  <Typography
                    variant="small"
                    color={theme.colors.statusError}
                    style={styles.flex1}
                  >
                    {stepError}
                  </Typography>
                </View>
                {developerMode && stepDiagnostic ? (
                  <View
                    style={[
                      styles.devDiagBox,
                      {
                        backgroundColor: theme.colors.surfaceRecessed,
                        borderColor: theme.colors.borderDefault,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.metaRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Typography variant="mono" tone="accent">
                        {`DEV DIAG · ${stepDiagnostic.subsystem}`}
                      </Typography>
                      <Pressable
                        onPress={() => {
                          void copyTextToClipboard(
                            stepDiagnostic.formattedText
                          ).then(() => {
                            setDiagCopied(true);
                            setTimeout(() => setDiagCopied(false), 2000);
                          });
                        }}
                        style={[
                          styles.copyDiagPill,
                          {
                            borderColor: theme.colors.accent,
                            backgroundColor: theme.colors.accentMuted,
                          },
                        ]}
                      >
                        <Typography variant="caption" tone="accent">
                          {t(
                            diagCopied
                              ? 'common:actions.copiedDiag'
                              : 'common:actions.copyDiag'
                          )}
                        </Typography>
                      </Pressable>
                    </View>
                    <Typography
                      variant="mono"
                      tone="secondary"
                      style={styles.devDiagMono}
                    >
                      {stepDiagnostic.formattedText}
                    </Typography>
                  </View>
                ) : null}
              </Surface>
            ) : null}

            <View style={[styles.footerRow, { flexDirection: rowDirection }]}>
              <Button
                label={t('common:actions.back')}
                variant="secondary"
                onPress={() => {
                  haptics.triggerSelection();
                  setStepError(null);
                  setStep(1);
                }}
              />
              <Button
                label={t('settings:pairing.step2.nextBtn')}
                variant="primary"
                disabled={!canProceedFromStep2}
                style={styles.flex1}
                onPress={() => {
                  if (!canProceedFromStep2) return;
                  haptics.triggerSelection();
                  setStepError(null);
                  deviceConnectionService.logDiagnostic(
                    'CONN',
                    `[PAIRING STEP 2->3] Proceeding to 2.4GHz Wi-Fi & Smartnest provisioning (deviceId=${activeDiscoveredInfo?.deviceId ?? 'unknown'})`
                  );
                  setStep(3);
                  void handleScanWifiNetworks();
                }}
              />
            </View>
          </View>
        ) : null}

        {/* STEP 3: HOME 2.4GHZ WI-FI PROVISIONING (Scanned List + Read-Only Smartnest Pill + Password Feedback) */}
        {step === 3 ? (
          <View style={styles.stepContent}>
            {renderStep3ReadOnlySmartnestPill()}

            <Surface
              variant="recessed"
              padding="md"
              radius="lg"
              style={[
                styles.heroBox,
                { borderColor: theme.colors.borderDefault },
              ]}
            >
              <View style={[styles.iconTitleRow, { flexDirection: rowDirection }]}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: theme.colors.accentMuted },
                  ]}
                >
                  <Router size={20} color={theme.colors.accent} />
                </View>
                <Typography variant="headline" style={styles.flex1}>
                  {t('settings:pairing.step3.title')}
                </Typography>
              </View>

              <Typography
                variant="small"
                tone="secondary"
                style={styles.fullWidth}
              >
                {t('settings:pairing.step3.desc')}
              </Typography>

              <View
                style={[
                  styles.mobileDataHelperBox,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: theme.colors.statusWarningMuted,
                    borderColor: theme.colors.statusWarning,
                  },
                ]}
              >
                <AlertTriangle size={16} color={theme.colors.statusWarning} />
                <Typography
                  variant="caption"
                  tone="primary"
                  style={styles.flex1}
                >
                  {t('settings:pairing.step3.mobileDataNote')}
                </Typography>
              </View>

              {/* Scanned 2.4GHz Networks Section */}
              <View style={styles.networkScanSection}>
                <View
                  style={[styles.scanHeaderRow, { flexDirection: rowDirection }]}
                >
                  <Typography variant="overline" tone="secondary">
                    {t('settings:pairing.step3.availableNetworksLabel')}
                  </Typography>

                  <Pressable
                    onPress={() => {
                      haptics.triggerSelection();
                      void handleScanWifiNetworks();
                    }}
                    disabled={isScanningWifi}
                    accessibilityRole="button"
                    accessibilityLabel={t(
                      'settings:pairing.step3.refreshNetworksBtn'
                    )}
                    style={[
                      styles.refreshPill,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderDefault,
                      },
                    ]}
                  >
                    {isScanningWifi ? (
                      <ActivityIndicator
                        size="small"
                        color={theme.colors.accent}
                      />
                    ) : (
                      <RefreshCw size={12} color={theme.colors.accent} />
                    )}
                    <Typography variant="caption" tone="accent">
                      {t('settings:pairing.step3.refreshNetworksBtn')}
                    </Typography>
                  </Pressable>
                </View>

                {isScanningWifi && scannedNetworks.length === 0 ? (
                  <View
                    style={[
                      styles.scanningPlaceholder,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderSubtle,
                      },
                    ]}
                  >
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.accent}
                    />
                    <Typography
                      variant="small"
                      tone="secondary"
                      style={styles.flex1}
                    >
                      {t('settings:pairing.step3.scanningNetworks')}
                    </Typography>
                  </View>
                ) : scannedNetworks.length > 0 ? (
                  <View style={styles.networkList}>
                    {scannedNetworks.map((net) => {
                      const isSelected = wifiSsid.trim() === net.ssid;
                      const signal = getSignalTier(net.rssi);

                      return (
                        <Pressable
                          key={net.ssid}
                          onPress={() => handleSelectScannedNetwork(net)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                          style={[
                            styles.networkCard,
                            {
                              flexDirection: rowDirection,
                              backgroundColor: isSelected
                                ? theme.colors.accentMuted
                                : theme.colors.surface,
                              borderColor: isSelected
                                ? theme.colors.accent
                                : theme.colors.borderDefault,
                            },
                          ]}
                        >
                          <Wifi
                            size={16}
                            color={
                              isSelected ? theme.colors.accent : signal.color
                            }
                          />
                          <View
                            style={[
                              styles.networkTextCol,
                              { alignItems: alignStart },
                            ]}
                          >
                            <Typography
                              variant="subheadline"
                              color={
                                isSelected
                                  ? theme.colors.accent
                                  : theme.colors.textPrimary
                              }
                              style={styles.fullWidth}
                            >
                              {net.ssid}
                            </Typography>
                            <Typography variant="caption" tone="secondary">
                              {signal.label} ({net.rssi} dBm)
                            </Typography>
                          </View>

                          <View
                            style={[
                              styles.networkRight,
                              { flexDirection: rowDirection },
                            ]}
                          >
                            {net.secure ? (
                              <Lock
                                size={14}
                                color={theme.colors.textSecondary}
                              />
                            ) : (
                              <Badge
                                label={t(
                                  'settings:pairing.step3.openNetworkBadge'
                                )}
                                tone="neutral"
                              />
                            )}
                            {isSelected ? (
                              <CheckCircle2
                                size={16}
                                color={theme.colors.accent}
                              />
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : (
                  <Typography
                    variant="caption"
                    tone="secondary"
                    style={styles.fullWidth}
                  >
                    {t('settings:pairing.step3.noNetworksFound')}
                  </Typography>
                )}

                {/* Compact Manual SSID Fallback Toggle */}
                <Pressable
                  onPress={() => {
                    haptics.triggerSelection();
                    setManualSsidMode((v) => !v);
                  }}
                  accessibilityRole="button"
                  style={[
                    styles.manualToggleRow,
                    { flexDirection: rowDirection },
                  ]}
                >
                  <Edit3 size={13} color={theme.colors.accent} />
                  <Typography variant="caption" tone="accent">
                    {manualSsidMode
                      ? t('settings:pairing.step3.selectFromListToggle')
                      : t('settings:pairing.step3.manualSsidToggle')}
                  </Typography>
                </Pressable>
              </View>

              {/* Manual SSID Input (shown when toggled or when no scanned networks found) */}
              {manualSsidMode || scannedNetworks.length === 0 ? (
                <View
                  ref={ssidFieldWrapRef}
                  collapsable={false}
                  style={styles.field}
                >
                  <Typography variant="overline" tone="secondary">
                    {t('settings:pairing.step3.ssidLabel')}
                  </Typography>
                  <TextInput
                    value={wifiSsid}
                    onFocus={() => handleStep3InputFocus(ssidFieldWrapRef)}
                    onBlur={() => {
                      if (activeFocusedWrapRef.current === ssidFieldWrapRef) {
                        activeFocusedWrapRef.current = null;
                      }
                    }}
                    onChangeText={(val) => {
                      setWifiSsid(val);
                      if (stepError) setStepError(null);
                    }}
                    placeholder={t('settings:pairing.step3.ssidPlaceholder')}
                    placeholderTextColor={theme.colors.textTertiary}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[
                      styles.input,
                      {
                        textAlign,
                        backgroundColor: theme.colors.surface,
                        borderColor: theme.colors.borderDefault,
                        color: theme.colors.textPrimary,
                        borderRadius: theme.radii.sm,
                      },
                    ]}
                  />
                </View>
              ) : null}

              {/* Wi-Fi Password Field */}
              <View
                ref={passwordFieldWrapRef}
                collapsable={false}
                style={styles.field}
              >
                <Typography variant="overline" tone="secondary">
                  {t('settings:pairing.step3.passwordLabel')}
                </Typography>
                <View
                  style={[
                    styles.passwordWrap,
                    {
                      flexDirection: rowDirection,
                      backgroundColor: theme.colors.surface,
                      borderColor: stepError
                        ? theme.colors.statusError
                        : theme.colors.borderDefault,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                >
                  <TextInput
                    ref={passwordInputRef}
                    value={wifiPassword}
                    onFocus={() => handleStep3InputFocus(passwordFieldWrapRef)}
                    onBlur={() => {
                      if (
                        activeFocusedWrapRef.current === passwordFieldWrapRef
                      ) {
                        activeFocusedWrapRef.current = null;
                      }
                    }}
                    onChangeText={(val) => {
                      setWifiPassword(val);
                      if (stepError) setStepError(null);
                    }}
                    placeholder={t('settings:pairing.step3.passwordPlaceholder')}
                    placeholderTextColor={theme.colors.textTertiary}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[
                      styles.passwordInput,
                      {
                        textAlign,
                        color: theme.colors.textPrimary,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => {
                      haptics.triggerSelection();
                      setShowPassword((v) => !v);
                    }}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showPassword
                        ? t('settings:pairing.step3.hidePassword')
                        : t('settings:pairing.step3.showPassword')
                    }
                    style={[styles.eyeBtn, { flexDirection: rowDirection }]}
                  >
                    {showPassword ? (
                      <EyeOff size={16} color={theme.colors.accent} />
                    ) : (
                      <Eye size={16} color={theme.colors.textSecondary} />
                    )}
                    <Typography variant="caption" tone="accent">
                      {showPassword
                        ? t('settings:pairing.step3.hidePassword')
                        : t('settings:pairing.step3.showPassword')}
                    </Typography>
                  </Pressable>
                </View>
              </View>

              <View
                ref={stripNameFieldWrapRef}
                collapsable={false}
                style={styles.field}
              >
                <Typography variant="overline" tone="secondary">
                  {t('settings:pairing.step3.stripNameLabel')}
                </Typography>
                <TextInput
                  value={customStripName}
                  onFocus={() => handleStep3InputFocus(stripNameFieldWrapRef)}
                  onBlur={() => {
                    if (
                      activeFocusedWrapRef.current === stripNameFieldWrapRef
                    ) {
                      activeFocusedWrapRef.current = null;
                    }
                  }}
                  onChangeText={setCustomStripName}
                  placeholder={t('settings:pairing.step3.stripNamePlaceholder')}
                  placeholderTextColor={theme.colors.textTertiary}
                  style={[
                    styles.input,
                    {
                      textAlign,
                      backgroundColor: theme.colors.surface,
                      borderColor: theme.colors.borderDefault,
                      color: theme.colors.textPrimary,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                />
              </View>
            </Surface>

            {/* Inline WIFI_AUTH_FAILED / Provision Error Banner right above submit button */}
            {stepError ? (
              <Surface
                variant="default"
                padding="md"
                radius="md"
                style={[
                  styles.warningBox,
                  {
                    borderColor: theme.colors.statusError,
                    backgroundColor: theme.colors.statusErrorMuted,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <AlertTriangle size={18} color={theme.colors.statusError} />
                  <Typography
                    variant="small"
                    color={theme.colors.statusError}
                    style={styles.flex1}
                  >
                    {stepError}
                  </Typography>
                </View>
                {developerMode && stepDiagnostic ? (
                  <View
                    style={[
                      styles.devDiagBox,
                      {
                        backgroundColor: theme.colors.surfaceRecessed,
                        borderColor: theme.colors.borderDefault,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.metaRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Typography variant="mono" tone="accent">
                        {`DEV DIAG · ${stepDiagnostic.subsystem}`}
                      </Typography>
                      <Pressable
                        onPress={() => {
                          void copyTextToClipboard(
                            stepDiagnostic.formattedText
                          ).then(() => {
                            setDiagCopied(true);
                            setTimeout(() => setDiagCopied(false), 2000);
                          });
                        }}
                        style={[
                          styles.copyDiagPill,
                          {
                            borderColor: theme.colors.accent,
                            backgroundColor: theme.colors.accentMuted,
                          },
                        ]}
                      >
                        <Typography variant="caption" tone="accent">
                          {t(
                            diagCopied
                              ? 'common:actions.copiedDiag'
                              : 'common:actions.copyDiag'
                          )}
                        </Typography>
                      </Pressable>
                    </View>
                    <Typography
                      variant="mono"
                      tone="secondary"
                      style={styles.devDiagMono}
                    >
                      {stepDiagnostic.formattedText}
                    </Typography>
                  </View>
                ) : null}
              </Surface>
            ) : null}

            {/* Requirement 5: Seamless Auto-Reconnect Transitional Progress State */}
            {isAutoReconnectingWifi ? (
              <Surface
                variant="default"
                padding="md"
                radius="md"
                style={[
                  styles.warningBox,
                  {
                    borderColor: theme.colors.accent,
                    backgroundColor: theme.colors.accentMuted,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <ActivityIndicator size="small" color={theme.colors.accent} />
                  <Typography
                    variant="small"
                    tone="primary"
                    style={styles.flex1}
                  >
                    {autoReconnectMessage}
                  </Typography>
                  <Badge
                    label={`${autoReconnectElapsedSec}s / 15s`}
                    tone="accent"
                  />
                </View>
              </Surface>
            ) : null}

            {/* Requirement 5: Graceful Android OS Fallback (Settings.Panel.ACTION_INTERNET_CONNECTIVITY) */}
            {requiresWifiPanelFallback ? (
              <Surface
                variant="default"
                padding="md"
                radius="md"
                style={[
                  styles.warningBox,
                  {
                    borderColor: theme.colors.statusWarning,
                    backgroundColor: theme.colors.statusWarningMuted,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <Wifi size={18} color={theme.colors.statusWarning} />
                  <Typography
                    variant="small"
                    tone="primary"
                    style={styles.flex1}
                  >
                    {t('common:pairing.androidSilentSwitchBlocked', {
                      ssid: wifiSsid.trim(),
                    })}
                  </Typography>
                </View>
                <Button
                  label={t('common:pairing.openQuickWifiPanelBtn')}
                  variant="primary"
                  size="sm"
                  fullWidth
                  onPress={() => {
                    void handleOpenAndroidWifiPanel();
                  }}
                />
                <Button
                  label={t('common:pairing.continueToStep4Btn')}
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onPress={() => {
                    haptics.triggerSelection();
                    setRequiresWifiPanelFallback(false);
                    setStepError(null);
                    setStepDiagnostic(null);
                    deviceConnectionService.logDiagnostic(
                      'CONN',
                      `[PAIRING STEP 3->4] Manual advance from Wi-Fi panel fallback to Step 4/4`
                    );
                    if (activeDiscoveredInfo) {
                      void pairSmartnestDevice({
                        deviceId: activeDiscoveredInfo.deviceId,
                        name: customStripName.trim() || undefined,
                        firmwareVersion: activeDiscoveredInfo.firmwareVersion,
                        smartnestOutletDeviceIds:
                          bundleTupleToOutletMap(smartnestBundle),
                      }).catch(() => {});
                    }
                    setStep(4);
                  }}
                />
              </Surface>
            ) : null}

            <View style={[styles.footerRow, { flexDirection: rowDirection }]}>
              <Button
                label={t('common:actions.back')}
                variant="secondary"
                disabled={isProvisioning || isAutoReconnectingWifi}
                onPress={() => {
                  haptics.triggerSelection();
                  setStepError(null);
                  setStepDiagnostic(null);
                  setStep(2);
                }}
              />
              <Button
                label={
                  isAutoReconnectingWifi
                    ? t('common:pairing.reconnectingHomeWifi')
                    : isProvisioning
                      ? t('settings:pairing.step3.provisioningBtn')
                      : t('settings:pairing.step3.provisionBtn')
                }
                variant="primary"
                loading={isProvisioning || isAutoReconnectingWifi}
                style={styles.flex1}
                onPress={() => {
                  void handleProvisionWifi();
                }}
              />
            </View>
          </View>
        ) : null}

        {/* STEP 4: CLAIM IN SUPABASE & GO LIVE */}
        {step === 4 ? (
          <View style={styles.stepContent}>
            <Surface
              variant="recessed"
              padding="md"
              radius="lg"
              style={[
                styles.heroBox,
                { borderColor: theme.colors.borderDefault },
              ]}
            >
              <View style={[styles.iconTitleRow, { flexDirection: rowDirection }]}>
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: theme.colors.statusOnlineMuted },
                  ]}
                >
                  <ShieldCheck size={20} color={theme.colors.statusOnline} />
                </View>
                <Typography variant="headline" style={styles.flex1}>
                  {t('settings:pairing.step4.title')}
                </Typography>
              </View>

              <Typography
                variant="small"
                tone="secondary"
                style={styles.fullWidth}
              >
                {t('settings:pairing.step4.desc')}
              </Typography>

              {activeDiscoveredInfo ? (
                <Surface
                  variant="default"
                  padding="sm"
                  radius="md"
                  style={[
                    styles.ssidCard,
                    {
                      flexDirection: rowDirection,
                      borderColor: theme.colors.borderDefault,
                    },
                  ]}
                >
                  <Cpu size={18} color={theme.colors.accent} />
                  <View style={[styles.flex1, { alignItems: alignStart }]}>
                    <Typography variant="subheadline" style={styles.fullWidth}>
                      {customStripName.trim() ||
                        t('common:defaults.deviceName')}
                    </Typography>
                    <Typography variant="mono" tone="accent">
                      {activeDiscoveredInfo.deviceId} ·{' '}
                      {activeDiscoveredInfo.firmwareVersion}
                    </Typography>
                  </View>
                </Surface>
              ) : null}

              <View
                style={[styles.checkItem, { flexDirection: rowDirection }]}
              >
                <Wifi size={15} color={theme.colors.accent} />
                <Typography variant="small" tone="primary" style={styles.flex1}>
                  {t('settings:pairing.step4.reconnectNotice')}
                </Typography>
              </View>

              <View
                style={[styles.checkItem, { flexDirection: rowDirection }]}
              >
                <Globe size={15} color={theme.colors.statusOnline} />
                <Typography variant="small" tone="primary" style={styles.flex1}>
                  {espVerifiedAfterProvision
                    ? t('common:pairing.smartnestAutoVerified')
                    : t('settings:pairing.smartnest.step4ModeNotice')}
                </Typography>
              </View>
            </Surface>

            {renderStep4SmartnestCard()}

            {!isAuthenticated ? (
              <Surface
                variant="default"
                padding="md"
                radius="md"
                style={[
                  styles.warningBox,
                  {
                    borderColor: theme.colors.accent,
                    backgroundColor: theme.colors.accentMuted,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <Lock size={16} color={theme.colors.accent} />
                  <Typography
                    variant="small"
                    tone="primary"
                    style={styles.flex1}
                  >
                    {t('settings:pairing.step4.authRequiredBanner')}
                  </Typography>
                </View>
                <Button
                  label={t('settings:pairing.step4.signInGoogleBtn')}
                  variant="primary"
                  size="sm"
                  loading={isSigningIn}
                  fullWidth
                  onPress={() => {
                    void signInWithGoogle();
                  }}
                />
              </Surface>
            ) : null}

            {stepError ? (
              <Surface
                variant="default"
                padding="md"
                radius="md"
                style={[
                  styles.warningBox,
                  {
                    borderColor: theme.colors.statusError,
                    backgroundColor: theme.colors.statusErrorMuted,
                  },
                ]}
              >
                <View
                  style={[styles.iconTitleRow, { flexDirection: rowDirection }]}
                >
                  <AlertTriangle size={18} color={theme.colors.statusError} />
                  <Typography
                    variant="small"
                    color={theme.colors.statusError}
                    style={styles.flex1}
                  >
                    {stepError}
                  </Typography>
                </View>
                {developerMode && stepDiagnostic ? (
                  <View
                    style={[
                      styles.devDiagBox,
                      {
                        backgroundColor: theme.colors.surfaceRecessed,
                        borderColor: theme.colors.borderDefault,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.metaRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Typography variant="mono" tone="accent">
                        {`DEV DIAG · ${stepDiagnostic.subsystem}`}
                      </Typography>
                      <Pressable
                        onPress={() => {
                          void copyTextToClipboard(
                            stepDiagnostic.formattedText
                          ).then(() => {
                            setDiagCopied(true);
                            setTimeout(() => setDiagCopied(false), 2000);
                          });
                        }}
                        style={[
                          styles.copyDiagPill,
                          {
                            borderColor: theme.colors.accent,
                            backgroundColor: theme.colors.accentMuted,
                          },
                        ]}
                      >
                        <Typography variant="caption" tone="accent">
                          {t(
                            diagCopied
                              ? 'common:actions.copiedDiag'
                              : 'common:actions.copyDiag'
                          )}
                        </Typography>
                      </Pressable>
                    </View>
                    <Typography
                      variant="mono"
                      tone="secondary"
                      style={styles.devDiagMono}
                    >
                      {stepDiagnostic.formattedText}
                    </Typography>
                  </View>
                ) : null}
              </Surface>
            ) : null}

            <View style={[styles.footerRow, { flexDirection: rowDirection }]}>
              <Button
                label={t('common:actions.back')}
                variant="secondary"
                disabled={isClaiming}
                onPress={() => {
                  haptics.triggerSelection();
                  setStepError(null);
                  setStep(3);
                }}
              />
              <Button
                label={
                  isClaiming
                    ? t('settings:pairing.step4.claimingBtn')
                    : t('settings:pairing.step4.claimAndGoLiveBtn')
                }
                variant="primary"
                loading={isClaiming}
                disabled={blockedByClaimGuard}
                style={styles.flex1}
                onPress={() => {
                  void handleClaimAndGoLive();
                }}
              />
            </View>
          </View>
        ) : null}
      </View>
      </BottomSheet>

      <SmartnestWebViewModal
        visible={smartnestModalOpen}
        onClose={() => {
          setSmartnestModalOpen(false);
          void refreshSmartnestLinkStatus();
        }}
        onConnected={handleSmartnestConnected}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 14,
  },
  smartnestCard: {
    borderWidth: 1,
    gap: 10,
  },
  readOnlyStatusPill: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  mobileDataHelperBox: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  stepHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  progressBars: {
    gap: 6,
    marginBottom: 4,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  stepContent: {
    gap: 14,
  },
  heroBox: {
    borderWidth: 1,
    gap: 12,
  },
  iconTitleRow: {
    alignItems: 'center',
    gap: 10,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  ssidCard: {
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
  },
  checklist: {
    gap: 8,
  },
  checkItem: {
    alignItems: 'center',
    gap: 8,
  },
  discoveredCard: {
    borderWidth: 1,
    gap: 10,
  },
  metaRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  warningBox: {
    borderWidth: 1,
    gap: 10,
  },
  devDiagBox: {
    marginTop: 6,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    gap: 6,
  },
  copyDiagPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  devDiagMono: {
    fontSize: 11,
    lineHeight: 16,
    writingDirection: 'ltr',
  },
  networkScanSection: {
    gap: 8,
  },
  scanHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  refreshPill: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  scanningPlaceholder: {
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  networkList: {
    gap: 6,
  },
  networkCard: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  networkTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  networkRight: {
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  manualToggleRow: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  field: {
    gap: 6,
  },
  input: {
    height: 46,
    paddingHorizontal: 14,
    borderWidth: 1,
    fontSize: 15,
  },
  passwordWrap: {
    height: 46,
    paddingHorizontal: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  passwordInput: {
    flex: 1,
    height: '100%',
    fontSize: 15,
  },
  eyeBtn: {
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  footerRow: {
    alignItems: 'center',
    gap: 10,
  },
  flex1: {
    flex: 1,
    minWidth: 0,
  },
  fullWidth: {
    width: '100%',
  },
});
