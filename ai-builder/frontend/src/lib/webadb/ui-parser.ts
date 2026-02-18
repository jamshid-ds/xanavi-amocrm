/**
 * UI Hierarchy Parser
 *
 * Parses Android UI hierarchy XML (from uiautomator dump)
 * Port of instagram_bot.py parsing logic
 */

import type { UIElement } from './types';

/**
 * Parse bounds string to coordinates
 * Format: "[x1,y1][x2,y2]"
 */
function parseBounds(boundsStr: string): UIElement['bounds'] | null {
  const match = boundsStr.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
  if (!match) return null;

  const x1 = parseInt(match[1], 10);
  const y1 = parseInt(match[2], 10);
  const x2 = parseInt(match[3], 10);
  const y2 = parseInt(match[4], 10);

  return {
    x1,
    y1,
    x2,
    y2,
    centerX: Math.floor((x1 + x2) / 2),
    centerY: Math.floor((y1 + y2) / 2),
  };
}

/**
 * Parse XML attribute value
 */
function getAttr(node: Element, name: string): string {
  return node.getAttribute(name) || '';
}

/**
 * Parse all elements from UI hierarchy XML
 */
export function parseElements(xmlContent: string): UIElement[] {
  const elements: UIElement[] = [];

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlContent, 'text/xml');
    const nodes = doc.querySelectorAll('node');

    nodes.forEach((node) => {
      const bounds = parseBounds(getAttr(node, 'bounds'));
      if (!bounds) return;

      const element: UIElement = {
        text: getAttr(node, 'text').trim(),
        contentDesc: getAttr(node, 'content-desc').trim(),
        resourceId: getAttr(node, 'resource-id'),
        className: getAttr(node, 'class'),
        bounds,
        clickable: getAttr(node, 'clickable') === 'true',
        checkable: getAttr(node, 'checkable') === 'true',
        checked: getAttr(node, 'checked') === 'true',
        enabled: getAttr(node, 'enabled') === 'true',
        focused: getAttr(node, 'focused') === 'true',
        selected: getAttr(node, 'selected') === 'true',
      };

      elements.push(element);
    });
  } catch (e) {
    console.error('Error parsing UI hierarchy:', e);
  }

  return elements;
}

/**
 * Get display text (text or content-desc)
 */
export function getDisplayText(element: UIElement): string {
  return element.text || element.contentDesc;
}

/**
 * Find element by text (exact match)
 */
export function findByText(elements: UIElement[], text: string): UIElement | undefined {
  return elements.find(
    (el) =>
      el.text.toLowerCase() === text.toLowerCase() ||
      el.contentDesc.toLowerCase() === text.toLowerCase()
  );
}

/**
 * Find element by text (partial match)
 */
export function findByTextContains(
  elements: UIElement[],
  text: string
): UIElement | undefined {
  const lower = text.toLowerCase();
  return elements.find(
    (el) =>
      el.text.toLowerCase().includes(lower) ||
      el.contentDesc.toLowerCase().includes(lower)
  );
}

/**
 * Find element by resource ID (partial match)
 */
export function findByResourceId(
  elements: UIElement[],
  resourceId: string
): UIElement | undefined {
  return elements.find((el) => el.resourceId.includes(resourceId));
}

/**
 * Find all elements matching a filter
 */
export function findAll(
  elements: UIElement[],
  filter: (el: UIElement) => boolean
): UIElement[] {
  return elements.filter(filter);
}

/**
 * Find clickable elements with text
 */
export function findClickableWithText(
  elements: UIElement[],
  text: string
): UIElement | undefined {
  const lower = text.toLowerCase();
  return elements.find(
    (el) =>
      el.clickable &&
      (el.text.toLowerCase().includes(lower) ||
        el.contentDesc.toLowerCase().includes(lower))
  );
}

// ==================== INSTAGRAM-SPECIFIC PARSING ====================

/**
 * Parse time from content description (Russian format)
 * Returns hours (null if can't parse)
 *
 * Formats:
 * - "X с." / "X сек." = X seconds → 0 hours
 * - "X мин." = X minutes → 0 hours
 * - "X ч." = X hours
 * - "X дн." = X days → X * 24 hours
 * - "X нед." = X weeks → X * 24 * 7 hours
 */
