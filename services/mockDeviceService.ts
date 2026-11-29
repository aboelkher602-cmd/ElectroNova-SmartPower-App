import { DEFAULT_SIMULATION_CONFIG } from '../constants/defaults';
import { translate } from '../i18n';
import type {
  CommandResult,
  DeviceInfo,
  SimulationConfig,
} from '../types';
import type {
  IDeviceService,
  OutletSyncSnapshot,
} from './deviceService.interface';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

/**
 * Local development data-layer implementation of IDeviceService.
 * Supports simulated network latency, offline mode, and deterministic
 * command failure testing without any real hardware dependency.
 */
class MockDeviceService implements IDeviceService {
  readonly mode = 'mock' as const;

  private shouldFail(simulation: SimulationConfig): {
    code: 'OFFLINE' | 'HARDWARE_REJECTED' | 'TIMEOUT';
    message: string;
  } | null {
    if (simulation.offlineMode) {
      return {
        code: 'OFFLINE',
        message: translate('common:errors.mockOffline'),
      };
    }

    if (simulation.alwaysFailCommands || simulation.failNextCommand) {
      return {
        code: 'HARDWARE_REJECTED',
        message: translate('common:errors.mockRejected'),
      };
    }

    return null;
  }

  async setOutletState(
    outletId: string,
    targetState: boolean,
    simulation: SimulationConfig = DEFAULT_SIMULATION_CONFIG
  ): Promise<CommandResult<{ outletId: string; isOn: boolean }>> {
    if (simulation.latencyMs > 0) {
      await sleep(simulation.latencyMs);
    }
    const timestamp = new Date().toISOString();

    const failure = this.shouldFail(simulation);
    if (failure) {
      return {
        ok: false,
        errorCode: failure.code,
        errorMessage: failure.message,
        timestamp,
      };
    }

    return {
      ok: true,
      data: { outletId, isOn: targetState },
      timestamp,
    };
  }

  async setMasterPower(
    targetState: boolean,
    eligibleOutletIds: string[],
    simulation: SimulationConfig = DEFAULT_SIMULATION_CONFIG
  ): Promise<CommandResult<{ updatedOutletIds: string[]; isOn: boolean }>> {
    if (simulation.latencyMs > 0) {
      await sleep(Math.round(simulation.latencyMs * 1.15));
    }
    const timestamp = new Date().toISOString();

    const failure = this.shouldFail(simulation);
    if (failure) {
      return {
        ok: false,
        errorCode: failure.code,
        errorMessage: failure.message,
        timestamp,
      };
    }

    return {
      ok: true,
      data: {
        updatedOutletIds: eligibleOutletIds,
        isOn: targetState,
      },
      timestamp,
    };
  }

  async syncDeviceState(
    currentStates: Record<string, boolean>,
    simulation: SimulationConfig = DEFAULT_SIMULATION_CONFIG
  ): Promise<CommandResult<OutletSyncSnapshot>> {
    if (simulation.latencyMs > 0) {
      await sleep(Math.round(simulation.latencyMs * 0.9));
    }
    const timestamp = new Date().toISOString();

    if (simulation.offlineMode) {
      return {
        ok: false,
        errorCode: 'OFFLINE',
        errorMessage: translate('common:errors.mockUnreachable'),
        timestamp,
      };
    }

    if (simulation.alwaysFailCommands || simulation.failNextCommand) {
      return {
        ok: false,
        errorCode: 'TIMEOUT',
        errorMessage: translate('common:errors.mockSyncTimeout'),
        timestamp,
      };
    }

    return {
      ok: true,
      data: {
        outletStates: { ...currentStates },
        syncedAt: timestamp,
      },
      timestamp,
    };
  }

  async getDeviceInfo(
    baseInfo: DeviceInfo,
    simulation: SimulationConfig = DEFAULT_SIMULATION_CONFIG
  ): Promise<CommandResult<DeviceInfo>> {
    await sleep(Math.min(200, simulation.latencyMs));
    const timestamp = new Date().toISOString();

    return {
      ok: true,
      data: {
        ...baseInfo,
        signalStrength: simulation.offlineMode ? 'Offline' : 'Excellent',
        transportMode: 'local-mock',
      },
      timestamp,
    };
  }
}

export const mockDeviceService: IDeviceService = new MockDeviceService();
