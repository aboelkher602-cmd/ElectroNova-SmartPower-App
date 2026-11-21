import type { CommandResult, DeviceInfo } from '../types';
import { deviceRepository, type DeviceRepository } from './deviceRepository';
import type {
  IDeviceService,
  OutletSyncSnapshot,
} from './deviceService.interface';

/**
 * Production hardware transport service backed by DeviceRepository and
 * DeviceConnectionService (MQTT over WSS / Secure Backend Bridge).
 *
 * Never fakes or optimistically confirms commands: every action delegates
 * to DeviceRepository, awaiting actual hardware acknowledgment.
 */
export class HardwareDeviceService implements IDeviceService {
  readonly mode = 'hardware' as const;
  private repository: DeviceRepository;

  constructor(repository: DeviceRepository = deviceRepository) {
    this.repository = repository;
  }

  async setOutletState(
    outletId: string,
    targetState: boolean
  ): Promise<CommandResult<{ outletId: string; isOn: boolean }>> {
    return this.repository.setOutletState(outletId, targetState);
  }

  async setMasterPower(
    targetState: boolean,
    eligibleOutletIds: string[]
  ): Promise<CommandResult<{ updatedOutletIds: string[]; isOn: boolean }>> {
    return this.repository.setMasterPower(targetState, eligibleOutletIds);
  }

  async syncDeviceState(): Promise<CommandResult<OutletSyncSnapshot>> {
    return this.repository.syncDeviceState();
  }

  async getDeviceInfo(baseInfo: DeviceInfo): Promise<CommandResult<DeviceInfo>> {
    return this.repository.getDeviceInfo(baseInfo);
  }
}

export const hardwareDeviceService: IDeviceService =
  new HardwareDeviceService();
