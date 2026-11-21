import type { IDeviceService } from './deviceService.interface';
import { hardwareDeviceService } from './hardwareDeviceService';
import { mockDeviceService } from './mockDeviceService';

export type DeviceTransportEnvironment = 'mock' | 'hardware';

let activeService: IDeviceService = mockDeviceService;

/**
 * Central service registry so UI components and stores remain completely
 * decoupled from whether commands execute against the local mock layer
 * or a real hardware transport.
 */
export function getDeviceService(): IDeviceService {
  return activeService;
}

export function setDeviceTransport(env: DeviceTransportEnvironment): void {
  activeService = env === 'hardware' ? hardwareDeviceService : mockDeviceService;
}
