/**
 * Device Registry - Multi-device connection management
 *
 * Replaces singleton pattern to support multiple USB devices simultaneously.
 * Each device gets its own WebAdbConnection instance.
 */

import { WebAdbConnection, requestDevice, getDevices } from './connection';
import type { DeviceInfo, DeviceAssignment, BotMode, SlideConfig } from './types';

export class DeviceRegistry {
  private connections = new Map<string, WebAdbConnection>();
  private deviceInfoMap = new Map<string, DeviceInfo>();
  private assignments = new Map<string, Omit<DeviceAssignment, 'serial' | 'deviceInfo' | 'status'>>();
  private listeners = new Set<() => void>();

  /**
   * Connect to a new device (shows browser USB picker)
   */
  async connectDevice(): Promise<{ serial: string; info: DeviceInfo; connection: WebAdbConnection }> {
    const conn = new WebAdbConnection();
    // Pass already-connected serials so connect() skips them and picks a new device
    const existingSerials = Array.from(this.connections.keys());
    const info = await conn.connect(existingSerials);

    this.connections.set(info.serial, conn);
    this.deviceInfoMap.set(info.serial, info);
    this.notifyListeners();

    return { serial: info.serial, info, connection: conn };
  }

  /**
   * Disconnect a specific device
   */
  async disconnectDevice(serial: string): Promise<void> {
    const conn = this.connections.get(serial);
    if (conn) {
      await conn.disconnect();
      this.connections.delete(serial);
      this.deviceInfoMap.delete(serial);
      this.assignments.delete(serial);
      this.notifyListeners();
    }
  }

  /**
   * Get connection for a specific device
   */
  getConnection(serial: string): WebAdbConnection | undefined {
    return this.connections.get(serial);
  }

  /**
   * Get all connected devices
   */
  getConnectedDevices(): DeviceAssignment[] {
    const devices: DeviceAssignment[] = [];
    for (const [serial, info] of this.deviceInfoMap.entries()) {
      const conn = this.connections.get(serial);
      const assignment = this.assignments.get(serial);
      devices.push({
        serial,
        deviceInfo: info,
        botId: assignment?.botId,
        botName: assignment?.botName,
        mode: assignment?.mode,
        slideConfig: assignment?.slideConfig,
        status: conn?.isConnected ? (assignment?.botId ? 'running' : 'idle') : 'error',
      });
    }
    return devices;
  }

  /**
   * Assign a bot and mode to a device
   */
  assignBot(serial: string, botId: string, botName: string, mode: BotMode, slideConfig?: SlideConfig): void {
    this.assignments.set(serial, { botId, botName, mode, slideConfig });
    this.notifyListeners();
  }

  /**
   * Clear assignment from a device
   */
  clearAssignment(serial: string): void {
    this.assignments.delete(serial);
    this.notifyListeners();
  }

  /**
   * Get assignment for a device
   */
  getAssignment(serial: string): DeviceAssignment | undefined {
    const info = this.deviceInfoMap.get(serial);
    if (!info) return undefined;
    const assignment = this.assignments.get(serial);
    const conn = this.connections.get(serial);
    return {
      serial,
      deviceInfo: info,
      ...assignment,
      status: conn?.isConnected ? (assignment?.botId ? 'running' : 'idle') : 'error',
    };
  }

  /**
   * Check if a device is available (connected but not assigned)
   */
  isDeviceAvailable(serial: string): boolean {
    return this.connections.has(serial) && !this.assignments.has(serial);
  }

  /**
   * Get number of connected devices
   */
  get deviceCount(): number {
    return this.connections.size;
  }

  /**
   * Subscribe to changes
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const deviceRegistry = new DeviceRegistry();