export function parseTimeFromDesc(contentDesc: string): number | null {
  // "сейчас" / "только что" (just now) → 0
  if (/сейчас|только\s*что/i.test(contentDesc)) {
    return 0;
  }

  // Seconds: "N с." / "N сек." / "N секунд(у/ы/а)"
  if (/\d+\s*(с\.|сек|секунд)/i.test(contentDesc)) {
    return 0;
  }

  // Minutes: "N мин." / "N минут(у/ы/а)"
  if (/\d+\s*мин/i.test(contentDesc)) {
    return 0;
  }

  // Hours: "N ч." / "N час(а/ов)"
  const hoursMatch = contentDesc.match(/(\d+)\s*(ч\.|час)/i);
  if (hoursMatch) {
    return parseInt(hoursMatch[1], 10);
  }

  // Days: "N дн." / "N д." / "N день" / "N дня" / "N дней"
  const daysMatch = contentDesc.match(/(\d+)\s*(дн|день|дня|дней)/i);
  if (daysMatch) {
    return parseInt(daysMatch[1], 10) * 24;
  }

  // Weeks: "N нед." / "N недел(ь/и/ю/ей)"
  const weeksMatch = contentDesc.match(/(\d+)\s*нед/i);
  if (weeksMatch) {
    return parseInt(weeksMatch[1], 10) * 24 * 7;
  }

  // Months: "N мес." / "N месяц(а/ев)"
  const monthsMatch = contentDesc.match(/(\d+)\s*мес/i);
  if (monthsMatch) {
    return parseInt(monthsMatch[1], 10) * 30 * 24;
  }

  // "вчера" (yesterday) → ~36 hours
  if (/вчера/i.test(contentDesc)) {
    return 36;
  }

  // "на прошлой неделе" (last week) → ~10 days
  if (/прошл\w*\s+недел/i.test(contentDesc)) {
    return 10 * 24;
  }

  // Weekday names → calculate actual days ago based on current day
  // Instagram shows weekday names for 2-6 days ago (this week)
  // JS getDay(): 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  const dayNameToNum: Record<string, number> = {
    'воскресен': 0, 'понедельник': 1, 'вторник': 2, 'сред': 3,
    'четверг': 4, 'пятниц': 5, 'суббот': 6,
  };
  const lower = contentDesc.toLowerCase();
  const currentDay = new Date().getDay();
  for (const [name, dayNum] of Object.entries(dayNameToNum)) {
    if (lower.includes(name)) {
      let daysAgo = currentDay - dayNum;
      if (daysAgo <= 0) daysAgo += 7; // last week
      return daysAgo * 24;
    }
  }

  // English fallback: "N hour(s) ago", "N day(s) ago", "N week(s) ago", "N minute(s) ago"
  if (/\d+\s*min/i.test(contentDesc)) return 0;

  const engHoursMatch = contentDesc.match(/(\d+)\s*hours?\s*ago/i);
  if (engHoursMatch) return parseInt(engHoursMatch[1], 10);

  const engDaysMatch = contentDesc.match(/(\d+)\s*days?\s*ago/i);
  if (engDaysMatch) return parseInt(engDaysMatch[1], 10) * 24;

  const engWeeksMatch = contentDesc.match(/(\d+)\s*weeks?\s*ago/i);
  if (engWeeksMatch) return parseInt(engWeeksMatch[1], 10) * 7 * 24;

  return null;
}

/**
 * Check if message is within max days
 */
export function isWithinDays(contentDesc: string, maxDays: number = 7): boolean {
  const hours = parseTimeFromDesc(contentDesc);
  if (hours === null) return true; // Can't parse, include it
  const maxHours = maxDays * 24;
  return hours <= maxHours;
}

/**
 * Chat item interface
 */
export interface ChatItem {
  username: string;
  contentDesc: string;
  coords: { x: number; y: number };
  hours: number | null;
  isUnread: boolean;
}

/**
 * Parse all chat elements from hierarchy
 */
