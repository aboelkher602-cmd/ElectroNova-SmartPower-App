import { useRouter } from 'expo-router';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Edit3,
  Globe,
  Info,
  KeyRound,
  Link2,
  Mic,
  RotateCcw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  User,
  Volume2,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SimulationSheet } from '../../components/device/SimulationSheet';
import { ConnectionStateIllustration } from '../../components/illustrations/ConnectionStateIllustration';
import { GoogleAccountSyncCard } from '../../components/settings/GoogleAccountSyncCard';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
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
import { localizeActivityDescription } from '../../features/activity/helpers';
import { useDeviceController } from '../../hooks/useDeviceController';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useVoiceControl } from '../../hooks/useVoiceControl';
import { useTranslation } from '../../i18n';
import {
  credentialStorage,
  getDefaultHardwareConnectionConfig,
} from '../../services/credentialStorage';
import {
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
  TransportEnvironment,
} from '../../types';
import {
  formatInitials,
  formatStripWithRoom,
  localizeDefaultLabel,
} from '../../utils/format';

export default function SettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const haptics = useHaptics();
  const controller = useDeviceController();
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

  const deviceInfo = useDeviceStore((s) => s.deviceInfo);
  const updateDeviceIdentity = useDeviceStore((s) => s.updateDeviceIdentity);
  const resetDeviceDemoData = useDeviceStore((s) => s.resetDeviceDemoData);
  const showNotice = useDeviceStore((s) => s.showNotice);

  const confirmations = usePreferencesStore((s) => s.confirmations);
  const profile = usePreferencesStore((s) => s.profile);
  const profileAvatar = usePreferencesStore((s) => s.profileAvatar);
  const voiceFeedbackEnabled = usePreferencesStore(
    (s) => s.voiceFeedbackEnabled
  );
  const updateConfirmations = usePreferencesStore((s) => s.updateConfirmations);
  const updateProfile = usePreferencesStore((s) => s.updateProfile);
  const setProfileAvatar = usePreferencesStore((s) => s.setProfileAvatar);
  const setVoiceFeedbackEnabled = usePreferencesStore(
    (s) => s.setVoiceFeedbackEnabled
  );
  const resetOnboarding = usePreferencesStore((s) => s.resetOnboarding);
  const { isSpeaking: isVoiceSpeaking, testVoice } = useVoiceControl();

  const [simulationOpen, setSimulationOpen] = useState(false);
  const [showAdvancedIot, setShowAdvancedIot] = useState(
    controller.transportEnvironment === 'hardware'
  );
  const [showIdentityForm, setShowIdentityForm] = useState(false);

  // Strip & Account identity edit state
  const [stripName, setStripName] = useState(
    localizeDefaultLabel(deviceInfo.name)
  );
  const [roomName, setRoomName] = useState(
    localizeDefaultLabel(deviceInfo.room)
  );
  const [displayName, setDisplayName] = useState(
    localizeDefaultLabel(profile.displayName)
  );
  const [homeName, setHomeName] = useState(
    localizeDefaultLabel(profile.homeName)
  );

  useEffect(() => {
    setStripName(localizeDefaultLabel(deviceInfo.name, language));
    setRoomName(localizeDefaultLabel(deviceInfo.room, language));
  }, [deviceInfo.name, deviceInfo.room, language]);

  useEffect(() => {
    setDisplayName(localizeDefaultLabel(profile.displayName, language));
    setHomeName(localizeDefaultLabel(profile.homeName, language));
  }, [profile.displayName, profile.homeName, language]);

  // IoT Hardware Connection config state (loaded from isolated CredentialStorageService)
  const [hwConfig, setHwConfig] = useState<HardwareConnectionConfig>(
    getDefaultHardwareConnectionConfig()
  );
  const [username, setUsername] = useState('');
  const [passwordOrToken, setPasswordOrToken] = useState('');
  const [rememberCreds, setRememberCreds] = useState(false);
  const [isConnectingHw, setIsConnectingHw] = useState(false);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const storedConfig = await credentialStorage.getConnectionConfig();
      const storedCreds = await credentialStorage.getCredentials();
      if (!mounted) return;
      setHwConfig(storedConfig);
      setUsername(storedCreds.username ?? '');
      setPasswordOrToken(storedCreds.passwordOrToken ?? '');
    })();
    return () => {
      mounted = false;
    };
  }, [authUser?.id, cloudRevision]);

  const handleLanguageChange = (nextLang: AppLanguage) => {
    haptics.triggerSelection();
    setLanguage(nextLang);
  };

  const handleTransportChange = (env: TransportEnvironment) => {
    void controller.setTransportEnvironment(env);
    if (env === 'hardware') {
      setShowAdvancedIot(true);
    }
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
      await controller.connectHardware(
        hwConfig,
        {
          username: username.trim() || undefined,
          passwordOrToken: passwordOrToken || undefined,
        },
        rememberCreds
      );
    } finally {
      setIsConnectingHw(false);
    }
  };

  const handleClearCredentials = async () => {
    await credentialStorage.clearCredentials();
    setUsername('');
    setPasswordOrToken('');
    showNotice(
      'info',
      t('common:notices.credsClearedTitle'),
      t('common:notices.credsClearedMsg')
    );
  };

  const lifecycleBadgeTone =
    controller.connectionLifecycle === 'connected'
      ? 'online'
      : controller.connectionLifecycle === 'connecting' ||
          controller.connectionLifecycle === 'reconnecting'
        ? 'warning'
        : controller.connectionLifecycle === 'error'
          ? 'error'
          : 'neutral';

  const ChevronIcon = isRTL ? ChevronLeft : ChevronRight;
  const localizedHomeName = localizeDefaultLabel(profile.homeName, language);
  const localizedDisplayName = localizeDefaultLabel(
    profile.displayName,
    language
  );
  const stripWithRoom = formatStripWithRoom(
    deviceInfo.name,
    deviceInfo.room,
    language
  );
  const initials = formatInitials(localizedDisplayName);

  return (
    <ScreenContainer>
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
              numberOfLines={1}
              style={styles.shrinkText}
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
        subtitle={t('settings:settings.transportSectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.rowBetween, { flexDirection: rowDirection }]}>
          <View style={[styles.iconRow, { flexDirection: rowDirection }]}>
            <Cpu size={18} color={theme.colors.accent} />
            <Typography variant="headline">
              {t('settings:settings.activeDataLayer')}
            </Typography>
          </View>
          <Badge
            label={
              controller.transportEnvironment === 'mock'
                ? t('settings:settings.demoModeBadge')
                : t('settings:settings.hardwareBadge', {
                    state: t(`common:status.${controller.connectionLifecycle}`),
                  })
            }
            tone={
              controller.transportEnvironment === 'mock'
                ? 'accent'
                : lifecycleBadgeTone
            }
            showDot
          />
        </View>

        <SegmentedControl<TransportEnvironment>
          options={[
            { value: 'mock', label: t('settings:settings.demoOption') },
            {
              value: 'hardware',
              label: t('settings:settings.hardwareOption'),
            },
          ]}
          value={controller.transportEnvironment}
          onChange={handleTransportChange}
        />

        <ConnectionStateIllustration
          transportEnvironment={controller.transportEnvironment}
          lifecycle={controller.connectionLifecycle}
        />

        {controller.transportEnvironment === 'mock' ? (
          <View style={styles.modeNote}>
            <Typography variant="small" tone="secondary">
              {controller.autoFallbackActive
                ? t('settings:settings.autoFallbackActiveNote')
                : t('settings:settings.demoModeNote')}
            </Typography>
            <Button
              label={t('settings:settings.openSimControlsBtn')}
              variant="secondary"
              size="sm"
              icon={
                <SlidersHorizontal size={15} color={theme.colors.textPrimary} />
              }
              onPress={() => setSimulationOpen(true)}
            />
          </View>
        ) : null}

        {controller.transportEnvironment === 'mock' ? (
          <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
            <View style={[styles.settingText, { alignItems: alignStart }]}>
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
              value={controller.manualDemoOverride}
              onValueChange={controller.setManualDemoOverride}
            />
          </View>
        ) : null}

        <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
          <View style={[styles.settingText, { alignItems: alignStart }]}>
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
            value={controller.autoFallbackEnabled}
            onValueChange={controller.setAutoFallbackEnabled}
          />
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        {/* Progressive Disclosure Header for Advanced IoT Pairing */}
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
                {t('settings:settings.advancedIotToggleTitle')}
              </Typography>
              <Typography variant="small" tone="secondary" style={styles.fullWidth}>
                {t('settings:settings.advancedIotToggleSub')}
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
                  value: 'mqtt-wss',
                  label: t('settings:settings.mqttWssOption'),
                },
                {
                  value: 'backend-bridge-wss',
                  label: t('settings:settings.bridgeWssOption'),
                },
              ]}
              value={hwConfig.protocol}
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
            ) : null}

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

            {hwConfig.protocol === 'smartnest' ? (
              <View style={{ gap: 12 }}>
                <Typography variant="subheadline" tone="primary">
                  {t('settings:settings.smartnestOutletsSectionTitle')}
                </Typography>
                {(['1', '2', '3', '4'] as const).map((chKey) => {
                  const chNum = Number(chKey) as 1 | 2 | 3 | 4;
                  const matchingOutlet = controller.outlets.find(
                    (o) => o.channelNumber === chNum
                  );
                  const outletLabel = matchingOutlet
                    ? localizeDefaultLabel(matchingOutlet.name)
                    : `0${chNum}`;
                  const currentMap = normalizeSmartnestOutletMap(
                    hwConfig.smartnestOutletDeviceIds
                  );

                  return (
                    <View key={chKey} style={styles.field}>
                      <Typography variant="overline" tone="secondary">
                        {t('settings:settings.smartnestOutletLabel', {
                          number: chKey,
                          name: outletLabel,
                        })}
                      </Typography>
                      <TextInput
                        value={currentMap[chKey]}
                        onChangeText={(val) =>
                          setHwConfig((prev) => ({
                            ...prev,
                            smartnestOutletDeviceIds: {
                              ...normalizeSmartnestOutletMap(
                                prev.smartnestOutletDeviceIds
                              ),
                              [chKey]: val,
                            },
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
                            backgroundColor: theme.colors.surfaceRecessed,
                            borderColor: theme.colors.borderDefault,
                            color: theme.colors.textPrimary,
                            borderRadius: theme.radii.sm,
                          },
                        ]}
                      />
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

            <View style={[styles.twoCol, { flexDirection: rowDirection }]}>
              <View style={[styles.field, styles.flex1]}>
                <Typography variant="overline" tone="secondary">
                  {hwConfig.protocol === 'smartnest'
                    ? t('settings:settings.smartnestUsernameLabel')
                    : t('settings:settings.usernameLabel')}
                </Typography>
                <TextInput
                  value={username}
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

            {controller.connectionDetail ? (
              <Typography
                variant="small"
                tone="secondary"
                style={styles.fullWidth}
              >
                {t('settings:settings.statusLabel', {
                  detail: localizeActivityDescription(
                    controller.connectionDetail,
                    language
                  ),
                })}
              </Typography>
            ) : null}

            <View style={[styles.btnRow, { flexDirection: rowDirection }]}>
              <Button
                label={
                  controller.connectionLifecycle === 'connected'
                    ? t('settings:settings.reconnectBtn')
                    : t('settings:settings.saveConnectBtn')
                }
                variant="primary"
                loading={isConnectingHw}
                icon={<Link2 size={15} color={theme.colors.onAccent} />}
                onPress={() => {
                  void handleConnectHardware();
                }}
                style={styles.flex1}
              />
              {controller.connectionLifecycle === 'connected' ? (
                <Button
                  label={t('settings:settings.disconnectBtn')}
                  variant="secondary"
                  onPress={controller.disconnectHardware}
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
            value={confirmations.confirmMasterOff}
            onValueChange={(confirmMasterOff) =>
              updateConfirmations({ confirmMasterOff })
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
            value={confirmations.confirmIndividualOff}
            onValueChange={(confirmIndividualOff) =>
              updateConfirmations({ confirmIndividualOff })
            }
          />
        </View>
      </Surface>

      {/* 4b. Voice Control & Spoken Feedback */}
      <SectionHeader
        title={t('settings:settings.voiceSectionTitle')}
        subtitle={t('settings:settings.voiceSectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.settingRow, { flexDirection: rowDirection }]}>
          <View style={[styles.settingText, { alignItems: alignStart }]}>
            <View style={[styles.iconRow, { flexDirection: rowDirection }]}>
              <Mic size={16} color={theme.colors.accent} />
              <Typography variant="subheadline">
                {t('settings:settings.voiceFeedbackTitle')}
              </Typography>
            </View>
            <Typography
              variant="small"
              tone="secondary"
              style={styles.fullWidth}
            >
              {t('settings:settings.voiceFeedbackDesc')}
            </Typography>
          </View>
          <Switch
            value={voiceFeedbackEnabled}
            onValueChange={(enabled) => {
              haptics.triggerSelection();
              setVoiceFeedbackEnabled(enabled);
            }}
          />
        </View>

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <Button
          label={
            isVoiceSpeaking
              ? t('settings:settings.speakingNowBtn')
              : t('settings:settings.testVoiceBtn')
          }
          onPress={() => void testVoice()}
          variant="secondary"
          size="md"
          fullWidth
          icon={<Volume2 size={16} color={theme.colors.accent} />}
        />
      </Surface>

      {/* 5. Diagnostics, Release Notes & About SmartPower */}
      <SectionHeader
        title={t('settings:settings.supportSectionTitle')}
        subtitle={t('settings:settings.supportSectionSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <Pressable
          onPress={() => {
            haptics.triggerSelection();
            router.push('/diagnostics');
          }}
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
            <Typography variant="small" tone="secondary" style={styles.fullWidth}>
              {t('settings:settings.diagnosticsRowSub')}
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
            haptics.triggerSelection();
            router.push('/release-notes');
          }}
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
            haptics.triggerSelection();
            router.push('/about');
          }}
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
          <Button
            label={t('settings:settings.resetDemoDataBtn')}
            variant="secondary"
            size="sm"
            icon={<RotateCcw size={14} color={theme.colors.textPrimary} />}
            onPress={resetDeviceDemoData}
            style={styles.flex1}
          />
        </View>
      </Surface>

      <SimulationSheet
        visible={simulationOpen}
        onClose={() => setSimulationOpen(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: 24,
    gap: 16,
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
});
