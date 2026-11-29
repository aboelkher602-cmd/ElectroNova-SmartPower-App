import type {
  CommandResult,
  DeviceInfo,
  SimulationConfig,
} from '../types';

export interface OutletSyncSnapshot {
  outletStates: Record<string, boolean>;
  syncedAt: string;
}

/**
 * Clean transport-agnostic contract between the UI/State layer
 * and the underlying power strip communication implementation.
 *
 * UI components never interact with mock/hardware implementations directly;
 * they dispatch intents through the controller/store which delegates to an IDeviceService.
 */
export interface IDeviceService {
  readonly mode: 'mock' | 'hardware';

  /** Toggle a single outlet channel to the target boolean state */
  setOutletState(
    outletId: string,
    targetState: boolean,
    simulation?: SimulationConfig
  ): Promise<CommandResult<{ outletId: string; isOn: boolean }>>;

  /** Apply master power state across all eligible outlets */
  setMasterPower(
    targetState: boolean,
    eligibleOutletIds: string[],
    simulation?: SimulationConfig
  ): Promise<CommandResult<{ updatedOutletIds: string[]; isOn: boolean }>>;

  /** Fetch / synchronize latest device state from strip */
  syncDeviceState(
    currentStates: Record<string, boolean>,
    simulation?: SimulationConfig,
    options?: { manual?: boolean }
  ): Promise<CommandResult<OutletSyncSnapshot>>;

  /** Retrieve device metadata & connection status */
  getDeviceInfo(
    baseInfo: DeviceInfo,
    simulation?: SimulationConfig
  ): Promise<CommandResult<DeviceInfo>>;
}
