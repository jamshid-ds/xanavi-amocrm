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
   * Dump UI hierarchy XML with retry and validation
   */
  async dumpHierarchy(): Promise<string> {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await this.conn.shell('uiautomator dump /data/local/tmp/ui.xml');
        const xml = await this.conn.shell('cat /data/local/tmp/ui.xml');
        if (xml && xml.includes('<hierarchy') && xml.includes('</hierarchy>')) {
          return xml;
        }
        console.log(`[ADB] Invalid XML on attempt ${attempt}, retrying...`);
      } catch (e) {
        console.log(`[ADB] dumpHierarchy attempt ${attempt} failed:`, e instanceof Error ? e.message : e);
        if (attempt === 3) throw e;
      }
      await this.delay(1000);
    }
    throw new Error('Failed to dump UI hierarchy after 3 attempts');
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
    const startY = height * 0.65;
    const endY = height * 0.35;
    await this.swipe(centerX, startY, centerX, endY, 300);
  }

  /**
   * Swipe tab bar left to reveal hidden tabs (e.g. Общие on business accounts)
   * tabBarY should be passed dynamically from UI element detection
   */
  async swipeTabsLeft(tabBarY?: number): Promise<void> {
    const { width, height } = this.screenSize;
    const y = tabBarY ?? Math.round(height * 0.39);
    const startX = Math.round(width * 0.8);
    const endX = Math.round(width * 0.2);
    await this.swipe(startX, y, endX, y, 300);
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
   * Type text with human-like typing simulation
   * Shows typing indicator for realistic duration before sending
   */
  async typeText(text: string, simulateHuman: boolean = true): Promise<void> {
    if (!text || text.trim().length === 0) {
      console.log('[ADB] Empty text, skipping');
      return;
    }

    // Clean text: remove newlines, trim
    const cleanText = text.replace(/\n/g, ' ').replace(/\r/g, '').trim();

    console.log('[ADB] ========================================');
    console.log('[ADB] typeText called');
    console.log('[ADB] Original length:', text.length);
    console.log('[ADB] Clean length:', cleanText.length);
    console.log('[ADB] Text preview:', cleanText.substring(0, 80) + (cleanText.length > 80 ? '...' : ''));
    console.log('[ADB] Simulate human:', simulateHuman);
    console.log('[ADB] ========================================');

    if (cleanText.length === 0) {
      console.log('[ADB] Text is empty after cleaning, skipping');
      return;
    }

    // Simulate human typing if enabled
    if (simulateHuman) {
      await this.simulateTyping(cleanText.length);
    }

    // Now type the actual message
    await this.typeTextDirect(cleanText);
  }

  /**
   * Simulate human typing - shows typing indicator for realistic duration
   * Types dummy characters and deletes them to show "typing..."
   */
  private async simulateTyping(messageLength: number): Promise<void> {
    // Calculate realistic typing time
    // Average human types 200-300 characters per minute
    // We'll use 250 chars/min = ~4 chars/second
    // But we add some randomness and minimum time

    const charsPerSecond = 4 + Math.random() * 2; // 4-6 chars/sec
    const baseTimeMs = (messageLength / charsPerSecond) * 1000;

    // Add "thinking" time - reading the message before responding
    const thinkingTimeMs = 1000 + Math.random() * 2000; // 1-3 seconds

    // Minimum 2 seconds, maximum 15 seconds
    const typingTimeMs = Math.min(15000, Math.max(2000, baseTimeMs + thinkingTimeMs));

    console.log('[ADB] 🤖 Simulating human typing...');
    console.log(`[ADB] Message length: ${messageLength} chars`);
    console.log(`[ADB] Typing simulation: ${(typingTimeMs / 1000).toFixed(1)} seconds`);

    const startTime = Date.now();
    const dummyChars = '...';

    // Type and delete dummy chars to show typing indicator
    while (Date.now() - startTime < typingTimeMs) {
      // Type dummy characters
      await this.conn.shell('input text ...');
      await this.delay(800 + Math.random() * 400); // 0.8-1.2 sec

      // Delete them
      await this.conn.shell('input keyevent 67'); // DEL
      await this.conn.shell('input keyevent 67');
      await this.conn.shell('input keyevent 67');
      await this.delay(300 + Math.random() * 200);

      // Check if we've typed long enough
      if (Date.now() - startTime >= typingTimeMs) break;
    }

    // Small pause before typing real message
    await this.delay(200);
    console.log('[ADB] ✅ Typing simulation complete');
  }

  /**
   * Type text directly without simulation
   */
  private async typeTextDirect(text: string): Promise<void> {
    // Check if text contains non-ASCII characters (Cyrillic, etc.)
    const hasNonAscii = /[^\x00-\x7F]/.test(text);

    if (hasNonAscii) {
      console.log('[ADB] Text contains Cyrillic/Unicode characters');
      console.log('[ADB] Using ADBKeyboard for Unicode input...');

      try {
        await this.typeTextUnicode(text);
      } catch (e) {
        console.error('[ADB] ❌ Unicode input failed:', e);
        console.error('[ADB] ❌ ADBKeyboard o\'rnatilmagan!');
        throw e;
      }
    } else {
      console.log('[ADB] ASCII text, using standard input');
      await this.typeTextAscii(text);
    }
  }

  /**
   * Type ASCII text using standard ADB input
   */
  private async typeTextAscii(text: string): Promise<void> {
    console.log('[ADB] typeTextAscii called with:', text.substring(0, 50));
    console.log('[ADB] Text length:', text.length);

    if (!text || text.length === 0) {
      console.log('[ADB] Empty text in typeTextAscii, skipping');
      return;
    }

    // Method 1: Escape for shell and use input text
    const escaped = this.escapeForInputText(text);
    console.log('[ADB] Escaped text:', escaped.substring(0, 80));

    try {
      // Try without quotes first (most compatible)
      const cmd = `input text ${escaped}`;
      console.log('[ADB] Executing:', cmd.substring(0, 100));
      const result = await this.conn.shell(cmd);
      console.log('[ADB] ✅ ASCII text sent, result:', result || '(empty)');
      return;
    } catch (e) {
      console.log('[ADB] Method 1 failed:', e);
    }

    // Method 2: Character by character (slow but reliable)
    console.log('[ADB] Trying character-by-character input...');
    await this.typeCharByChar(text);
  }

  /**
   * Escape text for ADB input text command (without quotes)
   */
  private escapeForInputText(text: string): string {
    return text
      .split('')
      .map(char => {
        // Space is %s in input text
        if (char === ' ') return '%s';
        // These need escaping
        if ('\\"\`$&|;<>()[]{}#*?!\''.includes(char)) {
          return '\\' + char;
        }
        return char;
      })
      .join('');
  }

  /**
   * Type text character by character using key events
   * Slow but reliable for ASCII
   */
  private async typeCharByChar(text: string): Promise<void> {
    console.log('[ADB] typeCharByChar, length:', text.length);

    for (const char of text) {
      try {
        if (char === ' ') {
          await this.conn.shell('input keyevent 62'); // KEYCODE_SPACE
        } else if (char === '\n') {
          await this.conn.shell('input keyevent 66'); // KEYCODE_ENTER
        } else if (/[a-zA-Z0-9]/.test(char)) {
          // Simple alphanumeric - use input text
          await this.conn.shell(`input text ${char}`);
        } else {
          // Special char - try escaped
          const escaped = '\\' + char;
          await this.conn.shell(`input text ${escaped}`);
        }
        // Small delay between characters
        await this.delay(20);
      } catch (e) {
        console.log(`[ADB] Failed to type '${char}':`, e);
      }
    }
    console.log('[ADB] ✅ Character-by-character complete');
  }

  /**
   * Type Unicode text (Cyrillic, etc.)
   * Auto-enables ADBKeyboard as active IME, types text, then restores original IME.
   */
  private async typeTextUnicode(text: string): Promise<void> {
    console.log('[ADB] typeTextUnicode called, text length:', text.length);

    const ADB_KB_ID = 'com.android.adbkeyboard/.AdbIME';

    // Step 1: Check if ADBKeyboard is installed
    const installed = await this.conn.shell('pm list packages com.android.adbkeyboard');
    if (!installed.includes('com.android.adbkeyboard')) {
      console.error('[ADB] ADBKeyboard not installed!');
      throw new Error('ADBKeyboard o\'rnatilmagan. Telefonga ADBKeyboard.apk o\'rnating.');
    }

    // Step 2: Save current IME and switch to ADBKeyboard
    const originalIme = (await this.conn.shell('settings get secure default_input_method')).trim();
    console.log('[ADB] Current IME:', originalIme);

    if (originalIme !== ADB_KB_ID) {
      console.log('[ADB] Switching to ADBKeyboard...');
      await this.conn.shell(`ime enable ${ADB_KB_ID}`);
      await this.conn.shell(`ime set ${ADB_KB_ID}`);
      await this.delay(500);
    }

    let typed = false;

    // Method 1: ADB_INPUT_CHARS — most reliable for Unicode/Cyrillic
    // Sends Unicode code points as integer array, avoids all encoding issues
    try {
      const chars = Array.from(text);
      const CHUNK_SIZE = 50;

      for (let i = 0; i < chars.length; i += CHUNK_SIZE) {
        const chunk = chars.slice(i, i + CHUNK_SIZE);
        const charCodes = chunk.map(c => c.codePointAt(0)).join(',');
        const result = await this.conn.shell(
          `am broadcast -a ADB_INPUT_CHARS --eia chars '${charCodes}'`
        );
        console.log(`[ADB] CHARS chunk ${Math.floor(i / CHUNK_SIZE) + 1} result:`, result?.substring(0, 80));
        if (!result || !result.includes('result=0')) {
          throw new Error('ADB_INPUT_CHARS failed');
        }
        if (i + CHUNK_SIZE < chars.length) {
          await this.delay(50);
        }
      }
      typed = true;
      console.log('[ADB] Sent via ADBKeyboard (CHARS method)');
    } catch (e) {
      console.log('[ADB] ADB_INPUT_CHARS error:', e);
    }

    // Method 2 fallback: ADB_INPUT_B64 — no quotes around base64!
    if (!typed) {
      try {
        const base64Text = this.textToBase64(text);
        console.log('[ADB] Trying B64 fallback:', base64Text.substring(0, 40) + '...');
        const result = await this.conn.shell(
          `am broadcast -a ADB_INPUT_B64 --es msg ${base64Text}`
        );
        console.log('[ADB] B64 result:', result);
        if (result && result.includes('result=0')) {
          typed = true;
          console.log('[ADB] Sent via ADBKeyboard (B64 method)');
        }
      } catch (e) {
        console.log('[ADB] ADB_INPUT_B64 error:', e);
      }
    }

    // Step 4: Restore original IME (wrapped in try/catch to not lose typed status)
    if (originalIme && originalIme !== ADB_KB_ID && originalIme !== 'null') {
      try {
        console.log('[ADB] Restoring original IME:', originalIme);
        await this.conn.shell(`ime set ${originalIme}`);
      } catch (e) {
        console.log('[ADB] Failed to restore IME (ADBKeyboard may stay active):', e);
      }
    }

    if (!typed) {
      throw new Error('ADBKeyboard broadcast failed — text not typed');
    }
  }

  /**
   * Convert text to Base64 (UTF-8)
   */
  private textToBase64(text: string): string {
    try {
      // Browser method: encode to UTF-8, then to base64
      const utf8Bytes = new TextEncoder().encode(text);
      const binaryString = Array.from(utf8Bytes)
        .map(byte => String.fromCharCode(byte))
        .join('');
      return btoa(binaryString);
    } catch (e) {
      // Fallback
      return btoa(unescape(encodeURIComponent(text)));
    }
  }

  /**
   * Test typing - for debugging
   * Call this to verify basic text input works
   */
  async testTyping(): Promise<void> {
    console.log('[ADB] ========== TEST TYPING ==========');

    // Test 1: Simple letters
    console.log('[ADB] Test 1: Simple letters "abc"');
    try {
      await this.conn.shell('input text abc');
      console.log('[ADB] ✅ Test 1 passed');
    } catch (e) {
      console.log('[ADB] ❌ Test 1 failed:', e);
    }
    await this.delay(500);

    // Test 2: With space
    console.log('[ADB] Test 2: With space "a%sb"');
    try {
      await this.conn.shell('input text a%sb');
      console.log('[ADB] ✅ Test 2 passed');
    } catch (e) {
      console.log('[ADB] ❌ Test 2 failed:', e);
    }
    await this.delay(500);

    // Test 3: Numbers
    console.log('[ADB] Test 3: Numbers "123"');
    try {
      await this.conn.shell('input text 123');
      console.log('[ADB] ✅ Test 3 passed');
    } catch (e) {
      console.log('[ADB] ❌ Test 3 failed:', e);
    }
    await this.delay(500);

    // Test 4: Using keyevent for space
    console.log('[ADB] Test 4: Keyevent SPACE');
    try {
      await this.conn.shell('input keyevent 62');
      console.log('[ADB] ✅ Test 4 passed');
    } catch (e) {
      console.log('[ADB] ❌ Test 4 failed:', e);
    }

    console.log('[ADB] ========== TEST COMPLETE ==========');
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
