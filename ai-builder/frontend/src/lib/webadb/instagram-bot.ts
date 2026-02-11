/**
 * Instagram Bot - WebADB Implementation
 *
 * Port of instagram_bot.py to TypeScript
 * Uses raw ADB shell commands (no atx-agent required)
 */

import { WebAdbConnection } from './connection';
import { AdbCommands } from './adb-commands';
import {
  parseElements,
  findByResourceId,
  findByTextContains,
  findClickableWithText,
  parseCheckboxes,
  parseAllChats,
  parseUnreadChats,
  readChatMessages,
  readChatDateSeparators,
  parseTimeFromDesc,
  getOpenChatUsername,
  type ChatItem,
  type ChatMessage,
} from './ui-parser';
import type { BotState, BotStatus, UIElement, DeviceInfo, BotMode, SlideConfig } from './types';
import { botLogger } from './logger';
import api from '../api';

const INSTAGRAM_PACKAGE = 'com.instagram.android';

// ==================== SCREEN STATE ENUM ====================
type ScreenState =
  | 'home'
  | 'dm_osnovnie'
  | 'dm_obshie'
  | 'dm_scrolled'
  | 'chat'
  | 'chat_request'
  | 'zaprosie'
  | 'zaprosie_select'
  | 'zaprosie_dialog'
  | 'zaprosie_empty'
  | 'reels'
  | 'unexpected';

export interface InstagramBotConfig {
  botId: string;
  botName?: string;
  deviceInfo?: DeviceInfo;
  maxScrollAttempts?: number;
  maxDays?: number;
  pauseMinutes?: number;

  // Bot settings
  priorityMode?: 'priority' | 'sequential'; // priority = respond to returning users first
  simulateTyping?: boolean; // show typing indicator before sending

  // Mode settings
  mode?: BotMode;           // 'realtime' or 'dm_slide'
  slideConfig?: SlideConfig; // date range for DM slide
  pollingInterval?: number;  // ms between polling (default 20000)

  onStatusChange?: (state: BotState) => void;
  onLog?: (message: string) => void;
  generateResponse?: (message: string, username: string, conversationId?: string) => Promise<string | null>;
}

export class InstagramBot {
  private conn: WebAdbConnection;
  private cmd: AdbCommands;
  private config: InstagramBotConfig;
  private state: BotState;
  private shouldRun: boolean = false;
  private newlyAcceptedUsers: Set<string> = new Set();
  private abortController: AbortController | null = null;

  // Track users we've responded to (for priority mode)
  private respondedUsers: Set<string> = new Set();
  // Track username → conversationId (loaded from DB, includes slide conversations)
  private userConversationIds: Map<string, string> = new Map();

  // State tracking
  private lastDmTab: ScreenState = 'dm_osnovnie';

  constructor(connection: WebAdbConnection, config: InstagramBotConfig) {
    this.conn = connection;
    this.cmd = new AdbCommands(connection);
    this.config = {
      maxScrollAttempts: 20,
      maxDays: 7,
      pauseMinutes: 15,
      priorityMode: 'priority',
      simulateTyping: true,
      mode: 'realtime',
      pollingInterval: 20000,
      ...config,
    };
    this.state = {
      status: 'disconnected',
      currentStep: '',
      messagesSent: 0,
      currentCycle: 0,
    };
  }

  // ==================== STATE MANAGEMENT ====================

  private updateState(updates: Partial<BotState>) {
    this.state = { ...this.state, ...updates, lastActivity: new Date() };
    this.config.onStatusChange?.(this.state);
  }

  private log(message: string) {
    console.log(`[InstagramBot] ${message}`);
    this.config.onLog?.(message);
  }