export function parseAllChats(xmlContent: string): ChatItem[] {
  const chats: ChatItem[] = [];
  const elements = parseElements(xmlContent);

  // Also collect row_inbox_username elements to get display names by y-position
  const usernameElements: { text: string; y1: number; y2: number }[] = [];
  for (const el of elements) {
    if (el.resourceId.includes('row_inbox_username') && el.text) {
      usernameElements.push({ text: el.text, y1: el.bounds.y1, y2: el.bounds.y2 });
    }
  }

  for (const el of elements) {
    if (
      el.resourceId.includes('row_inbox_container') &&
      el.clickable &&
      el.contentDesc
    ) {
      // Try content-desc first (skip empty parts from leading commas)
      let username = el.contentDesc.split(',').find(s => s.trim() && !s.trim().toLowerCase().includes('не прочитано'))?.trim() || '';

      // Fallback: find matching row_inbox_username element by y-position overlap
      if (!username) {
        const match = usernameElements.find(u =>
          u.y1 >= el.bounds.y1 && u.y2 <= el.bounds.y2
        );
        if (match) username = match.text;
      }

      if (!username) continue; // Skip if still no name

      const hours = parseTimeFromDesc(el.contentDesc);
      const isUnread = el.contentDesc.toLowerCase().includes('не прочитано');

      chats.push({
        username,
        contentDesc: el.contentDesc,
        coords: { x: el.bounds.centerX, y: el.bounds.centerY },
        hours,
        isUnread,
      });
    }
  }

  return chats;
}

/**
 * Parse unread chats within max days
 */
export function parseUnreadChats(
  xmlContent: string,
  maxDays: number = 7
): { unread: ChatItem[]; skippedOld: number; reachedOld: boolean } {
  const unread: ChatItem[] = [];
  let skippedOld = 0;
  let reachedOld = false;
  const maxHours = maxDays * 24;

  const allChats = parseAllChats(xmlContent);

  for (const chat of allChats) {
    // Check if message is too old
    if (chat.hours !== null && chat.hours > maxHours) {
      reachedOld = true;
      if (chat.isUnread) {
        skippedOld++;
      }
      continue;
    }

    // Only add unread messages
    if (chat.isUnread) {
      unread.push(chat);
    }
  }

  return { unread, skippedOld, reachedOld };
}

/**
 * Checkbox item interface
 */
export interface CheckboxItem {
  username: string;
  checked: boolean;
  coords: { x: number; y: number };
  yPos: number;
}

/**
 * Parse checkboxes from hierarchy
 */
export function parseCheckboxes(xmlContent: string): CheckboxItem[] {
  const checkboxes: CheckboxItem[] = [];
  const elements = parseElements(xmlContent);

  for (const el of elements) {
    if (
      el.className === 'android.widget.CheckBox' &&
      el.resourceId.includes('row_inbox_container') &&
      el.checkable
    ) {
      const username = el.contentDesc.split(',').find(s => s.trim())?.trim() || 'Unknown';
      checkboxes.push({
        username,
        checked: el.checked,
        coords: { x: el.bounds.centerX, y: el.bounds.centerY },
        yPos: el.bounds.y1,
      });
    }
  }

  return checkboxes;
}

/**
 * Message interface
 */
export interface ChatMessage {
  text: string;
  resourceId: string;
  isFromMe: boolean;
  bounds: UIElement['bounds'];
}

/**
 * Read messages from chat
 *
 * Instagram message detection:
 * - Messages from "me" are typically right-aligned (higher x1 coordinate)
 * - Messages from others are left-aligned (lower x1 coordinate)
 * - We use screen center as threshold (messages starting after center = from me)
 * - Captures text messages, expandable messages, media indicators, and date separators
 */
