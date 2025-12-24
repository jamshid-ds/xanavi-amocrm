/**
 * Instagram Bot Logger
 *
 * Structured logging with localStorage persistence
 */

export type LogAction =
  | 'bot_started'
  | 'bot_stopped'
  | 'app_opened'
  | 'app_closed'
  | 'screen_changed'
  | 'element_tapped'
  | 'text_typed'
  | 'message_sent'
  | 'message_received'
  | 'chat_opened'
  | 'chat_closed'
  | 'request_accepted'
  | 'scroll'
  | 'ai_response'
  | 'error'
  | 'info';

export interface LogEntry {
  id: string;
  timestamp: string;
  action: LogAction;
  details: {
    username?: string;
    message?: string;
    screen?: string;
    element?: string;
    coordinates?: { x: number; y: number };
    duration_ms?: number;
    error?: string;
    extra?: Record<string, any>;
  };
  success: boolean;
  cycle: number;
}

export interface BotSession {
  id: string;
  botId: string;
  botName: string;
  startedAt: string;
  endedAt?: string;
  deviceInfo: {
    model: string;
    serial: string;
  };
  stats: {
    messagesReceived: number;
    messagesSent: number;
    chatsProcessed: number;
    requestsAccepted: number;
    errors: number;
  };
  logs: LogEntry[];
}

const STORAGE_KEY = 'instagram_bot_sessions';
const MAX_SESSIONS = 50; // Keep last 50 sessions

export class BotLogger {
  private session: BotSession | null = null;
  private currentCycle: number = 0;
  private onLogCallback?: (entry: LogEntry) => void;

  /**
   * Start a new logging session
   */
  startSession(botId: string, botName: string, deviceInfo: { model: string; serial: string }): void {
    this.session = {
      id: this.generateId(),
      botId,
      botName,
      startedAt: new Date().toISOString(),
      deviceInfo,
      stats: {
        messagesReceived: 0,
        messagesSent: 0,
        chatsProcessed: 0,
        requestsAccepted: 0,
        errors: 0,
      },
      logs: [],
    };
    this.currentCycle = 0;

    this.log('bot_started', {
      extra: { botId, botName, device: deviceInfo.model }
    }, true);
  }

  /**
   * End current session and save to storage
   */
  endSession(): void {
    if (!this.session) return;

    this.log('bot_stopped', {
      extra: this.session.stats
    }, true);

    this.session.endedAt = new Date().toISOString();
    this.saveSession();
    this.session = null;
  }

  /**
   * Set current cycle number
   */
  setCycle(cycle: number): void {
    this.currentCycle = cycle;
  }

  /**
   * Set callback for real-time log updates
   */
  onLog(callback: (entry: LogEntry) => void): void {
    this.onLogCallback = callback;
  }

  /**
   * Log an action
   */
  log(
    action: LogAction,
    details: LogEntry['details'] = {},
    success: boolean = true
  ): LogEntry | null {
    if (!this.session) return null;

    const entry: LogEntry = {
      id: this.generateId(),
      timestamp: new Date().toISOString(),
      action,
      details,
      success,
      cycle: this.currentCycle,
    };

    // Update stats
    this.updateStats(action, success);

    // Add to session logs
    this.session.logs.push(entry);

    // Callback for real-time updates
    this.onLogCallback?.(entry);

    // Auto-save periodically (every 10 logs)
    if (this.session.logs.length % 10 === 0) {
      this.saveSession();
    }

    return entry;
  }

  // Convenience methods for common actions

  logAppOpened(): void {
    this.log('app_opened', { extra: { app: 'Instagram' } });
  }

  logAppClosed(): void {
    this.log('app_closed', { extra: { app: 'Instagram' } });
  }

  logScreenChanged(screen: string): void {
    this.log('screen_changed', { screen });
  }

  logTap(element: string, x: number, y: number): void {
    this.log('element_tapped', {
      element,
      coordinates: { x, y }
    });
  }

  logScroll(direction: 'up' | 'down'): void {
    this.log('scroll', { extra: { direction } });
  }

  logChatOpened(username: string): void {
    this.log('chat_opened', { username });
  }

  logChatClosed(username: string): void {
    this.log('chat_closed', { username });
  }

  logMessageReceived(username: string, message: string): void {
    this.log('message_received', {
      username,
      message: this.truncate(message, 200)
    });
  }

