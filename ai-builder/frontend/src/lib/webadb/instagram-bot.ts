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
  parseUnreadChats,
  readChatMessages,
  detectScreen,
  type ChatItem,
} from './ui-parser';
import type { BotState, BotStatus, UIElement, DeviceInfo } from './types';
import { botLogger } from './logger';

const INSTAGRAM_PACKAGE = 'com.instagram.android';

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

  private async ensureOnScreen(expected: string): Promise<boolean> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const xml = await this.dumpUI();
      const current = detectScreen(xml);

      if (expected === 'messages_list' && (current === 'messages_list' || current === 'requests')) {
        return true;
      }
      if (expected === 'chat' && current === 'chat') {
        return true;
      }

      // Try recovery
      if (current === 'chat') {
        await this.cmd.pressBack();
        await this.delay(1500);
        continue;
      }

      if (current === 'reels' || current === 'home') {
        const elements = parseElements(xml);
        const msgIcon = this.findMessagesIcon(elements);
        if (msgIcon) {
          await this.tapElement(msgIcon, 2000);
          continue;
        }
      }

      // Hard restart
      await this.startInstagram();
      await this.delay(3000);

      const newXml = await this.dumpUI();
      const newElements = parseElements(newXml);
      const msgIcon = this.findMessagesIcon(newElements);
      if (msgIcon) {
        await this.tapElement(msgIcon, 2000);
      }
    }

    return false;
  }

  // ==================== MAIN FLOW ====================

  async run(): Promise<boolean> {
    if (!this.conn.isConnected) {
      this.updateState({ status: 'error', error: 'Not connected to device' });
      return false;
    }

    // Create new abort controller for this run
    this.abortController = new AbortController();
    this.shouldRun = true;

    this.updateState({
      status: 'running',
      startedAt: new Date(),
      messagesSent: 0,
      currentCycle: 0,
    });

    try {
      // STEP 1: Open Instagram & Tap Messages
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

      // STEP 2: Find & Tap Requests
      this.checkShouldRun();
      this.log('STEP 2: Find & Tap Requests');
      this.updateState({ currentStep: 'Checking requests...' });

      xml = await this.dumpUI();
      elements = parseElements(xml);
      const requestsBtn = this.findRequestsButton(elements);

      if (requestsBtn) {
        this.checkShouldRun();
        await this.tapElement(requestsBtn, 2000);

        // STEP 3: Find & Tap Select Button
        this.checkShouldRun();
        this.log('STEP 3: Find & Tap Select Button');
        xml = await this.dumpUI();
        elements = parseElements(xml);
        const selectBtn = this.findSelectButton(elements);

        if (selectBtn) {
          this.checkShouldRun();
          await this.tapElement(selectBtn, 1000);

          // STEP 4: Select All Checkboxes
          this.checkShouldRun();
          this.log('STEP 4: Select All Checkboxes');
          await this.selectAllCheckboxes();

          // STEP 5: Accept All
          this.checkShouldRun();
          this.log('STEP 5: Accept All Selected Requests');
          xml = await this.dumpUI();
          elements = parseElements(xml);
          const acceptBtn = this.findAcceptButton(elements);

          if (acceptBtn) {
            this.checkShouldRun();
            await this.tapElement(acceptBtn, 2000);

            // STEP 6: Select "Общие" folder
            this.checkShouldRun();
            this.log('STEP 6: Select Общие folder');
            xml = await this.dumpUI();
            elements = parseElements(xml);
            const obshiyBtn = this.findObshiyButton(elements);

            if (obshiyBtn) {
              await this.tapElement(obshiyBtn, 2000);
            }
          }

          // STEP 7: Go Back
          this.checkShouldRun();
          this.log('STEP 7: Go Back to Messages List');
          await this.cmd.pressBack();
          await this.delay(2000);
        } else {
          this.log('No requests found, skipping...');
          await this.cmd.pressBack();
          await this.delay(2000);
        }
      }

      // STEP 8: Open Общие Tab
      this.checkShouldRun();
      this.log('STEP 8: Open Общие Tab');
      this.updateState({ currentStep: 'Opening Общие tab...' });

      xml = await this.dumpUI();
      elements = parseElements(xml);
      const obshiyTab = this.findObshiyTab(elements);

      if (obshiyTab) {
        await this.tapElement(obshiyTab, 2000);
      }

      // STEP 9: Process Unread Chats
      this.checkShouldRun();
      this.log('STEP 9: Process ALL Unread Chats');
      this.updateState({ currentStep: 'Processing unread messages...' });

      let processedCount = 0;
      let scrollAttempts = 0;
      const processedUsernames = new Set<string>();

      while (scrollAttempts < this.config.maxScrollAttempts! && this.shouldRun) {
        this.checkShouldRun();
        scrollAttempts++;

        xml = await this.dumpUI();
        const { unread, reachedOld } = parseUnreadChats(xml, this.config.maxDays!);
        const newUnread = unread.filter((c) => !processedUsernames.has(c.username));

        if (newUnread.length === 0) {
          if (reachedOld) {
            this.log(`Reached messages older than ${this.config.maxDays} days. Stopping.`);
            break;
          }
          await this.cmd.scrollDown();
          await this.delay(1000);
          continue;
        }

        for (const chat of newUnread) {
          this.checkShouldRun();

          const username = chat.username;
          this.log(`\n========================================`);
          this.log(`📱 CHAT: @${username}`);
          this.log(`========================================`);
          this.updateState({ currentStep: `Processing: ${username}` });
          processedUsernames.add(username);

          // Open chat
          botLogger.logChatOpened(username);
          await this.cmd.tap(chat.coords.x, chat.coords.y);
          await this.delay(2000);

          this.checkShouldRun();

          // Read messages
          const chatXml = await this.dumpUI();
          const messages = readChatMessages(chatXml);

          this.log(`📨 Xabarlar soni: ${messages.length}`);

          if (messages.length > 0) {
            // Log all recent messages for context
            const recentMessages = messages.slice(-3);
            this.log(`📜 So'nggi xabarlar:`);
            recentMessages.forEach((msg, i) => {
              const prefix = msg.isFromMe ? '  ⬅️ Men:' : '  ➡️ User:';
              this.log(`${prefix} "${msg.text.substring(0, 100)}${msg.text.length > 100 ? '...' : ''}"`);
            });

            const lastMessage = messages[messages.length - 1];

            // Only respond if last message is from user (not from us)
            if (!lastMessage.isFromMe && this.config.generateResponse) {
              this.log(`\n💬 KELGAN XABAR: "${lastMessage.text}"`);
              botLogger.logMessageReceived(username, lastMessage.text);

              this.checkShouldRun();

              // Generate AI response
              this.log(`🤖 AI javob generatsiya qilmoqda...`);
              const startTime = Date.now();
              const response = await this.config.generateResponse(lastMessage.text, username);
              const duration = Date.now() - startTime;

              if (response) {
                this.log(`✅ AI JAVOBI (${duration}ms): "${response}"`);
                botLogger.logAiResponse(username, lastMessage.text, response, duration);
                this.checkShouldRun();

                this.log(`📤 Xabar yuborilmoqda...`);
                await this.sendMessage(response, username);
                this.log(`✅ YUBORILDI: @${username} ga "${response}"`);

                // Track this user for priority mode
                this.respondedUsers.add(username);

                processedCount++;
                this.updateState({ messagesSent: this.state.messagesSent + 1 });
              } else {
                this.log(`⚠️ AI javob bermadi`);
              }
            } else if (lastMessage.isFromMe) {
              this.log(`⏭️ Oxirgi xabar bizdan - o'tkazib yuborildi`);
            }
          } else {
            this.log(`⚠️ Xabarlar topilmadi`);
          }

          // Go back
          this.log(`⬅️ Orqaga qaytish...`);
          botLogger.logChatClosed(username);
          await this.cmd.pressBack();
          await this.delay(1500);

          // Ensure we're on messages list
          await this.ensureOnScreen('messages_list');

          // Priority Mode: Check if any responded users have new messages
          if (this.config.priorityMode === 'priority' && this.respondedUsers.size > 0) {
            const priorityChat = await this.findPriorityChat();
            if (priorityChat) {
              this.log(`\n⚡ PRIORITY: @${priorityChat.username} qaytib yozdi!`);
              this.updateState({ currentStep: `Priority: ${priorityChat.username}` });

              // Process this user immediately
              botLogger.logChatOpened(priorityChat.username);
              await this.cmd.tap(priorityChat.coords.x, priorityChat.coords.y);
              await this.delay(2000);

              this.checkShouldRun();

              // Read and respond to their message
              const priorityXml = await this.dumpUI();
              const priorityMessages = readChatMessages(priorityXml);

              if (priorityMessages.length > 0) {
                const lastMsg = priorityMessages[priorityMessages.length - 1];

                if (!lastMsg.isFromMe && this.config.generateResponse) {
                  this.log(`💬 Priority xabar: "${lastMsg.text}"`);
                  botLogger.logMessageReceived(priorityChat.username, lastMsg.text);

                  const response = await this.config.generateResponse(lastMsg.text, priorityChat.username);

                  if (response) {
                    this.log(`📤 Priority javob yuborilmoqda...`);
                    await this.sendMessage(response, priorityChat.username);
                    this.log(`✅ PRIORITY YUBORILDI: @${priorityChat.username}`);

                    processedCount++;
                    this.updateState({ messagesSent: this.state.messagesSent + 1 });
                  }
                }
              }

              // Go back and continue
              await this.cmd.pressBack();
              await this.delay(1500);
              await this.ensureOnScreen('messages_list');
            }
          }
        }

        await this.cmd.scrollDown();
        await this.delay(1000);
      }

      this.log(`SUCCESS! Processed ${processedCount} unread chats.`);
      botLogger.logInfo('Cycle completed', { processedCount });
      return true;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);

      // Don't log as error if stopped by user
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
