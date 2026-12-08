import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Cpu,
  Edit3,
  Globe,
  KeyRound,
  Link2,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
  Wifi,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Dimensions,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Esp32PairingModal } from '../../components/device/Esp32PairingModal';
import { SimulationSheet } from '../../components/device/SimulationSheet';
import {
  SmartnestWebViewModal,
  type SmartnestCapturePersistResult,
} from '../../components/device/SmartnestWebViewModal';
import { ConnectionStateIllustration } from '../../components/illustrations/ConnectionStateIllustration';
import { GoogleAccountSyncCard } from '../../components/settings/GoogleAccountSyncCard';
import { Badge } from '../../components/ui/Badge';
import { BottomSheet } from '../../components/ui/BottomSheet';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { ElectronovaLogo } from '../../components/ui/ElectronovaLogo';
import { PageHeader } from '../../components/ui/PageHeader';
import {
  PROFILE_AVATAR_IDS,
  ProfileAvatar,
} from '../../components/ui/ProfileAvatar';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { Surface } from '../../components/ui/Surface';
import { Switch } from '../../components/ui/Switch';
import { Typography } from '../../components/ui/Typography';
import { APP_VERSION } from '../../constants/defaults';
import {
  advanceDeveloperUnlockTaps,
  canExposePairingSimulation,
  DEVELOPER_MODE_TAP_WINDOW_MS,
  type DeveloperUnlockTapState,
  isDeveloperModeEnabled,
  isProductionEnvironment,
  shouldShowAdvancedDeveloperSettings,
  shouldShowDeveloperHubInSettings,
} from '../../constants/developerMode';
import { localizeActivityDescription } from '../../features/activity/helpers';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import {
  credentialStorage,
  getDefaultHardwareConnectionConfig,
  inspectSmartnestOutletMap,
  resolveDynamicSmartnestOutletMap,
  resolveSmartnestCredentialsWithDefaults,
} from '../../services/credentialStorage';
import {
  getUserDevices,
  unclaimDevice,
  type ClaimedDevice,
} from '../../services/deviceRegistryService';
import {
  getPrimarySmartnestDeviceId,
  maskSmartnestSecret,
  normalizeSmartnestOutletMap,
  SMARTNEST_DEFAULT_ENDPOINT,
} from '../../services/smartnestService';
import { useAuthStore } from '../../store/authStore';
import { useDeviceStore } from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type {
  AppLanguage,
  HardwareConnectionConfig,
  HardwareProtocol,
  SmartnestOutletMap,
  TransportEnvironment,
} from '../../types';
import {
  formatInitials,
  formatStripWithRoom,
  localizeDefaultLabel,
} from '../../utils/format';
import { safeNavigate } from '../../utils/safeNavigate';

