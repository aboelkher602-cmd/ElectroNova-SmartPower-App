import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Palette,
  Plus,
  Sparkles,
  Vibrate,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ApplianceIcon } from '../../components/device/ApplianceIcon';
import { OutletEditorSheet } from '../../components/device/OutletEditorSheet';
import { AccentColorPicker } from '../../components/ui/AccentColorPicker';
import { Badge } from '../../components/ui/Badge';
import { PageHeader } from '../../components/ui/PageHeader';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Surface } from '../../components/ui/Surface';
import { Typography } from '../../components/ui/Typography';
import { getOrderedOutlets } from '../../features/dashboard/selectors';
import { useHaptics } from '../../hooks/useHaptics';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { usePreferencesStore } from '../../store/usePreferencesStore';
import type { HapticPreference, Outlet, ThemeMode } from '../../types';
import {
  formatChannelCode,
  getOutletShortName,
  isOutletConfigured,
} from '../../utils/format';

export default function CustomizeScreen() {
  const theme = useTheme();
  const haptics = useHaptics();
  const { t, isRTL, rowDirection, alignStart } = useTranslation();

  const outlets = useDeviceStore((s) => s.outlets);
  const reorderOutlet = useDeviceStore((s) => s.reorderOutlet);

  const themeMode = usePreferencesStore((s) => s.themeMode);
  const accentColor = usePreferencesStore((s) => s.accentColor);
  const hapticPref = usePreferencesStore((s) => s.haptics);
  const setThemeMode = usePreferencesStore((s) => s.setThemeMode);
  const setAccentColor = usePreferencesStore((s) => s.setAccentColor);
  const setHaptics = usePreferencesStore((s) => s.setHaptics);

  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);
  const orderedOutlets = getOrderedOutlets(outlets);

  const themeOptions: { value: ThemeMode; label: string }[] = [
    { value: 'dark', label: t('settings:customize.themeDark') },
    { value: 'light', label: t('settings:customize.themeLight') },
    { value: 'system', label: t('settings:customize.themeSystem') },
  ];

  const hapticOptions: { value: HapticPreference; label: string }[] = [
    { value: 'crisp', label: t('settings:customize.hapticCrisp') },
    { value: 'subtle', label: t('settings:customize.hapticSubtle') },
    { value: 'off', label: t('settings:customize.hapticOff') },
  ];

  return (
    <ScreenContainer>
      <PageHeader
        kicker={t('settings:customize.kicker')}
        title={t('settings:customize.title')}
        subtitle={t('settings:customize.subtitle')}
      />

      {/* Outlet Identity & Display Order */}
      <SectionHeader
        title={t('settings:customize.outletsHeader')}
        subtitle={t('settings:customize.outletsSub')}
      />

      <View style={styles.outletStack}>
        {orderedOutlets.map((outlet, index) => {
          const isFirst = index === 0;
          const isLast = index === orderedOutlets.length - 1;
          const configured = isOutletConfigured(outlet);
          const displayName = getOutletShortName(outlet);

          return (
            <Surface
              key={outlet.id}
              variant="default"
              padding="sm"
              radius="lg"
              style={[
                styles.outletRow,
                { flexDirection: rowDirection },
                !configured
                  ? {
                      borderStyle: 'dashed',
                      borderColor: theme.colors.borderDefault,
                    }
                  : undefined,
              ]}
            >
              <View
                style={[
                  styles.iconBox,
                  configured
                    ? {
                        backgroundColor: theme.accentMuted,
                        borderColor: theme.accentBorder,
                      }
                    : {
                        backgroundColor: theme.colors.surfaceRecessed,
                        borderColor: theme.colors.borderDefault,
                        borderStyle: 'dashed',
                      },
                ]}
              >
                {configured ? (
                  <ApplianceIcon
                    name={outlet.icon}
                    size={28}
                    isOn={outlet.isOn}
                    accentColor={theme.accent}
                    instanceId={`cust_${outlet.channelNumber}_${theme.accentId}`}
                  />
                ) : (
                  <Plus size={18} color={theme.colors.accent} />
                )}
              </View>

              <Pressable
                onPress={() => setEditingOutlet(outlet)}
                style={[styles.metaCol, { alignItems: alignStart }]}
              >
                <View style={[styles.metaTop, { flexDirection: rowDirection }]}>
                  <Typography
                    variant="mono"
                    tone="tertiary"
                    style={styles.code}
                  >
                    {formatChannelCode(outlet.channelNumber)}
                  </Typography>
                  {configured ? (
                    <Badge
                      label={t(`common:categories.${outlet.category}`)}
                      tone="neutral"
                    />
                  ) : (
                    <Badge
                      label={t('common:defaults.addDeviceHint')}
                      tone="accent"
                    />
                  )}
                </View>
                <Typography
                  variant="subheadline"
                  tone={configured ? 'primary' : 'secondary'}
                  numberOfLines={2}
                  align={isRTL ? 'right' : 'left'}
                  style={styles.outletTitle}
                >
                  {displayName}
                </Typography>
              </Pressable>

              <View
                style={[styles.actionsCol, { flexDirection: rowDirection }]}
              >
                <Pressable
                  onPress={() => {
                    if (!isFirst) {
                      haptics.triggerSelection();
                      reorderOutlet(outlet.id, 'up');
                    }
                  }}
                  disabled={isFirst}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={t('settings:customize.moveUp', {
                    name: displayName,
                  })}
                  style={[
                    styles.iconBtn,
                    {
                      backgroundColor: theme.colors.surfaceRecessed,
                      borderColor: theme.colors.borderSubtle,
                      opacity: isFirst ? 0.35 : 1,
                    },
                  ]}
                >
                  <ArrowUp size={14} color={theme.colors.textSecondary} />
                </Pressable>

                <Pressable
                  onPress={() => {
                    if (!isLast) {
                      haptics.triggerSelection();
                      reorderOutlet(outlet.id, 'down');
                    }
                  }}
                  disabled={isLast}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={t('settings:customize.moveDown', {
                    name: displayName,
                  })}
                  style={[
                    styles.iconBtn,
                    {
                      backgroundColor: theme.colors.surfaceRecessed,
                      borderColor: theme.colors.borderSubtle,
                      opacity: isLast ? 0.35 : 1,
                    },
                  ]}
                >
                  <ArrowDown size={14} color={theme.colors.textSecondary} />
                </Pressable>

                <Pressable
                  onPress={() => {
                    haptics.triggerSelection();
                    setEditingOutlet(outlet);
                  }}
                  hitSlop={4}
                  accessibilityRole="button"
                  accessibilityLabel={
                    configured
                      ? t('settings:customize.editOutlet', {
                          name: displayName,
                        })
                      : t('common:defaults.addDeviceHint')
                  }
                  style={[
                    styles.editBtn,
                    {
                      backgroundColor: theme.colors.accentMuted,
                      borderColor: theme.colors.accent,
                    },
                  ]}
                >
                  {configured ? (
                    <Edit3 size={14} color={theme.colors.accent} />
                  ) : (
                    <Plus size={14} color={theme.colors.accent} />
                  )}
                </Pressable>
              </View>
            </Surface>
          );
        })}
      </View>

      {/* Global Surface & Accent Theme */}
      <SectionHeader
        title={t('settings:customize.appearanceHeader')}
        subtitle={t('settings:customize.appearanceSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.blockHeader, { flexDirection: rowDirection }]}>
          <Palette size={16} color={theme.colors.accent} />
          <Typography variant="subheadline" style={styles.flex1}>
            {t('settings:customize.themeModeTitle')}
          </Typography>
        </View>
        <SegmentedControl
          options={themeOptions}
          value={themeMode}
          onChange={setThemeMode}
        />

        <View
          style={[
            styles.divider,
            { backgroundColor: theme.colors.borderSubtle },
          ]}
        />

        <View style={[styles.blockHeader, { flexDirection: rowDirection }]}>
          <Sparkles size={16} color={theme.colors.accent} />
          <Typography variant="subheadline" style={styles.flex1}>
            {t('settings:customize.systemAccentTitle')}
          </Typography>
        </View>
        <AccentColorPicker value={accentColor} onChange={setAccentColor} />
      </Surface>

      {/* Tactile Haptics */}
      <SectionHeader
        title={t('settings:customize.hapticsHeader')}
        subtitle={t('settings:customize.hapticsSub')}
      />

      <Surface variant="default" padding="md" radius="lg" style={styles.card}>
        <View style={[styles.blockHeader, { flexDirection: rowDirection }]}>
          <Vibrate size={16} color={theme.colors.accent} />
          <Typography variant="subheadline" style={styles.flex1}>
            {t('settings:customize.hapticIntensityTitle')}
          </Typography>
        </View>
        <SegmentedControl
          options={hapticOptions}
          value={hapticPref}
          onChange={setHaptics}
        />
      </Surface>

      <OutletEditorSheet
        outlet={editingOutlet}
        visible={editingOutlet !== null}
        onClose={() => setEditingOutlet(null)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  outletStack: {
    gap: 12,
    marginBottom: 24,
  },
  outletRow: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 10,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  outletTitle: {
    width: '100%',
  },
  metaTop: {
    width: '100%',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  code: {
    fontSize: 11,
  },
  actionsCol: {
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    marginBottom: 22,
    gap: 12,
  },
  blockHeader: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
  },
  flex1: {
    flex: 1,
  },
  divider: {
    height: 1,
    marginVertical: 4,
  },
});
