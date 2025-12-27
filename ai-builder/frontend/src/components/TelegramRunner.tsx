'use client';

/**
 * Telegram Runner Component
 *
 * Telegram user account automation control panel
 */

import { useState, useEffect, useRef } from 'react';
import {
  Send,
  Play,
  Square,
  Loader2,
  MessageCircle,
  X,
  AlertCircle,
  CheckCircle,
  Terminal,
  LogOut,
  Phone,
  Key,
  Lock,
  User,
  Settings,
  ExternalLink,
} from 'lucide-react';
import { useTelegramBot } from '@/lib/hooks/useTelegramBot';
import { useLanguage } from '@/lib/LanguageContext';

interface TelegramRunnerProps {
  botId: string;
  botName: string;
  onClose: () => void;
}

export function TelegramRunner({ botId, botName, onClose }: TelegramRunnerProps) {
  const { t } = useLanguage();
  const logsEndRef = useRef<HTMLDivElement>(null);

  // Form state
  const [phoneInput, setPhoneInput] = useState('');
  const [codeInput, setCodeInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [apiIdInput, setApiIdInput] = useState('');
  const [apiHashInput, setApiHashInput] = useState('');

  const {
    isConfigured,
    authStep,
    isAuthorized,
    username,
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
    sendCode,
    verifyCode,
    verify2FA,
    logout,
    startBot,
    stopBot,
    clearLogs,
  } = useTelegramBot({ botId, botName });

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Status color and icon
  const getStatusColor = () => {
    if (isRunning) return '#22c55e';
    if (isAuthorized) return '#3b82f6';
    if (error) return '#ef4444';
    return '#6b7280';
  };

  const getStatusIcon = () => {
    if (isRunning) return <Loader2 className="w-4 h-4 animate-spin" />;
    if (isAuthorized) return <CheckCircle className="w-4 h-4" />;
    if (error) return <AlertCircle className="w-4 h-4" />;
    return <Send className="w-4 h-4" />;
  };

  const getStatusText = () => {
    if (isRunning) return t('botRunning');
    if (isAuthorized) return t('telegramReady');
    return t('telegramNotAuthorized');
  };

  // Handlers
  const handleSendCode = async () => {
    if (phoneInput.trim()) {
      await sendCode(phoneInput.trim());
    }
  };

  const handleVerifyCode = async () => {
    if (codeInput.trim()) {
      const result = await verifyCode(codeInput.trim());
      if (result.success) {
        setCodeInput('');
      }
    }
  };

  const handleVerify2FA = async () => {
    if (passwordInput.trim()) {
      const success = await verify2FA(passwordInput.trim());
      if (success) {
        setPasswordInput('');
      }
    }
  };

  const handleLogout = async () => {
    if (confirm(t('telegramLogoutConfirm'))) {
      await logout();
    }
  };

  const handleSaveConfig = async () => {
    if (apiIdInput.trim() && apiHashInput.trim()) {
      const success = await saveConfig(apiIdInput.trim(), apiHashInput.trim());
      if (success) {
        setApiIdInput('');
        setApiHashInput('');
      }
    }
  };

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
    >
      <div
        className="modal-content animate-scale-in"
        style={{
          background: 'var(--background-secondary)',
          border: '3px double var(--border)',
          maxWidth: '600px',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between" style={{ marginBottom: 'var(--spacer-lg)' }}>
          <div className="flex items-center" style={{ gap: 'var(--spacer)' }}>
            <div
              className="flex items-center justify-center"
              style={{
                width: '56px',
                height: '56px',
                borderRadius: 'var(--radius-xl)',
                background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)',
              }}
            >
              <Send className="w-7 h-7 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">{t('telegramRunner')}</h2>
              <p className="text-sm text-muted">{botName}</p>
            </div>
          </div>
          <button onClick={onClose} className="icon-btn">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted" />
          </div>
        )}

        {/* API Configuration Form */}
        {!isLoading && !isConfigured && (
          <div
            style={{
              background: 'var(--background)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--spacer-lg)',
              marginBottom: 'var(--spacer-lg)',
            }}
          >
            {/* Info Banner */}
            <div
              className="flex items-center gap-3 mb-4 p-3"
              style={{
                background: 'rgba(0, 136, 204, 0.1)',
                borderRadius: 'var(--radius)',
              }}
            >
              <Settings className="w-5 h-5" style={{ color: '#0088cc' }} />
              <div>
                <p className="text-sm font-medium">{t('telegramConfigRequired')}</p>
                <p className="text-xs text-muted">{t('telegramConfigRequiredDesc')}</p>
              </div>
            </div>

            {/* Get API Link */}
            <a
              href="https://my.telegram.org/apps"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm mb-4 hover:underline"
              style={{ color: '#0088cc' }}
            >
              <ExternalLink className="w-4 h-4" />
              {t('telegramGetApiCredentials')}
            </a>

            {/* API ID Input */}
            <div className="mb-3">
              <label className="block text-sm font-medium mb-2">
                <Key className="w-4 h-4 inline mr-2" />
                {t('telegramApiId')}
              </label>
              <input
                type="text"
                value={apiIdInput}
                onChange={(e) => setApiIdInput(e.target.value)}
                placeholder={t('telegramApiIdPlaceholder')}
                className="input w-full"
                style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
              />
            </div>

            {/* API Hash Input */}
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">
                <Lock className="w-4 h-4 inline mr-2" />
                {t('telegramApiHash')}
              </label>
              <input
                type="text"
                value={apiHashInput}
                onChange={(e) => setApiHashInput(e.target.value)}
                placeholder={t('telegramApiHashPlaceholder')}
                className="input w-full"
                style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
              />
            </div>

            {/* Save Button */}
            <button
              onClick={handleSaveConfig}
              disabled={isSavingConfig || !apiIdInput.trim() || !apiHashInput.trim()}
              className="btn btn-primary w-full"
              style={{
                background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)',
                border: 'none',
              }}
            >
              {isSavingConfig ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                t('telegramSaveConfig')
              )}
            </button>

            {/* Error Message */}
            {error && (
              <div className="mt-3 text-red-500 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}
          </div>
        )}

        {/* Auth Flow */}
        {!isLoading && isConfigured && !isAuthorized && (
          <div
            style={{
              background: 'var(--background)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--spacer-lg)',
              marginBottom: 'var(--spacer-lg)',
            }}
          >
            {/* Info Banner */}
            <div
              className="flex items-center gap-3 mb-4 p-3"
              style={{
                background: 'rgba(0, 136, 204, 0.1)',
                borderRadius: 'var(--radius)',
              }}
            >
              <Send className="w-5 h-5" style={{ color: '#0088cc' }} />
              <div>
                <p className="text-sm font-medium">{t('telegramNoDeviceNeeded')}</p>
                <p className="text-xs text-muted">{t('telegramNoDeviceNeededDesc')}</p>
              </div>
            </div>

            {/* Phone Input Step */}
            {authStep === 'phone' && (
              <div>
                <label className="block text-sm font-medium mb-2">
                  <Phone className="w-4 h-4 inline mr-2" />
                  {t('telegramPhoneNumber')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder={t('telegramPhonePlaceholder')}
                    className="input flex-1"
                    style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
                  />
                  <button
                    onClick={handleSendCode}
                    disabled={isSendingCode || !phoneInput.trim()}
                    className="btn btn-primary"
                    style={{
                      background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)',
                      border: 'none',
                    }}
                  >
                    {isSendingCode ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      t('telegramSendCode')
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Code Verification Step */}
            {authStep === 'code' && (
              <div>
                <div
                  className="flex items-center gap-2 mb-3 p-2"
                  style={{
                    background: 'rgba(34, 197, 94, 0.1)',
                    borderRadius: 'var(--radius)',
                    color: '#22c55e',
                  }}
                >
                  <CheckCircle className="w-4 h-4" />
                  <span className="text-sm">{t('telegramCodeSent')}</span>
                </div>
                <label className="block text-sm font-medium mb-2">
                  <Key className="w-4 h-4 inline mr-2" />
                  {t('telegramEnterCode')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value)}
                    placeholder={t('telegramCodePlaceholder')}
                    className="input flex-1"
                    style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
                    maxLength={6}
                  />
                  <button
                    onClick={handleVerifyCode}
                    disabled={isVerifyingCode || !codeInput.trim()}
                    className="btn btn-primary"
                    style={{
                      background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)',
                      border: 'none',
                    }}
                  >
                    {isVerifyingCode ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      t('telegramVerifyCode')
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* 2FA Step */}
            {authStep === '2fa' && (
              <div>
                <div
                  className="flex items-center gap-2 mb-3 p-2"
                  style={{
                    background: 'rgba(245, 158, 11, 0.1)',
                    borderRadius: 'var(--radius)',
                    color: '#f59e0b',
                  }}
                >
                  <Lock className="w-4 h-4" />
                  <span className="text-sm">{t('telegram2FARequired')}</span>
                </div>
                <label className="block text-sm font-medium mb-2">
                  <Lock className="w-4 h-4 inline mr-2" />
                  {t('telegramEnter2FA')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder={t('telegram2FAPlaceholder')}
                    className="input flex-1"
                    style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
                  />
                  <button
                    onClick={handleVerify2FA}
                    disabled={isVerifying2FA || !passwordInput.trim()}
                    className="btn btn-primary"
                    style={{
                      background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)',
                      border: 'none',
                    }}
                  >
                    {isVerifying2FA ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      t('telegramVerify2FA')
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="mt-3 text-red-500 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}
          </div>
        )}

        {/* Authorized - User Info & Controls */}
        {!isLoading && isAuthorized && (
          <>
            {/* User Info */}
            <div
              style={{
                background: 'var(--background)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--spacer)',
                marginBottom: 'var(--spacer)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center"
                    style={{ background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)' }}
                  >
                    <User className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <p className="font-medium">@{username}</p>
                    <p className="text-xs text-muted">{t('telegramConnectedAs')}</p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="text-sm text-red-500 hover:underline flex items-center gap-1"
                >
                  <LogOut className="w-4 h-4" />
                  {t('telegramLogout')}
                </button>
              </div>
            </div>

            {/* Status Banner */}
            <div
              style={{
                background: `${getStatusColor()}15`,
                border: `1px solid ${getStatusColor()}`,
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--spacer)',
                marginBottom: 'var(--spacer)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-3 h-3 rounded-full ${isRunning ? 'animate-pulse' : ''}`}
                    style={{ background: getStatusColor() }}
                  />
                  <div>
                    <span className="font-medium" style={{ color: getStatusColor() }}>
                      {getStatusText()}
                    </span>
                    {status?.currentStep && (
                      <p className="text-xs text-muted mt-0.5">{status.currentStep}</p>
                    )}
                  </div>
                </div>
                {getStatusIcon()}
              </div>

              {/* Stats */}
              {isRunning && status && (
                <div className="flex items-center gap-4 mt-4">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-muted" />
                    <span className="text-sm">
                      {t('messagesSentShort')}: <strong>{status.messagesSent}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Control Buttons */}
            <div className="flex gap-2" style={{ marginBottom: 'var(--spacer)' }}>
              {!isRunning ? (
                <button
                  onClick={startBot}
                  disabled={isStarting}
                  className="btn btn-primary flex-1"
                  style={{
                    background: 'linear-gradient(135deg, #0088cc 0%, #00a0dc 100%)',
                    border: 'none',
                  }}
                >
                  {isStarting ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <Play className="w-5 h-5" />
                      {t('startBot')}
                    </>
                  )}
                </button>
              ) : (
                <button
                  onClick={stopBot}
                  disabled={isStopping}
                  className="btn btn-secondary flex-1"
                  style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    borderColor: '#ef4444',
                    color: '#ef4444',
                  }}
                >
                  {isStopping ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <>
                      <Square className="w-5 h-5" />
                      {t('stopBot')}
                    </>
                  )}
                </button>
              )}
            </div>
          </>
        )}

        {/* Logs */}
        {!isLoading && isConfigured && (
          <div
            style={{
              flex: 1,
              minHeight: '200px',
              maxHeight: '300px',
              background: '#0d1117',
              borderRadius: 'var(--radius-lg)',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            <div
              className="flex items-center justify-between px-3 py-2"
              style={{ background: '#161b22', borderBottom: '1px solid #30363d' }}
            >
              <div className="flex items-center gap-2 text-sm text-gray-400">
                <Terminal className="w-4 h-4" />
                {t('logs')}
              </div>
              <button
                onClick={clearLogs}
                className="text-xs text-gray-500 hover:text-gray-300"
              >
                {t('clear')}
              </button>
            </div>
            <div
              className="flex-1 overflow-y-auto p-3 font-mono text-xs"
              style={{ color: '#c9d1d9' }}
            >
              {logs.length === 0 ? (
                <div className="text-gray-500">{t('logsPlaceholder')}</div>
              ) : (
                logs.map((log, i) => (
                  <div key={i} className="mb-1">
                    {log}
                  </div>
                ))
              )}
              <div ref={logsEndRef} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
