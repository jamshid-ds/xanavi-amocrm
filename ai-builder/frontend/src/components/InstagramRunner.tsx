'use client';

/**
 * Instagram Runner Component
 *
 * Browser-based Instagram bot control using WebADB
 */

import { useEffect, useRef } from 'react';
import {
  Smartphone,
  Play,
  Square,
  Usb,
  Loader2,
  MessageCircle,
  RefreshCw,
  X,
  AlertCircle,
  CheckCircle,
  Pause,
  Terminal,
} from 'lucide-react';
import { useInstagramBot } from '@/lib/hooks/useInstagramBot';
import { useLanguage } from '@/lib/LanguageContext';

interface InstagramRunnerProps {
  botId: string;
  botName: string;
  onClose: () => void;
}

export function InstagramRunner({ botId, botName, onClose }: InstagramRunnerProps) {
  const { t } = useLanguage();
  const logsEndRef = useRef<HTMLDivElement>(null);

  const {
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
  } = useInstagramBot({ botId, botName });

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // Status color and icon
  const getStatusColor = () => {
    switch (botState.status) {
      case 'running':
        return '#22c55e';
      case 'paused':
        return '#f59e0b';
      case 'error':
        return '#ef4444';
      case 'connected':
        return '#3b82f6';
      default:
        return '#6b7280';
    }
  };

  const getStatusIcon = () => {
    switch (botState.status) {
      case 'running':
        return <Loader2 className="w-4 h-4 animate-spin" />;
      case 'paused':
        return <Pause className="w-4 h-4" />;
      case 'error':
        return <AlertCircle className="w-4 h-4" />;
      case 'connected':
        return <CheckCircle className="w-4 h-4" />;
      default:
        return <Smartphone className="w-4 h-4" />;
    }
  };

  const getStatusText = () => {
    switch (botState.status) {
      case 'running':
        return 'Bot ishlayapti';
      case 'paused':
        return 'Kutmoqda';
      case 'error':
        return 'Xatolik';
      case 'connected':
        return 'Ulangan';
      case 'stopped':
        return "To'xtatildi";
      default:
        return 'Ulanmagan';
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
                background: 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
              }}
            >
              <Smartphone className="w-7 h-7 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Instagram Runner (WebADB)</h2>
              <p className="text-sm text-muted">{botName}</p>
            </div>
          </div>
          <button onClick={onClose} className="icon-btn">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* WebUSB Not Supported Warning */}
        {!isSupported && (
          <div
            style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid #ef4444',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--spacer)',
              marginBottom: 'var(--spacer-lg)',
            }}
          >
            <div className="flex items-center gap-2 text-red-500">
              <AlertCircle className="w-5 h-5" />
              <span className="font-medium">WebUSB qo'llab-quvvatlanmaydi</span>
            </div>
            <p className="text-sm text-muted mt-2">
              Bu funksiya faqat Chrome yoki Edge browserlarida ishlaydi.
              Iltimos, Chrome browser ishlatib ko'ring.
            </p>
          </div>
        )}

        {/* Connection Section */}
        {isSupported && !isConnected && (
          <div
            style={{
              background: 'var(--background)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--spacer-lg)',
              marginBottom: 'var(--spacer-lg)',
              textAlign: 'center',
            }}
          >
            <Usb className="w-12 h-12 mx-auto mb-4 text-muted" />
            <h3 className="font-medium mb-2">Telefon ulanmagan</h3>
            <p className="text-sm text-muted mb-4">
              Android telefonni USB orqali kompyuterga ulang va quyidagi tugmani bosing
            </p>

            {connectionError && (
              <div className="text-red-500 text-sm mb-4">
                <AlertCircle className="w-4 h-4 inline mr-1" />
                {connectionError}
              </div>
            )}

            <button
              onClick={connect}
              className="btn btn-primary"
              style={{
                background: 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
                border: 'none',
              }}
            >
              <Usb className="w-5 h-5" />
              Telefonga ulanish
            </button>

            <p className="text-xs text-muted mt-4">
              * USB Debugging yoqilgan bo'lishi kerak
            </p>
          </div>
        )}

        {/* Connected - Device Info & Status */}
        {isConnected && deviceInfo && (
          <>
            {/* Device Info */}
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
                  <Smartphone className="w-5 h-5" style={{ color: 'var(--primary)' }} />
                  <div>
                    <p className="font-medium">{deviceInfo.model}</p>
                    <p className="text-xs text-muted">{deviceInfo.serial}</p>
                  </div>
                </div>
                <button
                  onClick={disconnect}
                  className="text-sm text-red-500 hover:underline"
                >
                  Uzish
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
                    className={`w-3 h-3 rounded-full ${
                      botState.status === 'running' ? 'animate-pulse' : ''
                    }`}
                    style={{ background: getStatusColor() }}
                  />
                  <div>
                    <span className="font-medium" style={{ color: getStatusColor() }}>
                      {getStatusText()}
                    </span>
                    {botState.currentStep && (
                      <p className="text-xs text-muted mt-0.5">{botState.currentStep}</p>
                    )}
                  </div>
                </div>
                {getStatusIcon()}
              </div>

              {/* Stats */}
              {(botState.status === 'running' || botState.status === 'paused') && (
                <div className="grid grid-cols-2 gap-4 mt-4">
                  <div className="flex items-center gap-2">
                    <MessageCircle className="w-4 h-4 text-muted" />
                    <span className="text-sm">
                      Yuborildi: <strong>{botState.messagesSent}</strong>
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-muted" />
                    <span className="text-sm">
                      Sikl: <strong>{botState.currentCycle}</strong>
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Control Buttons */}
            <div className="flex gap-2" style={{ marginBottom: 'var(--spacer)' }}>
              {botState.status !== 'running' && botState.status !== 'paused' ? (
                <button
                  onClick={startBot}
                  className="btn btn-primary flex-1"
                  style={{
                    background: 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
                    border: 'none',
                  }}
                >
                  <Play className="w-5 h-5" />
                  Boshlash
                </button>
              ) : (
                <button
                  onClick={stopBot}
                  className="btn btn-secondary flex-1"
                  style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    borderColor: '#ef4444',
                    color: '#ef4444',
                  }}
                >
                  <Square className="w-5 h-5" />
                  To'xtatish
                </button>
              )}
            </div>
          </>
        )}

        {/* Logs */}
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
              Logs
            </div>
            <button
              onClick={clearLogs}
              className="text-xs text-gray-500 hover:text-gray-300"
            >
              Tozalash
            </button>
          </div>
          <div
            className="flex-1 overflow-y-auto p-3 font-mono text-xs"
            style={{ color: '#c9d1d9' }}
          >
            {logs.length === 0 ? (
              <div className="text-gray-500">Loglar bu yerda ko'rinadi...</div>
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
      </div>
    </div>
  );
}
