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
  type ChatItem,
} from './ui-parser';
import type { BotState, BotStatus, UIElement, DeviceInfo } from './types';
import { botLogger } from './logger';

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

  onStatusChange?: (state: BotState) => void;
  onLog?: (message: string) => void;
  generateResponse?: (message: string, username: string) => Promise<string | null>;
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

      // Check if we should abort
      if (this.abortController) {
        this.abortController.signal.addEventListener('abort', () => {
          clearTimeout(timeout);
          reject(new Error('Bot stopped'));
        });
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
    const xml = await this.cmd.dumpHierarchy();
    return xml;
  }

  // ==================== ELEMENT FINDERS ====================

  private findMessagesIcon(elements: UIElement[]): UIElement | undefined {
    // 1. By resource ID
    let found = findByResourceId(elements, 'inbox');
    if (found) return found;

    found = findByResourceId(elements, 'direct_tab');
    if (found) return found;

    // 2. By content-desc
    const keywords = ['сообщен', 'message', 'direct', 'inbox', 'непрочитан'];
    for (const kw of keywords) {
      found = findByTextContains(elements, kw);
      if (found) return found;
    }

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

  async run(): Promise<boolean> {
    if (!this.conn.isConnected) {
      this.updateState({ status: 'error', error: 'Not connected to device' });
      return false;
    }

    this.abortController = new AbortController();
    this.shouldRun = true;

    this.updateState({
      status: 'running',
      startedAt: new Date(),
      messagesSent: 0,
      currentCycle: 0,
    });

    this.log('[v4-arch] State management enabled');

    try {
      // ==================== STEP 1: Open Instagram ====================
      this.checkShouldRun();
      this.log('STEP 1: Open Instagram & Tap Messages');
      this.updateState({ currentStep: 'Opening Instagram...' });

      if (!(await this.startInstagram())) {
        throw new Error('Failed to open Instagram');
      }

      this.checkShouldRun();
      await this.delay(2000);

      let xml = await this.dumpUI();
      let elements = parseElements(xml);
      const messagesIcon = this.findMessagesIcon(elements);

      if (!messagesIcon) {
        throw new Error('Messages icon not found');
      }

      this.checkShouldRun();
      await this.tapElement(messagesIcon, 2000);
      this.lastDmTab = 'dm_osnovnie';

      // ==================== STEP 2: Navigate to Requests ====================
      this.checkShouldRun();
      this.log('STEP 2: Navigate to Requests');
      this.updateState({ currentStep: 'Checking requests...' });

      // STATE CHECK: Must be on DM list
      let [ok, stateXml] = await this.expectOrRecover('dm_osnovnie');
      if (!ok) {
        this.log('FAILED: Cannot reach DM list');
        throw new Error('Cannot reach DM list');
      }

      xml = stateXml;
      elements = parseElements(xml);
      const requestsBtn = this.findRequestsButton(elements);

      if (requestsBtn) {
        this.checkShouldRun();
        await this.tapElement(requestsBtn, 2000);

        // ==================== STEP 3: Select Mode ====================
        this.checkShouldRun();
        this.log('STEP 3: Enter Select Mode');

        let [zapOk, zapXml] = await this.expectState('zaprosie');
        if (!zapOk) {
          // Maybe empty or unexpected
          const state = this.identifyState(zapXml);
          if (state === 'zaprosie_empty') {
            this.log('No requests — empty');
            await this.cmd.pressBack();
            await this.delay(2000);
          } else {
            this.log(`Unexpected after requests tap: ${state}`);
            await this.cmd.pressBack();
            await this.delay(2000);
          }
        } else {
          elements = parseElements(zapXml);
          const selectBtn = this.findSelectButton(elements);

          if (selectBtn) {
            this.checkShouldRun();
            await this.tapElement(selectBtn, 1000);

            // ==================== STEP 4: Select All ====================
            this.checkShouldRun();
            this.log('STEP 4: Select All Checkboxes');

            let [selOk] = await this.expectState('zaprosie_select');
            if (selOk) {
              await this.selectAllCheckboxes();

              // ==================== STEP 5: Accept ====================
              this.checkShouldRun();
              this.log('STEP 5: Accept All');
              xml = await this.dumpUI();
              elements = parseElements(xml);
              const acceptBtn = this.findAcceptButton(elements);

              if (acceptBtn) {
                this.checkShouldRun();
                await this.tapElement(acceptBtn, 2000);

                // ==================== STEP 6: Choose folder ====================
                this.checkShouldRun();
                this.log('STEP 6: Select Общие folder');

                let [dlgOk, dlgXml] = await this.expectState('zaprosie_dialog');
                if (dlgOk) {
                  elements = parseElements(dlgXml);
                  const obshiyBtn = this.findObshiyButton(elements);
                  if (obshiyBtn) {
                    await this.tapElement(obshiyBtn, 2000);
                  }
                } else {
                  this.log('Dialog not found — may have auto-accepted');
                }
              }
            }

            // ==================== STEP 7: Go Back ====================
            this.checkShouldRun();
            this.log('STEP 7: Go Back to DM List');
            await this.cmd.pressBack();
            await this.delay(2000);
          } else {
            this.log('No select button — going back');
            await this.cmd.pressBack();
            await this.delay(2000);
          }
        }
      }

      // ==================== STEP 8: Open Общие Tab ====================
      this.checkShouldRun();
      this.log('STEP 8: Open Общие Tab');
      this.updateState({ currentStep: 'Opening Общие tab...' });

      // STATE CHECK: Must be on DM list
      [ok, stateXml] = await this.expectOrRecover('dm_osnovnie');
      if (!ok) {
        this.log('FAILED: Cannot reach DM list for Общие');
        throw new Error('Cannot reach DM list');
      }

      // Verify state BEFORE tapping
      xml = await this.dumpUI();
      let state = this.identifyState(xml);
      this.log(`Step 8 state: ${state}`);

      const dmStates: ScreenState[] = ['dm_osnovnie', 'dm_obshie', 'dm_scrolled'];
      if (!dmStates.includes(state)) {
        this.log(`FAILED: Wrong state for Общие: ${state}`);
        throw new Error(`Wrong state for Общие: ${state}`);
      }

      elements = parseElements(xml);
      const obshiyTab = this.findObshiyTab(elements);

      if (obshiyTab) {
        this.log(`Tapping Общие tab...`);
        await this.tapElement(obshiyTab, 2000);
        this.lastDmTab = 'dm_obshie';
      }

      // ==================== STEP 9: Process Accepted Users ====================
      this.checkShouldRun();
      const acceptedCount = this.newlyAcceptedUsers.size;
      this.log(`STEP 9: Process Accepted Users (${acceptedCount} users to find)`);
      this.updateState({ currentStep: `Finding ${acceptedCount} accepted users...` });

      let processedCount = 0;
      let scrollAttempts = 0;
      const processedUsernames = new Set<string>();
      const remainingUsers = new Set(this.newlyAcceptedUsers);
      let noNewFoundCount = 0;

      while (scrollAttempts < this.config.maxScrollAttempts! && this.shouldRun) {
        this.checkShouldRun();
        scrollAttempts++;

        // Stop if all accepted users have been processed
        if (remainingUsers.size === 0) {
          this.log(`✓ All ${acceptedCount} accepted users processed!`);
          break;
        }

        xml = await this.dumpUI();

        // STATE CHECK at every iteration
        state = this.identifyState(xml);
        this.log(`Iteration ${scrollAttempts}: state=${state}, remaining=${remainingUsers.size}`);

        if (!dmStates.includes(state)) {
          this.log(`✗ Not on DM list (state=${state}), recovering...`);
          [ok, xml] = await this.expectOrRecover('dm_obshie');
          if (!ok) {
            this.log('❌ Cannot recover to DM list, STOPPING');
            break;
          }
          xml = await this.dumpUI();
          state = this.identifyState(xml);
          if (!dmStates.includes(state)) {
            this.log(`❌ Still not on DM list, STOPPING`);
            break;
          }
        }

        // Parse ALL chats on screen (no time filter — accepted users can be old)
        const allChats = parseAllChats(xml);
        // Only pick chats that are in our accepted users list and not yet processed
        const targetChats = allChats.filter(
          (c) => remainingUsers.has(c.username) && !processedUsernames.has(c.username)
        );

        if (targetChats.length === 0) {
          noNewFoundCount++;
          if (noNewFoundCount >= 3) {
            this.log(`No accepted users found in ${noNewFoundCount} scrolls. Stopping.`);
            break;
          }
          if (!dmStates.includes(state)) {
            this.log('Wrong state for scroll, skipping');
            continue;
          }
          await this.cmd.scrollDown();
          await this.delay(1000);
          continue;
        }

        noNewFoundCount = 0;
        const newUnread = targetChats;

        let needRescan = false;
        for (const chat of newUnread) {
          this.checkShouldRun();

          const username = chat.username;
          this.log(`\n── CHAT: @${username} (accepted user) ──`);
          this.updateState({ currentStep: `Processing: ${username} (${remainingUsers.size} left)` });
          processedUsernames.add(username);
          remainingUsers.delete(username);

          // Pre-tap state check (after first chat)
          if (processedCount > 0 || newUnread.indexOf(chat) > 0) {
            const preXml = await this.dumpUI();
            const preState = this.identifyState(preXml);
            if (!dmStates.includes(preState)) {
              this.log(`Not on DM before tap (state=${preState}), recovering...`);
              [ok] = await this.expectOrRecover('dm_obshie');
              if (!ok) { needRescan = true; break; }
              needRescan = true;
              break; // re-scan with fresh coords
            }
          }

          // Open chat
          botLogger.logChatOpened(username);
          await this.cmd.tap(chat.coords.x, chat.coords.y);
          await this.delay(2000);

          this.checkShouldRun();

          // STATE CHECK: Must be in chat
          const chatXml = await this.dumpUI();
          const chatState = this.identifyState(chatXml);

          if (chatState === 'chat_request') {
            this.log('Request chat (not accepted) — skipping');
            await this.cmd.pressBack();
            await this.delay(2000);
            continue;
          }

          if (chatState !== 'chat') {
            this.log(`Not in chat (state=${chatState}), recovering...`);
            [ok] = await this.expectOrRecover('dm_obshie');
            needRescan = true;
            break;
          }

          // Read messages
          const messages = readChatMessages(chatXml);
          this.log(`Messages: ${messages.length}`);

          if (messages.length > 0) {
            const recentMessages = messages.slice(-3);
            recentMessages.forEach((msg) => {
              const prefix = msg.isFromMe ? '  ← Me:' : '  → User:';
              this.log(`${prefix} "${msg.text.substring(0, 80)}"`);
            });

            const lastMessage = messages[messages.length - 1];

            if (!lastMessage.isFromMe && this.config.generateResponse) {
              this.log(`Incoming: "${lastMessage.text}"`);
              botLogger.logMessageReceived(username, lastMessage.text);

              this.checkShouldRun();

              const startTime = Date.now();
              const response = await this.config.generateResponse(lastMessage.text, username);
              const duration = Date.now() - startTime;

              if (response) {
                this.log(`AI response (${duration}ms): "${response}"`);
                botLogger.logAiResponse(username, lastMessage.text, response, duration);
                this.checkShouldRun();

                await this.sendMessage(response, username);
                this.respondedUsers.add(username);
                processedCount++;
                this.updateState({ messagesSent: this.state.messagesSent + 1 });
              } else {
                this.log('AI returned no response');
              }
            } else if (lastMessage.isFromMe) {
              this.log('Last message is ours — skipping');
            }
          }

          // Go back — press back, check if keyboard closed, press again if needed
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

          // Priority mode check
          if (this.config.priorityMode === 'priority' && this.respondedUsers.size > 0) {
            const priorityChat = await this.findPriorityChat();
            if (priorityChat) {
              this.log(`⚡ PRIORITY: @${priorityChat.username}`);
              this.updateState({ currentStep: `Priority: ${priorityChat.username}` });

              botLogger.logChatOpened(priorityChat.username);
              await this.cmd.tap(priorityChat.coords.x, priorityChat.coords.y);
              await this.delay(2000);

              this.checkShouldRun();

              const priorityXml = await this.dumpUI();
              const priorityMessages = readChatMessages(priorityXml);

              if (priorityMessages.length > 0) {
                const lastMsg = priorityMessages[priorityMessages.length - 1];

                if (!lastMsg.isFromMe && this.config.generateResponse) {
                  botLogger.logMessageReceived(priorityChat.username, lastMsg.text);
                  const response = await this.config.generateResponse(lastMsg.text, priorityChat.username);

                  if (response) {
                    await this.sendMessage(response, priorityChat.username);
                    processedCount++;
                    this.updateState({ messagesSent: this.state.messagesSent + 1 });
                  }
                }
              }

              await this.cmd.pressBack();
              await this.delay(1500);
            }
          }
        }

        // Only scroll if we processed all visible chats normally
        if (!needRescan) {
          await this.cmd.scrollDown();
          await this.delay(1000);
        }
      }

      this.log(`Done! Processed ${processedCount}/${acceptedCount} accepted users.`);
      if (remainingUsers.size > 0) {
        this.log(`⚠ ${remainingUsers.size} users not found: ${[...remainingUsers].join(', ')}`);
      }
      botLogger.logInfo('Cycle completed', { processedCount, acceptedCount, notFound: remainingUsers.size });
      return true;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);

      if (errorMsg.includes('stopped')) {
        this.log('Bot stopped by user.');
        this.updateState({ status: 'stopped', currentStep: 'Stopped' });
        return false;
      }

      this.log(`Error: ${errorMsg}`);
      botLogger.logError(errorMsg);
      this.updateState({ status: 'error', error: errorMsg });
      return false;
    }
  }

  /**
   * Run continuous loop with pauses
   */
  async runLoop(): Promise<void> {
    this.abortController = new AbortController();
    this.shouldRun = true;
    let cycle = 0;

    // Clear responded users from previous sessions
    this.respondedUsers.clear();
    this.newlyAcceptedUsers.clear();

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
      while (this.shouldRun) {
        cycle++;
        botLogger.setCycle(cycle);
        this.updateState({ currentCycle: cycle, status: 'running' });
        this.log(`=== CYCLE ${cycle} ===`);

        try {
          await this.run();
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);
          if (errorMsg.includes('stopped')) {
            break;
          }
          this.log(`Cycle ${cycle} error: ${error}`);
        }

        if (!this.shouldRun) break;

        // Close Instagram during pause
        await this.closeInstagram();

        // Pause with interruptible waiting
        this.updateState({ status: 'paused', currentStep: 'Waiting...' });
        const pauseMs = this.config.pauseMinutes! * 60 * 1000;

        try {
          await this.interruptibleWait(pauseMs);
        } catch (e) {
          // Interrupted by stop
          break;
        }
      }
    } finally {
      this.updateState({ status: 'stopped', currentStep: 'Stopped' });
      this.log('Bot stopped.');
      botLogger.endSession();
    }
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
