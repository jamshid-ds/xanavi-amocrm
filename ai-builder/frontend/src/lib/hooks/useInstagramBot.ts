/**
 * React Hook for Instagram Bot Control
 *
 * Manages WebADB connection and Instagram bot lifecycle
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import {
  WebAdbConnection,
  webAdbConnection,
  isWebUsbSupported,
  InstagramBot,
  type BotState,
  type DeviceInfo,
} from '../webadb';
import api from '../api';

export interface UseInstagramBotOptions {
  botId: string;
  botName?: string;
  onLog?: (message: string) => void;
}

export interface UseInstagramBotResult {
  // Connection state
  isSupported: boolean;
  isConnected: boolean;
  deviceInfo: DeviceInfo | null;
  connectionError: string | null;

  // Bot state
  botState: BotState;
  logs: string[];

  // Actions
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  startBot: () => Promise<void>;
  stopBot: () => void;
  clearLogs: () => void;
}

export function useInstagramBot(options: UseInstagramBotOptions): UseInstagramBotResult {
  const { botId, botName, onLog } = options;

  // Connection state
  const [isConnected, setIsConnected] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Bot state
  const [botState, setBotState] = useState<BotState>({
    status: 'disconnected',
    currentStep: '',
    messagesSent: 0,
    currentCycle: 0,
  });
  const [logs, setLogs] = useState<string[]>([]);

  // Refs
  const connectionRef = useRef<WebAdbConnection>(webAdbConnection);
  const botRef = useRef<InstagramBot | null>(null);

  // Check WebUSB support
  const isSupported = typeof window !== 'undefined' && isWebUsbSupported();

  // Log handler
  const addLog = useCallback(
    (message: string) => {
      const timestamp = new Date().toLocaleTimeString();
      const logMessage = `[${timestamp}] ${message}`;
      setLogs((prev) => [...prev.slice(-100), logMessage]); // Keep last 100 logs
      onLog?.(logMessage);
    },
    [onLog]
  );

  // Connect to device
  const connect = useCallback(async () => {
    if (!isSupported) {
      setConnectionError('WebUSB is not supported in this browser');
      return;
    }

    try {
      setConnectionError(null);
      addLog('Requesting device access...');

      const info = await connectionRef.current.connect();

      setDeviceInfo(info);
      setIsConnected(true);
      setBotState((prev) => ({ ...prev, status: 'connected' }));
      addLog(`Connected to ${info.model} (${info.serial})`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connection failed';
      setConnectionError(message);
      addLog(`Connection error: ${message}`);
    }
  }, [isSupported, addLog]);

  // Disconnect from device
  const disconnect = useCallback(async () => {
    try {
      // Stop bot if running
      if (botRef.current) {
        botRef.current.stop();
        botRef.current = null;
      }

      await connectionRef.current.disconnect();
      setIsConnected(false);
      setDeviceInfo(null);
      setBotState({
        status: 'disconnected',
        currentStep: '',
        messagesSent: 0,
        currentCycle: 0,
      });
      addLog('Disconnected');
    } catch (error) {
      addLog(`Disconnect error: ${error}`);
    }
  }, [addLog]);

  // Generate AI response via API
  const generateResponse = useCallback(
    async (message: string, username: string): Promise<string | null> => {
      try {
        addLog(`Generating response for ${username}...`);
        const result = await api.chatWithBot(botId, message);
        addLog(`Response generated: ${result.response.substring(0, 50)}...`);
        return result.response;
      } catch (error) {
        addLog(`Failed to generate response: ${error}`);
        return null;
      }
    },
    [botId, addLog]
  );

  // Start bot
  const startBot = useCallback(async () => {
    if (!isConnected || !connectionRef.current) {
      addLog('Cannot start: not connected to device');
      return;
    }

    try {
      addLog('Starting Instagram bot...');

      // Fetch bot settings from API
      let priorityMode: 'priority' | 'sequential' = 'priority';
      let simulateTyping = true;

      try {
        const botData = await api.getBot(botId);
        if (botData.settings) {
          priorityMode = botData.settings.priorityMode || 'priority';
          simulateTyping = botData.settings.simulateTyping !== false;
        }
        addLog(`Settings: priorityMode=${priorityMode}, simulateTyping=${simulateTyping}`);
      } catch (e) {
        addLog('Could not load bot settings, using defaults');
      }

      // Create bot instance with settings
      botRef.current = new InstagramBot(connectionRef.current, {
        botId,
        botName,
        deviceInfo: deviceInfo || undefined,
        priorityMode,
        simulateTyping,
        onStatusChange: setBotState,
        onLog: addLog,
        generateResponse,
      });

      // Run in loop
      await botRef.current.runLoop();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bot error';
      addLog(`Bot error: ${message}`);
      setBotState((prev) => ({ ...prev, status: 'error', error: message }));
    }
  }, [isConnected, botId, botName, deviceInfo, addLog, generateResponse]);

  // Stop bot
  const stopBot = useCallback(() => {
    if (botRef.current) {
      botRef.current.stop();
      addLog('Stop signal sent');
    }
  }, [addLog]);

  // Clear logs
  const clearLogs = useCallback(() => {
    setLogs([]);
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (botRef.current) {
        botRef.current.stop();
      }
    };
  }, []);

  return {
    isSupported,
    isConnected,
    deviceInfo,
    connectionError,
    botState,
    logs,
    connect,
    disconnect,
    startBot,
    stopBot,
    clearLogs,
  };
}