export function readChatMessages(xmlContent: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  const elements = parseElements(xmlContent);

  // Find all message elements (text + expandable text)
  const messageElements: UIElement[] = [];

  // Method 1: By resource-id (Samsung / older Instagram versions)
  for (const el of elements) {
    if (el.text && (
      el.resourceId.includes('direct_text_message_text_view') ||
      el.resourceId.includes('direct_expandable_text_message_text_view')
    )) {
      messageElements.push(el);
    }
  }

  // Method 2: Fallback for devices without resource-ids (Redmi / newer Instagram)
  // Find TextViews with text inside the message_list area, excluding UI elements
  if (messageElements.length === 0 && xmlContent.includes('message_list')) {
    // Patterns to exclude from message detection
    const excludePatterns = [
      /^сообщение/i,        // "Сообщение..." composer placeholder
      /коснитесь/i,         // "Коснитесь дважды..." heart hint
      /нажмите/i,           // "Нажмите..." UI hint
      /^\d{1,2}:\d{2}$/,    // Pure time "11:01"
      /^(сегодня|вчера|today|yesterday)/i,  // Date separators (standalone)
    ];

    // Find the composer Y position to exclude elements below it
    let composerY = Infinity;
    for (const el of elements) {
      if (el.resourceId.includes('row_thread_composer')) {
        composerY = el.bounds.y1;
        break;
      }
    }

    for (const el of elements) {
      if (
        el.className === 'android.widget.TextView' &&
        el.text &&
        el.text.length > 0 &&
        !el.resourceId &&                    // No resource-id (not a UI element)
        el.bounds.x1 > 0 &&                  // Not full-width (excludes date separators)
        el.bounds.y1 < composerY &&           // Above the composer
        !excludePatterns.some(p => p.test(el.text))
      ) {
        messageElements.push(el);
      }
    }
  }

  // Also capture media indicators from content-desc
  // (voice messages, shared reels, photos sent within chat)
  for (const el of elements) {
    if (el.contentDesc && el.resourceId.includes('message_content')) {
      const cd = el.contentDesc.toLowerCase();
      // Detect media in Russian, English, and Uzbek
      if (cd.includes('голосов') || cd.includes('видео') || cd.includes('фото') ||
          cd.includes('стикер') || cd.includes('reel') || cd.includes('gif') ||
          cd.includes('voice') || cd.includes('video') || cd.includes('photo') ||
          cd.includes('sticker') || cd.includes('audio') || cd.includes('image') ||
          cd.includes('ovozli') || cd.includes('rasm') || cd.includes('shared')) {
        messageElements.push({
          ...el,
          text: `[${el.contentDesc}]`,
        });
      }
    }
  }

  // Capture action logs (e.g. "replied to an ad")
  for (const el of elements) {
    if (el.resourceId.includes('message_action_log') && el.text) {
      messageElements.push({
        ...el,
        text: `[${el.text}]`,
      });
    }
  }

  if (messageElements.length === 0) {
    return messages;
  }

  // Sort by y-position for correct order
  messageElements.sort((a, b) => a.bounds.y1 - b.bounds.y1);

  // Calculate screen width for left/right detection
  let maxX = 0;
  for (const el of messageElements) {
    if (el.bounds.x2 > maxX) maxX = el.bounds.x2;
  }
  const threshold = maxX * 0.4;

  for (const el of messageElements) {
    const isFromMe = el.bounds.x1 > threshold;
    messages.push({
      text: el.text,
      resourceId: el.resourceId,
      isFromMe,
      bounds: el.bounds,
    });
  }

  return messages;
}

// ==================== IN-CHAT DATE SEPARATORS ====================

/**
 * Date separator found inside a chat conversation
 */
export interface ChatDateSeparator {
  text: string;
  date: Date | null;
  bounds: UIElement['bounds'];
}

/**
 * Parse a Russian date string from chat date separator
 * Formats: "29 янв., 21:17" | "Сегодня, 14:30" | "Вчера, 18:45"
 */
