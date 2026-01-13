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
  // Seconds
  if (/\d+\s*(с\.|сек\.)/.test(contentDesc)) {
    return 0;
  }

  // Minutes
  if (/\d+\s*мин\./.test(contentDesc)) {
    return 0;
  }

  // Hours
  const hoursMatch = contentDesc.match(/(\d+)\s*ч\./);
  if (hoursMatch) {
    return parseInt(hoursMatch[1], 10);
  }

  // Days
  const daysMatch = contentDesc.match(/(\d+)\s*дн\./);
  if (daysMatch) {
    return parseInt(daysMatch[1], 10) * 24;
  }

  // Weeks
  const weeksMatch = contentDesc.match(/(\d+)\s*нед\./);
  if (weeksMatch) {
    return parseInt(weeksMatch[1], 10) * 24 * 7;
  }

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

  for (const el of elements) {
    if (
      el.resourceId.includes('row_inbox_container') &&
      el.clickable &&
      el.contentDesc
    ) {
      const username = el.contentDesc.split(',')[0].trim();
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
      const username = el.contentDesc.split(',')[0] || 'Unknown';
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
 */
export function readChatMessages(xmlContent: string): ChatMessage[] {
  const messages: ChatMessage[] = [];
  const elements = parseElements(xmlContent);

  // Find all message elements
  const messageElements: UIElement[] = [];
  for (const el of elements) {
    if (el.resourceId.includes('direct_text_message_text_view') && el.text) {
      messageElements.push(el);
    }
  }

  if (messageElements.length === 0) {
    return messages;
  }

  // Calculate screen width from bounds
  // Find the maximum x2 value to estimate screen width
  let maxX = 0;
  for (const el of messageElements) {
    if (el.bounds.x2 > maxX) {
      maxX = el.bounds.x2;
    }
  }

  // Messages starting after 40% of screen width are likely "from me"
  // (Instagram typically shows sent messages on the right side)
  const threshold = maxX * 0.4;

  for (const el of messageElements) {
    // If message starts after threshold, it's from "me" (right-aligned)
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
