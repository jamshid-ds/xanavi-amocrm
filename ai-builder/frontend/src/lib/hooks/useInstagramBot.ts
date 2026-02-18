/**
 * React Hook for Instagram Bot Control
 *
 * Manages WebADB connection and Instagram bot lifecycle.
 * Supports multi-device via DeviceRegistry and two modes: realtime / dm_slide.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import {
  WebAdbConnection,
  isWebUsbSupported,
  InstagramBot,
  deviceRegistry,
  type BotState,
  type DeviceInfo,
  type BotMode,
  type SlideConfig,
  type DeviceAssignment,
} from '../webadb';
import api from '../api';

export interface UseInstagramBotOptions {
  botId: string;
  botName?: string;
  deviceSerial?: string; // If provided, use existing registry connection (no picker)
  onLog?: (message: string) => void;
}

export interface UseInstagramBotResult {
  // Connection state
  isSupported: boolean;
  isConnected: boolean;
  isConnecting: boolean;
  deviceInfo: DeviceInfo | null;
  connectionError: string | null;

  // Multi-device
  connectedDevices: DeviceAssignment[];

  // Bot state
  botState: BotState;
  logs: string[];

  // Mode
  mode: BotMode;
  setMode: (mode: BotMode) => void;
  slideConfig: SlideConfig;
  setSlideConfig: (config: SlideConfig) => void;

  // Actions
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  startBot: () => Promise<void>;
  stopBot: () => void;
  clearLogs: () => void;
}

export function useInstagramBot(options: UseInstagramBotOptions): UseInstagramBotResult {
  const { botId, botName, deviceSerial: externalSerial, onLog } = options;

  // Connection state
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectedDevices, setConnectedDevices] = useState<DeviceAssignment[]>([]);

  // Mode state
  const [mode, setMode] = useState<BotMode>('realtime');
  const [slideConfig, setSlideConfig] = useState<SlideConfig>({
    dateFrom: '',
    dateTo: '',
  });

  // Bot state
  const [botState, setBotState] = useState<BotState>({
    status: 'disconnected',
    currentStep: '',
    messagesSent: 0,
    currentCycle: 0,
  });
  const [logs, setLogs] = useState<string[]>([]);

  // Refs
  const connectionRef = useRef<WebAdbConnection | null>(null);
  const botRef = useRef<InstagramBot | null>(null);
  const deviceSerialRef = useRef<string | null>(null);
  const connectingRef = useRef<boolean>(false);

  // Conversation memory: username → conversationId (persists across messages)
  const conversationMapRef = useRef<Map<string, string>>(new Map());

  // Check WebUSB support
  const isSupported = typeof window !== 'undefined' && isWebUsbSupported();

  // Subscribe to device registry changes
  useEffect(() => {
    const unsubscribe = deviceRegistry.subscribe(() => {
      setConnectedDevices(deviceRegistry.getConnectedDevices());
    });
    // Set initial state
    setConnectedDevices(deviceRegistry.getConnectedDevices());
    return unsubscribe;
  }, []);

  // Auto-connect when externalSerial is provided (device already connected via registry)
  useEffect(() => {
    if (!externalSerial) return;
    const conn = deviceRegistry.getConnection(externalSerial);
    const assignment = deviceRegistry.getAssignment(externalSerial);
    if (conn && assignment) {
      connectionRef.current = conn;
      deviceSerialRef.current = externalSerial;
      setDeviceInfo(assignment.deviceInfo);
      setIsConnected(true);
      setBotState(prev => ({ ...prev, status: 'connected' }));

      conn.onDisconnect(() => {
        setIsConnected(false);
      });
      conn.onReconnect(() => {
        setIsConnected(true);
      });
    }
  }, [externalSerial]);

  // Log handler
  const addLog = useCallback(
    (message: string) => {
      const timestamp = new Date().toLocaleTimeString();
      const logMessage = `[${timestamp}] ${message}`;
      setLogs((prev) => [...prev.slice(-100), logMessage]);
      onLog?.(logMessage);
    },
    [onLog]
  );

  // Connect to device via registry (with lock to prevent parallel attempts)
  // If externalSerial is set, the device is already connected — skip picker
  const connect = useCallback(async () => {
    // If externalSerial provided, device is already connected via auto-connect useEffect
    if (externalSerial) return;

    if (!isSupported) {
      setConnectionError('WebUSB is not supported in this browser');
      return;
    }

    // Prevent multiple simultaneous connection attempts
    if (connectingRef.current) {
      console.log('[Hook] Connection already in progress, ignoring duplicate click');
      return;
    }
    connectingRef.current = true;
    setIsConnecting(true);

    try {
      setConnectionError(null);
      addLog('Connecting... (telefonda "USB debugging" dialog chiqsa, "Allow" bosing)');

      const { serial, info, connection } = await deviceRegistry.connectDevice();

      connectionRef.current = connection;
      deviceSerialRef.current = serial;
      setDeviceInfo(info);
      setIsConnected(true);
      setBotState((prev) => ({ ...prev, status: 'connected' }));
      addLog(`Connected to ${info.model} (${serial})`);

      // Register disconnect/reconnect callbacks for UI updates
      connection.onDisconnect(() => {
        setIsConnected(false);
        addLog('USB disconnected, waiting for reconnect...');
      });
      connection.onReconnect(() => {
        setIsConnected(true);
        addLog('USB reconnected');
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connection failed';
      setConnectionError(message);
      addLog(`Connection error: ${message}`);
    } finally {
      connectingRef.current = false;
      setIsConnecting(false);
    }
  }, [isSupported, externalSerial, addLog]);

  // Disconnect from device
  const disconnect = useCallback(async () => {
    try {
      // Stop bot if running
      if (botRef.current) {
        botRef.current.stop();
        botRef.current = null;
      }

      if (deviceSerialRef.current) {
        await deviceRegistry.disconnectDevice(deviceSerialRef.current);
      }

      connectionRef.current = null;
      deviceSerialRef.current = null;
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

  // Generate AI response via API (with conversation memory per username)
  // conversationId can be passed by the bot (e.g. from slide conversation seed in DB)
  const generateResponse = useCallback(
    async (message: string, username: string, conversationId?: string): Promise<{ response: string; conversationId?: string } | null> => {
      try {
        addLog(`Generating response for ${username}...`);
        // Priority: explicit conversationId (from bot/DB) > in-memory map
        const existingConvId = conversationId || conversationMapRef.current.get(username);
        const result = await api.chatWithBot(botId, message, existingConvId);

        // Store conversationId for future messages from this user
        if (result.conversation_id) {
          conversationMapRef.current.set(username, result.conversation_id);
        }

        addLog(`Response generated: ${result.response.substring(0, 50)}...`);
        return { response: result.response, conversationId: result.conversation_id };
      } catch (error) {
        addLog(`Failed to generate response: ${error}`);
        return null;
      }
    },
    [botId, addLog]
  );

  // Start bot with mode
  const startBot = useCallback(async () => {
    if (!isConnected || !connectionRef.current) {
      addLog('Cannot start: not connected to device');
      return;
    }

    // Validate slide config if in DM slide mode
    if (mode === 'dm_slide') {
      if (!slideConfig.dateFrom || !slideConfig.dateTo) {
        addLog('Cannot start DM Slide: please set date range');
        return;
      }
    }

    try {
      addLog(`Starting Instagram bot (${mode === 'realtime' ? 'Real-time' : 'DM Slide'} mode)...`);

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

      // Create bot instance with mode settings
      botRef.current = new InstagramBot(connectionRef.current, {
        botId,
        botName,
        deviceInfo: deviceInfo || undefined,
        priorityMode,
        simulateTyping,
        mode,
        slideConfig: mode === 'dm_slide' ? slideConfig : undefined,
        onStatusChange: setBotState,
        onLog: addLog,
        generateResponse,
      });

      // Assign bot to device in registry
      if (deviceSerialRef.current) {
        deviceRegistry.assignBot(deviceSerialRef.current, botId, botName || '', mode, mode === 'dm_slide' ? slideConfig : undefined);
      }

      // Run
      await botRef.current.runLoop();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Bot error';
      addLog(`Bot error: ${message}`);
      setBotState((prev) => ({ ...prev, status: 'error', error: message }));
    } finally {
      // Clear assignment when bot stops
      if (deviceSerialRef.current) {
        deviceRegistry.clearAssignment(deviceSerialRef.current);
      }
    }
  }, [isConnected, botId, botName, deviceInfo, mode, slideConfig, addLog, generateResponse]);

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
    isConnecting,
    deviceInfo,
    connectionError,
    connectedDevices,
    botState,
    logs,
    mode,
    setMode,
    slideConfig,
    setSlideConfig,
    connect,
    disconnect,
    startBot,
    stopBot,
    clearLogs,
  };
}