  logMessageSent(username: string, message: string): void {
    this.log('message_sent', {
      username,
      message: this.truncate(message, 200)
    });
  }

  logAiResponse(username: string, prompt: string, response: string, duration_ms: number): void {
    this.log('ai_response', {
      username,
      message: this.truncate(response, 200),
      duration_ms,
      extra: {
        prompt: this.truncate(prompt, 100),
        responseLength: response.length
      }
    });
  }

  logRequestAccepted(username: string): void {
    this.log('request_accepted', { username });
  }

  logError(error: string, details?: Record<string, any>): void {
    this.log('error', {
      error,
      extra: details
    }, false);
  }

  logInfo(message: string, extra?: Record<string, any>): void {
    this.log('info', {
      message,
      extra
    });
  }

  // Stats and session management

  private updateStats(action: LogAction, success: boolean): void {
    if (!this.session) return;

    switch (action) {
      case 'message_received':
        this.session.stats.messagesReceived++;
        break;
      case 'message_sent':
        this.session.stats.messagesSent++;
        break;
      case 'chat_opened':
        this.session.stats.chatsProcessed++;
        break;
      case 'request_accepted':
        this.session.stats.requestsAccepted++;
        break;
      case 'error':
        this.session.stats.errors++;
        break;
    }
  }

  private saveSession(): void {
    if (!this.session) return;

    try {
      const sessions = this.getAllSessions();

      // Find and update existing session or add new
      const existingIndex = sessions.findIndex(s => s.id === this.session!.id);
      if (existingIndex >= 0) {
        sessions[existingIndex] = this.session;
      } else {
        sessions.unshift(this.session);
      }

      // Keep only last MAX_SESSIONS
      const trimmed = sessions.slice(0, MAX_SESSIONS);

      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
    } catch (e) {
      console.error('Failed to save session:', e);
    }
  }

  /**
   * Get all saved sessions
   */
  getAllSessions(): BotSession[] {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      console.error('Failed to load sessions:', e);
      return [];
    }
  }

  /**
   * Get current session
   */
  getCurrentSession(): BotSession | null {
    return this.session;
  }

  /**
   * Get session by ID
   */
  getSession(sessionId: string): BotSession | undefined {
    return this.getAllSessions().find(s => s.id === sessionId);
  }

  /**
   * Delete a session
   */
  deleteSession(sessionId: string): void {
    const sessions = this.getAllSessions().filter(s => s.id !== sessionId);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  }

  /**
   * Clear all sessions
   */
  clearAllSessions(): void {
    localStorage.removeItem(STORAGE_KEY);
  }

  /**
   * Export session as JSON
   */
  exportSession(sessionId: string): string | null {
    const session = this.getSession(sessionId);
    if (!session) return null;
    return JSON.stringify(session, null, 2);
  }

  /**
   * Export session as CSV
   */
  exportSessionCsv(sessionId: string): string | null {
    const session = this.getSession(sessionId);
    if (!session) return null;

    const headers = ['timestamp', 'cycle', 'action', 'username', 'message', 'screen', 'element', 'x', 'y', 'success', 'error'];
    const rows = session.logs.map(log => [
      log.timestamp,
      log.cycle,
      log.action,
      log.details.username || '',
      (log.details.message || '').replace(/"/g, '""'),
      log.details.screen || '',
      log.details.element || '',
      log.details.coordinates?.x || '',
      log.details.coordinates?.y || '',
      log.success,
      log.details.error || ''
    ]);

    const csv = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(','))
    ].join('\n');

    return csv;
  }

  /**
   * Download session as file
   */
  downloadSession(sessionId: string, format: 'json' | 'csv' = 'json'): void {
    const content = format === 'json'
      ? this.exportSession(sessionId)
      : this.exportSessionCsv(sessionId);

    if (!content) return;

    const session = this.getSession(sessionId);
    const filename = `bot_session_${session?.botName || 'unknown'}_${sessionId.slice(0, 8)}.${format}`;

    const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/csv' });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();

    URL.revokeObjectURL(url);
  }

  // Utilities

  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }

  private truncate(str: string, maxLength: number): string {
    if (str.length <= maxLength) return str;
    return str.substring(0, maxLength) + '...';
  }
}

// Singleton instance
export const botLogger = new BotLogger();