export function parseRussianDate(text: string): Date | null {
  const trimmed = text.trim();

  // "Сегодня, HH:MM"
  const todayMatch = trimmed.match(/сегодня[,\s]+(\d{1,2}):(\d{2})/i);
  if (todayMatch) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(),
      parseInt(todayMatch[1], 10), parseInt(todayMatch[2], 10));
  }

  // "Вчера, HH:MM"
  const yesterdayMatch = trimmed.match(/вчера[,\s]+(\d{1,2}):(\d{2})/i);
  if (yesterdayMatch) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1,
      parseInt(yesterdayMatch[1], 10), parseInt(yesterdayMatch[2], 10));
  }

  // "DD mon., HH:MM" — e.g. "29 янв., 21:17"
  const russianMonths: Record<string, number> = {
    'янв': 0, 'фев': 1, 'мар': 2, 'апр': 3, 'мая': 4, 'май': 4, 'июн': 5,
    'июл': 6, 'авг': 7, 'сен': 8, 'окт': 9, 'ноя': 10, 'дек': 11,
  };

  const dateMatch = trimmed.match(/(\d{1,2})\s+([а-яё]+)\.?[,\s]+(\d{1,2}):(\d{2})/i);
  if (dateMatch) {
    const day = parseInt(dateMatch[1], 10);
    const monthStr = dateMatch[2].toLowerCase().substring(0, 3);
    const hour = parseInt(dateMatch[3], 10);
    const minute = parseInt(dateMatch[4], 10);
    const month = russianMonths[monthStr];

    if (month !== undefined) {
      const now = new Date();
      let year = now.getFullYear();
      const result = new Date(year, month, day, hour, minute);
      // If date is in the future, it's probably from last year
      if (result > now) {
        year--;
        return new Date(year, month, day, hour, minute);
      }
      return result;
    }
  }

  return null;
}

/**
 * Read date separator elements from inside a chat.
 * Date separators are full-width TextViews with no resource-id, containing date text.
 * Example: text="29 янв., 21:17", bounds="[0,1115][1080,1204]"
 */
export function readChatDateSeparators(xmlContent: string): ChatDateSeparator[] {
  const separators: ChatDateSeparator[] = [];
  const elements = parseElements(xmlContent);

  // Date pattern: "DD mon., HH:MM" or "Сегодня, HH:MM" or "Вчера, HH:MM"
  const datePattern = /(\d{1,2}\s+[а-яё]+\.?\s*,\s*\d{1,2}:\d{2}|сегодня\s*,\s*\d{1,2}:\d{2}|вчера\s*,\s*\d{1,2}:\d{2})/i;

  for (const el of elements) {
    // Date separators: full-width (x1 === 0), no resource-id, has text matching date pattern
    if (
      el.bounds.x1 === 0 &&
      !el.resourceId &&
      el.text &&
      datePattern.test(el.text) &&
      el.className === 'android.widget.TextView'
    ) {
      separators.push({
        text: el.text,
        date: parseRussianDate(el.text),
        bounds: el.bounds,
      });
    }
  }

  return separators;
}

/**
 * Extract the @username from an open chat's header.
 * Uses `header_subtitle` content-desc (most reliable) or `network_attribution` text.
 * Returns null if not inside a chat or username can't be extracted.
 */
export function getOpenChatUsername(xmlContent: string): string | null {
  const elements = parseElements(xmlContent);

  // Primary: header_subtitle content-desc (always the full @username)
  for (const el of elements) {
    if (el.resourceId.includes('header_subtitle') && el.contentDesc) {
      return el.contentDesc.trim();
    }
  }

  // Fallback: network_attribution text (shown in chat intro area)
  for (const el of elements) {
    if (el.resourceId.includes('network_attribution') && el.text) {
      return el.text.trim();
    }
  }

  return null;
}

/**
 * Detect current screen type
 */
export type ScreenType =
  | 'messages_list'
  | 'chat'
  | 'reels'
  | 'home'
  | 'requests'
  | 'stories'
  | 'profile'
  | 'search'
  | 'login'
  | 'error'
  | 'unknown';

export function detectScreen(xmlContent: string): ScreenType {
  // Chat (inside a conversation)
  if (xmlContent.includes('row_thread_composer_edittext')) {
    return 'chat';
  }

  // Messages list (inbox)
  if (xmlContent.includes('row_inbox_container')) {
    // Check if it's Requests or General
    if (xmlContent.includes('Запрос') && xmlContent.includes('inbox_header_pill')) {
      return 'requests';
    }
    return 'messages_list';
  }

  // Reels
  if (xmlContent.includes('clips_viewer') || xmlContent.includes('reel_viewer')) {
    return 'reels';
  }

  // Stories
  if (xmlContent.includes('reel_viewer_') && (xmlContent.includes('story') || xmlContent.includes('stories'))) {
    return 'stories';
  }

  // Profile
  if (xmlContent.includes('profile_tab') && xmlContent.includes('action_bar_title')) {
    return 'profile';
  }

  // Search/Explore
  if (xmlContent.includes('search_tab') || xmlContent.includes('explore_')) {
    return 'search';
  }

  // Login required
  if (xmlContent.includes('login') || xmlContent.includes('Log In') || xmlContent.includes('Войти')) {
    return 'login';
  }

  // Error screen
  if (xmlContent.includes('Try Again') || xmlContent.includes('Повторить') || xmlContent.includes('error')) {
    return 'error';
  }

  // Home/Feed
  if (xmlContent.includes('feed_tab') && xmlContent.includes('direct_tab')) {
    return 'home';
  }

  return 'unknown';
}

