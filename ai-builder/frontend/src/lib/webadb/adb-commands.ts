/**
 * ADB Shell Commands for UI Automation
 *
 * Wraps raw ADB shell commands for Android UI automation
 * No atx-agent required - uses native Android commands
 */

import type { WebAdbConnection } from './connection';
import type { ScreenSize } from './types';

/**
 * Key codes for Android input events
 */
export const KeyCode = {
  BACK: 4,
  HOME: 3,
  MENU: 82,
  ENTER: 66,
  DEL: 67,
  VOLUME_UP: 24,
  VOLUME_DOWN: 25,
  POWER: 26,
  TAB: 61,
  SPACE: 62,
  ESCAPE: 111,
} as const;

/**
 * ADB Commands class for UI automation
 */
export class AdbCommands {
  private conn: WebAdbConnection;
  private _screenSize: ScreenSize | null = null;

  constructor(connection: WebAdbConnection) {
    this.conn = connection;
  }

  /**
   * Get screen size (cached)
   */
  get screenSize(): ScreenSize {
    if (!this._screenSize) {
      this._screenSize = this.conn.screenSize || { width: 1080, height: 1920 };
    }
    return this._screenSize;
  }

  // ==================== APP MANAGEMENT ====================

  /**
   * Start an app
   */
  async startApp(packageName: string, activity?: string): Promise<void> {
    if (activity) {
      await this.conn.shell(`am start -n ${packageName}/${activity}`);
    } else {
      await this.conn.shell(`monkey -p ${packageName} -c android.intent.category.LAUNCHER 1`);
    }
  }

  /**
   * Stop an app
   */
  async stopApp(packageName: string): Promise<void> {
    await this.conn.shell(`am force-stop ${packageName}`);
  }

  /**
   * Check if app is running in foreground
   */
  async getCurrentApp(): Promise<string> {
    // Try multiple methods to detect foreground app
    try {
      // Method 1: mResumedActivity (Android 10+)
      const output1 = await this.conn.shell(
        'dumpsys activity activities | grep -E "mResumedActivity|topResumedActivity"'
      );
      if (output1) {
        const match = output1.match(/([a-zA-Z0-9_.]+)\/[a-zA-Z0-9_.]+/);
        if (match) return match[1];
      }
    } catch (e) {
      // Ignore
    }

    try {
      // Method 2: mCurrentFocus (older method)
      const output2 = await this.conn.shell(
        'dumpsys window windows | grep -E "mCurrentFocus|mFocusedApp"'
      );
      if (output2) {
        const match = output2.match(/([a-zA-Z0-9_.]+)\/[a-zA-Z0-9_.]+/);
        if (match) return match[1];
      }
    } catch (e) {
      // Ignore
    }

    return '';
  }

  /**
   * Check if specific app is in foreground
   */
  async isAppForeground(packageName: string): Promise<boolean> {
    const current = await this.getCurrentApp();
    console.log('[ADB] Current foreground app:', current);
    return current.includes(packageName);
  }

  // ==================== UI HIERARCHY ====================

  /**
   * Dump UI hierarchy XML
   */
  async dumpHierarchy(): Promise<string> {
    // Dump to temp file, then read it
    await this.conn.shell('uiautomator dump /data/local/tmp/ui.xml');
    const xml = await this.conn.shell('cat /data/local/tmp/ui.xml');
    return xml;
  }

  // ==================== INPUT EVENTS ====================

  /**
   * Tap at coordinates
   */
  async tap(x: number, y: number): Promise<void> {
    await this.conn.shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
  }

  /**
   * Long press at coordinates
   */
  async longPress(x: number, y: number, durationMs: number = 500): Promise<void> {
    await this.conn.shell(
      `input swipe ${Math.round(x)} ${Math.round(y)} ${Math.round(x)} ${Math.round(y)} ${durationMs}`
    );
  }

  /**
   * Swipe from one point to another
   */
  async swipe(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    durationMs: number = 300
  ): Promise<void> {
    await this.conn.shell(
      `input swipe ${Math.round(fromX)} ${Math.round(fromY)} ${Math.round(toX)} ${Math.round(toY)} ${durationMs}`
    );
  }