  private async delay(ms: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(resolve, ms);

      // Check if we should abort — { once: true } prevents listener accumulation (memory leak)
      if (this.abortController) {
        this.abortController.signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          reject(new Error('Bot stopped'));
        }, { once: true });
      }

      // Also check shouldRun flag
      if (!this.shouldRun) {
        clearTimeout(timeout);
        reject(new Error('Bot stopped'));
      }
    });
  }

  /**
   * Check if bot should continue running
   */
  private checkShouldRun(): void {
    if (!this.shouldRun) {
      throw new Error('Bot stopped by user');
    }
  }

  // ==================== SCREEN STATE IDENTIFICATION ====================

  /**
   * Identify current screen state from XML dump.
   * Architecture-based: uses tab_bar selected state as primary signal.
   *
   * Tab bar structure:
   *   feed_tab    → HOME     (selected=false always on home, detect by content)
   *   clips_tab   → REELS
   *   direct_tab  → DM pages (selected=true when on DM)
   *   search_tab  → Search
   *   profile_tab → Profile
   *
   * Full-screen views (CHAT, ZAPROSIE) have NO tab_bar.
   * ViewPager WARNING: DM elements remain in XML on other tabs.
   */
  private identifyState(xml: string): ScreenState {
    if (!xml.includes('com.instagram.android')) {
      this.log('[STATE] Instagram not in XML → unexpected');
      return 'unexpected';
    }

    // Collect all resource-ids (short form)
    const rids = new Set<string>();
    const ridRegex = /resource-id="([^"]*)"/g;
    let match: RegExpExecArray | null;
    while ((match = ridRegex.exec(xml)) !== null) {
      const rid = match[1];
      if (rid) {
        const short = rid.includes('/') ? rid.split('/').pop()! : rid;
        rids.add(short);
      }
    }

    const has = (name: string) => rids.has(name);

    // Detect tab bar and which tab is selected
    const hasTabBar = has('tab_bar');
    let selectedTab: string | null = null;

    if (hasTabBar) {
      const tabNames = ['feed_tab', 'clips_tab', 'direct_tab', 'search_tab', 'profile_tab'];
      // Parse elements to check selected attribute on tab elements
      const elements = parseElements(xml);
      for (const el of elements) {
        const short = el.resourceId.includes('/') ? el.resourceId.split('/').pop()! : el.resourceId;
        if (tabNames.includes(short) && el.selected) {
          selectedTab = short.replace('_tab', '');
          break;
        }
      }
    }

    this.log(`[STATE] tab_bar=${hasTabBar}, selected_tab=${selectedTab}`);

    // LAYER 2: Full-screen overlays
    if (has('dialog_container')) {
      if (has('igds_alert_dialog_headline') || has('igds_alert_dialog_primary_button') || has('igds_alert_dialog_secondary_button')) {
        return 'zaprosie_dialog';
      }
    }

    // LAYER 3: Full-screen views (NO tab_bar)
    if (!hasTabBar) {
      if (has('thread_fragment_container')) {
        if (has('message_composer_bar') || has('row_thread_composer_edittext')) return 'chat';
        if (has('banner_container') || has('disabled_composer_text_container')) return 'chat_request';
        return 'chat';
      }
      if (has('empty_state_view_root')) return 'zaprosie_empty';
      if (has('toggle_redesign')) return 'zaprosie_select';

      // Check for zaprosie text directly (attribute order in XML varies:
      // sometimes text="..." comes before resource-id="...", breaking regex)
      // Use content-desc which is always present alongside text
      if (xml.includes('Запросы на переписку')) {
        this.log('[STATE] Found "Запросы на переписку" text → zaprosie');
        return 'zaprosie';
      }
      if (xml.includes('text="Выбрано:')) {
        this.log('[STATE] Found "Выбрано:" text → zaprosie_select');
        return 'zaprosie_select';
      }

      // Check action_bar_container as fallback (any Instagram full-screen page)
      if (has('action_bar_container') || has('action_bar_title')) {
        // Extract title text using parseElements (order-independent)
        const elements = parseElements(xml);
        for (const el of elements) {
          const rid = el.resourceId.includes('/') ? el.resourceId.split('/').pop()! : el.resourceId;
          if (rid === 'action_bar_title' && el.text) {
            this.log(`[STATE] action_bar_title text="${el.text}"`);
            if (el.text.includes('Запрос') || el.text.includes('запрос')) return 'zaprosie';
            if (el.text.includes('Выбрано')) return 'zaprosie_select';
          }
        }
      }

      this.log(`[STATE] No tab_bar, no known pattern → unexpected`);
      return 'unexpected';
    }

    // LAYER 4: Tab-based views
    if (selectedTab === 'direct') {
      // Detect pill tab
      const pill = this.detectDmPill(xml);
      if (pill === 'obshie') return 'dm_obshie';
      if (pill === 'osnovnie') return 'dm_osnovnie';
      // Scrolled — use last known
      if (this.lastDmTab === 'dm_obshie' || this.lastDmTab === 'dm_osnovnie') {
        return this.lastDmTab;
      }
      return 'dm_scrolled';
    }

    // HOME: feed_tab never gets selected=true
    if (selectedTab === null) {
      if (has('title_logo') || has('main_feed_action_bar') ||
          has('reels_tray_container') || has('row_feed_view_group_buttons')) {
        return 'home';
      }
      if (has('feed_tab')) return 'home';
    }
    if (selectedTab === 'feed') return 'home';

    // REELS
    if (selectedTab === 'clips') return 'reels';
    if (has('clips_viewer') || has('reel_viewer')) return 'reels';

    // Other tabs (search, profile) → unexpected
    this.log(`[STATE] tab=${selectedTab} → unexpected`);
    return 'unexpected';
  }

  /**
   * Detect which DM pill tab is selected (Основные/Общие)
   */
  private detectDmPill(xml: string): string | null {
    // Use parseElements for attribute-order-independent detection
    const elements = parseElements(xml);
    for (const el of elements) {
      const rid = el.resourceId.includes('/') ? el.resourceId.split('/').pop()! : el.resourceId;
      if (rid === 'inbox_header_pill_text' && el.selected && el.text) {
        const text = el.text.toLowerCase();
        this.log(`[STATE] pill selected: "${el.text}"`);
        if (text.includes('общ') || text.includes('general')) return 'obshie';
        if (text.includes('основн') || text.includes('primary')) return 'osnovnie';
      }
    }
    return null;
  }

  /**
   * Verify current state matches expected. Returns [ok, xml].
   */
  private async expectState(expected: ScreenState, xml?: string): Promise<[boolean, string]> {
    if (!xml) xml = await this.dumpUI();
    const current = this.identifyState(xml);

    if (current === expected) {
      this.log(`✓ STATE=${current}`);
      return [true, xml];
    }

    // DM scrolled → accept if tracked tab matches
    if (current === 'dm_scrolled' && (expected === 'dm_obshie' || expected === 'dm_osnovnie')) {
      if (this.lastDmTab === expected) {
        this.log(`✓ STATE=${current} (tracked=${expected})`);
        return [true, xml];
      }
    }

    this.log(`✗ STATE MISMATCH: expected=${expected}, actual=${current}`);
    return [false, xml];
  }

  /**
   * Verify state, retry once, then hard restart if needed.
   */
  private async expectOrRecover(expected: ScreenState): Promise<[boolean, string]> {
    let [ok, xml] = await this.expectState(expected);
    if (ok) return [true, xml];

    // Retry after 2 sec (loading/transition)
    this.log('⏳ Retrying after 2 sec...');
    await this.delay(2000);
    [ok, xml] = await this.expectState(expected);
    if (ok) return [true, xml];

    // Hard restart
    this.log('🔄 Restarting Instagram...');
    await this.cmd.stopApp(INSTAGRAM_PACKAGE);
    await this.delay(2000);
    await this.cmd.startApp(INSTAGRAM_PACKAGE);
    await this.delay(4000);

    // Navigate to expected state
    if (expected === 'home') {
      return this.expectState('home');
    }

    // For DM states: go HOME → tap DM tab
    const homeXml = await this.dumpUI();
    const homeElements = parseElements(homeXml);
    const dmTab = this.findMessagesIcon(homeElements);
    if (dmTab) {
      await this.tapElement(dmTab, 2000);
      this.lastDmTab = 'dm_osnovnie';
    }

    [ok, xml] = await this.expectState(expected);
    if (ok) return [true, xml];

    // Accept any DM state if we wanted a DM state
    const dmStates: ScreenState[] = ['dm_osnovnie', 'dm_obshie', 'dm_scrolled'];
    if (dmStates.includes(expected)) {
      const current = this.identifyState(xml);
      if (dmStates.includes(current)) {
        this.log(`✓ Accepted ${current} instead of ${expected}`);
        return [true, xml];
      }
    }

    this.log('❌ Recovery failed!');
    return [false, xml];
  }

  // ==================== APP MANAGEMENT ====================

  private async startInstagram(): Promise<boolean> {
    this.log('Starting Instagram...');
    this.updateState({ currentStep: 'Starting Instagram...' });

    // Stop first for clean start
    try {
      await this.cmd.stopApp(INSTAGRAM_PACKAGE);
      await this.delay(1000);
    } catch (e) {
      // Ignore
    }

    // Start Instagram
    await this.cmd.startApp(INSTAGRAM_PACKAGE);
    await this.delay(4000); // Wait longer for app to fully load

    // Try to verify Instagram is open
    for (let attempt = 0; attempt < 3; attempt++) {
      this.log(`Verifying Instagram (attempt ${attempt + 1}/3)...`);

      // Method 1: Check foreground app
      if (await this.cmd.isAppForeground(INSTAGRAM_PACKAGE)) {
        this.log('Instagram opened successfully (foreground check)');
        botLogger.logAppOpened();
        return true;
      }

      // Method 2: Check UI dump for Instagram elements
      try {
        const xml = await this.dumpUI();
        if (xml.includes('com.instagram.android') ||
            xml.includes('instagram') ||
            xml.includes('Direct') ||
            xml.includes('Reels')) {
          this.log('Instagram opened successfully (UI check)');
          botLogger.logAppOpened();
          return true;
        }
      } catch (e) {
        this.log(`UI dump failed: ${e}`);
      }

      await this.delay(2000);
    }

    this.log('Failed to verify Instagram after 3 attempts');
    botLogger.logError('Failed to open Instagram');
    return false;
  }

  private async closeInstagram(): Promise<void> {
    this.log('Closing Instagram...');
    await this.cmd.stopApp(INSTAGRAM_PACKAGE);
    botLogger.logAppClosed();
  }

  // ==================== UI DUMP ====================

  private async dumpUI(): Promise<string> {
    try {
      return await this.cmd.dumpHierarchy();
    } catch (e) {
      this.log('UI dump failed, waiting for reconnect...');
      this.updateState({ status: 'paused', currentStep: 'Connection lost, reconnecting...' });

      // Wait up to 30 seconds for reconnect
      for (let i = 0; i < 6; i++) {
        await this.delay(5000);
        if (this.conn.isConnected) {
          this.log('Reconnected! Resuming...');
          this.updateState({ status: 'running' });
          return await this.cmd.dumpHierarchy();
        }
      }
      throw new Error('Connection lost and could not recover');
    }
  }

  // ==================== ELEMENT FINDERS ====================

  private findMessagesIcon(elements: UIElement[]): UIElement | undefined {
    // 1. By resource ID
    let found = findByResourceId(elements, 'inbox');
    if (found) {
      this.log(`[NAV] Found DM icon by rid=inbox @ (${found.bounds.centerX},${found.bounds.centerY})`);
      return found;
    }

    found = findByResourceId(elements, 'direct_tab');
    if (found) {
      this.log(`[NAV] Found DM icon by rid=direct_tab @ (${found.bounds.centerX},${found.bounds.centerY})`);
      return found;
    }

    // 2. By content-desc
    const keywords = ['сообщен', 'message', 'direct', 'inbox', 'непрочитан'];
    for (const kw of keywords) {
      found = findByTextContains(elements, kw);
      if (found) {
        this.log(`[NAV] Found DM icon by keyword="${kw}" @ (${found.bounds.centerX},${found.bounds.centerY}) desc="${found.contentDesc}"`);
        return found;
      }
    }

    this.log(`[NAV] DM icon NOT FOUND among ${elements.length} elements`);
    return undefined;
  }

  private findRequestsButton(elements: UIElement[]): UIElement | undefined {
    // By inbox_header_pill + "запрос"
    for (const el of elements) {
      if (el.resourceId.includes('inbox_header_pill')) {
        const text = (el.text + el.contentDesc).toLowerCase();
        if (text.includes('запрос') || text.includes('request')) {
          return el;
        }
      }
    }

    // By content containing unread requests
    for (const el of elements) {
      const text = (el.text + el.contentDesc).toLowerCase();
      if (text.includes('непрочитанн') && text.includes('запрос')) {
        return el;
      }
    }

    return findClickableWithText(elements, 'запрос');
  }

  private findSelectButton(elements: UIElement[]): UIElement | undefined {
    return (
      findClickableWithText(elements, 'выбрать') ||
      findClickableWithText(elements, 'select') ||
      findClickableWithText(elements, 'несколько')
    );
  }

  private findAcceptButton(elements: UIElement[]): UIElement | undefined {
    // By resource ID
    const found = findByResourceId(elements, 'permissions_choice_button_right');
    if (found) return found;

    // By text
    return (
      findClickableWithText(elements, 'принять') ||
      findClickableWithText(elements, 'accept')
    );
  }

  private findObshiyButton(elements: UIElement[]): UIElement | undefined {
    // By resource ID (secondary button in dialog)
    const found = findByResourceId(elements, 'igds_alert_dialog_secondary_button');
    if (found) return found;

    return (
      findClickableWithText(elements, 'общие') ||
      findClickableWithText(elements, 'general')
    );
  }

  private findObshiyTab(elements: UIElement[]): UIElement | undefined {
    // By inbox_header_pill + "общ"
    for (const el of elements) {
      if (el.resourceId.includes('inbox_header_pill')) {
        const text = (el.text + el.contentDesc).toLowerCase();
        if (text.includes('общ') || text.includes('general')) {
          return el;
        }
      }
    }

    return undefined;
  }

  /**
   * Navigate to Общие tab, swiping tab bar left if it's off-screen
   * (business accounts have extra "Из рекламы" tab pushing Общие off-screen)
   */
  private async navigateToObshiyTab(): Promise<boolean> {
    for (let attempt = 0; attempt <= 3; attempt++) {
      const xml = await this.dumpUI();
      const elements = parseElements(xml);
      const obshiyTab = this.findObshiyTab(elements);

      if (obshiyTab) {
        this.log('Tapping Общие tab...');
        await this.tapElement(obshiyTab, 2000, 'obshiy_tab');
        this.lastDmTab = 'dm_obshie';
        return true;
      }

      if (attempt < 3) {
        // Detect tab bar Y dynamically from any visible pill tab element
        const tabBarY = this.detectTabBarY(elements);
        this.log(`Общие not found, swiping tabs left (${attempt + 1}/3) at y=${tabBarY}...`);
        await this.cmd.swipeTabsLeft(tabBarY);
        await this.delay(1000);
      }
    }

    this.log('WARNING: Общие tab not found after swiping');
    return false;
  }

  /**
   * Detect tab bar Y position dynamically from UI elements.
   * Looks for inbox_header_pill elements and returns their centerY.
   * Falls back to percentage-based calculation if not found.
   */
  private detectTabBarY(elements: UIElement[]): number {
    // Look for any inbox_header_pill (Основные, Общие, Из рекламы tabs)
    for (const el of elements) {
      if (el.resourceId.includes('inbox_header_pill')) {
        return el.bounds.centerY;
      }
    }
    // Fallback: tab bar is typically ~39% from top on Instagram DM screen
    const height = this.cmd.screenSize.height;
    return Math.round(height * 0.39);
  }

  private findTextInput(elements: UIElement[]): UIElement | undefined {
    return findByResourceId(elements, 'row_thread_composer_edittext');
  }

  private findSendButton(elements: UIElement[]): UIElement | undefined {
    const found = findByResourceId(elements, 'send_button');
    if (found) return found;

    return findClickableWithText(elements, 'отправить');
  }

  private findBackButton(elements: UIElement[]): UIElement | undefined {
    return findByResourceId(elements, 'action_bar_button_back');
  }

  /**
   * Find a priority chat - a responded user who sent a new message
   */
  private async findPriorityChat(): Promise<ChatItem | null> {
    const xml = await this.dumpUI();
    const { unread } = parseUnreadChats(xml, this.config.maxDays!);

    // Find first unread chat from a user we've already responded to
    for (const chat of unread) {
      if (this.respondedUsers.has(chat.username)) {
        return chat;
      }
    }

    return null;
  }

  // ==================== ACTIONS ====================

  private async tapElement(element: UIElement, delayMs: number = 1000, elementName?: string): Promise<void> {
    const name = elementName || element.resourceId || element.text || 'unknown';
    this.log(`TAP: ${name} @ (${element.bounds.centerX}, ${element.bounds.centerY}) [${element.bounds.x1},${element.bounds.y1}-${element.bounds.x2},${element.bounds.y2}]`);
    botLogger.logTap(name, element.bounds.centerX, element.bounds.centerY);
    await this.cmd.tap(element.bounds.centerX, element.bounds.centerY);
    await this.delay(delayMs);
  }

  private async selectAllCheckboxes(): Promise<boolean> {
    this.log('Selecting all checkboxes...');
    this.updateState({ currentStep: 'Selecting requests...' });

    let totalSelected = 0;
    let scrollCount = 0;
    let noNewFoundCount = 0;
    const seenUsernames = new Set<string>();

    while (scrollCount < this.config.maxScrollAttempts!) {
      scrollCount++;

      const xml = await this.dumpUI();
      const checkboxes = parseCheckboxes(xml);
      const unchecked = checkboxes.filter((cb) => !cb.checked);
      const newUnchecked = unchecked.filter((cb) => !seenUsernames.has(cb.username));

      if (newUnchecked.length === 0) {
        noNewFoundCount++;
        if (noNewFoundCount >= 2) {
          this.log('All checkboxes selected!');
          break;
        }
        await this.cmd.scrollDown();
        await this.delay(1000);
        continue;
      }

      noNewFoundCount = 0;

      for (const cb of newUnchecked) {
        await this.cmd.tap(cb.coords.x, cb.coords.y);
        await this.delay(500);
        totalSelected++;
        seenUsernames.add(cb.username);
        this.newlyAcceptedUsers.add(cb.username);
      }

      await this.cmd.scrollDown();
      await this.delay(1000);
    }

    this.log(`Total selected: ${totalSelected}`);
    return totalSelected > 0;
  }

  private async sendMessage(messageText: string, username?: string): Promise<boolean> {
    this.log('========================================');
    this.log('📤 sendMessage called');
    this.log(`👤 Username: ${username || 'unknown'}`);
    this.log(`📝 Message length: ${messageText?.length || 0}`);
    this.log(`📝 Message preview: ${messageText?.substring(0, 100) || '(empty)'}${(messageText?.length || 0) > 100 ? '...' : ''}`);
    this.log('========================================');

    if (!messageText || messageText.trim().length === 0) {
      this.log('❌ Empty message, skipping');
      botLogger.logError('Empty message', { username });
      return false;
    }

    const xml = await this.dumpUI();
    const elements = parseElements(xml);
    const input = this.findTextInput(elements);

    if (!input) {
      this.log('❌ Text input not found');
      botLogger.logError('Text input not found', { username });
      return false;
    }

    this.log('✅ Text input found, tapping...');

    // Tap input
    await this.tapElement(input, 500, 'text_input');

    // Type message (with or without human-like simulation)
    this.log('⌨️ Typing message...');
    await this.cmd.typeText(messageText, this.config.simulateTyping);
    this.log('✅ typeText completed');
    await this.delay(500);

    // Find send button
    this.log('🔍 Looking for send button...');
    const xmlAfter = await this.dumpUI();
    const elementsAfter = parseElements(xmlAfter);
    const sendBtn = this.findSendButton(elementsAfter);

    if (sendBtn) {
      this.log('✅ Send button found, tapping...');
      await this.tapElement(sendBtn, 500, 'send_button');
    } else {
      this.log('⚠️ Send button not found, pressing Enter...');
      await this.cmd.pressEnter();
    }

    await this.delay(1000);
    this.log('✅ Message sent!');
    botLogger.logMessageSent(username || 'unknown', messageText);
    return true;
  }

  // ==================== MAIN FLOW ====================

  /**
   * Legacy run() — kept for backward compatibility.
   * New code should use runLoop() → runRealtimeMode().
   */
  async run(): Promise<boolean> {
    this.abortController = new AbortController();
    this.shouldRun = true;
    try {
      await this.runRealtimeMode();
      return true;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.includes('stopped')) {
        this.log(`Error: ${msg}`);
        this.updateState({ status: 'error', error: msg });
      }
      return false;
    }
  }

  /**
   * Run continuous loop - mode depends on config.mode
   */
  async runLoop(): Promise<void> {
    const MAX_RECONNECT = 3;
    let reconnectCount = 0;

    this.abortController = new AbortController();
    this.shouldRun = true;

    // Clear responded users from previous sessions
    this.respondedUsers.clear();
    this.newlyAcceptedUsers.clear();

    // Register connection callbacks
    this.conn.onDisconnect(() => {
      this.log('USB device disconnected');
    });
    this.conn.onReconnect(() => {
      this.log('USB device reconnected');
    });

    // Start logging session
    botLogger.startSession(
      this.config.botId,
      this.config.botName || 'Instagram Bot',
      {
        model: this.config.deviceInfo?.model || 'Unknown',
        serial: this.config.deviceInfo?.serial || 'Unknown'
      }
    );

    try {
      while (reconnectCount < MAX_RECONNECT && this.shouldRun) {
        try {
          if (this.config.mode === 'dm_slide') {
            await this.runSlideMode();
          } else {
            await this.runRealtimeMode();
          }
          break; // Normal exit
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          const isConnectionError = msg.includes('disconnect') || msg.includes('Connection lost') ||
            msg.includes('Not connected') || msg.includes('USBDevice') || msg.includes('reconnect failed');

          if (isConnectionError && this.shouldRun) {
            reconnectCount++;
            this.log(`Connection error (${reconnectCount}/${MAX_RECONNECT}), waiting for recovery...`);
            this.updateState({ status: 'paused', currentStep: `Reconnecting (${reconnectCount}/${MAX_RECONNECT})...` });

            const recovered = await this.waitForReconnect(30000);
            if (recovered) {
              this.log('Connection recovered, restarting bot...');
              continue;
            }
          }

          // Non-recoverable or max retries reached
          this.log(`Fatal error: ${msg}`);
          this.updateState({ status: 'error', error: msg });
          break;
        }
      }
    } finally {
      this.updateState({ status: 'stopped', currentStep: 'Stopped' });
      this.log('Bot stopped.');
      botLogger.endSession();
    }
  }

  private async waitForReconnect(timeoutMs: number): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (this.conn.isConnected) return true;
      await this.delay(2000);
    }
    return false;
  }

  /**
   * Real-time mode: Instagram opens ONCE, then loops:
   *   Phase A (every 10 min): Accept requests → track in DB
   *   Phase B: Respond to newly accepted users in Общие
   *   Phase C: Poll Общие for unread from ALL known users (every 20s)
   */
  private async runRealtimeMode(): Promise<void> {
    this.log('=== REALTIME MODE ===');
    this.updateState({ status: 'running', currentStep: 'Starting realtime mode...' });

    // Step 1: Open Instagram (ONCE for the entire session)
    this.checkShouldRun();
    if (!(await this.startInstagram())) {
      throw new Error('Failed to open Instagram');
    }
    await this.delay(2000);

    // Step 2: Load known users from DB (including conversationIds for slide follow-ups)
    await this.refreshUsersFromDb();

    // Step 3: Navigate to DM (with retry — sometimes first tap doesn't register)
    let navigatedToDm = false;
    for (let navAttempt = 1; navAttempt <= 3 && !navigatedToDm; navAttempt++) {
      this.checkShouldRun();
      let xml = await this.dumpUI();
      let state = this.identifyState(xml);

      // Already on DM?
      if (state === 'dm_osnovnie' || state === 'dm_obshie' || state === 'dm_scrolled') {
        this.log(`Already on DM (${state})`);
        this.lastDmTab = state === 'dm_obshie' ? 'dm_obshie' : 'dm_osnovnie';
        navigatedToDm = true;
        break;
      }

      let elements = parseElements(xml);
      const messagesIcon = this.findMessagesIcon(elements);
      if (!messagesIcon) {
        this.log(`DM icon not found (attempt ${navAttempt}/3), waiting...`);
        await this.delay(3000);
        continue;
      }
      await this.tapElement(messagesIcon, 3000, 'messages_icon');

      // Check if we arrived
      xml = await this.dumpUI();
      state = this.identifyState(xml);
      if (state === 'dm_osnovnie' || state === 'dm_obshie' || state === 'dm_scrolled') {
        this.lastDmTab = state === 'dm_obshie' ? 'dm_obshie' : 'dm_osnovnie';
        navigatedToDm = true;
      } else {
        this.log(`Tap didn't navigate to DM (state=${state}), retry ${navAttempt}/3...`);
      }
    }
    if (!navigatedToDm) {
      throw new Error('Cannot reach DM list after 3 attempts');
    }

    // Main loop
    const REQUEST_CHECK_INTERVAL = 10 * 60 * 1000; // 10 minutes
    const USER_REFRESH_INTERVAL = 2 * 60 * 1000;   // 2 minutes — pick up new slide recipients
    let lastRequestCheck = 0; // 0 forces first check immediately
    let lastUserRefresh = Date.now(); // just loaded above
    let cycle = 0;

    while (this.shouldRun) {
      cycle++;
      botLogger.setCycle(cycle);
      this.updateState({ currentCycle: cycle });
      const now = Date.now();

      // === PHASE A: Accept new requests (every 10 min) ===
      if (now - lastRequestCheck >= REQUEST_CHECK_INTERVAL) {
        lastRequestCheck = now;
        this.log(`\n=== PHASE A: Check requests (cycle ${cycle}) ===`);

        const newUsers = await this.checkAndAcceptRequests();

        // === PHASE B: Respond to newly accepted users ===
        if (newUsers.length > 0) {
          this.log(`\n=== PHASE B: Respond to ${newUsers.length} new users ===`);
          await this.ensureOnObshie();
          await this.scrollToTop();
          await this.delay(1000);

          for (const username of newUsers) {
            this.checkShouldRun();
            await this.respondToUserInObshie(username);
          }
        }
      }

      // Periodic DB refresh — pick up new slide recipients from parallel DM Slide device
      if (now - lastUserRefresh >= USER_REFRESH_INTERVAL) {
        lastUserRefresh = now;
        await this.refreshUsersFromDb();
      }

      // === PHASE C: Poll Общие for unread from ALL known users ===
      this.log(`\n--- Poll ${cycle} ---`);
      await this.ensureOnObshie();
      await this.scrollToTop();
      await this.delay(1000);

      let xml = await this.dumpUI();
      const state = this.identifyState(xml);
      const dmStates: ScreenState[] = ['dm_obshie', 'dm_osnovnie', 'dm_scrolled'];

      if (!dmStates.includes(state)) {
        this.log(`[POLL] Not on DM list (state=${state}), recovering...`);
        const [ok] = await this.expectOrRecover('dm_obshie');
        if (!ok) {
          this.log('[POLL] Recovery failed, restarting Instagram...');
          await this.startInstagram();
          await this.delay(3000);
          xml = await this.dumpUI();
          const elements = parseElements(xml);
          const dmTab = this.findMessagesIcon(elements);
          if (dmTab) {
            await this.tapElement(dmTab, 2000);
            this.lastDmTab = 'dm_osnovnie';
          }
          continue;
        }
        xml = await this.dumpUI();
      }

      const allChats = parseAllChats(xml);
      const unreadChats = allChats.filter(c =>
        c.isUnread && this.respondedUsers.has(c.username)
      );

      if (unreadChats.length > 0) {
        this.log(`[POLL] ${unreadChats.length} unread from known users`);
        for (const chat of unreadChats) {
          this.checkShouldRun();
          await this.processUnreadChat(chat);
        }
      } else {
        this.log('[POLL] No unread messages');
      }

      // Wait before next poll
      const pollMs = this.config.pollingInterval || 20_000;
      this.updateState({ currentStep: `Monitoring... (next check in ${pollMs / 1000}s)` });
      try {
        await this.interruptibleWait(pollMs);
      } catch {
        break;
      }
    }
  }

  // ==================== REALTIME HELPERS ====================

  /**
   * Load/refresh known users from DB (respondedUsers + conversationIds).
   * Called at startup and periodically to pick up new slide recipients.
   */
  private async refreshUsersFromDb(): Promise<void> {
    try {
      const result = await api.getInstagramUsers(this.config.botId);
      let newCount = 0;
      for (const u of result.users) {
        if (!this.respondedUsers.has(u.instagram_username)) {
          newCount++;
        }
        this.respondedUsers.add(u.instagram_username);
        // Load conversation_id (may have been created by slide mode)
        if (u.conversation_id) {
          this.userConversationIds.set(u.instagram_username, u.conversation_id);
        }
      }
      this.log(`DB refresh: ${this.respondedUsers.size} users, ${this.userConversationIds.size} conversations${newCount > 0 ? ` (+${newCount} new)` : ''}`);
    } catch (e) {
      this.log(`Failed to load users from DB: ${e}`);
    }
  }

  /**
   * Phase A: Navigate to Основные → Запросы → select all → accept → Общие
   * Returns list of newly accepted usernames.
   */
  private async checkAndAcceptRequests(): Promise<string[]> {
    this.updateState({ currentStep: 'Checking requests...' });
    this.newlyAcceptedUsers.clear();

    // Navigate to Основные tab
    await this.navigateToOsnovnieTab();
    await this.delay(1000);

    // Look for Запросы button
    let xml = await this.dumpUI();
    let elements = parseElements(xml);
    const requestsBtn = this.findRequestsButton(elements);

    if (!requestsBtn) {
      this.log('No requests button found — no pending requests');
      return [];
    }

    this.log('Found requests button, tapping...');
    await this.tapElement(requestsBtn, 2000);

    // Verify zaprosie screen
    xml = await this.dumpUI();
    let state = this.identifyState(xml);

    if (state === 'zaprosie_empty') {
      this.log('No pending requests');
      await this.cmd.pressBack();
      await this.delay(1500);
      return [];
    }

    if (state !== 'zaprosie') {
      this.log(`Expected zaprosie, got ${state}`);
      await this.cmd.pressBack();
      await this.delay(1500);
      return [];
    }

    // Tap "Выбрать" (Select)
    elements = parseElements(xml);
    const selectBtn = this.findSelectButton(elements);
    if (!selectBtn) {
      this.log('Select button not found');
      await this.cmd.pressBack();
      await this.delay(1500);
      return [];
    }

    await this.tapElement(selectBtn, 2000);

    // Verify zaprosie_select
    const [selectOk] = await this.expectState('zaprosie_select');
    if (!selectOk) {
      this.log('Failed to enter select mode');
      await this.cmd.pressBack();
      await this.delay(1500);
      return [];
    }

    // Select all checkboxes
    const hasSelected = await this.selectAllCheckboxes();
    if (!hasSelected) {
      this.log('No checkboxes selected');
      await this.cmd.pressBack();
      await this.delay(1500);
      await this.cmd.pressBack();
      await this.delay(1500);
      return [];
    }

    // Tap "Принять" (Accept)
    xml = await this.dumpUI();
    elements = parseElements(xml);
    const acceptBtn = this.findAcceptButton(elements);
    if (!acceptBtn) {
      this.log('Accept button not found');
      await this.cmd.pressBack();
      await this.delay(1500);
      return [];
    }

    await this.tapElement(acceptBtn, 2000);

    // Handle dialog: tap "Общие" to put accepted users in Общие tab
    xml = await this.dumpUI();
    state = this.identifyState(xml);

    if (state === 'zaprosie_dialog') {
      elements = parseElements(xml);
      const obshiyBtn = this.findObshiyButton(elements);
      if (obshiyBtn) {
        await this.tapElement(obshiyBtn, 2000);
      } else {
        this.log('Общие button not found in dialog, pressing back');
        await this.cmd.pressBack();
        await this.delay(1500);
      }
    }

    // Track accepted users in DB
    const accepted = Array.from(this.newlyAcceptedUsers);
    for (const username of accepted) {
      this.respondedUsers.add(username);
      try {
        await api.trackInstagramUser(this.config.botId, username, {
          lastMessageFrom: 'user',
        });
      } catch (e) {
        this.log(`[TRACK] Failed to track ${username}: ${e}`);
      }
    }

    this.log(`Accepted ${accepted.length} users: ${accepted.join(', ')}`);

    // Navigate back to DM list
    await this.cmd.pressBack();
    await this.delay(1500);

    // May need another back if still in requests
    xml = await this.dumpUI();
    state = this.identifyState(xml);
    if (state === 'zaprosie' || state === 'zaprosie_select' || state === 'zaprosie_empty') {
      await this.cmd.pressBack();
      await this.delay(1500);
    }

    return accepted;
  }

  /**
   * Navigate to Основные tab (first pill tab in DM)
   */
  private async navigateToOsnovnieTab(): Promise<boolean> {
    const xml = await this.dumpUI();
    const state = this.identifyState(xml);

    if (state === 'dm_osnovnie') return true;

    const elements = parseElements(xml);

    // Try to find Основные pill tab directly
    for (const el of elements) {
      if (el.resourceId.includes('inbox_header_pill')) {
        const text = (el.text + el.contentDesc).toLowerCase();
        if (text.includes('основн') || text.includes('primary')) {
          await this.tapElement(el, 2000, 'osnovnie_tab');
          this.lastDmTab = 'dm_osnovnie';
          return true;
        }
      }
    }

    // If on Общие or scrolled, swipe tabs right to reveal Основные
    const dmStates: ScreenState[] = ['dm_obshie', 'dm_scrolled'];
    if (dmStates.includes(state)) {
      const tabBarY = this.detectTabBarY(elements);
      const { width } = this.cmd.screenSize;
      // Swipe right (opposite direction of swipeTabsLeft)
      await this.cmd.swipe(Math.round(width * 0.2), tabBarY, Math.round(width * 0.8), tabBarY, 300);
      await this.delay(1000);

      const xml2 = await this.dumpUI();
      const elements2 = parseElements(xml2);
      for (const el of elements2) {
        if (el.resourceId.includes('inbox_header_pill')) {
          const text = (el.text + el.contentDesc).toLowerCase();
          if (text.includes('основн') || text.includes('primary')) {
            await this.tapElement(el, 2000, 'osnovnie_tab');
            this.lastDmTab = 'dm_osnovnie';
            return true;
          }
        }
      }
    }

    // Not on DM at all — try to recover
    if (!['dm_osnovnie', 'dm_obshie', 'dm_scrolled'].includes(state)) {
      const [ok] = await this.expectOrRecover('dm_osnovnie');
      return ok;
    }

    this.log('WARNING: Could not navigate to Основные tab');
    return false;
  }

  /**
   * Ensure we're on Общие tab
   */
  private async ensureOnObshie(): Promise<void> {
    const xml = await this.dumpUI();
    const state = this.identifyState(xml);

    if (state === 'dm_obshie') return;

    const dmStates: ScreenState[] = ['dm_osnovnie', 'dm_scrolled'];
    if (dmStates.includes(state)) {
      await this.navigateToObshiyTab();
      return;
    }

    // Not on DM at all — recover
    const [ok] = await this.expectOrRecover('dm_obshie');
    if (!ok) {
      // Try navigating from whatever DM state we ended up in
      await this.navigateToObshiyTab();
    }
  }

  /**
   * Phase B helper: find a specific user in Общие chat list, open, respond, go back
   */
  private async respondToUserInObshie(username: string): Promise<void> {
    this.log(`Looking for @${username} in Общие...`);
    this.updateState({ currentStep: `Responding to: @${username}` });

    // Scan visible chats (scroll down up to 5 times to find user)
    for (let scroll = 0; scroll < 5; scroll++) {
      const xml = await this.dumpUI();
      const allChats = parseAllChats(xml);

      const target = allChats.find(c => c.username === username);
      if (target) {
        // Found the user — process like an unread chat
        await this.processUnreadChat(target);
        // Navigate back to top of Общие for next user
        await this.scrollToTop();
        return;
      }

      if (scroll < 4) {
        await this.cmd.scrollDown();
        await this.delay(1000);
      }
    }

    this.log(`@${username} not found in Общие after scrolling`);
    await this.scrollToTop();
  }

  /**
   * Process a single unread chat: open, read, respond, go back
   */
  private async processUnreadChat(chat: ChatItem): Promise<void> {
    let username = chat.username;
    this.log(`\n── UNREAD: @${username} ──`);
    this.updateState({ currentStep: `Responding to: ${username}` });

    // Open chat
    botLogger.logChatOpened(username);
    await this.cmd.tap(chat.coords.x, chat.coords.y);
    await this.delay(2000);

    this.checkShouldRun();

    // Verify we're in a chat
    const chatXml = await this.dumpUI();
    const chatState = this.identifyState(chatXml);

    if (chatState === 'chat_request') {
      this.log('Request chat (not accepted) — skipping');
      await this.cmd.pressBack();
      await this.delay(1500);
      return;
    }

    if (chatState !== 'chat') {
      this.log(`Not in chat (state=${chatState}), going back`);
      await this.cmd.pressBack();
      await this.delay(1500);
      return;
    }

    // Verify username from chat header (protection against list reorder)
    const headerUsername = getOpenChatUsername(chatXml);
    if (headerUsername && headerUsername !== username) {
      this.log(`⚠️ USERNAME MISMATCH: expected @${username}, got @${headerUsername} — using actual`);
      username = headerUsername;
    }

    // Read messages (retry if 0 — chat content may still be loading)
    let messages = readChatMessages(chatXml);
    if (messages.length === 0) {
      for (let retry = 1; retry <= 3; retry++) {
        this.log(`Messages visible: 0, waiting for chat to load (retry ${retry}/3)...`);
        await this.delay(2000);
        const retryXml = await this.dumpUI();
        messages = readChatMessages(retryXml);
        if (messages.length > 0) break;
      }
    }
    this.log(`Messages visible: ${messages.length}`);

    if (messages.length > 0) {
      const lastMessage = messages[messages.length - 1];

      if (!lastMessage.isFromMe && this.config.generateResponse) {
        // Collect ALL user messages after bot's last response
        // This prevents losing context when user sends multiple messages (e.g. "Dostavka qancha" + "?")
        let lastBotIdx = -1;
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i].isFromMe) {
            lastBotIdx = i;
            break;
          }
        }
        const unreadUserMsgs = messages.slice(lastBotIdx + 1).filter(m => !m.isFromMe);
        const userText = unreadUserMsgs.map(m => m.text).join('\n');

        this.log(`Incoming (${unreadUserMsgs.length} msgs): "${userText.substring(0, 120)}"`);
        botLogger.logMessageReceived(username, userText);

        this.checkShouldRun();

        // Pass conversationId if available (e.g. from slide conversation seed)
        const existingConvId = this.userConversationIds.get(username);
        const startTime = Date.now();
        const response = await this.config.generateResponse(userText, username, existingConvId);
        const duration = Date.now() - startTime;

        if (response) {
          this.log(`AI response (${duration}ms): "${response.substring(0, 80)}"`);
          botLogger.logAiResponse(username, userText, response, duration);

          this.checkShouldRun();
          await this.sendMessage(response, username);
          this.respondedUsers.add(username);
          this.updateState({ messagesSent: this.state.messagesSent + 1 });

          // Track user in DB
          try {
            await api.trackInstagramUser(this.config.botId, username, {
              lastMessageFrom: 'bot',
            });
          } catch (e) {
            this.log(`[TRACK] Failed to track user: ${e}`);
          }
        } else {
          this.log('AI returned no response');
        }
      } else if (lastMessage.isFromMe) {
        this.log('Last message is ours — skipping');
      }
    }

    // Go back to DM list
    this.log('Going back...');
    botLogger.logChatClosed(username);
    await this.cmd.pressBack();
    await this.delay(1500);

    // Check if still in chat (keyboard might have closed)
    const afterBackXml = await this.dumpUI();
    const afterBackState = this.identifyState(afterBackXml);
    if (afterBackState === 'chat') {
      this.log('Still in chat (keyboard closed), pressing back again...');
      await this.cmd.pressBack();
      await this.delay(1500);
    }
  }

  /**
   * Scroll to top of the current list
   */
  private async scrollToTop(): Promise<void> {
    // Scroll up 3 times to reach the top
    for (let i = 0; i < 3; i++) {
      await this.cmd.scrollUp();
      await this.delay(500);
    }
  }

  // ==================== DM SLIDE MODE ====================

  /**
   * DM Slide mode: send promotional messages to old users
   */
  private async runSlideMode(): Promise<void> {
    const config = this.config.slideConfig;
    if (!config) {
      this.log('ERROR: No slide config provided');
      this.updateState({ status: 'error', error: 'No slide config' });
      return;
    }

    const dateFrom = new Date(config.dateFrom);
    // dateTo should be END of day (23:59:59), not midnight
    const dateTo = new Date(config.dateTo);
    dateTo.setHours(23, 59, 59, 999);

    this.log(`=== DM SLIDE MODE ===`);
    this.log(`Date range: ${config.dateFrom} → ${config.dateTo}`);
    this.log(`dateFrom=${dateFrom.toISOString()}, dateTo=${dateTo.toISOString()}`);
    this.log(`Now: ${new Date().toISOString()}`);
    this.updateState({ status: 'running', currentStep: 'Starting DM Slide...' });

    // Step 1: Open Instagram
    this.checkShouldRun();
    if (!(await this.startInstagram())) {
      throw new Error('Failed to open Instagram');
    }
    await this.delay(2000);

    // Step 2: Navigate to DM → Общие tab (with retry)
    let navigatedToDm = false;
    for (let navAttempt = 1; navAttempt <= 3 && !navigatedToDm; navAttempt++) {
      this.checkShouldRun();
      let xml = await this.dumpUI();
      let state = this.identifyState(xml);

      if (state === 'dm_osnovnie' || state === 'dm_obshie' || state === 'dm_scrolled') {
        this.log(`Already on DM (${state})`);
        this.lastDmTab = state === 'dm_obshie' ? 'dm_obshie' : 'dm_osnovnie';
        navigatedToDm = true;
        break;
      }

      let elements = parseElements(xml);
      const messagesIcon = this.findMessagesIcon(elements);
      if (!messagesIcon) {
        this.log(`DM icon not found (attempt ${navAttempt}/3), waiting...`);
        await this.delay(3000);
        continue;
      }
      await this.tapElement(messagesIcon, 3000, 'messages_icon');

      xml = await this.dumpUI();
      state = this.identifyState(xml);
      if (state === 'dm_osnovnie' || state === 'dm_obshie' || state === 'dm_scrolled') {
        this.lastDmTab = state === 'dm_obshie' ? 'dm_obshie' : 'dm_osnovnie';
        navigatedToDm = true;
      } else {
        this.log(`Tap didn't navigate to DM (state=${state}), retry ${navAttempt}/3...`);
      }
    }
    if (!navigatedToDm) throw new Error('Cannot reach DM list after 3 attempts');

    // Switch to Общие (with swipe retry for business accounts)
    await this.navigateToObshiyTab();

    // Step 3: Scroll through chats and process old users
    let slideCount = 0;
    let scrollAttempts = 0;
    let listEndCount = 0; // tracks when scroll reveals NO new usernames (bottom of list)
    const processedUsernames = new Set<string>();
    const seenUsernames = new Set<string>(); // ALL usernames ever seen (for detecting list end)
    const maxSlideScrolls = 50; // slide mode needs more scrolling to reach old chats

    this.log('Scanning chats for old users...');

    while (scrollAttempts < maxSlideScrolls && this.shouldRun) {
      this.checkShouldRun();
      scrollAttempts++;

      let xml = await this.dumpUI();
      const state = this.identifyState(xml);
      const dmStates: ScreenState[] = ['dm_obshie', 'dm_osnovnie', 'dm_scrolled'];

      if (!dmStates.includes(state)) {
        this.log(`Wrong state: ${state}, recovering...`);
        const [ok] = await this.expectOrRecover('dm_obshie');
        if (!ok) break;
        continue;
      }

      const allChats = parseAllChats(xml);
      this.log(`--- Scroll #${scrollAttempts} | state=${state} | chats found: ${allChats.length} ---`);

      // Track if scroll revealed NEW usernames (to detect list bottom)
      let newUsernamesInView = 0;
      for (const c of allChats) {
        if (!seenUsernames.has(c.username)) {
          newUsernamesInView++;
          seenUsernames.add(c.username);
        }
      }

      // Log EVERY chat with full diagnostic info
      for (const c of allChats) {
        const hrs = parseTimeFromDesc(c.contentDesc);
        const msgDate = hrs !== null ? new Date(Date.now() - hrs * 3600000) : null;
        const dateStr = msgDate ? msgDate.toISOString().split('T')[0] : '?';
        const inRange = this.isInDateRange(c.contentDesc, dateFrom, dateTo);
        const already = processedUsernames.has(c.username) ? ' [DONE]' : '';
        this.log(`  @${c.username} | hours=${hrs} | date~${dateStr} | range=${String(inRange)}${already} | "${c.contentDesc.substring(0, 70)}"`);
      }

      let foundInThisScroll = false;
      let stopScanning = false;
      let olderThanRangeCount = 0;

      for (const chat of allChats) {
        if (processedUsernames.has(chat.username)) continue;

        // Check if chat is in date range
        const rangeResult = this.isInDateRange(chat.contentDesc, dateFrom, dateTo);

        if (rangeResult === false) {
          // Check if we've gone past the date range (chat is older than dateFrom)
          const hours = parseTimeFromDesc(chat.contentDesc);
          if (hours !== null) {
            const messageDate = new Date(Date.now() - hours * 3600000);
            if (messageDate < dateFrom) {
              olderThanRangeCount++;
            }
          }
          continue;
        }

        // rangeResult === true or 'unknown' — process this chat
        if (rangeResult === 'unknown') {
          this.log(`>> @${chat.username}: time unknown, will verify inside. desc="${chat.contentDesc.substring(0, 80)}"`);
        } else {
          this.log(`>> @${chat.username}: IN RANGE, processing...`);
        }

        processedUsernames.add(chat.username);
        foundInThisScroll = true;

        // Check if slide already sent
        this.updateState({ currentStep: `Checking: @${chat.username}` });
        try {
          const slideCheck = await api.checkSlideSent(this.config.botId, chat.username);
          if (slideCheck.sent) {
            this.log(`@${chat.username}: slide already sent (${slideCheck.slide_type}), skipping`);
            continue;
          }
        } catch (e) {
          this.log(`Failed to check slide status: ${e}`);
        }

        // Process this user
        this.checkShouldRun();
        const sent = await this.processSlideChat(chat, dateFrom, dateTo);

        if (sent) {
          slideCount++;
          this.updateState({ messagesSent: this.state.messagesSent + 1 });
        }
      }

      // If majority of NEW chats in this scroll are older than dateFrom, stop scanning
      if (olderThanRangeCount > 0 && newUsernamesInView > 0) {
        const oldRatio = olderThanRangeCount / newUsernamesInView;
        if (oldRatio >= 0.5) {
          this.log(`Most chats are older than ${config.dateFrom} (${olderThanRangeCount}/${newUsernamesInView}), stopping scan`);
          stopScanning = true;
        }
      }

      if (stopScanning) break;

      // Detect list bottom: if scroll reveals no new usernames, we've reached the end
      if (newUsernamesInView === 0) {
        listEndCount++;
        if (listEndCount >= 3) {
          this.log('Reached bottom of chat list');
          break;
        }
      } else {
        listEndCount = 0;
        // Log scroll progress when passing newer chats
        if (!foundInThisScroll) {
          this.log(`Scroll ${scrollAttempts}: ${newUsernamesInView} new chats (not in date range yet), scrolling...`);
        }
      }

      this.updateState({ currentStep: `Scanning... (scroll ${scrollAttempts}, ${seenUsernames.size} chats seen)` });

      // Scroll down to see more chats
      await this.cmd.scrollDown();
      await this.delay(1500);
    }

    this.log(`\n=== DM SLIDE COMPLETE ===`);
    this.log(`Total scrolls: ${scrollAttempts}`);
    this.log(`Total unique chats seen: ${seenUsernames.size}`);
    this.log(`Chats processed (in range): ${processedUsernames.size}`);
    this.log(`Slides sent: ${slideCount}`);

    // Close Instagram
    await this.closeInstagram();
    this.updateState({ status: 'stopped', currentStep: `Done! ${slideCount} slides sent` });
  }

  /**
   * Check if a chat's timestamp falls within the date range
   * Returns 'unknown' when time cannot be parsed from the chat list
   * (needs in-chat date separator verification)
   */
  private isInDateRange(contentDesc: string, dateFrom: Date, dateTo: Date): boolean | 'unknown' {
    const hours = parseTimeFromDesc(contentDesc);
    if (hours === null) return 'unknown';
    const messageDate = new Date(Date.now() - hours * 3600000);
    return messageDate >= dateFrom && messageDate <= dateTo;
  }

  /**
   * Process a single chat for DM slide: open, read history, verify date, generate message, send
   * Returns: true = sent, false = skipped, null = older than dateFrom (stop scanning)
   */
  private async processSlideChat(chat: ChatItem, dateFrom?: Date, dateTo?: Date): Promise<boolean | null> {
    let username = chat.username;
    this.log(`\n── SLIDE: @${username} ──`);
    this.updateState({ currentStep: `Slide: @${username}` });

    // Open chat
    await this.cmd.tap(chat.coords.x, chat.coords.y);
    await this.delay(2000);

    this.checkShouldRun();

    // Verify we're in a chat
    let chatXml = await this.dumpUI();
    const chatState = this.identifyState(chatXml);

    if (chatState !== 'chat') {
      this.log(`Not in chat (state=${chatState}), going back`);
      await this.cmd.pressBack();
      await this.delay(1500);
      return false;
    }

    // Verify username from chat header (protection against list reorder)
    const headerUsername = getOpenChatUsername(chatXml);
    if (headerUsername && headerUsername !== username) {
      this.log(`⚠️ USERNAME MISMATCH: expected @${username}, got @${headerUsername} — using actual`);
      username = headerUsername;

      // Re-check slide status for the ACTUAL user (pre-check was for wrong username)
      try {
        const slideRecheck = await api.checkSlideSent(this.config.botId, username);
        if (slideRecheck.sent) {
          this.log(`@${username}: slide already sent (${slideRecheck.slide_type}), skipping`);
          await this.cmd.pressBack();
          await this.delay(1500);
          return false;
        }
      } catch (e) {
        this.log(`Failed to re-check slide status: ${e}`);
      }
    }

    // Verify date range using in-chat date separators (hybrid approach)
    if (dateFrom && dateTo) {
      const separators = readChatDateSeparators(chatXml);
      this.log(`Date separators found: ${separators.length}`);
      for (const sep of separators) {
        this.log(`  separator: "${sep.text}" → ${sep.date ? sep.date.toISOString().split('T')[0] : 'unparsed'}`);
      }

      if (separators.length > 0) {
        const lastSep = separators[separators.length - 1];
        if (lastSep.date) {
          this.log(`Last date separator: "${lastSep.text}" → ${lastSep.date.toISOString().split('T')[0]}`);
          this.log(`Comparing: dateFrom=${dateFrom.toISOString().split('T')[0]}, dateTo=${dateTo.toISOString().split('T')[0]}`);

          if (lastSep.date < dateFrom) {
            // Chat is older, but DON'T stop entire scan — list may not be strictly date-sorted
            this.log(`VERDICT: Chat is OLDER than dateFrom, skipping (not stopping scan)`);
            await this.cmd.pressBack();
            await this.delay(1500);
            return false;
          }

          if (lastSep.date > dateTo) {
            this.log(`VERDICT: Chat is NEWER than dateTo, skipping`);
            await this.cmd.pressBack();
            await this.delay(1500);
            return false;
          }

          this.log(`VERDICT: Chat date is WITHIN range, proceeding to send`);
        } else {
          this.log('Last separator has no parseable date, proceeding anyway');
        }
      } else {
        // No date separators = fresh chat with only recent messages, proceed anyway
        this.log('No date separators found — proceeding with slide');
      }
    }

    // Read extended chat history (scroll up to see more messages)
    const messages = await this.readExtendedChatHistory();
    this.log(`Read ${messages.length} messages from chat`);
    // Log each message for debugging
    for (const m of messages.slice(-10)) { // last 10 messages
      const who = m.isFromMe ? 'ME' : 'THEM';
      this.log(`  [${who}] ${m.text.substring(0, 80)}`);
    }

    if (messages.length === 0) {
      this.log('No messages found, skipping');
      await this.cmd.pressBack();
      await this.delay(1500);
      return false;
    }

    // Call AI to generate personalized slide message
    this.checkShouldRun();
    this.updateState({ currentStep: `Generating message for @${username}...` });

    try {
      const apiMessages = messages.map(m => ({
        text: m.text,
        is_from_me: m.isFromMe,
      }));

      const slideResult = await api.generateSlideMessage(apiMessages, username);
      this.log(`AI result: type=${slideResult.slide_type}, lang=${slideResult.language || '?'}, name=${slideResult.customer_name || '?'}, product=${slideResult.product_name || '?'}`);
      this.log(`AI message: "${slideResult.message}"`);

      if (!slideResult.message) {
        this.log('AI returned empty message, skipping');
        await this.cmd.pressBack();
        await this.delay(1500);
        return false;
      }

      // Scroll back down to see the message input
      for (let i = 0; i < 4; i++) {
        await this.cmd.scrollDown();
        await this.delay(300);
      }
      await this.delay(500);

      // Send the message
      this.checkShouldRun();
      const sent = await this.sendMessage(slideResult.message, username);

      if (sent) {
        // Mark slide as sent in DB + seed conversation for realtime follow-up
        try {
          const markResult = await api.markSlideSent(
            this.config.botId, username, slideResult.slide_type, slideResult.message
          );
          this.log(`Slide sent and tracked: @${username} (${slideResult.slide_type})`);
          // Store conversationId so realtime mode can continue this chat
          if (markResult.conversation_id) {
            this.userConversationIds.set(username, markResult.conversation_id);
            this.log(`Conversation seeded: ${markResult.conversation_id}`);
          }
        } catch (e) {
          this.log(`Failed to mark slide: ${e}`);
        }
      }

      // Go back
      await this.cmd.pressBack();
      await this.delay(1500);

      // Check if still in chat
      const afterXml = await this.dumpUI();
      if (this.identifyState(afterXml) === 'chat') {
        await this.cmd.pressBack();
        await this.delay(1500);
      }

      return sent;
    } catch (e) {
      this.log(`Slide generation failed: ${e}`);
      await this.cmd.pressBack();
      await this.delay(1500);
      return false;
    }
  }

  /**
   * Read extended chat history by scrolling up and collecting messages at each position.
   * Deduplicates and returns messages in chronological order (oldest first).
   * Also intersperses date separator markers for AI context.
   */
  private async readExtendedChatHistory(): Promise<ChatMessage[]> {
    const seenTexts = new Set<string>();
    const allMessages: { text: string; isFromMe: boolean; y: number; scrollIdx: number }[] = [];

    // Helper: collect unique messages from XML
    const collect = (xml: string, scrollIdx: number) => {
      const msgs = readChatMessages(xml);
      // Also read date separators and add them as context markers
      const seps = readChatDateSeparators(xml);
      for (const sep of seps) {
        const key = `__sep__${sep.text}`;
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          allMessages.push({
            text: `[Дата: ${sep.text}]`,
            isFromMe: false,
            y: sep.bounds.y1 + scrollIdx * 10000,
            scrollIdx,
          });
        }
      }
      for (const m of msgs) {
        // Dedup by text content + sender direction
        // Trade-off: duplicate messages from same sender are collapsed, but this is
        // acceptable for AI context (slide categorization doesn't depend on message count)
        // and prevents cross-scroll overlapping regions from creating duplicates
        const key = `${m.isFromMe ? 'me' : 'them'}:${m.text}`;
        if (!seenTexts.has(key)) {
          seenTexts.add(key);
          allMessages.push({
            text: m.text,
            isFromMe: m.isFromMe,
            y: m.bounds.y1 + scrollIdx * 10000,
            scrollIdx,
          });
        }
      }
    };

    // 1. Read current position (most recent messages at bottom)
    const bottomXml = await this.dumpUI();
    collect(bottomXml, 0);

    // 2. Scroll up and collect at each position
    for (let i = 1; i <= 4; i++) {
      await this.cmd.scrollUp();
      await this.delay(800);
      const xml = await this.dumpUI();
      collect(xml, i);
    }

    // Sort: higher scrollIdx = older messages (scrolled up = older at top)
    // Within same scrollIdx, sort by y position
    allMessages.sort((a, b) => {
      if (a.scrollIdx !== b.scrollIdx) return b.scrollIdx - a.scrollIdx; // older first
      return a.y - b.y;
    });

    // Convert to ChatMessage format, cap at 40 messages for AI
    return allMessages.slice(-40).map(m => ({
      text: m.text,
      resourceId: '',
      isFromMe: m.isFromMe,
      bounds: { x1: 0, y1: 0, x2: 0, y2: 0, centerX: 0, centerY: 0 },
    }));
  }

  /**
   * Wait that can be interrupted by stop()
   */
  private async interruptibleWait(totalMs: number): Promise<void> {
    const checkInterval = 1000; // Check every 1 second for faster response

    for (let elapsed = 0; elapsed < totalMs && this.shouldRun; elapsed += checkInterval) {
      const remaining = Math.ceil((totalMs - elapsed) / 1000);
      const minutes = Math.floor(remaining / 60);
      const seconds = remaining % 60;
      this.updateState({ currentStep: `Kutmoqda... ${minutes}m ${seconds}s` });

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(resolve, checkInterval);

        // Listen for abort
        if (this.abortController) {
          this.abortController.signal.addEventListener('abort', () => {
            clearTimeout(timeout);
            reject(new Error('Interrupted'));
          }, { once: true });
        }
      });
    }
  }

  /**
   * Stop the bot immediately
   */
  stop(): void {
    this.log('🛑 STOPPING BOT IMMEDIATELY...');
    this.shouldRun = false;

    // Abort any pending operations
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }

    this.updateState({ status: 'stopped', currentStep: 'Stopped' });

    // Force close Instagram
    this.closeInstagram().catch(() => {});

    this.log('Bot stopped.');
  }

  /**
   * Get current state
   */
  getState(): BotState {
    return { ...this.state };
  }
}
