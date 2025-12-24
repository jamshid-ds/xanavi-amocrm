/**
 * WebADB Connection Utilities
 *
 * Handles USB device connection via WebUSB API
 * Uses @yume-chan/adb for ADB protocol implementation
 */

import { Adb, AdbDaemonTransport } from '@yume-chan/adb';
import { AdbDaemonWebUsbDeviceManager, AdbDaemonWebUsbDevice } from '@yume-chan/adb-daemon-webusb';
import AdbWebCredentialStore from '@yume-chan/adb-credential-web';
import type { DeviceInfo, ScreenSize } from './types';

// Credential store for RSA keys (persisted in IndexedDB)
const credentialStore = new AdbWebCredentialStore('Instagram Bot');

// Device manager singleton
let deviceManager: AdbDaemonWebUsbDeviceManager | undefined;

/**
 * Check if WebUSB is supported
 */
export function isWebUsbSupported(): boolean {
  return typeof navigator !== 'undefined' &&
         'usb' in navigator &&
         AdbDaemonWebUsbDeviceManager.BROWSER !== undefined;
}

/**
 * Get the device manager instance
 */
function getDeviceManager(): AdbDaemonWebUsbDeviceManager {
  if (!deviceManager) {
    deviceManager = AdbDaemonWebUsbDeviceManager.BROWSER;
  }
  if (!deviceManager) {
    throw new Error('WebUSB is not supported in this browser');
  }
  return deviceManager;
}

/**
 * Request access to a USB device (shows browser picker)
 */
export async function requestDevice(): Promise<AdbDaemonWebUsbDevice | undefined> {
  const manager = getDeviceManager();

  // Request device with ADB interface filter
  const device = await manager.requestDevice();
  return device;
}

/**
 * Get list of already authorized devices
 */
export async function getDevices(): Promise<AdbDaemonWebUsbDevice[]> {
  const manager = getDeviceManager();
  return await manager.getDevices();
}

/**
 * Connect to a device and authenticate
 */
export async function connectDevice(device: AdbDaemonWebUsbDevice): Promise<Adb> {
  // Create connection
  const connection = await device.connect();

  // Authenticate with device
  const transport = await AdbDaemonTransport.authenticate({
    serial: device.serial,
    connection,
    credentialStore,
  });

  // Create Adb instance
  const adb = new Adb(transport);

  return adb;
}

/**
 * Get device info
 */
export async function getDeviceInfo(adb: Adb): Promise<DeviceInfo> {
  // Get device properties using Adb.getProp
  const model = await adb.getProp('ro.product.model');
  const product = await adb.getProp('ro.product.name');
  const device = await adb.getProp('ro.product.device');

  return {
    serial: adb.serial || 'unknown',
    model: model || 'Unknown',
    product: product || 'Unknown',
    device: device || 'Unknown',
    transportId: '',
  };
}

/**
 * Get screen size
 */
export async function getScreenSize(adb: Adb): Promise<ScreenSize> {
  const output = await runShellCommand(adb, 'wm size');
  // Parse "Physical size: 1080x2400"
  const match = output.match(/(\d+)x(\d+)/);
  if (match) {
    return {
      width: parseInt(match[1], 10),
      height: parseInt(match[2], 10),
    };
  }
  return { width: 1080, height: 1920 }; // Default
}

/**
 * Run a shell command and return output as text
 */
export async function runShellCommand(adb: Adb, command: string): Promise<string> {
  // Use noneProtocol.spawnWaitText for simple commands
  const output = await adb.subprocess.noneProtocol.spawnWaitText(command);
  return output.trim();
}

/**
 * Run a shell command without waiting for output
 */
export async function runShellCommandNoWait(adb: Adb, command: string): Promise<void> {
  await adb.subprocess.noneProtocol.spawn(command);
}

/**
 * Disconnect from device
 */
export async function disconnectDevice(adb: Adb): Promise<void> {
  try {
    await adb.close();
  } catch (e) {
    console.warn('Error closing ADB connection:', e);
  }
}

/**
 * WebADB Connection class for managing a single device connection
 */
export class WebAdbConnection {
  private adb: Adb | null = null;
  private device: AdbDaemonWebUsbDevice | null = null;
  private _screenSize: ScreenSize | null = null;
  private cleanupRegistered: boolean = false;

  get isConnected(): boolean {
    return this.adb !== null;
  }

  get screenSize(): ScreenSize | null {
    return this._screenSize;
  }

