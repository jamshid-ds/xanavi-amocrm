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

  // Home/Feed
  if (xmlContent.includes('feed_tab') && xmlContent.includes('direct_tab')) {
    return 'home';
  }

  return 'unknown';
}
