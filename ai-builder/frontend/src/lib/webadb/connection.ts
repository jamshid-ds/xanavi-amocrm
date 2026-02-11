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
import api from '../api';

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
  private onDisconnectCallback?: () => void;
  private onReconnectCallback?: () => void;
  private _reconnecting: boolean = false;
  private _connecting: boolean = false;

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

    // USB disconnect detection
    navigator.usb.addEventListener('disconnect', (event: USBConnectionEvent) => {
      if (this.device && (this.device as any).raw === event.device) {
        console.log('[WebADB] USB device physically disconnected!');
        this.adb = null;
        this.onDisconnectCallback?.();
      }
    });

    // USB connect detection — auto-reconnect only for OUR device (check serial/vendor)
    navigator.usb.addEventListener('connect', (event: USBConnectionEvent) => {
      if (!this.adb && this.device) {
        // Only reconnect if the connected device matches our saved device
        const connectedDevice = event.device;
        const savedRaw = (this.device as any).raw as USBDevice | undefined;
        if (savedRaw &&
            connectedDevice.vendorId === savedRaw.vendorId &&
            connectedDevice.productId === savedRaw.productId) {
          console.log('[WebADB] Our USB device reconnected, attempting auto-reconnect...');
          this.attemptReconnect();
        } else {
          console.log('[WebADB] Different USB device connected, ignoring');
        }
      }
    });
  }

  /**
   * Force disconnect without async (for unload events)
   */
  private forceDisconnect(): void {
    if (this.adb) {
      try { this.adb.close(); } catch {}
      this.adb = null;
    }
    if (this.device) {
      try {
        const raw: USBDevice = (this.device as any).raw;
        if (raw?.opened) {
          // Release interfaces to free exclusive lock
          for (const config of raw.configurations) {
            for (const iface of config.interfaces) {
              if (iface.claimed) {
                try { raw.releaseInterface(iface.interfaceNumber); } catch {}
              }
            }
          }
          raw.close();
        }
      } catch {}
      this.device = null;
    }
    this._screenSize = null;
  }

  /**
   * Connect to a USB device with smart error recovery
   *
   * Strategy:
   * 1. Get device handle IMMEDIATELY (cached or picker) — picker needs user gesture
   * 2. USB connect (5s timeout) + ADB auth (30s timeout — user must tap "Allow" on phone)
   * 3. If fails → kill adb-server, fresh handle, retry once
   */
  async connect(excludeSerials?: string[]): Promise<DeviceInfo> {
    if (this._connecting) {
      throw new Error('Connection already in progress');
    }
    this._connecting = true;

    try {
      // Force-close any old ADB connection
      if (this.adb) {
        try { await this.adb.close(); } catch {}
        this.adb = null;
      }

      // Release USB interface on stale device handles (skip already-connected ones)
      await this.releaseAllStaleDevices(excludeSerials);
      await this.sleep(300);
      this.registerCleanup();

      const manager = getDeviceManager();

      // === Step 1: Get device handle IMMEDIATELY (before gesture expires) ===
      let device: AdbDaemonWebUsbDevice | undefined;

      // Try cached device first (no picker needed), skip already-connected serials
      try {
        const existing = await manager.getDevices();
        const available = excludeSerials?.length
          ? existing.filter(d => !excludeSerials.includes(d.serial))
          : existing;
        if (available.length > 0) {
          device = available[0];
          console.log('[WebADB] Found cached device:', device.serial);
        }
      } catch {}

      // No available cached device → show picker NOW (user gesture still valid)
      if (!device) {
        console.log('[WebADB] No cached device, showing picker...');
        device = await requestDevice();
        if (!device) {
          throw new Error('No device selected');
        }
        // If picked device is already connected, reject
        if (excludeSerials?.includes(device.serial)) {
          throw new Error('Bu qurilma allaqachon ulangan. Boshqa qurilma tanlang.');
        }
      }

      // === Step 2: Try connecting (USB + Auth) ===
      console.log('[WebADB] Attempt 1: connecting...');
      const result1 = await this.tryConnect(device);
      if (result1) return result1;

      // === Step 3: Kill ADB server, get fresh handle, retry once ===
      console.log('[WebADB] Attempt 1 failed. Killing ADB server and retrying...');
      try { await api.killAdbServer(); } catch {}
      await this.sleep(2000);

      // Get fresh device handle (skip already-connected serials)
      try {
        const fresh = await manager.getDevices();
        const available = excludeSerials?.length
          ? fresh.filter(d => !excludeSerials.includes(d.serial))
          : fresh;
        if (available.length > 0) {
          device = available[0];
          console.log('[WebADB] Got fresh handle:', device.serial);
        }
      } catch {}

      console.log('[WebADB] Attempt 2: connecting...');
      const result2 = await this.tryConnect(device);
      if (result2) return result2;

      // All attempts failed — release device to free USB lock
      if (device) await this.releaseDevice(device);
      this.device = null;
      throw new Error('Qurilmaga ulanib bo\'lmadi. USB kabelni tekshiring va qayta urinib ko\'ring.');
    } finally {
      this._connecting = false;
    }
  }

  /**
   * Release USB interface claim on a device (frees exclusive lock)
   * Tries to open the device first if needed (to release stale claims)
   */
  private async releaseDevice(device: AdbDaemonWebUsbDevice): Promise<void> {
    try {
      const raw: USBDevice = device.raw;
      if (!raw) return;
      // If device isn't open, try to open it so we can release interfaces
      if (!raw.opened) {
        try { await raw.open(); } catch { return; /* Can't open = can't release */ }
      }
      for (const config of raw.configurations) {
        for (const iface of config.interfaces) {
          if (iface.claimed) {
            try { await raw.releaseInterface(iface.interfaceNumber); } catch {}
          }
        }
      }
      try { await raw.close(); } catch {}
    } catch {}
  }

  /**
   * Release all stale device handles (free USB exclusive lock)
   */
  private async releaseAllStaleDevices(excludeSerials?: string[]): Promise<void> {
    try {
      const manager = getDeviceManager();
      const allDevices = await manager.getDevices();
      for (const d of allDevices) {
        // Don't release devices that are actively connected by other instances
        if (excludeSerials?.includes(d.serial)) {
          console.log(`[WebADB] Skipping release of active device: ${d.serial}`);
          continue;
        }
        await this.releaseDevice(d);
      }
    } catch {}
  }

  /**
   * Single connection attempt with SEPARATE timeouts:
   *  - USB connect: 5s (should be instant)
   *  - ADB authenticate: 30s (user may need to tap "Allow USB debugging" on phone)
   */
  private async tryConnect(device: AdbDaemonWebUsbDevice): Promise<DeviceInfo | null> {
    try {
      this.device = device;

      // === Phase 1: USB-level connection (should complete in < 2s) ===
      let connection;
      try {
        connection = await Promise.race([
          device.connect(),
          this.sleep(5000).then(() => { throw new Error('USB_CONNECT_TIMEOUT'); }),
        ]);
        console.log('[WebADB] USB interface claimed successfully');
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        console.log('[WebADB] USB connect failed:', msg);
        // Wait a moment for any background promise to settle, then release
        await this.sleep(500);
        await this.releaseDevice(device);
        return null;
      }

      // === Phase 2: ADB RSA authentication (may need user to tap phone) ===
      // This can take up to 30s if the phone shows "Allow USB debugging?" dialog
      console.log('[WebADB] Authenticating... (if phone shows a dialog, tap "Allow")');
      try {
        this.adb = await Promise.race([
          AdbDaemonTransport.authenticate({
            serial: device.serial,
            connection,
            credentialStore,
          }).then(transport => new Adb(transport)),
          this.sleep(30000).then(() => { throw new Error('AUTH_TIMEOUT'); }),
        ]);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg === 'AUTH_TIMEOUT') {
          console.log('[WebADB] Authentication timed out — phone may not have accepted USB debugging');
        } else {
          console.log('[WebADB] Authentication failed:', msg);
        }
        if (this.adb) {
          try { await this.adb.close(); } catch {}
          this.adb = null;
        }
        await this.releaseDevice(device);
        return null;
      }

      console.log('[WebADB] Connected and authenticated!');
      const info = await getDeviceInfo(this.adb!);
      this._screenSize = await getScreenSize(this.adb!);
      return info;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.log('[WebADB] tryConnect error:', msg);
      if (this.adb) {
        try { await this.adb.close(); } catch {}
        this.adb = null;
      }
      await this.releaseDevice(device);
      return null;
    }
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
        const raw: USBDevice = (this.device as any).raw;
        if (raw?.opened) {
          // Release all claimed interfaces FIRST (this releases the exclusive lock)
          for (const config of raw.configurations) {
            for (const iface of config.interfaces) {
              if (iface.claimed) {
                try {
                  await raw.releaseInterface(iface.interfaceNumber);
                  console.log(`[WebADB] Released interface ${iface.interfaceNumber}`);
                } catch {}
              }
            }
          }
          // Then close the device
          await raw.close();
          console.log('[WebADB] USB device closed');
        }
      } catch (e) {
        console.warn('[WebADB] Error closing USB device:', e);
      }
      this.device = null;
    }

    this._screenSize = null;
  }

  /**
   * Reconnect to a previously authorized device without showing USB picker
   */
  async reconnect(): Promise<boolean> {
    if (this._reconnecting) return false;
    this._reconnecting = true;

    const savedSerial = this.device?.serial;

    try {
      const manager = getDeviceManager();

      for (let attempt = 1; attempt <= 3; attempt++) {
        console.log(`[WebADB] Reconnect attempt ${attempt}/3...`);

        // Re-fetch devices on every attempt to get fresh handles
        const devices = await manager.getDevices();
        const target = (savedSerial
          ? devices.find(d => d.serial === savedSerial)
          : undefined) || devices[0];

        if (!target) {
          console.log('[WebADB] No authorized devices found, waiting...');
          await this.sleep(2000 * attempt);
          continue;
        }

        try {
          // Release any existing claims before reconnecting
          await this.releaseDevice(target);
          await this.sleep(500);

          // USB connect with 5s timeout (same as tryConnect)
          let connection;
          try {
            connection = await Promise.race([
              target.connect(),
              this.sleep(5000).then(() => { throw new Error('USB_CONNECT_TIMEOUT'); }),
            ]);
          } catch (e) {
            await this.sleep(500);
            await this.releaseDevice(target);
            throw e;
          }

          // ADB auth with 30s timeout (phone may need tap)
          try {
            this.adb = await Promise.race([
              AdbDaemonTransport.authenticate({
                serial: target.serial,
                connection,
                credentialStore,
              }).then(transport => new Adb(transport)),
              this.sleep(30000).then(() => { throw new Error('AUTH_TIMEOUT'); }),
            ]);
          } catch (e) {
            if (this.adb) { try { await this.adb.close(); } catch {} this.adb = null; }
            await this.releaseDevice(target);
            throw e;
          }

          this.device = target;
          this._screenSize = await getScreenSize(this.adb!);
          console.log('[WebADB] Reconnected successfully!');
          this.onReconnectCallback?.();
          return true;
        } catch (e) {
          const errMsg = e instanceof Error ? e.message : String(e);
          console.log(`[WebADB] Reconnect attempt ${attempt} failed:`, errMsg);
          if (this.adb) {
            try { await this.adb.close(); } catch {}
            this.adb = null;
          }
          // Release USB lock on failure
          await this.releaseDevice(target);
          // If device is busy, try killing ADB server
          if (errMsg.includes('in use') || errMsg.includes('busy') || errMsg.includes('transfer')) {
            console.log('[WebADB] Device busy during reconnect, killing ADB server...');
            try { await api.killAdbServer(); } catch {}
          }
          await this.sleep(1500 * attempt);
        }
      }
      return false;
    } finally {
      this._reconnecting = false;
    }
  }

  /**
   * Auto-reconnect triggered by USB connect event
   */
  private async attemptReconnect(): Promise<void> {
    await this.sleep(1000); // Wait for device to be fully ready
    const ok = await this.reconnect();
    if (!ok) {
      console.log('[WebADB] Auto-reconnect failed');
    }
  }

  /**
   * Register disconnect callback
   */
  onDisconnect(callback: () => void): void {
    this.onDisconnectCallback = callback;
  }

  /**
   * Register reconnect callback
   */
  onReconnect(callback: () => void): void {
    this.onReconnectCallback = callback;
  }

  /**
   * Run shell command with auto-retry on disconnect
   */
  async shell(command: string): Promise<string> {
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (!this.adb) {
        const ok = await this.reconnect();
        if (!ok) throw new Error('Device disconnected and reconnect failed');
      }
      try {
        return await runShellCommand(this.adb!, command);
      } catch (e) {
        const msg = String(e).toLowerCase();
        const isDisconnect = msg.includes('disconnect') || msg.includes('transfer') ||
          msg.includes('usb') || msg.includes('broken pipe') || msg.includes('not connected');
        if (isDisconnect && attempt < 2) {
          console.log('[WebADB] Shell failed (disconnect), attempting reconnect...');
          this.adb = null;
          continue;
        }
        throw e;
      }
    }
    throw new Error('Shell command failed after retries');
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