// ==================== POPUP/DIALOG DETECTION ====================

/**
 * Popup types that can appear unexpectedly
 */
export type PopupType =
  | 'ad'                    // Sponsored content/ad
  | 'notification_prompt'   // "Turn on notifications"
  | 'permission_request'    // System permission dialog
  | 'update_prompt'         // App update dialog
  | 'rate_app'              // Rate the app dialog
  | 'confirm_dialog'        // Generic confirmation dialog
  | 'error_dialog'          // Error message dialog
  | 'login_prompt'          // Login required popup
  | 'story_reply'           // Story reply prompt
  | 'keyboard'              // Keyboard is open
  | 'none';                 // No popup detected

export interface PopupInfo {
  type: PopupType;
  dismissButton?: { x: number; y: number };
  confirmButton?: { x: number; y: number };
  description: string;
}

/**
 * Detect if there's a popup/dialog on screen
 */
export function detectPopup(xmlContent: string, elements?: UIElement[]): PopupInfo {
  const els = elements || parseElements(xmlContent);

  // Helper to find button by text patterns
  const findButton = (patterns: string[]): { x: number; y: number } | undefined => {
    for (const el of els) {
      const text = (el.text + ' ' + el.contentDesc).toLowerCase();
      for (const pattern of patterns) {
        if (text.includes(pattern.toLowerCase()) && el.clickable) {
          return { x: el.bounds.centerX, y: el.bounds.centerY };
        }
      }
    }
    return undefined;
  };

  // Helper to find X/Close button
  const findCloseButton = (): { x: number; y: number } | undefined => {
    for (const el of els) {
      const resourceId = el.resourceId.toLowerCase();
      const desc = el.contentDesc.toLowerCase();
      if (
        (resourceId.includes('close') || resourceId.includes('dismiss') ||
         resourceId.includes('cancel') || desc.includes('close') ||
         desc.includes('закрыть') || desc === 'x') &&
        el.clickable
      ) {
        return { x: el.bounds.centerX, y: el.bounds.centerY };
      }
    }
    return undefined;
  };

  // 1. Check for notification prompt
  if (
    xmlContent.includes('Turn on Notifications') ||
    xmlContent.includes('Включить уведомления') ||
    xmlContent.includes('notification') && xmlContent.includes('enable')
  ) {
    return {
      type: 'notification_prompt',
      dismissButton: findButton(['not now', 'не сейчас', 'skip', 'пропустить', 'cancel', 'отмена']),
      description: 'Notification permission prompt',
    };
  }

  // 2. Check for system permission dialog
  if (
    xmlContent.includes('com.android.permissioncontroller') ||
    xmlContent.includes('permission_') ||
    (xmlContent.includes('Allow') && xmlContent.includes('Deny'))
  ) {
    return {
      type: 'permission_request',
      dismissButton: findButton(['deny', 'don\'t allow', 'запретить', 'отклонить', 'не разрешать']),
      confirmButton: findButton(['allow', 'разрешить']),
      description: 'System permission dialog',
    };
  }

  // 3. Check for app update prompt
  if (
    xmlContent.includes('Update') && xmlContent.includes('available') ||
    xmlContent.includes('Обновить') && xmlContent.includes('доступно') ||
    xmlContent.includes('new version')
  ) {
    return {
      type: 'update_prompt',
      dismissButton: findButton(['not now', 'не сейчас', 'later', 'позже', 'skip', 'cancel']),
      description: 'App update prompt',
    };
  }

  // 4. Check for rate app dialog
  if (
    xmlContent.includes('Rate') && xmlContent.includes('app') ||
    xmlContent.includes('Оценить') ||
    xmlContent.includes('review')
  ) {
    return {
      type: 'rate_app',
      dismissButton: findButton(['not now', 'не сейчас', 'later', 'no thanks', 'cancel', 'нет']),
      description: 'Rate app dialog',
    };
  }

  // 5. Check for ad/sponsored content overlay
  if (
    xmlContent.includes('Sponsored') ||
    xmlContent.includes('Реклама') ||
    xmlContent.includes('sponsored_label')
  ) {
    const closeBtn = findCloseButton();
    if (closeBtn) {
      return {
        type: 'ad',
        dismissButton: closeBtn,
        description: 'Sponsored ad overlay',
      };
    }
  }

  // 6. Check for error dialog
  if (
    (xmlContent.includes('error') || xmlContent.includes('ошибка')) &&
    (xmlContent.includes('try again') || xmlContent.includes('повторить') || xmlContent.includes('ok'))
  ) {
    return {
      type: 'error_dialog',
      dismissButton: findButton(['ok', 'try again', 'повторить', 'понятно', 'dismiss']),
      description: 'Error dialog',
    };
  }

  // 7. Check for generic confirmation dialog (Instagram dialogs)
  if (
    xmlContent.includes('igds_alert_dialog') ||
    xmlContent.includes('dialog_root')
  ) {
    return {
      type: 'confirm_dialog',
      dismissButton: findButton(['cancel', 'отмена', 'no', 'нет', 'not now', 'не сейчас']),
      confirmButton: findButton(['ok', 'yes', 'да', 'confirm', 'подтвердить']),
      description: 'Confirmation dialog',
    };
  }

  // 8. Check for login prompt
  if (
    xmlContent.includes('Log In') && xmlContent.includes('Sign Up') ||
    xmlContent.includes('Войти') && xmlContent.includes('Регистрация')
  ) {
    return {
      type: 'login_prompt',
      description: 'Login required',
    };
  }

  // 9. Check if keyboard is open (takes up bottom portion)
  if (
    xmlContent.includes('com.google.android.inputmethod') ||
    xmlContent.includes('keyboard') ||
    xmlContent.includes('InputMethod')
  ) {
    return {
      type: 'keyboard',
      description: 'Keyboard is open',
    };
  }

  return { type: 'none', description: 'No popup detected' };
}

