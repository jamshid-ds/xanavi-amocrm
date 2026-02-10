/**
 * WebADB Types
 */

export interface DeviceInfo {
  serial: string;
  model: string;
  product: string;
  device: string;
  transportId: string;
}

export interface ScreenSize {
  width: number;
  height: number;
}

export interface UIElement {
  text: string;
  contentDesc: string;
  resourceId: string;
  className: string;
  bounds: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    centerX: number;
    centerY: number;
  };
  clickable: boolean;
  checkable: boolean;
  checked: boolean;
  enabled: boolean;
  focused: boolean;
  selected: boolean;
}

export interface ParsedHierarchy {
  elements: UIElement[];
  raw: string;
}

export type BotStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'error';

export interface BotState {
  status: BotStatus;
  currentStep: string;
  messagesSent: number;
  currentCycle: number;
  error?: string;
  startedAt?: Date;
  lastActivity?: Date;
}

// ==================== Bot Modes ====================

export type BotMode = 'realtime' | 'dm_slide';

export interface SlideConfig {
  dateFrom: string; // ISO date "2025-01-01"
  dateTo: string;   // ISO date "2025-06-01"
}

export interface DeviceAssignment {
  serial: string;
  deviceInfo: DeviceInfo;
  botId?: string;
  botName?: string;
  mode?: BotMode;
  slideConfig?: SlideConfig;
  status: 'idle' | 'running' | 'error';
}