  /**
   * Scroll down (swipe up)
   */
  async scrollDown(): Promise<void> {
    const { width, height } = this.screenSize;
    const centerX = width / 2;
    const startY = height * 0.75;
    const endY = height * 0.35;
    await this.swipe(centerX, startY, centerX, endY, 300);
  }

  /**
   * Scroll up (swipe down)
   */
  async scrollUp(): Promise<void> {
    const { width, height } = this.screenSize;
    const centerX = width / 2;
    const startY = height * 0.35;
    const endY = height * 0.75;
    await this.swipe(centerX, startY, centerX, endY, 300);
  }

  /**
   * Press a key
   */
  async pressKey(keyCode: number): Promise<void> {
    await this.conn.shell(`input keyevent ${keyCode}`);
  }

  /**
   * Press Back button
   */
  async pressBack(): Promise<void> {
    await this.pressKey(KeyCode.BACK);
  }

  /**
   * Press Home button
   */
  async pressHome(): Promise<void> {
    await this.pressKey(KeyCode.HOME);
  }

  /**
   * Press Enter
   */
  async pressEnter(): Promise<void> {
    await this.pressKey(KeyCode.ENTER);
  }

  /**
   * Type text
   * Note: input text doesn't work well with special characters
   */
  async typeText(text: string): Promise<void> {
    // Escape special characters for shell
    const escaped = text
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/'/g, "\\'")
      .replace(/\$/g, '\\$')
      .replace(/`/g, '\\`')
      .replace(/\s/g, '%s'); // Spaces need special handling

    await this.conn.shell(`input text "${escaped}"`);
  }

  /**
   * Type text using clipboard (better for complex text)
   * This method is more reliable for non-ASCII characters
   */
  async typeTextViaClipboard(text: string): Promise<void> {
    // Use am broadcast to set clipboard
    const base64Text = btoa(unescape(encodeURIComponent(text)));
    await this.conn.shell(
      `am broadcast -a clipper.set -e text "${base64Text}" --ez base64 true 2>/dev/null || input text "${text.replace(/\s/g, '%s')}"`
    );
  }

  /**
   * Clear text in focused input field
   */
  async clearText(length: number = 100): Promise<void> {
    // Move to end and delete
    await this.conn.shell(`input keyevent KEYCODE_MOVE_END`);
    for (let i = 0; i < length; i++) {
      await this.pressKey(KeyCode.DEL);
    }
  }

  // ==================== SCREEN ====================

  /**
   * Wake up screen
   */
  async wakeUp(): Promise<void> {
    await this.conn.shell('input keyevent KEYCODE_WAKEUP');
  }

  /**
   * Turn off screen
   */
  async sleep(): Promise<void> {
    await this.conn.shell('input keyevent KEYCODE_SLEEP');
  }

  /**
   * Check if screen is on
   */
  async isScreenOn(): Promise<boolean> {
    const output = await this.conn.shell('dumpsys power | grep "Display Power"');
    return output.includes('state=ON');
  }

  /**
   * Unlock screen (swipe up)
   */
  async unlockScreen(): Promise<void> {
    await this.wakeUp();
    await this.delay(500);
    const { width, height } = this.screenSize;
    await this.swipe(width / 2, height * 0.8, width / 2, height * 0.2, 300);
  }

  // ==================== SCREENSHOT ====================

  /**
   * Take screenshot and return as base64
   */
  async takeScreenshot(): Promise<string> {
    // Take screenshot to file
    await this.conn.shell('screencap -p /data/local/tmp/screen.png');
    // Read as base64
    const base64 = await this.conn.shell('base64 /data/local/tmp/screen.png');
    return base64.replace(/\s/g, '');
  }

  // ==================== UTILITIES ====================

  /**
   * Wait for specified milliseconds
   */
  async delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Wait for app to be in foreground
   */
  async waitForApp(packageName: string, timeoutMs: number = 10000): Promise<boolean> {
    const startTime = Date.now();
    while (Date.now() - startTime < timeoutMs) {
      if (await this.isAppForeground(packageName)) {
        return true;
      }
      await this.delay(500);
    }
    return false;
  }
}