/**
 * Get recovery action for current state
 */
export interface RecoveryAction {
  action: 'tap' | 'back' | 'restart' | 'wait' | 'none';
  coords?: { x: number; y: number };
  description: string;
}

export function getRecoveryAction(
  screen: ScreenType,
  popup: PopupInfo
): RecoveryAction {
  // First handle popups
  if (popup.type !== 'none') {
    if (popup.dismissButton) {
      return {
        action: 'tap',
        coords: popup.dismissButton,
        description: `Dismissing ${popup.type}: ${popup.description}`,
      };
    }
    if (popup.type === 'keyboard') {
      return {
        action: 'back',
        description: 'Closing keyboard',
      };
    }
    if (popup.type === 'login_prompt') {
      return {
        action: 'restart',
        description: 'Login required, restarting app',
      };
    }
    // For popups without dismiss button, try back
    return {
      action: 'back',
      description: `Trying back for ${popup.type}`,
    };
  }

  // Handle wrong screens
  switch (screen) {
    case 'stories':
      return {
        action: 'back',
        description: 'Exiting stories view',
      };
    case 'reels':
      return {
        action: 'back',
        description: 'Exiting reels view',
      };
    case 'profile':
      return {
        action: 'back',
        description: 'Exiting profile view',
      };
    case 'search':
      return {
        action: 'back',
        description: 'Exiting search view',
      };
    case 'login':
      return {
        action: 'restart',
        description: 'Login screen detected, restarting',
      };
    case 'error':
      return {
        action: 'restart',
        description: 'Error screen detected, restarting',
      };
    case 'unknown':
      return {
        action: 'back',
        description: 'Unknown screen, trying back',
      };
    default:
      return {
        action: 'none',
        description: 'No recovery needed',
      };
  }
}
