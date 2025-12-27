/**
 * React Hook for Telegram Bot Control
 *
 * Manages Telegram user account authentication and bot lifecycle via API
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import api from '../api';

export type TelegramAuthStep = 'idle' | 'phone' | 'code' | '2fa' | 'authorized';

export interface TelegramStatus {
  isConfigured: boolean;
  isAuthorized: boolean;
  isRunning: boolean;
  phone?: string;
  username?: string;
  botId?: string;
  botName?: string;
  status: string;
  messagesSent: number;
  startedAt?: string;
  currentStep?: string;
  error?: string;
}

export interface UseTelegramBotOptions {
  botId: string;
  botName?: string;
  onLog?: (message: string) => void;
}

export interface UseTelegramBotResult {
  // Config state
  isConfigured: boolean;

  // Auth state
  authStep: TelegramAuthStep;
  isAuthorized: boolean;
  username: string | null;
  phone: string | null;

  // Bot state
  isRunning: boolean;
  status: TelegramStatus | null;
  logs: string[];

  // Loading states
  isLoading: boolean;
  isSendingCode: boolean;
  isVerifyingCode: boolean;
  isVerifying2FA: boolean;
  isStarting: boolean;
  isStopping: boolean;
  isSavingConfig: boolean;

  // Error state
  error: string | null;

  // Actions
  saveConfig: (apiId: string, apiHash: string) => Promise<boolean>;
  checkStatus: () => Promise<void>;
  sendCode: (phone: string) => Promise<boolean>;
  verifyCode: (code: string) => Promise<{ success: boolean; needs2FA?: boolean }>;
  verify2FA: (password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  startBot: () => Promise<void>;
  stopBot: () => Promise<void>;
  fetchLogs: () => Promise<void>;
  clearLogs: () => void;
}

export function useTelegramBot(options: UseTelegramBotOptions): UseTelegramBotResult {
  const { botId, botName, onLog } = options;

  // Config state
  const [isConfigured, setIsConfigured] = useState(false);

  // Auth state
  const [authStep, setAuthStep] = useState<TelegramAuthStep>('idle');
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);

  // Bot state
  const [isRunning, setIsRunning] = useState(false);
  const [status, setStatus] = useState<TelegramStatus | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  // Loading states
  const [isLoading, setIsLoading] = useState(true);
  const [isSendingCode, setIsSendingCode] = useState(false);
  const [isVerifyingCode, setIsVerifyingCode] = useState(false);
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  // Error state
  const [error, setError] = useState<string | null>(null);

  // Polling interval ref
  const pollingRef = useRef<NodeJS.Timeout | null>(null);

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

  // Save Telegram API configuration
  const saveConfig = useCallback(async (apiId: string, apiHash: string): Promise<boolean> => {
    try {
      setError(null);
      setIsSavingConfig(true);
      addLog('Saving Telegram API credentials...');

      await api.saveTelegramConfig(apiId, apiHash);

      addLog('Credentials saved successfully');
      setIsConfigured(true);
      setAuthStep('phone');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save configuration';
      setError(message);
      addLog(`Error: ${message}`);
      return false;
    } finally {
      setIsSavingConfig(false);
    }
  }, [addLog]);

  // Check configuration and status
  const checkStatus = useCallback(async () => {
    try {
      setError(null);

      // Check config
      const config = await api.getTelegramConfig();
      setIsConfigured(config.is_configured);

      if (!config.is_configured) {
        setIsLoading(false);
        setAuthStep('idle');
        return;
      }

      // Get status
      const statusData = await api.getTelegramStatus();
      // Transform snake_case to camelCase for TelegramStatus interface
      setStatus({
        isConfigured: statusData.is_configured,
        isAuthorized: statusData.is_authorized,
        isRunning: statusData.is_running,
        phone: statusData.phone,
        username: statusData.username,
        botId: statusData.bot_id,
        botName: statusData.bot_name,
        status: statusData.status,
        messagesSent: statusData.messages_sent,
        startedAt: statusData.started_at,
        currentStep: statusData.current_step,
        error: statusData.error,
      });
      setIsAuthorized(statusData.is_authorized);
      setIsRunning(statusData.is_running);
      setUsername(statusData.username || null);
      setPhone(statusData.phone || null);

      if (statusData.is_authorized) {
        setAuthStep('authorized');
      } else {
        setAuthStep('phone');
      }

      setIsLoading(false);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to check status';
      setError(message);
      addLog(`Error: ${message}`);
      setIsLoading(false);
    }
  }, [addLog]);

  // Send verification code
  const sendCode = useCallback(async (phoneNumber: string): Promise<boolean> => {
    try {
      setError(null);
      setIsSendingCode(true);
      addLog(`Sending code to ${phoneNumber}...`);

      await api.telegramSendCode(phoneNumber);

      setPhone(phoneNumber);
      setAuthStep('code');
      addLog('Code sent successfully');
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to send code';
      setError(message);
      addLog(`Error: ${message}`);
      return false;
    } finally {
      setIsSendingCode(false);
    }
  }, [addLog]);

  // Verify code
  const verifyCode = useCallback(async (code: string): Promise<{ success: boolean; needs2FA?: boolean }> => {
    try {
      setError(null);
      setIsVerifyingCode(true);
      addLog('Verifying code...');

      const result = await api.telegramVerifyCode(phone!, code);

      if (result.needs_2fa) {
        setAuthStep('2fa');
        addLog('2FA required');
        return { success: false, needs2FA: true };
      }

      if (result.success) {
        setIsAuthorized(true);
        setUsername(result.username || null);
        setAuthStep('authorized');
        addLog(`Authorized as @${result.username}`);
        return { success: true };
      }

      return { success: false };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Verification failed';
      setError(message);
      addLog(`Error: ${message}`);
      return { success: false };
    } finally {
      setIsVerifyingCode(false);
    }
  }, [phone, addLog]);

  // Verify 2FA
  const verify2FA = useCallback(async (password: string): Promise<boolean> => {
    try {
      setError(null);
      setIsVerifying2FA(true);
      addLog('Verifying 2FA password...');

      const result = await api.telegramVerify2FA(password);

      if (result.success) {
        setIsAuthorized(true);
        setUsername(result.username || null);
        setAuthStep('authorized');
        addLog(`Authorized as @${result.username}`);
        return true;
      }

      return false;
    } catch (err) {
      const message = err instanceof Error ? err.message : '2FA verification failed';
      setError(message);
      addLog(`Error: ${message}`);
      return false;
    } finally {
      setIsVerifying2FA(false);
    }
  }, [addLog]);

  // Logout
  const logout = useCallback(async () => {
    try {
      setError(null);
      addLog('Logging out...');

      await api.telegramLogout();

      setIsAuthorized(false);
      setUsername(null);
      setPhone(null);
      setAuthStep('phone');
      setIsRunning(false);
      addLog('Logged out');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Logout failed';
      setError(message);
      addLog(`Error: ${message}`);
    }
  }, [addLog]);

  // Start bot
  const startBot = useCallback(async () => {
    try {
      setError(null);
      setIsStarting(true);
      addLog(`Starting bot: ${botName}...`);

      const result = await api.telegramStart(botId);

      setIsRunning(true);
      addLog(`Bot started: ${result.bot_name}`);

      // Start polling for status
      pollingRef.current = setInterval(async () => {
        try {
          const statusData = await api.getTelegramStatus();
          // Transform snake_case to camelCase
          setStatus({
            isConfigured: statusData.is_configured,
            isAuthorized: statusData.is_authorized,
            isRunning: statusData.is_running,
            phone: statusData.phone,
            username: statusData.username,
            botId: statusData.bot_id,
            botName: statusData.bot_name,
            status: statusData.status,
            messagesSent: statusData.messages_sent,
            startedAt: statusData.started_at,
            currentStep: statusData.current_step,
            error: statusData.error,
          });
          setIsRunning(statusData.is_running);

          if (!statusData.is_running && pollingRef.current) {
            clearInterval(pollingRef.current);
            pollingRef.current = null;
          }
        } catch (e) {
          // Ignore polling errors
        }
      }, 2000);

    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start bot';
      setError(message);
      addLog(`Error: ${message}`);
    } finally {
      setIsStarting(false);
    }
  }, [botId, botName, addLog]);

  // Stop bot
  const stopBot = useCallback(async () => {
    try {
      setError(null);
      setIsStopping(true);
      addLog('Stopping bot...');

      await api.telegramStop();

      setIsRunning(false);
      addLog('Bot stopped');

      // Stop polling
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to stop bot';
      setError(message);
      addLog(`Error: ${message}`);
    } finally {
      setIsStopping(false);
    }
  }, [addLog]);

  // Fetch logs from server
  const fetchLogs = useCallback(async () => {
    try {
      const result = await api.getTelegramLogs();
      setLogs(result.logs);
    } catch (err) {
      // Ignore
    }
  }, []);

  // Clear logs
  const clearLogs = useCallback(() => {
    setLogs([]);
    api.clearTelegramLogs().catch(() => {});
  }, []);

  // Initial status check
  useEffect(() => {
    checkStatus();
  }, [checkStatus]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, []);

  // Poll logs when running
  useEffect(() => {
    if (isRunning) {
      const interval = setInterval(fetchLogs, 3000);
      return () => clearInterval(interval);
    }
  }, [isRunning, fetchLogs]);

  return {
    isConfigured,
    authStep,
    isAuthorized,
    username,
    phone,
    isRunning,
    status,
    logs,
    isLoading,
    isSendingCode,
    isVerifyingCode,
    isVerifying2FA,
    isStarting,
    isStopping,
    isSavingConfig,
    error,
    saveConfig,
    checkStatus,
    sendCode,
    verifyCode,
    verify2FA,
    logout,
    startBot,
    stopBot,
    fetchLogs,
    clearLogs,
  };
}