  /**
   * Register cleanup handlers for page unload
   */
  private registerCleanup(): void {
    if (this.cleanupRegistered || typeof window === 'undefined') return;

    this.cleanupRegistered = true;

    // Cleanup on page unload
    window.addEventListener('beforeunload', () => {
      this.forceDisconnect();
    });

    // Cleanup on visibility change (tab switch)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && this.adb) {
        console.log('[WebADB] Tab hidden, keeping connection...');
      }
    });
  }

  /**
   * Force disconnect without async (for unload events)
   */
  private forceDisconnect(): void {
    if (this.adb) {
      try {
        this.adb.close();
      } catch (e) {
        // Ignore
      }
      this.adb = null;
    }
    if (this.device) {
      try {
        // Close raw USB device
        (this.device as any).raw?.close?.();
      } catch (e) {
        // Ignore
      }
      this.device = null;
    }
    this._screenSize = null;
  }

  /**
   * Request and connect to a device with automatic retry
   */
  async connect(): Promise<DeviceInfo> {
    const MAX_RETRIES = 3;
    const RETRY_DELAY = 1500;

    // First, disconnect any existing connection
    await this.disconnect();
    await this.sleep(500);

    // Try to get already authorized device first
    const manager = getDeviceManager();
    let device: AdbDaemonWebUsbDevice | undefined;

    try {
      const existingDevices = await manager.getDevices();
      if (existingDevices.length > 0) {
        device = existingDevices[0];
        console.log('[WebADB] Found existing authorized device:', device.serial);
      }
    } catch (e) {
      console.log('[WebADB] Could not get existing devices:', e);
    }

    // If no existing device, request new one
    if (!device) {
      device = await requestDevice();
    }

    if (!device) {
      throw new Error('No device selected');
    }

    // Try to connect with retries
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      console.log(`[WebADB] Connection attempt ${attempt}/${MAX_RETRIES}...`);

      // Close any existing raw connection first
      try {
        (device as any).raw?.close?.();
      } catch (e) {
        // Ignore
      }

      await this.sleep(300);

      this.device = device;
      this.registerCleanup();

      try {
        // Try to connect
        const connection = await device.connect();

        // Authenticate
        this.adb = await AdbDaemonTransport.authenticate({
          serial: device.serial,
          connection,
          credentialStore,
        }).then(transport => new Adb(transport));

        // Success!
        console.log('[WebADB] Connected successfully!');

        // Get device info
        const info = await getDeviceInfo(this.adb!);

        // Get screen size
        this._screenSize = await getScreenSize(this.adb!);

        return info;

      } catch (e) {
        lastError = e instanceof Error ? e : new Error(String(e));
        console.log(`[WebADB] Attempt ${attempt} failed:`, lastError.message);

        // Clean up failed connection
        if (this.adb) {
          try { await this.adb.close(); } catch (_) {}
          this.adb = null;
        }

        // If "already in use" error, wait longer before retry
        if (lastError.message.includes('in use') || lastError.message.includes('busy')) {
          console.log('[WebADB] Device busy, waiting before retry...');
          await this.sleep(RETRY_DELAY * 2);
        } else if (attempt < MAX_RETRIES) {
          await this.sleep(RETRY_DELAY);
        }
      }
    }

    // All retries failed
    this.device = null;

    const errorMsg = lastError?.message || 'Unknown error';
    if (errorMsg.includes('in use') || errorMsg.includes('busy')) {
      throw new Error('Qurilma band. Terminal da "adb kill-server" buyrug\'ini bajaring va qayta urinib ko\'ring.');
    }

    throw new Error(`Connection failed: ${errorMsg}`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Disconnect from device
   */
  async disconnect(): Promise<void> {
    if (this.adb) {
      try {
        await this.adb.close();
      } catch (e) {
        console.warn('[WebADB] Error closing ADB:', e);
      }
      this.adb = null;
    }

    if (this.device) {
      try {
        // Try to close raw USB device to release it
        const raw = (this.device as any).raw;
        if (raw && typeof raw.close === 'function') {
          await raw.close();
        }
      } catch (e) {
        console.warn('[WebADB] Error closing USB device:', e);
      }
      this.device = null;
    }

    this._screenSize = null;
  }

  /**
   * Run shell command
   */
  async shell(command: string): Promise<string> {
    if (!this.adb) {
      throw new Error('Not connected to device');
    }
    return runShellCommand(this.adb, command);
  }

  /**
   * Run shell command without waiting
   */
  async shellNoWait(command: string): Promise<void> {
    if (!this.adb) {
      throw new Error('Not connected to device');
    }
    return runShellCommandNoWait(this.adb, command);
  }

  /**
   * Get the raw Adb instance
   */
  getAdb(): Adb | null {
    return this.adb;
  }
}

// Export singleton instance
export const webAdbConnection = new WebAdbConnection();
