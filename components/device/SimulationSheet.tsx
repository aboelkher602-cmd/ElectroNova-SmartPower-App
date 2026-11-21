import { AlertTriangle, Clock, RotateCcw, WifiOff } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import { useTranslation } from '../../i18n';
import { useDeviceStore } from '../../store/useDeviceStore';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { Surface } from '../ui/Surface';
import { Switch } from '../ui/Switch';
import { Typography } from '../ui/Typography';

export interface SimulationSheetProps {
  visible: boolean;
  onClose: () => void;
}

export function SimulationSheet({ visible, onClose }: SimulationSheetProps) {
  const theme = useTheme();
  const { t, rowDirection } = useTranslation();
  const simulation = useDeviceStore((s) => s.simulation);
  const setOfflineMode = useDeviceStore((s) => s.setOfflineMode);
  const setFailNextCommand = useDeviceStore((s) => s.setFailNextCommand);
  const setAlwaysFailCommands = useDeviceStore((s) => s.setAlwaysFailCommands);
  const setLatencyMs = useDeviceStore((s) => s.setLatencyMs);
  const resetDeviceDemoData = useDeviceStore((s) => s.resetDeviceDemoData);

  const latencyOptions = [
    { value: '120', label: t('dashboard:simulationSheet.latencyFast') },
    { value: '360', label: t('dashboard:simulationSheet.latencyNormal') },
    { value: '1100', label: t('dashboard:simulationSheet.latencySlow') },
  ];

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t('dashboard:simulationSheet.title')}
      subtitle={t('dashboard:simulationSheet.subtitle')}
    >
      <View style={styles.stack}>
        <Surface
          variant="recessed"
          padding="md"
          radius="md"
          style={styles.rowCard}
        >
          <View style={[styles.rowHeader, { flexDirection: rowDirection }]}>
            <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
              <WifiOff size={16} color={theme.colors.statusWarning} />
              <Typography variant="subheadline">
                {t('dashboard:simulationSheet.offlineModeTitle')}
              </Typography>
            </View>
            <Switch
              value={simulation.offlineMode}
              onValueChange={setOfflineMode}
              accentColor={theme.colors.statusWarning}
              accessibilityLabel={t('dashboard:simulationSheet.offlineModeTitle')}
            />
          </View>
          <Typography variant="caption" tone="secondary" style={styles.desc}>
            {t('dashboard:simulationSheet.offlineModeDesc')}
          </Typography>
        </Surface>

        <Surface
          variant="recessed"
          padding="md"
          radius="md"
          style={styles.rowCard}
        >
          <View style={[styles.rowHeader, { flexDirection: rowDirection }]}>
            <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
              <AlertTriangle size={16} color={theme.colors.statusError} />
              <Typography variant="subheadline">
                {t('dashboard:simulationSheet.failNextTitle')}
              </Typography>
            </View>
            <Switch
              value={simulation.failNextCommand}
              onValueChange={setFailNextCommand}
              accentColor={theme.colors.statusError}
              accessibilityLabel={t('dashboard:simulationSheet.failNextTitle')}
            />
          </View>
          <Typography variant="caption" tone="secondary" style={styles.desc}>
            {t('dashboard:simulationSheet.failNextDesc')}
          </Typography>
        </Surface>

        <Surface
          variant="recessed"
          padding="md"
          radius="md"
          style={styles.rowCard}
        >
          <View style={[styles.rowHeader, { flexDirection: rowDirection }]}>
            <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
              <AlertTriangle size={16} color={theme.colors.statusError} />
              <Typography variant="subheadline">
                {t('dashboard:simulationSheet.alwaysFailTitle')}
              </Typography>
            </View>
            <Switch
              value={simulation.alwaysFailCommands}
              onValueChange={setAlwaysFailCommands}
              accentColor={theme.colors.statusError}
              accessibilityLabel={t('dashboard:simulationSheet.alwaysFailTitle')}
            />
          </View>
          <Typography variant="caption" tone="secondary" style={styles.desc}>
            {t('dashboard:simulationSheet.alwaysFailDesc')}
          </Typography>
        </Surface>

        <View style={styles.latencyBlock}>
          <View style={[styles.iconLabel, { flexDirection: rowDirection }]}>
            <Clock size={15} color={theme.colors.textSecondary} />
            <Typography variant="overline" tone="secondary">
              {t('dashboard:simulationSheet.latencyLabel')}
            </Typography>
          </View>
          <SegmentedControl
            options={latencyOptions}
            value={String(simulation.latencyMs)}
            onChange={(val) => setLatencyMs(Number(val))}
          />
        </View>

        <Button
          label={t('dashboard:simulationSheet.resetDemoBtn')}
          variant="secondary"
          icon={<RotateCcw size={15} color={theme.colors.textPrimary} />}
          onPress={() => {
            resetDeviceDemoData();
            onClose();
          }}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: 12,
  },
  rowCard: {
    gap: 6,
  },
  rowHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  iconLabel: {
    alignItems: 'center',
    gap: 8,
  },
  desc: {
    lineHeight: 17,
  },
  latencyBlock: {
    gap: 8,
    marginTop: 4,
    marginBottom: 4,
  },
});