export default function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const {
    t,
    language,
    isRTL,
    rowDirection,
    alignStart,
    textAlign,
    setLanguage,
    nativeRtlReloadSuggested,
    dismissRtlReloadNotice,
  } = useTranslation();

  const authUser = useAuthStore((s) => s.user);
  const cloudRevision = useAuthStore((s) => s.cloudRevision);

  const deviceName = useDeviceStore((s) => s.deviceInfo.name);
  const deviceRoom = useDeviceStore((s) => s.deviceInfo.room);
  const deviceFirmwareVersion = useDeviceStore(
    (s) => s.deviceInfo.firmwareVersion
  );
  const connectivity = useDeviceStore((s) => s.connectivity);
  const transportEnvironment = useDeviceStore((s) => s.transportEnvironment);
  const isDemoMode = useDeviceStore((s) => s.isDemoMode);
  const manualDemoOverride = useDeviceStore((s) => s.manualDemoOverride);
  const autoFallbackEnabled = useDeviceStore((s) => s.autoFallbackEnabled);
  const autoFallbackActive = useDeviceStore((s) => s.autoFallbackActive);
  const connectionLifecycle = useDeviceStore((s) => s.connectionLifecycle);
  const connectionDetail = useDeviceStore((s) => s.connectionDetail);
  const pairedDeviceId = useDeviceStore((s) => s.pairedDeviceId);
  const outletChannelIdentityKey = useDeviceStore((s) =>
    s.outlets
      .map(
        (o) =>
          `${o.channelNumber}:${o.isConfigured === false ? '0' : '1'}:${o.name}`
      )
      .join('|')
  );

  const updateDeviceIdentity = useDeviceStore((s) => s.updateDeviceIdentity);
  const resetDeviceDemoData = useDeviceStore((s) => s.resetDeviceDemoData);
  const showNotice = useDeviceStore((s) => s.showNotice);
  const setTransportEnvironment = useDeviceStore(
    (s) => s.setTransportEnvironment
  );
  const setAutoFallbackEnabled = useDeviceStore(
    (s) => s.setAutoFallbackEnabled
  );
  const setManualDemoOverride = useDeviceStore((s) => s.setManualDemoOverride);
  const connectHardware = useDeviceStore((s) => s.connectHardware);
  const pairSmartnestDevice = useDeviceStore((s) => s.pairSmartnestDevice);
  const updateSmartnestSlotIds = useDeviceStore(
    (s) => s.updateSmartnestSlotIds
  );
  const relinkSmartnestAccount = useDeviceStore(
    (s) => s.relinkSmartnestAccount
  );
  const pairElectronovaCloudDevice = useDeviceStore(
    (s) => s.pairElectronovaCloudDevice
  );
  const clearPairedDevice = useDeviceStore((s) => s.clearPairedDevice);
  const disconnectHardware = useDeviceStore((s) => s.disconnectHardware);
  const exitDeveloperSimulationMode = useDeviceStore(
    (s) => s.exitDeveloperSimulationMode
  );

  const confirmMasterOff = usePreferencesStore(
    (s) => s.confirmations.confirmMasterOff
  );
  const confirmIndividualOff = usePreferencesStore(
    (s) => s.confirmations.confirmIndividualOff
  );
  const profile = usePreferencesStore((s) => s.profile);
  const profileAvatar = usePreferencesStore((s) => s.profileAvatar);
  const developerMode = usePreferencesStore((s) => s.developerMode);
  const developerModeUnlocked = usePreferencesStore(
    (s) => s.developerModeUnlocked
  );
  const setDeveloperModePref = usePreferencesStore((s) => s.setDeveloperMode);
  const unlockDeveloperModePref = usePreferencesStore(
    (s) => s.unlockDeveloperMode
  );
  const lockDeveloperModePref = usePreferencesStore((s) => s.lockDeveloperMode);
  const updateConfirmations = usePreferencesStore((s) => s.updateConfirmations);
  const updateProfile = usePreferencesStore((s) => s.updateProfile);
  const setProfileAvatar = usePreferencesStore((s) => s.setProfileAvatar);
  const resetOnboarding = usePreferencesStore((s) => s.resetOnboarding);

  const setDeveloperMode = useCallback(
    (enabled: boolean) => {
      setDeveloperModePref(enabled);
      if (!enabled) {
        void exitDeveloperSimulationMode();
      }
    },
    [setDeveloperModePref, exitDeveloperSimulationMode]
  );

  const unlockDeveloperMode = useCallback(() => {
    unlockDeveloperModePref();
  }, [unlockDeveloperModePref]);

  const lockDeveloperMode = useCallback(() => {
    lockDeveloperModePref();
    void exitDeveloperSimulationMode();
  }, [lockDeveloperModePref, exitDeveloperSimulationMode]);

  const outletMetaByChannel = useMemo(() => {
    const map = new Map<number, { configured: boolean; name: string }>();
    for (const entry of outletChannelIdentityKey.split('|')) {
      const firstColon = entry.indexOf(':');
      const secondColon = entry.indexOf(':', firstColon + 1);
      if (firstColon > 0 && secondColon > firstColon) {
        const ch = Number(entry.slice(0, firstColon));
        const configured = entry.slice(firstColon + 1, secondColon) === '1';
        const name = entry.slice(secondColon + 1);
        map.set(ch, { configured, name });
      }
    }
    return map;
  }, [outletChannelIdentityKey]);

  const [simulationOpen, setSimulationOpen] = useState(false);
  const [pairingModalOpen, setPairingModalOpen] = useState(false);
  const [smartnestModalOpen, setSmartnestModalOpen] = useState(false);
  const [smartnestSlotsModalOpen, setSmartnestSlotsModalOpen] = useState(false);
  const [draftSmartnestSlots, setDraftSmartnestSlots] =
    useState<SmartnestOutletMap>({ '1': '', '2': '', '3': '', '4': '' });
  const [showAdvancedIot, setShowAdvancedIot] = useState(false);
  const [showSmartnestManual, setShowSmartnestManual] = useState(false);
  const [showIdentityForm, setShowIdentityForm] = useState(false);
  const [claimedDevices, setClaimedDevices] = useState<ClaimedDevice[]>([]);
  const [unclaimingDeviceId, setUnclaimingDeviceId] = useState<string | null>(
    null
  );
  const [pendingUnclaimDeviceId, setPendingUnclaimDeviceId] = useState<
    string | null
  >(null);

  // Strip & Account identity edit state
  const [stripName, setStripName] = useState(localizeDefaultLabel(deviceName));
  const [roomName, setRoomName] = useState(localizeDefaultLabel(deviceRoom));
  const [displayName, setDisplayName] = useState(
    localizeDefaultLabel(profile.displayName)
  );
  const [homeName, setHomeName] = useState(
    localizeDefaultLabel(profile.homeName)
  );

  const identitySyncKey = `${language}|${deviceName}|${deviceRoom}|${profile.displayName}|${profile.homeName}`;
  const [lastIdentitySyncKey, setLastIdentitySyncKey] =
    useState(identitySyncKey);
  if (lastIdentitySyncKey !== identitySyncKey) {
    setLastIdentitySyncKey(identitySyncKey);
    setStripName(localizeDefaultLabel(deviceName, language));
    setRoomName(localizeDefaultLabel(deviceRoom, language));
    setDisplayName(localizeDefaultLabel(profile.displayName, language));
    setHomeName(localizeDefaultLabel(profile.homeName, language));
  }

  // IoT Hardware Connection config state (loaded from isolated CredentialStorageService)
  const [hwConfig, setHwConfig] = useState<HardwareConnectionConfig>(
    getDefaultHardwareConnectionConfig()
  );
  const [username, setUsername] = useState('');
  const [passwordOrToken, setPasswordOrToken] = useState('');
  const [rememberCreds, setRememberCreds] = useState(false);
  const [isConnectingHw, setIsConnectingHw] = useState(false);

  const settingsScrollRef =
    useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const settingsScrollOffsetRef = useRef(0);
  const credentialsRowWrapRef =
    useRef<React.ComponentRef<typeof View> | null>(null);
  const activeSettingsFieldRef = useRef<
    React.RefObject<React.ComponentRef<typeof View> | null> | null
  >(null);

  const scrollSettingsFieldAboveKeyboard = useCallback(
    (
      fieldRef: React.RefObject<React.ComponentRef<typeof View> | null>,
      kbHeightHint = 310
    ) => {
      const node = fieldRef.current;
      if (!node || typeof node.measureInWindow !== 'function') {
        return;
      }
      node.measureInWindow(
        (_x: number, fieldY: number, _w: number, fieldHeight: number) => {
          if (!Number.isFinite(fieldY) || fieldHeight <= 0) return;
          const winHeight = Dimensions.get('window').height;
          const safeBottomY = winHeight - Math.max(kbHeightHint, 260) - 56;
          const fieldBottomY = fieldY + fieldHeight;
          if (fieldBottomY > safeBottomY) {
            const delta = fieldBottomY - safeBottomY + 32;
            settingsScrollRef.current?.scrollTo({
              y: Math.max(0, settingsScrollOffsetRef.current + delta),
              animated: true,
            });
          }
        }
      );
    },
    []
  );

  const handleSettingsCredentialsFocus = useCallback(
    (fieldRef: React.RefObject<React.ComponentRef<typeof View> | null>) => {
      activeSettingsFieldRef.current = fieldRef;
      setTimeout(() => {
        scrollSettingsFieldAboveKeyboard(fieldRef, 300);
      }, 120);
      setTimeout(() => {
        scrollSettingsFieldAboveKeyboard(fieldRef, 320);
      }, 300);
    },
    [scrollSettingsFieldAboveKeyboard]
  );

  useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const sub = Keyboard.addListener(showEvent, (evt) => {
      const kbHeight = evt?.endCoordinates?.height ?? 300;
      const focusedRef = activeSettingsFieldRef.current;
      if (focusedRef) {
        setTimeout(() => {
          scrollSettingsFieldAboveKeyboard(focusedRef, kbHeight);
        }, 60);
      }
    });
    return () => {
      sub.remove();
    };
  }, [scrollSettingsFieldAboveKeyboard]);

  const refreshClaimedDevices = useCallback(async () => {
    if (!authUser?.id) {
      setClaimedDevices([]);
      return;
    }
    const res = await getUserDevices();
    if (res.ok) {
      setClaimedDevices(res.devices);
    }
  }, [authUser?.id]);

  const syncHardwareFormFromVault = useCallback(async () => {
    const [storedConfig, storedCreds, persistedInVault] = await Promise.all([
      credentialStorage.getConnectionConfig(),
      credentialStorage.getCredentials(),
      credentialStorage.hasPersistedCredentials(),
    ]);
    const useSmartnestFallback =
      !credentialStorage.wasCredentialsExplicitlyCleared() &&
      storedConfig.protocol === 'smartnest';
    const effectiveCreds = useSmartnestFallback
      ? resolveSmartnestCredentialsWithDefaults(storedCreds, {
          allowFallbackDefaults: true,
        })
      : storedCreds;
    const effectiveOutletMap =
      storedConfig.protocol === 'smartnest'
        ? resolveDynamicSmartnestOutletMap({
            persistedStorage: storedConfig.smartnestOutletDeviceIds,
            runtimeState: useDeviceStore.getState().smartnestOutletDeviceIds,
            allowInitialDefaultFallback: useSmartnestFallback,
          })
        : storedConfig.smartnestOutletDeviceIds;
    const effectivePrimary =
      getPrimarySmartnestDeviceId(effectiveOutletMap) || storedConfig.deviceId;
    const effectiveConfig: HardwareConnectionConfig =
      storedConfig.protocol === 'smartnest'
        ? {
            ...storedConfig,
            deviceId: effectivePrimary,
            topicPrefix: `smartpower/${effectivePrimary || 'sp-strip-s4-01'}`,
            smartnestOutletDeviceIds: effectiveOutletMap,
          }
        : storedConfig;
    const hasValidSavedCreds = Boolean(
      effectiveCreds.username?.trim() && effectiveCreds.passwordOrToken?.trim()
    );
    setHwConfig(effectiveConfig);
    setUsername(effectiveCreds.username ?? '');
    setPasswordOrToken(effectiveCreds.passwordOrToken ?? '');
    if (persistedInVault || hasValidSavedCreds) {
      setRememberCreds(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      if (!mounted) return;
      await syncHardwareFormFromVault();
      if (!mounted) return;
      await refreshClaimedDevices();
    })();
    return () => {
      mounted = false;
    };
  }, [authUser?.id, cloudRevision, refreshClaimedDevices, syncHardwareFormFromVault]);

  const handleLanguageChange = (nextLang: AppLanguage) => {
    haptics.triggerSelection();
    setLanguage(nextLang);
  };

  const handleTransportChange = (env: TransportEnvironment) => {
    if (env === 'mock' && !developerMode) {
      return;
    }
    if (
      env === 'hardware' &&
      !isDemoMode &&
      connectionLifecycle === 'connected'
    ) {
      return;
    }
    if (env === 'hardware' && !pairedDeviceId && claimedDevices.length === 0) {
      setPairingModalOpen(true);
    }
    void setTransportEnvironment(env);
  };

  const devUnlockTapStateRef = useRef<DeveloperUnlockTapState>({
    count: 0,
    lastTapAt: null,
  });
  const devUnlockResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const releaseNotesNavTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  useEffect(() => {
    return () => {
      if (devUnlockResetTimerRef.current) {
        clearTimeout(devUnlockResetTimerRef.current);
      }
      if (releaseNotesNavTimerRef.current) {
        clearTimeout(releaseNotesNavTimerRef.current);
      }
    };
  }, []);

  const handleToggleDeveloperMode = (enabled: boolean) => {
    haptics.triggerSelection();
    if (!enabled) {
      setSimulationOpen(false);
      setShowAdvancedIot(false);
      lockDeveloperMode();
    } else {
      setDeveloperMode(true);
    }
    showNotice(
      enabled ? 'success' : 'info',
      enabled
        ? t('settings:settings.developerMode.unlockedToastTitle')
        : t('settings:settings.developerMode.disabledToastTitle'),
      enabled
        ? t('settings:settings.developerMode.unlockedToastMsg')
        : t('settings:settings.developerMode.disabledToastMsg')
    );
  };

  const processVersionUnlockTap = (options?: {
    navigateToReleaseNotesOnSingleTap?: boolean;
  }) => {
    if (devUnlockResetTimerRef.current) {
      clearTimeout(devUnlockResetTimerRef.current);
      devUnlockResetTimerRef.current = null;
    }
    if (releaseNotesNavTimerRef.current) {
      clearTimeout(releaseNotesNavTimerRef.current);
      releaseNotesNavTimerRef.current = null;
    }

    const result = advanceDeveloperUnlockTaps(
      devUnlockTapStateRef.current,
      Date.now()
    );
    devUnlockTapStateRef.current = {
      count: result.count,
      lastTapAt: result.lastTapAt,
    };

    if (result.unlocked) {
      const nextEnabled = !developerMode;
      if (nextEnabled) {
        haptics.triggerSuccess();
        unlockDeveloperMode();
        showNotice(
          'success',
          t('settings:settings.developerMode.unlockedToastTitle'),
          t('settings:settings.developerMode.unlockedToastMsg')
        );
      } else {
        haptics.triggerSelection();
        setSimulationOpen(false);
        setShowAdvancedIot(false);
        lockDeveloperMode();
        showNotice(
          'info',
          t('settings:settings.developerMode.disabledToastTitle'),
          t('settings:settings.developerMode.disabledToastMsg')
        );
      }
      return;
    }

    haptics.triggerSelection();

    if (options?.navigateToReleaseNotesOnSingleTap && result.count === 1) {
      releaseNotesNavTimerRef.current = setTimeout(() => {
        releaseNotesNavTimerRef.current = null;
        safeNavigate(router, '/release-notes');
      }, 320);
    }

    devUnlockResetTimerRef.current = setTimeout(() => {
      devUnlockTapStateRef.current = { count: 0, lastTapAt: null };
      devUnlockResetTimerRef.current = null;
    }, DEVELOPER_MODE_TAP_WINDOW_MS);
  };

  const handleVersionRowPress = () => {
    processVersionUnlockTap({ navigateToReleaseNotesOnSingleTap: true });
  };

  const handleVersionUnlockTap = () => {
    processVersionUnlockTap({ navigateToReleaseNotesOnSingleTap: false });
  };

  const developerModeEnabled = isDeveloperModeEnabled(developerMode);
  const showAdvancedDeveloperCard =
    shouldShowAdvancedDeveloperSettings(developerModeEnabled);
  const showDeveloperHub =
    shouldShowDeveloperHubInSettings(developerModeEnabled);
  const isActiveDemoSession = canExposePairingSimulation({
    developerMode,
    isDemoMode,
    transportEnvironment,
  });

  const handleUnclaimDevice = async (deviceId: string) => {
    haptics.triggerSelection();
    setUnclaimingDeviceId(deviceId);
    try {
      const isCloudClaimed =
        Boolean(authUser?.id) &&
        claimedDevices.some((d) => d.deviceId === deviceId);
      if (isCloudClaimed) {
        const res = await unclaimDevice(deviceId);
        if (!res.ok) {
          haptics.triggerError();
          showNotice(
            'error',
            t('settings:pairing.errors.unclaimFailed'),
            res.errorMessage
          );
          return;
        }
      }
      haptics.triggerSuccess();
      if (pairedDeviceId === deviceId || !isCloudClaimed) {
        await clearPairedDevice();
      }
      await refreshClaimedDevices();
      showNotice(
        'info',
        t('settings:pairing.notices.unclaimedSuccessTitle'),
        t('settings:pairing.notices.unclaimedSuccessMsg', { deviceId })
      );
    } finally {
      setUnclaimingDeviceId(null);
    }
  };

  const handleConnectClaimedDevice = async (device: ClaimedDevice) => {
    haptics.triggerSelection();
    if (hwConfig.protocol === 'electronova_cloud') {
      await pairElectronovaCloudDevice({
        deviceId: device.deviceId,
        name: device.name,
        firmwareVersion: device.firmwareVersion,
      });
      return;
    }
    await pairSmartnestDevice({
      deviceId: device.deviceId,
      name: device.name,
      firmwareVersion: device.firmwareVersion,
    });
  };

  const handleSaveIdentity = () => {
    if (stripName.trim()) {
      updateDeviceIdentity({
        name: stripName.trim(),
        room: roomName.trim() || t('common:defaults.roomName'),
      });
    }
    updateProfile({
      displayName: displayName.trim() || t('common:defaults.displayName'),
      homeName: homeName.trim() || t('common:defaults.homeName'),
    });
    haptics.triggerSuccess();
    setShowIdentityForm(false);
    showNotice(
      'success',
      t('common:notices.identitySavedTitle'),
      t('common:notices.identitySavedMsg')
    );
  };

  const handleConnectHardware = async () => {
    setIsConnectingHw(true);
    try {
      const normalizedProtocol: HardwareProtocol =
        !developerMode && hwConfig.protocol === 'backend-bridge-wss'
          ? 'smartnest'
          : hwConfig.protocol;
      const normalizedSlots = normalizeSmartnestOutletMap(
        hwConfig.smartnestOutletDeviceIds
      );
      const derivedPrimary =
        normalizedProtocol === 'smartnest'
          ? getPrimarySmartnestDeviceId(normalizedSlots)
          : null;
      const nextConfig: HardwareConnectionConfig =
        normalizedProtocol === 'smartnest'
          ? {
              ...hwConfig,
              protocol: 'smartnest' as const,
              deviceId: derivedPrimary ?? '',
              topicPrefix: `smartpower/${derivedPrimary || 'sp-strip-s4-01'}`,
              smartnestOutletDeviceIds: normalizedSlots,
              endpointUrl: !developerMode
                ? SMARTNEST_DEFAULT_ENDPOINT
                : hwConfig.endpointUrl,
            }
          : {
              ...hwConfig,
              protocol: normalizedProtocol,
            };
      setHwConfig(nextConfig);
      if (normalizedProtocol === 'smartnest') {
        await updateSmartnestSlotIds(
          normalizedSlots,
          {
            username: username.trim() || undefined,
            passwordOrToken: passwordOrToken.trim() || undefined,
          },
          rememberCreds
        );
      } else {
        await connectHardware(
          nextConfig,
          {
            username: username.trim() || undefined,
            passwordOrToken: passwordOrToken.trim() || undefined,
          },
          rememberCreds
        );
      }
    } finally {
      setIsConnectingHw(false);
    }
  };

  const handleOpenSmartnestSlotsModal = () => {
    haptics.triggerSelection();
    setDraftSmartnestSlots(
      normalizeSmartnestOutletMap(hwConfig.smartnestOutletDeviceIds)
    );
    setSmartnestSlotsModalOpen(true);
  };

  const handleSaveSmartnestSlots = async () => {
    haptics.triggerSelection();
    const inspection = inspectSmartnestOutletMap(draftSmartnestSlots);
    const cleanedSlots = inspection.normalized;
    const derivedPrimary = getPrimarySmartnestDeviceId(cleanedSlots);
    if (!derivedPrimary) {
      haptics.triggerError();
      showNotice(
        'warning',
        t('settings:settings.smartnestWebView.slotsModalTitle'),
        t('common:errors.smartnestOutletRequired')
      );
      return;
    }
    if (inspection.hasIssues) {
      const flaggedSlots = Array.from(
        new Set([
          ...inspection.staleSlots,
          ...inspection.malformedSlots,
          ...inspection.duplicateSlots,
        ])
      ).join(', ');
      showNotice(
        'warning',
        t('settings:settings.smartnestWebView.slotsModalTitle'),
        t('common:errors.smartnestSlotsSanitizedWarning', {
          slots: flaggedSlots,
        })
      );
    }
    setHwConfig((prev) => ({
      ...prev,
      protocol: 'smartnest',
      deviceId: derivedPrimary,
      topicPrefix: `smartpower/${derivedPrimary}`,
      smartnestOutletDeviceIds: cleanedSlots,
    }));
    setSmartnestSlotsModalOpen(false);
    setIsConnectingHw(true);
    try {
      const res = await updateSmartnestSlotIds(
        cleanedSlots,
        {
          username: username.trim() || undefined,
          passwordOrToken: passwordOrToken.trim() || undefined,
        },
        rememberCreds
      );
      if (res.ok) {
        haptics.triggerSuccess();
        showNotice(
          'success',
          t('settings:settings.smartnestWebView.slotsSavedToastTitle'),
          t('settings:settings.smartnestWebView.slotsSavedToastMsg', {
            deviceId: derivedPrimary,
          })
        );
      }
    } finally {
      setIsConnectingHw(false);
    }
  };

  const handleClearCredentials = async () => {
    await credentialStorage.clearCredentials();
    setUsername('');
    setPasswordOrToken('');
    setRememberCreds(false);
    showNotice(
      'info',
      t('common:notices.credsClearedTitle'),
      t('common:notices.credsClearedMsg')
    );
  };

  const handleDisconnectSmartnestAccount = async () => {
    haptics.triggerSelection();
    await credentialStorage.clearCredentials();
    setUsername('');
    setPasswordOrToken('');
    setRememberCreds(false);
    if (
      connectionLifecycle === 'connected' &&
      hwConfig.protocol === 'smartnest'
    ) {
      disconnectHardware();
    }
    showNotice(
      'info',
      t('settings:settings.smartnestWebView.disconnectedToastTitle'),
      t('settings:settings.smartnestWebView.disconnectedToastMsg')
    );
  };

  const handleSmartnestAutoConnected = (
    result: SmartnestCapturePersistResult
  ) => {
    setHwConfig(result.config);
    setUsername(result.username);
    setPasswordOrToken(result.apiKey);
    setRememberCreds(true);
    setIsConnectingHw(true);
    void relinkSmartnestAccount(result).finally(() => {
      setIsConnectingHw(false);
    });
  };

  const smartnestOutletMap = normalizeSmartnestOutletMap(
    hwConfig.smartnestOutletDeviceIds
  );
  const activeSmartnestPrimaryId =
    getPrimarySmartnestDeviceId(smartnestOutletMap);
  const linkedSmartnestChannelsCount = Object.values(smartnestOutletMap).filter(
    (id) => id.trim().length > 0
  ).length;
  const hasSavedSmartnestAccount = Boolean(
    username.trim().length > 0 && passwordOrToken.trim().length > 0
  );
  const activeLocalPairedId =
    hwConfig.protocol === 'smartnest'
      ? (activeSmartnestPrimaryId ?? '')
      : (pairedDeviceId ?? '').trim();
  const pairedStrips: ClaimedDevice[] =
    claimedDevices.length > 0
      ? claimedDevices.map((dev) =>
          hwConfig.protocol === 'smartnest' && activeSmartnestPrimaryId
            ? {
                ...dev,
                deviceId: activeSmartnestPrimaryId,
                device_id: activeSmartnestPrimaryId,
              }
            : dev
        )
      : activeLocalPairedId
        ? [
            {
              id: `local_${activeLocalPairedId}`,
              deviceId: activeLocalPairedId,
              device_id: activeLocalPairedId,
              ownerUserId: authUser?.id ?? 'local',
              owner_user_id: authUser?.id ?? 'local',
              name: localizeDefaultLabel(deviceName, language),
              firmwareVersion: deviceFirmwareVersion || 'v2.4.0-esp32',
              firmware_version: deviceFirmwareVersion || 'v2.4.0-esp32',
              claimedAt: new Date().toISOString(),
              claimed_at: new Date().toISOString(),
            },
          ]
        : [];
  const hasPairedStrip = pairedStrips.length > 0 || hasSavedSmartnestAccount;

  const lifecycleBadgeTone =
    connectionLifecycle === 'connected'
      ? 'online'
      : connectionLifecycle === 'connecting' ||
          connectionLifecycle === 'reconnecting'
        ? 'warning'
        : connectionLifecycle === 'error'
          ? 'error'
          : 'neutral';

  const ChevronIcon = isRTL ? ChevronLeft : ChevronRight;
  const localizedHomeName = localizeDefaultLabel(profile.homeName, language);
  const localizedDisplayName = localizeDefaultLabel(
    profile.displayName,
    language
  );
  const stripWithRoom = formatStripWithRoom(deviceName, deviceRoom, language);
  const initials = formatInitials(localizedDisplayName);

  return (
    <ScreenContainer
      scrollViewRef={settingsScrollRef}
      onScrollOffsetChange={(y) => {
        settingsScrollOffsetRef.current = y;
      }}
    >
      <PageHeader
        kicker={t('settings:settings.kicker')}
        title={t('settings:settings.title')}
        subtitle={t('settings:settings.subtitle')}
      />

      {/* 0. Google Account & Cloud Synchronization */}
      <GoogleAccountSyncCard />

      {/* 1. Account & Home Profile Area (with Progressive Disclosure Edit Form) */}
      <SectionHeader title={t('settings:settings.accountSectionTitle')} />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <Pressable
          onPress={() => {
            haptics.triggerSelection();
            setShowIdentityForm((v) => !v);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: showIdentityForm }}
          style={[styles.disclosureHeader, { flexDirection: rowDirection }]}
        >
          <View
            style={[styles.iconRow, { flexDirection: rowDirection, flex: 1 }]}
          >
            <ProfileAvatar
              avatarId={profileAvatar}
              initials={initials}
              size={52}
            />
            <View style={[styles.flex1, { alignItems: alignStart }]}>
              <Typography variant="headline" style={styles.fullWidth}>
                {localizedHomeName}
              </Typography>
              <Typography variant="small" tone="secondary" style={styles.fullWidth}>
                {localizedDisplayName} ·{' '}
                {t('settings:settings.activeDevicesCount')}
              </Typography>
              <Typography variant="caption" tone="accent" style={styles.fullWidth}>
                {stripWithRoom}
              </Typography>
            </View>
          </View>
          <View
            style={[
              styles.disclosurePill,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.colors.surfaceRecessed,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <Edit3 size={13} color={theme.colors.accent} />
            <Typography variant="caption" tone="accent">
              {showIdentityForm
                ? t('settings:settings.hideSection')
                : t('common:actions.edit')}
            </Typography>
          </View>
        </Pressable>

        {showIdentityForm ? (
          <View style={styles.disclosedBody}>
            <View style={styles.field}>
              <Typography variant="overline" tone="secondary">
                {t('settings:settings.avatarLabel')}
              </Typography>
              <View style={[styles.avatarGrid, { flexDirection: rowDirection }]}>
                {PROFILE_AVATAR_IDS.map((id) => {
                  const isSelected = profileAvatar === id;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => {
                        haptics.triggerSelection();
                        setProfileAvatar(id);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={t(`settings:settings.avatars.${id}`)}
                      style={[
                        styles.avatarTile,
                        {
                          backgroundColor: isSelected
                            ? theme.colors.accentMuted
                            : theme.colors.surfaceRecessed,
                          borderColor: isSelected
                            ? theme.colors.accent
                            : theme.colors.borderSubtle,
                          borderRadius: theme.radii.md,
                        },
                      ]}
                    >
                      <ProfileAvatar
                        avatarId={id}
                        initials={initials}
                        size={38}
                        selected={isSelected}
                      />
                      <Typography
                        variant="caption"
                        color={
                          isSelected
                            ? theme.colors.accent
                            : theme.colors.textSecondary
                        }
                        align="center"
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                        style={styles.avatarTileLabel}
                      >
                        {t(`settings:settings.avatars.${id}`)}
                      </Typography>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.twoCol, { flexDirection: rowDirection }]}>
              <View style={[styles.field, styles.flex1]}>
                <Typography variant="overline" tone="secondary">
                  {t('settings:settings.operatorNameLabel')}
                </Typography>
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  style={[
                    styles.input,
                    {
                      textAlign,
                      backgroundColor: theme.colors.surfaceRecessed,
                      borderColor: theme.colors.borderDefault,
                      color: theme.colors.textPrimary,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                />
              </View>

              <View style={[styles.field, styles.flex1]}>
                <Typography variant="overline" tone="secondary">
                  {t('settings:settings.homeStudioLabel')}
                </Typography>
                <TextInput
                  value={homeName}
                  onChangeText={setHomeName}
                  style={[
                    styles.input,
                    {
                      textAlign,
                      backgroundColor: theme.colors.surfaceRecessed,
                      borderColor: theme.colors.borderDefault,
                      color: theme.colors.textPrimary,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                />
              </View>
            </View>

            <View style={[styles.twoCol, { flexDirection: rowDirection }]}>
              <View style={[styles.field, styles.flex1]}>
                <Typography variant="overline" tone="secondary">
                  {t('settings:settings.stripNameLabel')}
                </Typography>
                <TextInput
                  value={stripName}
                  onChangeText={setStripName}
                  style={[
                    styles.input,
                    {
                      textAlign,
                      backgroundColor: theme.colors.surfaceRecessed,
                      borderColor: theme.colors.borderDefault,
                      color: theme.colors.textPrimary,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                />
              </View>

              <View style={[styles.field, styles.flex1]}>
                <Typography variant="overline" tone="secondary">
                  {t('settings:settings.roomZoneLabel')}
                </Typography>
                <TextInput
                  value={roomName}
                  onChangeText={setRoomName}
                  style={[
                    styles.input,
                    {
                      textAlign,
                      backgroundColor: theme.colors.surfaceRecessed,
                      borderColor: theme.colors.borderDefault,
                      color: theme.colors.textPrimary,
                      borderRadius: theme.radii.sm,
                    },
                  ]}
                />
              </View>
            </View>

            <Button
              label={t('settings:settings.saveIdentityBtn')}
              variant="primary"
              size="sm"
              icon={<User size={14} color={theme.colors.onAccent} />}
              onPress={handleSaveIdentity}
            />
          </View>
        ) : null}
      </Surface>

      {/* 2. Language & Interface Direction */}
      <SectionHeader
        title={t('settings:settings.languageSectionTitle')}
        subtitle={t('settings:settings.languageSectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
          <View
            style={[
              styles.iconRow,
              { flexDirection: rowDirection, flex: 1, flexShrink: 1 },
            ]}
          >
            <Globe size={18} color={theme.colors.accent} />
            <Typography
              variant="headline"
              style={styles.flex1}
            >
              {t('settings:settings.activeLanguageTitle')}
            </Typography>
          </View>
          <Badge
            label={
              isRTL
                ? t('settings:settings.directionBadgeRtl')
                : t('settings:settings.directionBadgeLtr')
            }
            tone="accent"
            showDot
            style={styles.directionBadge}
          />
        </View>

        <SegmentedControl<AppLanguage>
          options={[
            { value: 'ar', label: t('settings:settings.arabicOption') },
            { value: 'en', label: t('settings:settings.englishOption') },
          ]}
          value={language}
          onChange={handleLanguageChange}
        />

        <Typography variant="small" tone="secondary">
          {t('settings:settings.languagePersistNote')}
        </Typography>

        {nativeRtlReloadSuggested ? (
          <StatusBanner
            tone="info"
            title={
              isRTL
                ? t('settings:settings.directionBadgeRtl')
                : t('settings:settings.directionBadgeLtr')
            }
            message={t('settings:settings.rtlNativeSyncNote')}
            actionLabel={t('common:actions.ok')}
            onAction={dismissRtlReloadNotice}
          />
        ) : null}
      </Surface>

      {/* 3. Connection Mode & Progressive IoT Pairing */}
      <SectionHeader
        title={t('settings:settings.transportSectionTitle')}
        subtitle={t(
          isActiveDemoSession
            ? 'settings:settings.transportSectionSub'
            : 'settings:settings.transportSectionSubLive'
        )}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={styles.operatingModeHeaderStack}>
          <View
            style={[
              styles.operatingModeTitleRow,
              { flexDirection: isRTL ? 'row-reverse' : 'row' },
            ]}
          >
            <Cpu size={18} color={theme.colors.accent} />
            <Typography
              variant="headline"
              numberOfLines={1}
              align={isRTL ? 'right' : 'left'}
              android_hyphenationFrequency="none"
              style={styles.operatingModeTitleText}
            >
              {t('settings:settings.activeDataLayer')}
            </Typography>
          </View>
          <View style={[styles.operatingModePillRow, { alignSelf: alignStart }]}>
            <Badge
              label={
                isActiveDemoSession
                  ? t('settings:settings.demoModeBadge')
                  : t('settings:settings.hardwareBadge', {
                      state: t(`common:status.${connectionLifecycle}`),
                    })
              }
              tone={isActiveDemoSession ? 'accent' : lifecycleBadgeTone}
              showDot
            />
          </View>
        </View>

        <ConnectionStateIllustration
          transportEnvironment={isActiveDemoSession ? 'mock' : 'hardware'}
          lifecycle={connectionLifecycle}
        />

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        {/* Primary First-Time ESP32 SoftAP Pairing Wizard CTA (Only shown when no strip is linked yet) */}
        {!hasPairedStrip ? (
          <Surface
            variant="recessed"
            padding="md"
            radius="lg"
            style={[
              styles.primaryPairingBox,
              { borderColor: theme.colors.accent },
            ]}
          >
            <View style={[styles.iconRow, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.navIconBox,
                  { backgroundColor: theme.colors.accentMuted },
                ]}
              >
                <Wifi size={18} color={theme.colors.accent} />
              </View>
              <View style={[styles.flex1, { alignItems: alignStart }]}>
                <Typography variant="subheadline" style={styles.fullWidth}>
                  {t('settings:settings.pairFirstTimeBtn')}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.pairFirstTimeSub')}
                </Typography>
              </View>
            </View>
            <Button
              label={t('settings:settings.pairFirstTimeBtn')}
              variant="primary"
              fullWidth
              icon={<Sparkles size={15} color={theme.colors.onAccent} />}
              onPress={() => {
                haptics.triggerSelection();
                setPairingModalOpen(true);
              }}
            />
          </Surface>
        ) : null}

        {/* Direct Smartnest Account Link (Bridge-Free TCP 1883 on Android) */}
        {hasSavedSmartnestAccount ? (
          <Surface
            variant="recessed"
            padding="md"
            radius="lg"
            style={[
              styles.smartnestSummaryCard,
              { borderColor: theme.colors.statusOnline },
            ]}
          >
            <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.compactHeaderTitleRow,
                  {
                    flexDirection: rowDirection,
                    flex: 1,
                    minWidth: 0,
                  },
                ]}
              >
                <View
                  style={[
                    styles.navIconBox,
                    {
                      backgroundColor: theme.colors.statusOnlineMuted,
                    },
                  ]}
                >
                  <ShieldCheck size={18} color={theme.colors.statusOnline} />
                </View>
                <Typography
                  variant="subheadline"
                  numberOfLines={1}
                  align={isRTL ? 'right' : 'left'}
                  android_hyphenationFrequency="none"
                  style={styles.operatingModeTitleText}
                >
                  {t('settings:settings.smartnestWebView.connectedCardTitle')}
                </Typography>
              </View>
              <Badge
                label={t('settings:settings.smartnestWebView.connectedBadge')}
                tone="online"
                showDot
              />
            </View>

            <View style={styles.smartnestMetaGrid}>
              <View
                style={[
                  styles.smartnestMetaRow,
                  { flexDirection: rowDirection },
                ]}
              >
                <Typography
                  variant="caption"
                  tone="secondary"
                  style={styles.flex1}
                >
                  {t('settings:settings.smartnestWebView.usernameSummaryLabel')}
                </Typography>
                <Typography variant="mono" tone="primary">
                  {username.trim()}
                </Typography>
              </View>

              <View
                style={[
                  styles.smartnestMetaRow,
                  { flexDirection: rowDirection },
                ]}
              >
                <Typography
                  variant="caption"
                  tone="secondary"
                  style={styles.flex1}
                >
                  {t('settings:settings.smartnestWebView.apiKeySummaryLabel')}
                </Typography>
                <Typography variant="mono" tone="accent">
                  {maskSmartnestSecret(passwordOrToken)}
                </Typography>
              </View>

              <View
                style={[
                  styles.smartnestMetaRow,
                  { flexDirection: rowDirection },
                ]}
              >
                <Typography
                  variant="caption"
                  tone="secondary"
                  style={styles.flex1}
                >
                  {t(
                    'settings:settings.smartnestWebView.linkedChannelsSummaryLabel'
                  )}
                </Typography>
                <Typography variant="small" tone="primary">
                  {t(
                    'settings:settings.smartnestWebView.linkedChannelsSummaryVal',
                    { count: linkedSmartnestChannelsCount }
                  )}
                </Typography>
              </View>
            </View>

            <View style={[styles.btnRow, { flexDirection: rowDirection }]}>
              <Button
                label={t(
                  'settings:settings.smartnestWebView.reconnectAccountBtn'
                )}
                variant="secondary"
                size="sm"
                icon={<Globe size={14} color={theme.colors.accent} />}
                onPress={() => {
                  haptics.triggerSelection();
                  setSmartnestModalOpen(true);
                }}
                style={styles.flex1}
              />
              <Button
                label={t(
                  'settings:settings.smartnestWebView.disconnectAccountBtn'
                )}
                variant="ghost"
                size="sm"
                icon={<Trash2 size={14} color={theme.colors.statusError} />}
                onPress={() => {
                  void handleDisconnectSmartnestAccount();
                }}
                style={styles.flex1}
              />
            </View>
          </Surface>
        ) : (
          <Surface
            variant="recessed"
            padding="md"
            radius="lg"
            style={[
              styles.primaryPairingBox,
              { borderColor: theme.colors.borderDefault },
            ]}
          >
            <View style={[styles.iconRow, { flexDirection: rowDirection }]}>
              <View
                style={[
                  styles.navIconBox,
                  { backgroundColor: theme.colors.accentMuted },
                ]}
              >
                <Globe size={18} color={theme.colors.accent} />
              </View>
              <View style={[styles.flex1, { alignItems: alignStart }]}>
                <Typography variant="subheadline" style={styles.fullWidth}>
                  {t('settings:settings.smartnestWebView.connectCardTitle')}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.smartnestWebView.connectCardSub')}
                </Typography>
              </View>
            </View>
            <Button
              label={t('settings:settings.smartnestWebView.connectBtn')}
              variant="secondary"
              fullWidth
              icon={<Globe size={15} color={theme.colors.accent} />}
              onPress={() => {
                haptics.triggerSelection();
                setSmartnestModalOpen(true);
              }}
            />
          </Surface>
        )}

        {/* Claimed Devices Registry List (Multi-Phone Access & Unclaim) */}
        <View style={styles.claimedSection}>
          <View
            style={[
              styles.claimedHeaderRow,
              { flexDirection: rowDirection },
            ]}
          >
            <Typography
              variant="subheadline"
              numberOfLines={1}
              align={isRTL ? 'right' : 'left'}
              android_hyphenationFrequency="none"
              style={styles.operatingModeTitleText}
            >
              {t('settings:settings.claimedDevicesTitle')}
            </Typography>
            {hasPairedStrip ? (
              <Pressable
                onPress={() => {
                  haptics.triggerSelection();
                  setPairingModalOpen(true);
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={t('settings:settings.addStripCompactBtn')}
                style={[
                  styles.addStripCompactBtn,
                  {
                    flexDirection: rowDirection,
                    backgroundColor: theme.colors.surfaceRecessed,
                    borderColor: theme.colors.borderStrong,
                  },
                ]}
              >
                <Plus size={14} color={theme.colors.accent} />
                <Typography
                  variant="caption"
                  tone="accent"
                  allowFontScaling={false}
                  style={styles.addStripCompactText}
                >
                  {t('settings:settings.addStripCompactBtn')}
                </Typography>
              </Pressable>
            ) : null}
          </View>

          {!authUser && pairedStrips.length === 0 ? (
            <Typography
              variant="small"
              tone="secondary"
              style={styles.fullWidth}
            >
              {t('settings:settings.claimedDevicesSignInHint')}
            </Typography>
          ) : pairedStrips.length === 0 ? (
            <Typography
              variant="small"
              tone="secondary"
              style={styles.fullWidth}
            >
              {t('settings:settings.claimedDevicesEmpty')}
            </Typography>
          ) : (
            <View style={styles.claimedList}>
              {pairedStrips.map((dev) => {
                const isSelectedStrip =
                  !isDemoMode &&
                  (pairedDeviceId === dev.deviceId ||
                    pairedStrips.length === 1);
                const isLiveOnline =
                  isSelectedStrip &&
                  connectionLifecycle === 'connected' &&
                  connectivity === 'online';
                const isUnclaiming = unclaimingDeviceId === dev.deviceId;
                const displayStripTitle = localizeDefaultLabel(
                  dev.name || deviceName,
                  language
                );

                return (
                  <Surface
                    key={dev.deviceId}
                    variant="recessed"
                    padding="md"
                    radius="lg"
                    style={[
                      styles.claimedCard,
                      {
                        borderColor: isLiveOnline
                          ? theme.colors.statusOnline
                          : isSelectedStrip
                            ? theme.colors.borderStrong
                            : theme.colors.borderDefault,
                      },
                    ]}
                  >
                    {/* 1. Header Row: Device Icon Badge + Strip Title + Live Connection Status Pill */}
                    <View
                      style={[
                        styles.claimedCardHeader,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <View
                        style={[
                          styles.compactHeaderTitleRow,
                          {
                            flexDirection: rowDirection,
                            flex: 1,
                            minWidth: 0,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.claimedIconBadge,
                            {
                              backgroundColor: isLiveOnline
                                ? theme.colors.statusOnlineMuted
                                : theme.colors.accentMuted,
                              borderColor: isLiveOnline
                                ? theme.colors.statusOnline
                                : theme.colors.borderDefault,
                            },
                          ]}
                        >
                          <Cpu
                            size={18}
                            color={
                              isLiveOnline
                                ? theme.colors.statusOnline
                                : theme.colors.accent
                            }
                          />
                        </View>
                        <Typography
                          variant="subheadline"
                          numberOfLines={2}
                          android_hyphenationFrequency="none"
                          style={styles.flex1}
                        >
                          {displayStripTitle}
                        </Typography>
                      </View>

                      <Badge
                        label={
                          isLiveOnline
                            ? t('settings:settings.stripOnlineNowBadge')
                            : t('settings:settings.stripOfflineBadge')
                        }
                        tone={isLiveOnline ? 'online' : 'offline'}
                        showDot
                      />
                    </View>

                    {/* 2. Hardware Metadata Row: Surface Badge with LTR Isolation */}
                    <View
                      style={[
                        styles.hwMetaRow,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <View
                        style={[
                          styles.hwMetaSurfaceBadge,
                          {
                            backgroundColor: theme.colors.surface,
                            borderColor: theme.colors.borderSubtle,
                          },
                        ]}
                      >
                        <Typography
                          variant="mono"
                          tone="accent"
                          align="left"
                          style={styles.hwMetaLtrText}
                        >
                          {`${dev.deviceId} · ${dev.firmwareVersion}`}
                        </Typography>
                      </View>
                    </View>

                    {/* 3. Action Footer Row: Two-Button Row with >= 48px Touch Targets */}
                    <View
                      style={[
                        styles.claimedFooterActions,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <Button
                        label={
                          isLiveOnline
                            ? t('settings:settings.currentlyConnectedBtn')
                            : t('settings:settings.connectClaimedBtn')
                        }
                        variant={isLiveOnline ? 'secondary' : 'primary'}
                        size="md"
                        disabled={isLiveOnline}
                        onPress={() => {
                          void handleConnectClaimedDevice(dev);
                        }}
                        style={styles.claimedFooterBtn}
                      />

                      <Button
                        label={t('settings:settings.unclaimBtn')}
                        variant="ghost"
                        size="md"
                        loading={isUnclaiming}
                        icon={
                          <Trash2 size={15} color={theme.colors.statusError} />
                        }
                        onPress={() => {
                          haptics.triggerSelection();
                          setPendingUnclaimDeviceId(dev.deviceId);
                        }}
                        style={{
                          ...styles.claimedFooterBtn,
                          ...styles.unclaimDangerOutlineBtn,
                          borderColor: theme.colors.statusError,
                          backgroundColor: theme.colors.statusErrorMuted,
                        }}
                      />
                    </View>
                  </Surface>
                );
              })}
            </View>
          )}
        </View>

        {showAdvancedDeveloperCard ? (
          <>
            <View
              style={[
                styles.divider,
                { backgroundColor: theme.colors.borderSubtle },
              ]}
            />

            {/* Secondary / Collapsed Header for Advanced Manual IoT Options (Developer Mode Only) */}
            <Pressable
              onPress={() => {
                haptics.triggerSelection();
                setShowAdvancedIot((v) => !v);
              }}
              accessibilityRole="button"
              accessibilityState={{ expanded: showAdvancedIot }}
              style={[styles.disclosureHeader, { flexDirection: rowDirection }]}
            >
          <View
            style={[styles.iconRow, { flexDirection: rowDirection, flex: 1 }]}
          >
            <Server size={18} color={theme.colors.accent} />
            <View style={[styles.flex1, { alignItems: alignStart }]}>
              <Typography variant="subheadline" style={styles.fullWidth}>
                {t('settings:settings.advancedOptionsTitle')}
              </Typography>
              <Typography variant="small" tone="secondary" style={styles.fullWidth}>
                {t('settings:settings.advancedOptionsSub')}
              </Typography>
            </View>
          </View>
          <View
            style={[
              styles.disclosurePill,
              {
                flexDirection: rowDirection,
                backgroundColor: theme.colors.surfaceRecessed,
                borderColor: theme.colors.borderDefault,
              },
            ]}
          >
            <Typography variant="caption" tone="accent">
              {showAdvancedIot
                ? t('settings:settings.hideSection')
                : t('settings:settings.expandSection')}
            </Typography>
            {showAdvancedIot ? (
              <ChevronUp size={15} color={theme.colors.accent} />
            ) : (
              <ChevronDown size={15} color={theme.colors.accent} />
            )}
          </View>
        </Pressable>

        {showAdvancedIot ? (
          <View style={styles.disclosedBody}>
            <SegmentedControl<HardwareProtocol>
              options={[
                {
                  value: 'smartnest',
                  label: t('settings:settings.smartnestOption'),
                },
                {
                  value: 'electronova_cloud',
                  label: t('settings:settings.emqxCloudOption'),
                },
                {
                  value: 'mqtt-wss',
                  label: t('settings:settings.mqttWssOption'),
                },
                ...(developerMode
                  ? [
                      {
                        value: 'backend-bridge-wss' as const,
                        label: t('settings:settings.bridgeWssOption'),
                      },
                    ]
                  : []),
              ]}
              value={
                !developerMode &&
                hwConfig.protocol === 'backend-bridge-wss'
                  ? 'smartnest'
                  : hwConfig.protocol
              }
              onChange={(protocol) =>
                setHwConfig((prev) => ({
                  ...prev,
                  protocol,
                  endpointUrl:
                    protocol === 'smartnest' && !prev.endpointUrl.trim()
                      ? SMARTNEST_DEFAULT_ENDPOINT
                      : prev.endpointUrl,
                }))
              }
            />

            {hwConfig.protocol === 'smartnest' ? (
              <View style={styles.smartnestSectionGroup}>
                <Surface
                  variant="recessed"
                  padding="sm"
                  radius="md"
                  style={{
                    borderColor: theme.colors.borderDefault,
                    borderWidth: 1,
                    gap: 4,
                  }}
                >
                  <Typography variant="small" color={theme.colors.accent}>
                    {t('settings:settings.smartnestBannerTitle')}
                  </Typography>
                  <Typography variant="caption" tone="secondary">
                    {t('settings:settings.smartnestBannerDesc')}
                  </Typography>
                </Surface>

                {/* Primary Smartnest WebView Auto-Connect or Connected Summary Card */}
                {hasSavedSmartnestAccount ? (
                  <Surface
                    variant="recessed"
                    padding="md"
                    radius="lg"
                    style={[
                      styles.smartnestSummaryCard,
                      { borderColor: theme.colors.statusOnline },
                    ]}
                  >
                    <View
                      style={[
                        styles.rowBetween,
                        { flexDirection: rowDirection },
                      ]}
                    >
                      <View
                        style={[
                          styles.iconRow,
                          {
                            flexDirection: rowDirection,
                            flex: 1,
                            minWidth: 0,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.navIconBox,
                            {
                              backgroundColor: theme.colors.statusOnlineMuted,
                            },
                          ]}
                        >
                          <ShieldCheck
                            size={18}
                            color={theme.colors.statusOnline}
                          />
                        </View>
                        <Typography variant="subheadline" style={styles.flex1}>
                          {t(
                            'settings:settings.smartnestWebView.connectedCardTitle'
                          )}
                        </Typography>
                      </View>
                      <Badge
                        label={t(
                          'settings:settings.smartnestWebView.connectedBadge'
                        )}
                        tone="online"
                        showDot
                      />
                    </View>

                    <View style={styles.smartnestMetaGrid}>
                      <View
                        style={[
                          styles.smartnestMetaRow,
                          { flexDirection: rowDirection },
                        ]}
                      >
                        <Typography
                          variant="caption"
                          tone="secondary"
                          style={styles.flex1}
                        >
                          {t(
                            'settings:settings.smartnestWebView.usernameSummaryLabel'
                          )}
                        </Typography>
                        <Typography variant="mono" tone="primary">
                          {username.trim()}
                        </Typography>
                      </View>

                      <View
                        style={[
                          styles.smartnestMetaRow,
                          { flexDirection: rowDirection },
                        ]}
                      >
                        <Typography
                          variant="caption"
                          tone="secondary"
                          style={styles.flex1}
                        >
                          {t(
                            'settings:settings.smartnestWebView.apiKeySummaryLabel'
                          )}
                        </Typography>
                        <Typography variant="mono" tone="accent">
                          {maskSmartnestSecret(passwordOrToken)}
                        </Typography>
                      </View>

                      <View
                        style={[
                          styles.smartnestMetaRow,
                          { flexDirection: rowDirection },
                        ]}
                      >
                        <Typography
                          variant="caption"
                          tone="secondary"
                          style={styles.flex1}
                        >
                          {t(
                            'settings:settings.smartnestWebView.linkedChannelsSummaryLabel'
                          )}
                        </Typography>
                        <Typography variant="small" tone="primary">
                          {t(
                            'settings:settings.smartnestWebView.linkedChannelsSummaryVal',
                            { count: linkedSmartnestChannelsCount }
                          )}
                        </Typography>
                      </View>
                    </View>

                    <Button
                      label={t(
                        'settings:settings.smartnestWebView.editSlotsBtn'
                      )}
                      variant="secondary"
                      size="sm"
                      fullWidth
                      icon={
                        <SlidersHorizontal
                          size={14}
                          color={theme.colors.accent}
                        />
                      }
                      onPress={handleOpenSmartnestSlotsModal}
                    />

                    <View
                      style={[styles.btnRow, { flexDirection: rowDirection }]}
                    >
                      <Button
                        label={t(
                          'settings:settings.smartnestWebView.reconnectAccountBtn'
                        )}
                        variant="secondary"
                        size="sm"
                        icon={<Globe size={14} color={theme.colors.accent} />}
                        onPress={() => {
                          haptics.triggerSelection();
                          setSmartnestModalOpen(true);
                        }}
                        style={styles.flex1}
                      />
                      <Button
                        label={t(
                          'settings:settings.smartnestWebView.disconnectAccountBtn'
                        )}
                        variant="ghost"
                        size="sm"
                        icon={
                          <Trash2 size={14} color={theme.colors.statusError} />
                        }
                        onPress={() => {
                          void handleDisconnectSmartnestAccount();
                        }}
                        style={styles.flex1}
                      />
                    </View>
                  </Surface>
                ) : (
                  <Surface
                    variant="recessed"
                    padding="md"
                    radius="lg"
                    style={[
                      styles.primaryPairingBox,
                      { borderColor: theme.colors.accent },
                    ]}
                  >
                    <View
                      style={[styles.iconRow, { flexDirection: rowDirection }]}
                    >
                      <View
                        style={[
                          styles.navIconBox,
                          { backgroundColor: theme.colors.accentMuted },
                        ]}
                      >
                        <Globe size={18} color={theme.colors.accent} />
                      </View>
                      <View
                        style={[styles.flex1, { alignItems: alignStart }]}
                      >
                        <Typography
                          variant="subheadline"
                          style={styles.fullWidth}
                        >
                          {t(
                            'settings:settings.smartnestWebView.connectCardTitle'
                          )}
                        </Typography>
                        <Typography
                          variant="small"
                          tone="secondary"
                          style={styles.fullWidth}
                        >
                          {t(
                            'settings:settings.smartnestWebView.connectCardSub'
                          )}
                        </Typography>
                      </View>
                    </View>
                    <Button
                      label={t('settings:settings.smartnestWebView.connectBtn')}
                      variant="primary"
                      fullWidth
                      icon={
                        <Globe size={15} color={theme.colors.onAccent} />
                      }
                      onPress={() => {
                        haptics.triggerSelection();
                        setSmartnestModalOpen(true);
                      }}
                    />
                  </Surface>
                )}

                {/* Collapsed-by-Default Manual Smartnest Fallback Toggle */}
                <Pressable
                  onPress={() => {
                    haptics.triggerSelection();
                    setShowSmartnestManual((v) => !v);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showSmartnestManual }}
                  style={[
                    styles.disclosureHeader,
                    { flexDirection: rowDirection },
                  ]}
                >
                  <View
                    style={[
                      styles.iconRow,
                      { flexDirection: rowDirection, flex: 1 },
                    ]}
                  >
                    <KeyRound size={16} color={theme.colors.accent} />
                    <View style={[styles.flex1, { alignItems: alignStart }]}>
                      <Typography
                        variant="subheadline"
                        style={styles.fullWidth}
                      >
                        {t(
                          'settings:settings.smartnestWebView.manualEntryToggleTitle'
                        )}
                      </Typography>
                      <Typography
                        variant="caption"
                        tone="secondary"
                        style={styles.fullWidth}
                      >
                        {t(
                          'settings:settings.smartnestWebView.manualEntryToggleSub'
                        )}
                      </Typography>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.disclosurePill,
                      {
                        flexDirection: rowDirection,
                        backgroundColor: theme.colors.surfaceRecessed,
                        borderColor: theme.colors.borderDefault,
                      },
                    ]}
                  >
                    <Typography variant="caption" tone="accent">
                      {showSmartnestManual
                        ? t('settings:settings.hideSection')
                        : t('settings:settings.expandSection')}
                    </Typography>
                    {showSmartnestManual ? (
                      <ChevronUp size={15} color={theme.colors.accent} />
                    ) : (
                      <ChevronDown size={15} color={theme.colors.accent} />
                    )}
                  </View>
                </Pressable>
              </View>
            ) : null}

            {hwConfig.protocol !== 'smartnest' || showSmartnestManual ? (
              <>
                {hwConfig.protocol !== 'smartnest' || developerMode ? (
                  <View style={styles.field}>
                    <Typography variant="overline" tone="secondary">
                      {hwConfig.protocol === 'smartnest'
                        ? t('settings:settings.smartnestEndpointLabel')
                        : t('settings:settings.endpointLabel')}
                    </Typography>
                    <TextInput
                      value={hwConfig.endpointUrl}
                      onChangeText={(endpointUrl) =>
                        setHwConfig((prev) => ({ ...prev, endpointUrl }))
                      }
                      placeholder={
                        hwConfig.protocol === 'smartnest'
                          ? SMARTNEST_DEFAULT_ENDPOINT
                          : t('settings:settings.endpointPlaceholder')
                      }
                      placeholderTextColor={theme.colors.textTertiary}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[
                        styles.input,
                        {
                          textAlign: 'left',
                          backgroundColor: theme.colors.surfaceRecessed,
                          borderColor: theme.colors.borderDefault,
                          color: theme.colors.textPrimary,
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    />
                  </View>
                ) : null}

                {hwConfig.protocol === 'smartnest' ? (
                  <View style={{ gap: 12 }}>
                    <Typography variant="subheadline" tone="primary">
                      {t('settings:settings.smartnestOutletsSectionTitle')}
                    </Typography>
                    {(['1', '2', '3', '4'] as const).map((chKey) => {
                      const chNum = Number(chKey) as 1 | 2 | 3 | 4;
                      const matchingMeta = outletMetaByChannel.get(chNum);
                      const outletLabel = matchingMeta
                        ? matchingMeta.configured &&
                          matchingMeta.name.trim().length > 0
                          ? localizeDefaultLabel(matchingMeta.name)
                          : t('common:defaults.addDeviceHint')
                        : `0${chNum}`;
                      const currentMap = normalizeSmartnestOutletMap(
                        hwConfig.smartnestOutletDeviceIds
                      );
                      const isPrimarySlot =
                        Boolean(currentMap[chKey]) &&
                        currentMap[chKey] === activeSmartnestPrimaryId;

                      return (
                        <View key={chKey} style={styles.field}>
                          <View
                            style={[
                              styles.rowBetween,
                              { flexDirection: rowDirection },
                            ]}
                          >
                            <Typography variant="overline" tone="secondary">
                              {t('settings:settings.smartnestOutletLabel', {
                                number: chKey,
                                name: outletLabel,
                              })}
                            </Typography>
                            {isPrimarySlot ? (
                              <Badge
                                label={t(
                                  'settings:settings.smartnestWebView.primaryAnchorBadge'
                                )}
                                tone="online"
                                showDot
                              />
                            ) : null}
                          </View>
                          <View style={{ position: 'relative', justifyContent: 'center' }}>
                            <TextInput
                              value={currentMap[chKey]}
                              onChangeText={(val) =>
                                setHwConfig((prev) => {
                                  const nextSlots = {
                                    ...normalizeSmartnestOutletMap(
                                      prev.smartnestOutletDeviceIds
                                    ),
                                    [chKey]: val,
                                  };
                                  const nextPrimary =
                                    getPrimarySmartnestDeviceId(nextSlots);
                                  return {
                                    ...prev,
                                    deviceId: nextPrimary ?? '',
                                    topicPrefix: `smartpower/${nextPrimary || 'sp-strip-s4-01'}`,
                                    smartnestOutletDeviceIds: nextSlots,
                                  };
                                })
                              }
                              placeholder={t(
                                'settings:settings.smartnestOutletPlaceholder',
                                { number: chKey }
                              )}
                              placeholderTextColor={theme.colors.textTertiary}
                              autoCapitalize="none"
                              autoCorrect={false}
                              style={[
                                styles.input,
                                {
                                  textAlign: 'left',
                                  paddingRight: currentMap[chKey] ? 40 : 14,
                                  backgroundColor: theme.colors.surfaceRecessed,
                                  borderColor: isPrimarySlot
                                    ? theme.colors.accent
                                    : theme.colors.borderDefault,
                                  color: theme.colors.textPrimary,
                                  borderRadius: theme.radii.sm,
                                },
                              ]}
                            />
                            {currentMap[chKey] ? (
                              <Pressable
                                onPress={() => {
                                  haptics.triggerSelection();
                                  setHwConfig((prev) => {
                                    const nextSlots = {
                                      ...normalizeSmartnestOutletMap(
                                        prev.smartnestOutletDeviceIds
                                      ),
                                      [chKey]: '',
                                    };
                                    const nextPrimary =
                                      getPrimarySmartnestDeviceId(nextSlots);
                                    return {
                                      ...prev,
                                      deviceId: nextPrimary ?? '',
                                      topicPrefix: `smartpower/${nextPrimary || 'sp-strip-s4-01'}`,
                                      smartnestOutletDeviceIds: nextSlots,
                                    };
                                  });
                                }}
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel={t(
                                  'settings:settings.smartnestWebView.clearSlotA11y',
                                  { number: chKey }
                                )}
                                style={{
                                  position: 'absolute',
                                  right: 10,
                                  padding: 4,
                                }}
                              >
                                <X size={16} color={theme.colors.textSecondary} />
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <View style={[styles.twoCol, { flexDirection: rowDirection }]}>
                    <View style={[styles.field, styles.flex1]}>
                      <Typography variant="overline" tone="secondary">
                        {t('settings:settings.deviceIdLabel')}
                      </Typography>
                      <TextInput
                        value={hwConfig.deviceId}
                        onChangeText={(deviceId) =>
                          setHwConfig((prev) => ({ ...prev, deviceId }))
                        }
                        placeholder="sp-strip-s4-01"
                        placeholderTextColor={theme.colors.textTertiary}
                        autoCapitalize="none"
                        style={[
                          styles.input,
                          {
                            textAlign: 'left',
                            backgroundColor: theme.colors.surfaceRecessed,
                            borderColor: theme.colors.borderDefault,
                            color: theme.colors.textPrimary,
                            borderRadius: theme.radii.sm,
                          },
                        ]}
                      />
                    </View>

                    <View style={[styles.field, styles.flex1]}>
                      <Typography variant="overline" tone="secondary">
                        {t('settings:settings.topicPrefixLabel')}
                      </Typography>
                      <TextInput
                        value={hwConfig.topicPrefix}
                        onChangeText={(topicPrefix) =>
                          setHwConfig((prev) => ({ ...prev, topicPrefix }))
                        }
                        placeholder="smartpower/sp-strip-s4-01"
                        placeholderTextColor={theme.colors.textTertiary}
                        autoCapitalize="none"
                        style={[
                          styles.input,
                          {
                            textAlign: 'left',
                            backgroundColor: theme.colors.surfaceRecessed,
                            borderColor: theme.colors.borderDefault,
                            color: theme.colors.textPrimary,
                            borderRadius: theme.radii.sm,
                          },
                        ]}
                      />
                    </View>
                  </View>
                )}

                <View
                  style={[
                    styles.rowBetween,
                    { flexDirection: rowDirection, gap: 10 },
                  ]}
                >
                  <View
                    style={[
                      styles.iconRow,
                      { flexDirection: rowDirection, flex: 1, flexShrink: 1 },
                    ]}
                  >
                    <KeyRound size={15} color={theme.colors.accent} />
                    <View style={{ flex: 1, flexShrink: 1 }}>
                      <Typography variant="subheadline" numberOfLines={2}>
                        {t('settings:settings.credentialsTitle')}
                      </Typography>
                    </View>
                  </View>
                  <ElectronovaLogo variant="emblem" size="sm" />
                </View>

                <View
                  ref={credentialsRowWrapRef}
                  collapsable={false}
                  style={[styles.twoCol, { flexDirection: rowDirection }]}
                >
                  <View style={[styles.field, styles.flex1]}>
                    <Typography variant="overline" tone="secondary">
                      {hwConfig.protocol === 'smartnest'
                        ? t('settings:settings.smartnestUsernameLabel')
                        : t('settings:settings.usernameLabel')}
                    </Typography>
                    <TextInput
                      value={username}
                      onFocus={() =>
                        handleSettingsCredentialsFocus(credentialsRowWrapRef)
                      }
                      onBlur={() => {
                        if (
                          activeSettingsFieldRef.current ===
                          credentialsRowWrapRef
                        ) {
                          activeSettingsFieldRef.current = null;
                        }
                      }}
                      onChangeText={setUsername}
                      placeholder={
                        hwConfig.protocol === 'smartnest'
                          ? t('settings:settings.smartnestUsernamePlaceholder')
                          : t('settings:settings.usernamePlaceholder')
                      }
                      placeholderTextColor={theme.colors.textTertiary}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[
                        styles.input,
                        {
                          textAlign,
                          backgroundColor: theme.colors.surfaceRecessed,
                          borderColor: theme.colors.borderDefault,
                          color: theme.colors.textPrimary,
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    />
                  </View>

                  <View style={[styles.field, styles.flex1]}>
                    <Typography variant="overline" tone="secondary">
                      {hwConfig.protocol === 'smartnest'
                        ? t('settings:settings.smartnestApiKeyLabel')
                        : t('settings:settings.passwordLabel')}
                    </Typography>
                    <TextInput
                      value={passwordOrToken}
                      onFocus={() =>
                        handleSettingsCredentialsFocus(credentialsRowWrapRef)
                      }
                      onBlur={() => {
                        if (
                          activeSettingsFieldRef.current ===
                          credentialsRowWrapRef
                        ) {
                          activeSettingsFieldRef.current = null;
                        }
                      }}
                      onChangeText={setPasswordOrToken}
                      placeholder="••••••••"
                      placeholderTextColor={theme.colors.textTertiary}
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[
                        styles.input,
                        {
                          textAlign,
                          backgroundColor: theme.colors.surfaceRecessed,
                          borderColor: theme.colors.borderDefault,
                          color: theme.colors.textPrimary,
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    />
                  </View>
                </View>
              </>
            ) : null}

            <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
              <View style={[styles.settingText, { alignItems: alignStart }]}>
                <Typography variant="subheadline" style={styles.fullWidth}>
                  {t('settings:settings.autoReconnectTitle')}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.autoReconnectDesc')}
                </Typography>
              </View>
              <Switch
                value={hwConfig.autoReconnect}
                onValueChange={(autoReconnect) =>
                  setHwConfig((prev) => ({ ...prev, autoReconnect }))
                }
              />
            </View>

            <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
              <View style={[styles.settingText, { alignItems: alignStart }]}>
                <Typography variant="subheadline" style={styles.fullWidth}>
                  {t('settings:settings.rememberCredsTitle')}
                </Typography>
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.rememberCredsDesc')}
                </Typography>
              </View>
              <Switch value={rememberCreds} onValueChange={setRememberCreds} />
            </View>

            {connectionDetail ? (
              <Typography
                variant="small"
                tone="secondary"
                style={styles.fullWidth}
              >
                {t('settings:settings.statusLabel', {
                  detail: localizeActivityDescription(
                    connectionDetail,
                    language
                  ),
                })}
              </Typography>
            ) : null}

            <View style={[styles.btnRow, { flexDirection: rowDirection }]}>
              {(() => {
                const isConnectingAction =
                  isConnectingHw ||
                  (transportEnvironment === 'hardware' &&
                    connectionLifecycle === 'connecting');
                const connectSpinnerColor =
                  theme.colors.onAccent === '#FFFFFF'
                    ? '#FFFFFF'
                    : theme.colors.onAccent;
                return (
                  <Button
                    label={
                      isConnectingAction
                        ? t('common:status.connecting')
                        : connectionLifecycle === 'connected'
                          ? t('settings:settings.reconnectBtn')
                          : t('settings:settings.saveConnectBtn')
                    }
                    variant="primary"
                    loading={isConnectingAction}
                    spinnerColor={connectSpinnerColor}
                    icon={<Link2 size={15} color={theme.colors.onAccent} />}
                    onPress={() => {
                      void handleConnectHardware();
                    }}
                    style={styles.flex1}
                  />
                );
              })()}
              {connectionLifecycle === 'connected' ? (
                <Button
                  label={t('settings:settings.disconnectBtn')}
                  variant="secondary"
                  onPress={disconnectHardware}
                />
              ) : null}
            </View>

            <Button
              label={t('settings:settings.purgeCredsBtn')}
              variant="ghost"
              size="sm"
              onPress={() => {
                void handleClearCredentials();
              }}
            />
          </View>
        ) : null}
          </>
        ) : null}
      </Surface>

      {/* 4. Safety Confirmations */}
      <SectionHeader
        title={t('settings:settings.safetySectionTitle')}
        subtitle={t('settings:settings.safetySectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
          <View style={[styles.settingText, { alignItems: alignStart }]}>
            <View style={[styles.iconRow, { flexDirection: rowDirection }]}>
              <ShieldCheck size={16} color={theme.colors.accent} />
              <Typography variant="subheadline">
                {t('settings:settings.confirmMasterOffTitle')}
              </Typography>
            </View>
            <Typography
              variant="small"
              tone="secondary"
              style={styles.fullWidth}
            >
              {t('settings:settings.confirmMasterOffDesc')}
            </Typography>
          </View>
          <Switch
            value={confirmMasterOff}
            onValueChange={(nextConfirmMasterOff) =>
              updateConfirmations({ confirmMasterOff: nextConfirmMasterOff })
            }
          />
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
          <View style={[styles.settingText, { alignItems: alignStart }]}>
            <Typography variant="subheadline" style={styles.fullWidth}>
              {t('settings:settings.confirmIndividualOffTitle')}
            </Typography>
            <Typography
              variant="small"
              tone="secondary"
              style={styles.fullWidth}
            >
              {t('settings:settings.confirmIndividualOffDesc')}
            </Typography>
          </View>
          <Switch
            value={confirmIndividualOff}
            onValueChange={(nextConfirmIndividualOff) =>
              updateConfirmations({
                confirmIndividualOff: nextConfirmIndividualOff,
              })
            }
          />
        </View>
      </Surface>

      {/* 5. Release Notes & About ElectroNova */}
      <SectionHeader
        title={t('settings:settings.supportSectionTitle')}
        subtitle={t('settings:settings.supportSectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <Pressable
          onPress={handleVersionRowPress}
          unstable_pressDelay={0}
          accessibilityRole="button"
          style={[styles.navRow, { flexDirection: rowDirection }]}
        >
          <View
            style={[
              styles.navIconBox,
              {
                backgroundColor: theme.colors.accentMuted,
              },
            ]}
          >
            <Sparkles size={18} color={theme.colors.accent} />
          </View>
          <View style={[styles.flex1, { alignItems: alignStart }]}>
            <Typography variant="subheadline" style={styles.fullWidth}>
              {t('settings:settings.releaseNotesRowTitle')}
            </Typography>
            <Typography variant="small" tone="secondary" style={styles.fullWidth}>
              {t('settings:settings.releaseNotesRowSub', {
                version: APP_VERSION,
              })}
            </Typography>
          </View>
          <ChevronIcon size={18} color={theme.colors.textTertiary} />
        </Pressable>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <Pressable
          onPress={() => {
            void haptics.triggerSelection();
            safeNavigate(router, '/about');
          }}
          unstable_pressDelay={0}
          accessibilityRole="button"
          style={[styles.navRow, { flexDirection: rowDirection }]}
        >
          <View
            style={[
              styles.navIconBox,
              {
                backgroundColor: theme.colors.surfaceRecessed,
              },
            ]}
          >
            <ElectronovaLogo variant="emblem" size="sm" />
          </View>
          <View style={[styles.flex1, { alignItems: alignStart }]}>
            <Typography variant="subheadline" style={styles.fullWidth}>
              {t('settings:settings.aboutRowTitle')}
            </Typography>
            <Typography variant="small" tone="secondary" style={styles.fullWidth}>
              {t('settings:settings.aboutRowSub')}
            </Typography>
          </View>
          <ChevronIcon size={18} color={theme.colors.textTertiary} />
        </Pressable>
      </Surface>

      {/* 6. Quick Actions */}
      <SectionHeader title={t('settings:settings.specsSectionTitle')} />

      <Surface variant="recessed" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.btnRow, { flexDirection: rowDirection }]}>
          <Button
            label={t('settings:settings.replayOnboardingBtn')}
            variant="secondary"
            size="sm"
            onPress={resetOnboarding}
            style={styles.flex1}
          />
        </View>
      </Surface>

      {/* 7. Centralized Developer Mode & Simulation Hub */}
      {showDeveloperHub ? (
        <>
          <SectionHeader
            title={t('settings:settings.developerMode.sectionTitle')}
            subtitle={t('settings:settings.developerMode.sectionSub')}
          />

          <Surface
            variant="default"
            padding="md"
            radius="lg"
            style={[
              styles.card,
              developerMode
                ? { borderColor: theme.colors.accent, borderWidth: 1 }
                : undefined,
            ]}
          >
            <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
              <View style={[styles.settingText, { alignItems: alignStart }]}>
                <View
                  style={[
                    styles.iconRow,
                    { flexDirection: rowDirection, flex: 1 },
                  ]}
                >
                  <Code2 size={17} color={theme.colors.accent} />
                  <Typography variant="subheadline" style={styles.flex1}>
                    {t('settings:settings.developerMode.toggleTitle')}
                  </Typography>
                  <Badge
                    label={
                      developerMode
                        ? t('settings:settings.developerMode.activeBadge')
                        : t('settings:settings.developerMode.inactiveBadge')
                    }
                    tone={developerMode ? 'accent' : 'neutral'}
                    showDot={developerMode}
                  />
                </View>
                <Typography
                  variant="small"
                  tone="secondary"
                  style={styles.fullWidth}
                >
                  {t('settings:settings.developerMode.toggleDesc')}
                </Typography>
              </View>
              <Switch
                value={developerMode}
                onValueChange={handleToggleDeveloperMode}
              />
            </View>

            {developerMode ? (
              <>
                <View
                  style={[
                    styles.divider,
                    { backgroundColor: theme.colors.borderSubtle },
                  ]}
                />

                <Typography variant="overline" tone="secondary">
                  {t('settings:settings.developerMode.transportGroupTitle')}
                </Typography>

                <SegmentedControl<TransportEnvironment>
                  options={[
                    {
                      value: 'hardware',
                      label: t('settings:settings.hardwareOption'),
                    },
                    {
                      value: 'mock',
                      label: t('settings:settings.demoOption'),
                    },
                  ]}
                  value={transportEnvironment}
                  onChange={handleTransportChange}
                />

                {transportEnvironment === 'mock' ? (
                  <View style={styles.modeNote}>
                    <Typography variant="small" tone="secondary">
                      {autoFallbackActive
                        ? t('settings:settings.autoFallbackActiveNote')
                        : t('settings:settings.demoModeNote')}
                    </Typography>
                    <Button
                      label={t('settings:settings.openSimControlsBtn')}
                      variant="secondary"
                      size="sm"
                      icon={
                        <SlidersHorizontal
                          size={15}
                          color={theme.colors.textPrimary}
                        />
                      }
                      onPress={() => setSimulationOpen(true)}
                    />
                  </View>
                ) : null}

                {transportEnvironment === 'mock' ? (
                  <View
                    style={[styles.settingRow, { flexDirection: rowDirection }]}
                  >
                    <View
                      style={[styles.settingText, { alignItems: alignStart }]}
                    >
                      <Typography variant="subheadline" style={styles.fullWidth}>
                        {t('settings:settings.manualDemoLockTitle')}
                      </Typography>
                      <Typography
                        variant="small"
                        tone="secondary"
                        style={styles.fullWidth}
                      >
                        {t('settings:settings.manualDemoLockDesc')}
                      </Typography>
                    </View>
                    <Switch
                      value={manualDemoOverride}
                      onValueChange={setManualDemoOverride}
                    />
                  </View>
                ) : null}

                <View
                  style={[styles.settingRow, { flexDirection: rowDirection }]}
                >
                  <View
                    style={[styles.settingText, { alignItems: alignStart }]}
                  >
                    <Typography variant="subheadline" style={styles.fullWidth}>
                      {t('settings:settings.autoFallbackTitle')}
                    </Typography>
                    <Typography
                      variant="small"
                      tone="secondary"
                      style={styles.fullWidth}
                    >
                      {t('settings:settings.autoFallbackDesc')}
                    </Typography>
                  </View>
                  <Switch
                    value={autoFallbackEnabled}
                    onValueChange={setAutoFallbackEnabled}
                  />
                </View>

                <View
                  style={[
                    styles.divider,
                    { backgroundColor: theme.colors.borderSubtle },
                  ]}
                />

                <Pressable
                  onPress={() => {
                    void haptics.triggerSelection();
                    safeNavigate(router, '/diagnostics');
                  }}
                  unstable_pressDelay={0}
                  accessibilityRole="button"
                  style={[styles.navRow, { flexDirection: rowDirection }]}
                >
                  <View
                    style={[
                      styles.navIconBox,
                      {
                        backgroundColor: theme.colors.statusOnlineMuted,
                      },
                    ]}
                  >
                    <Activity size={18} color={theme.colors.statusOnline} />
                  </View>
                  <View style={[styles.flex1, { alignItems: alignStart }]}>
                    <Typography variant="subheadline" style={styles.fullWidth}>
                      {t('settings:settings.diagnosticsRowTitle')}
                    </Typography>
                    <Typography
                      variant="small"
                      tone="secondary"
                      style={styles.fullWidth}
                    >
                      {t('settings:settings.diagnosticsRowSub')}
                    </Typography>
                  </View>
                  <ChevronIcon size={18} color={theme.colors.textTertiary} />
                </Pressable>

                <View style={[styles.btnRow, { flexDirection: rowDirection }]}>
                  <Button
                    label={t('settings:settings.resetDemoDataBtn')}
                    variant="secondary"
                    size="sm"
                    icon={
                      <RotateCcw size={14} color={theme.colors.textPrimary} />
                    }
                    onPress={resetDeviceDemoData}
                    style={styles.flex1}
                  />
                  {isProductionEnvironment() || developerModeUnlocked ? (
                    <Button
                      label={t('settings:settings.developerMode.lockHideBtn')}
                      variant="ghost"
                      size="sm"
                      onPress={() => {
                        haptics.triggerSelection();
                        setSimulationOpen(false);
                        setShowAdvancedIot(false);
                        lockDeveloperMode();
                        showNotice(
                          'info',
                          t(
                            'settings:settings.developerMode.disabledToastTitle'
                          ),
                          t('settings:settings.developerMode.disabledToastMsg')
                        );
                      }}
                      style={styles.flex1}
                    />
                  ) : null}
                </View>
              </>
            ) : null}
          </Surface>
        </>
      ) : null}

      {/* Subtle Build Version Footer (5-Tap Developer Mode Unlock Gate) */}
      <Pressable
        onPress={handleVersionUnlockTap}
        accessibilityRole="button"
        style={styles.versionUnlockFooter}
      >
        <Typography variant="caption" tone="tertiary" align="center">
          {t('settings:settings.developerMode.buildFooterProdLabel', {
            version: APP_VERSION,
          })}
        </Typography>
      </Pressable>

      {developerMode ? (
        <SimulationSheet
          visible={simulationOpen}
          onClose={() => setSimulationOpen(false)}
        />
      ) : null}

      <Esp32PairingModal
        visible={pairingModalOpen}
        onClose={() => {
          setPairingModalOpen(false);
          void syncHardwareFormFromVault();
        }}
        onPairedSuccess={() => {
          void syncHardwareFormFromVault();
          void refreshClaimedDevices();
        }}
      />

      <SmartnestWebViewModal
        visible={smartnestModalOpen}
        onClose={() => {
          setSmartnestModalOpen(false);
          void syncHardwareFormFromVault();
        }}
        onConnected={handleSmartnestAutoConnected}
      />

      <BottomSheet
        visible={smartnestSlotsModalOpen}
        onClose={() => setSmartnestSlotsModalOpen(false)}
        title={t('settings:settings.smartnestWebView.slotsModalTitle')}
        subtitle={t('settings:settings.smartnestWebView.slotsModalSub')}
      >
        <View style={{ gap: 14, paddingBottom: 8 }}>
          {(() => {
            const draftPrimary = getPrimarySmartnestDeviceId(draftSmartnestSlots);
            return (['1', '2', '3', '4'] as const).map((chKey) => {
              const chNum = Number(chKey) as 1 | 2 | 3 | 4;
              const matchingMeta = outletMetaByChannel.get(chNum);
              const outletLabel = matchingMeta
                ? matchingMeta.configured && matchingMeta.name.trim().length > 0
                  ? localizeDefaultLabel(matchingMeta.name)
                  : t('common:defaults.addDeviceHint')
                : `0${chNum}`;
              const val = draftSmartnestSlots[chKey] ?? '';
              const isDraftPrimary =
                Boolean(val.trim()) && val.trim() === draftPrimary;

              return (
                <View key={chKey} style={styles.field}>
                  <View
                    style={[styles.rowBetween, { flexDirection: rowDirection }]}
                  >
                    <Typography variant="overline" tone="secondary">
                      {t('settings:settings.smartnestOutletLabel', {
                        number: chKey,
                        name: outletLabel,
                      })}
                    </Typography>
                    {isDraftPrimary ? (
                      <Badge
                        label={t(
                          'settings:settings.smartnestWebView.primaryAnchorBadge'
                        )}
                        tone="online"
                        showDot
                      />
                    ) : null}
                  </View>
                  <View style={{ position: 'relative', justifyContent: 'center' }}>
                    <TextInput
                      value={val}
                      onChangeText={(nextVal) =>
                        setDraftSmartnestSlots((prev) => ({
                          ...prev,
                          [chKey]: nextVal,
                        }))
                      }
                      placeholder={t(
                        'settings:settings.smartnestOutletPlaceholder',
                        { number: chKey }
                      )}
                      placeholderTextColor={theme.colors.textTertiary}
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[
                        styles.input,
                        {
                          textAlign: 'left',
                          paddingRight: val ? 40 : 14,
                          backgroundColor: theme.colors.surfaceRecessed,
                          borderColor: isDraftPrimary
                            ? theme.colors.accent
                            : theme.colors.borderDefault,
                          color: theme.colors.textPrimary,
                          borderRadius: theme.radii.sm,
                        },
                      ]}
                    />
                    {val ? (
                      <Pressable
                        onPress={() => {
                          haptics.triggerSelection();
                          setDraftSmartnestSlots((prev) => ({
                            ...prev,
                            [chKey]: '',
                          }));
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          'settings:settings.smartnestWebView.clearSlotA11y',
                          { number: chKey }
                        )}
                        style={{
                          position: 'absolute',
                          right: 10,
                          padding: 4,
                        }}
                      >
                        <X size={16} color={theme.colors.textSecondary} />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            });
          })()}

          <Button
            label={t(
              'settings:settings.smartnestWebView.saveSlotsReconnectBtn'
            )}
            variant="primary"
            fullWidth
            loading={isConnectingHw}
            icon={<Link2 size={15} color={theme.colors.onAccent} />}
            onPress={() => {
              void handleSaveSmartnestSlots();
            }}
          />
        </View>
      </BottomSheet>

      <ConfirmDialog
        visible={pendingUnclaimDeviceId !== null}
        title={t('settings:settings.unclaimConfirmTitle')}
        message={t('settings:settings.unclaimConfirmMsg', {
          deviceId: pendingUnclaimDeviceId ?? '',
        })}
        confirmLabel={t('settings:settings.unclaimBtn')}
        destructive
        onCancel={() => setPendingUnclaimDeviceId(null)}
        onConfirm={() => {
          const targetId = pendingUnclaimDeviceId;
          setPendingUnclaimDeviceId(null);
          if (targetId) {
            void handleUnclaimDevice(targetId);
          }
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 24,
    gap: 16,
  },
  operatingModeHeaderStack: {
    width: '100%',
    alignSelf: 'stretch',
  },
  operatingModeTitleRow: {
    width: '100%',
    alignSelf: 'stretch',
    alignItems: 'center',
    gap: 8,
  },
  operatingModeTitleText: {
    flex: 1,
    minWidth: 0,
  },
  operatingModePillRow: {
    marginTop: 10,
  },
  compactHeaderTitleRow: {
    alignItems: 'center',
    gap: 8,
  },
  primaryPairingBox: {
    borderWidth: 1,
    gap: 12,
  },
  smartnestSectionGroup: {
    gap: 12,
  },
  smartnestSummaryCard: {
    borderWidth: 1,
    gap: 14,
  },
  smartnestMetaGrid: {
    gap: 8,
  },
  smartnestMetaRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  claimedSection: {
    gap: 12,
  },
  claimedHeaderRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  addStripCompactBtn: {
    flexShrink: 0,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  addStripCompactText: {
    flexShrink: 0,
    paddingHorizontal: 2,
  },
  claimedList: {
    gap: 12,
  },
  claimedCard: {
    borderWidth: 1,
    gap: 12,
  },
  claimedCardHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  claimedIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  hwMetaRow: {
    width: '100%',
    alignItems: 'center',
  },
  hwMetaSurfaceBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  hwMetaLtrText: {
    writingDirection: 'ltr',
    paddingHorizontal: 2,
  },
  claimedFooterActions: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 2,
  },
  claimedFooterBtn: {
    flex: 1,
    minHeight: 48,
  },
  unclaimDangerOutlineBtn: {
    borderWidth: 1,
  },
  fullWidth: {
    width: '100%',
  },
  avatarGrid: {
    flexWrap: 'wrap',
    gap: 8,
  },
  avatarTile: {
    width: '23%',
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderWidth: 1,
    gap: 6,
  },
  avatarTileLabel: {
    fontSize: 10.5,
    width: '100%',
  },
  shrinkText: {
    flexShrink: 1,
  },
  directionBadge: {
    flexShrink: 0,
    paddingHorizontal: 8,
  },
  rowBetween: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  iconRow: {
    alignItems: 'center',
    gap: 12,
  },
  modeNote: {
    gap: 12,
    marginTop: 4,
  },
  disclosureHeader: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  disclosurePill: {
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  disclosedBody: {
    gap: 16,
    paddingTop: 8,
  },
  field: {
    gap: 8,
  },
  twoCol: {
    gap: 12,
  },
  flex1: {
    flex: 1,
  },
  input: {
    height: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    fontSize: 15,
  },
  divider: {
    height: 1,
  },
  settingRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  settingText: {
    flex: 1,
    gap: 4,
  },
  navRow: {
    minHeight: 52,
    alignItems: 'center',
    gap: 14,
  },
  navIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRow: {
    gap: 12,
  },
  versionUnlockFooter: {
    paddingVertical: 14,
    marginBottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
