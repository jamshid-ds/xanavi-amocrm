'use client';

/**
 * Instagram Runner Component — Multi-Device Tab UI
 *
 * Browser-based Instagram bot control using WebADB.
 * Supports multiple USB devices simultaneously, each with independent bot instance.
 * Each device gets its own tab with mode selection, controls, and logs.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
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
  Radio,
  Send,
  Calendar,
  Plus,
  Unplug,
} from 'lucide-react';
import { useInstagramBot } from '@/lib/hooks/useInstagramBot';
import { useLanguage } from '@/lib/LanguageContext';
import { deviceRegistry } from '@/lib/webadb';
import { isWebUsbSupported } from '@/lib/webadb/connection';
import type { BotMode, DeviceInfo } from '@/lib/webadb/types';

// ==================== Types ====================

interface InstagramRunnerProps {
  botId: string;
  botName: string;
  onClose: () => void;
}

interface ConnectedDevice {
  serial: string;
  info: DeviceInfo;
}

// ==================== InstagramRunner (Modal Shell + Tabs) ====================

export function InstagramRunner({ botId, botName, onClose }: InstagramRunnerProps) {
  const { t } = useLanguage();
  const isSupported = typeof window !== 'undefined' && isWebUsbSupported();

  // Multi-device state
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [activeSerial, setActiveSerial] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  // Sync with registry on mount
  useEffect(() => {
    const syncDevices = () => {
      const registered = deviceRegistry.getConnectedDevices();
      const synced: ConnectedDevice[] = registered.map(d => ({
        serial: d.serial,
        info: d.deviceInfo,
      }));
      setDevices(synced);
      // If active tab was removed, switch to first available
      if (activeSerial && !synced.find(d => d.serial === activeSerial)) {
        setActiveSerial(synced.length > 0 ? synced[0].serial : null);
      }
    };
    const unsubscribe = deviceRegistry.subscribe(syncDevices);
    syncDevices();
    return unsubscribe;
  }, [activeSerial]);

  // Connect new device
  const connectNewDevice = useCallback(async () => {
    if (isConnecting) return;
    setIsConnecting(true);
    setConnectionError(null);

    try {
      const { serial, info } = await deviceRegistry.connectDevice();
      setDevices(prev => [...prev, { serial, info }]);
      setActiveSerial(serial);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connection failed';
      setConnectionError(message);
    } finally {
      setIsConnecting(false);
    }
  }, [isConnecting]);

  // Disconnect a device
  const disconnectDevice = useCallback(async (serial: string) => {
    await deviceRegistry.disconnectDevice(serial);
    setDevices(prev => {
      const next = prev.filter(d => d.serial !== serial);
      if (activeSerial === serial) {
        setActiveSerial(next.length > 0 ? next[0].serial : null);
      }
      return next;
    });
  }, [activeSerial]);

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content animate-scale-in"
        style={{
          background: 'var(--background-secondary)',
          border: '3px double var(--border)',
          maxWidth: '680px',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between" style={{ marginBottom: 'var(--spacer)' }}>
          <div className="flex items-center" style={{ gap: 'var(--spacer)' }}>
            <div
              className="flex items-center justify-center"
              style={{
                width: '48px',
                height: '48px',
                borderRadius: 'var(--radius-xl)',
                background: 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
              }}
            >
              <Smartphone className="w-6 h-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold">{t('instagramRunnerWebAdb')}</h2>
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
              <span className="font-medium">{t('webUsbNotSupported')}</span>
            </div>
            <p className="text-sm text-muted mt-2">{t('webUsbNotSupportedDesc')}</p>
          </div>
        )}

        {/* Tab Bar + Add Button */}
        {isSupported && (
          <div
            className="flex items-center gap-1"
            style={{
              marginBottom: 'var(--spacer)',
              overflowX: 'auto',
              paddingBottom: '2px',
            }}
          >
            {devices.map((device) => (
              <button
                key={device.serial}
                onClick={() => setActiveSerial(device.serial)}
                className="flex items-center gap-2 px-3 py-2 rounded-t-lg text-sm whitespace-nowrap transition-all"
                style={{
                  background: activeSerial === device.serial
                    ? 'var(--background)'
                    : 'transparent',
                  border: activeSerial === device.serial
                    ? '1px solid var(--border)'
                    : '1px solid transparent',
                  borderBottom: activeSerial === device.serial
                    ? '1px solid var(--background)'
                    : '1px solid var(--border)',
                  color: activeSerial === device.serial
                    ? 'var(--text)'
                    : 'var(--text-secondary)',
                  fontWeight: activeSerial === device.serial ? 600 : 400,
                }}
              >
                <Smartphone className="w-3.5 h-3.5" />
                {device.info.model}
              </button>
            ))}

            {/* Add Device Button */}
            <button
              onClick={connectNewDevice}
              disabled={isConnecting}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-all"
              style={{
                color: 'var(--primary)',
                background: 'transparent',
                border: '1px dashed var(--border)',
                opacity: isConnecting ? 0.6 : 1,
              }}
            >
              {isConnecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              {t('addDevice') || 'Qurilma qo\'shish'}
            </button>
          </div>
        )}

        {/* Connection Error */}
        {connectionError && (
          <div className="text-red-500 text-sm mb-3 flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {connectionError}
          </div>
        )}

        {/* Content Area */}
        {isSupported && devices.length === 0 ? (
          /* No Devices — Empty State */
          <div
            style={{
              background: 'var(--background)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--spacer-lg)',
              textAlign: 'center',
              flex: 1,
            }}
          >
            <Usb className="w-12 h-12 mx-auto mb-4 text-muted" />
            <h3 className="font-medium mb-2">{t('noDevicesConnected') || 'Qurilma ulanmagan'}</h3>
            <p className="text-sm text-muted mb-4">
              {t('connectPhoneDesc')}
            </p>
            <button
              onClick={connectNewDevice}
              disabled={isConnecting}
              className="btn btn-primary"
              style={{
                background: 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
                border: 'none',
                opacity: isConnecting ? 0.7 : 1,
              }}
            >
              {isConnecting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Usb className="w-5 h-5" />
              )}
              {isConnecting ? 'Connecting...' : (t('connectFirstDevice') || t('connectToPhone'))}
            </button>
            <p className="text-xs text-muted mt-4">{t('usbDebuggingNote')}</p>
          </div>
        ) : isSupported && activeSerial ? (
          /* Active Device Panel */
          <DevicePanel
            key={activeSerial}
            serial={activeSerial}
            botId={botId}
            botName={botName}
            onDisconnect={() => disconnectDevice(activeSerial)}
          />
        ) : null}
      </div>
    </div>
  );
}

// ==================== DevicePanel (Per-Device Content) ====================

interface DevicePanelProps {
  serial: string;
  botId: string;
  botName: string;
  onDisconnect: () => void;
}

function DevicePanel({ serial, botId, botName, onDisconnect }: DevicePanelProps) {
  const { t } = useLanguage();
  const logsEndRef = useRef<HTMLDivElement>(null);

  const {
    isConnected,
    deviceInfo,
    botState,
    logs,
    mode,
    setMode,
    slideConfig,
    setSlideConfig,
    startBot,
    stopBot,
    clearLogs,
  } = useInstagramBot({ botId, botName, deviceSerial: serial });

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const isRunning = botState.status === 'running' || botState.status === 'paused';

  const getStatusColor = () => {
    switch (botState.status) {
      case 'running': return '#22c55e';
      case 'paused': return '#f59e0b';
      case 'error': return '#ef4444';
      case 'connected': return '#3b82f6';
      default: return '#6b7280';
    }
  };

  const getStatusIcon = () => {
    switch (botState.status) {
      case 'running': return <Loader2 className="w-4 h-4 animate-spin" />;
      case 'paused': return <Pause className="w-4 h-4" />;
      case 'error': return <AlertCircle className="w-4 h-4" />;
      case 'connected': return <CheckCircle className="w-4 h-4" />;
      default: return <Smartphone className="w-4 h-4" />;
    }
  };

  const getStatusText = () => {
    switch (botState.status) {
      case 'running': return t('botRunning');
      case 'paused': return t('botWaiting');
      case 'error': return t('botError');
      case 'connected': return t('botConnected');
      case 'stopped': return t('botStopped');
      default: return t('botDisconnected');
    }
  };

  const canStart = () => {
    if (!isConnected) return false;
    if (isRunning) return false;
    if (mode === 'dm_slide' && (!slideConfig.dateFrom || !slideConfig.dateTo)) return false;
    return true;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      {/* Device Info */}
      {deviceInfo && (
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
              onClick={onDisconnect}
              className="flex items-center gap-1.5 text-sm text-red-500 hover:underline"
              disabled={isRunning}
              style={{ opacity: isRunning ? 0.4 : 1 }}
            >
              <Unplug className="w-3.5 h-3.5" />
              {t('disconnect')}
            </button>
          </div>
        </div>
      )}

      {/* Mode Selection */}
      {!isRunning && (
        <div
          style={{
            background: 'var(--background)',
            borderRadius: 'var(--radius-lg)',
            padding: 'var(--spacer)',
            marginBottom: 'var(--spacer)',
          }}
        >
          <p className="text-sm font-medium mb-3" style={{ color: 'var(--text-secondary)' }}>
            {t('selectMode') || 'Rejimni tanlang'}
          </p>
          <div className="flex gap-2">
            <ModeButton
              active={mode === 'realtime'}
              onClick={() => setMode('realtime')}
              icon={<Radio className="w-4 h-4" />}
              label={t('modeRealtime') || 'Real-time'}
              description={t('modeRealtimeDesc') || 'Yangi xabarlarga javob berish'}
            />
            <ModeButton
              active={mode === 'dm_slide'}
              onClick={() => setMode('dm_slide')}
              icon={<Send className="w-4 h-4" />}
              label={t('modeDmSlide') || 'DM Slide'}
              description={t('modeDmSlideDesc') || 'Eski userlarga taklif yuborish'}
            />
          </div>

          {/* DM Slide Date Range */}
          {mode === 'dm_slide' && (
            <div className="mt-3 flex gap-3">
              <div className="flex-1">
                <label className="text-xs text-muted block mb-1">
                  <Calendar className="w-3 h-3 inline mr-1" />
                  {t('dateFrom') || 'Dan'}
                </label>
                <input
                  type="date"
                  value={slideConfig.dateFrom}
                  onChange={(e) => setSlideConfig({ ...slideConfig, dateFrom: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg text-sm"
                  style={{
                    background: 'var(--background-secondary)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                  }}
                />
              </div>
              <div className="flex-1">
                <label className="text-xs text-muted block mb-1">
                  <Calendar className="w-3 h-3 inline mr-1" />
                  {t('dateTo') || 'Gacha'}
                </label>
                <input
                  type="date"
                  value={slideConfig.dateTo}
                  onChange={(e) => setSlideConfig({ ...slideConfig, dateTo: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg text-sm"
                  style={{
                    background: 'var(--background-secondary)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      )}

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
              className={`w-3 h-3 rounded-full ${botState.status === 'running' ? 'animate-pulse' : ''}`}
              style={{ background: getStatusColor() }}
            />
            <div>
              <span className="font-medium" style={{ color: getStatusColor() }}>
                {getStatusText()}
                {isRunning && (
                  <span className="text-xs ml-2" style={{ opacity: 0.7 }}>
                    ({mode === 'realtime' ? 'Real-time' : 'DM Slide'})
                  </span>
                )}
              </span>
              {botState.currentStep && (
                <p className="text-xs text-muted mt-0.5">{botState.currentStep}</p>
              )}
            </div>
          </div>
          {getStatusIcon()}
        </div>

        {/* Stats */}
        {isRunning && (
          <div className="grid grid-cols-2 gap-4 mt-4">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-muted" />
              <span className="text-sm">
                {t('messagesSentShort')}: <strong>{botState.messagesSent}</strong>
              </span>
            </div>
            {mode === 'realtime' && (
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-muted" />
                <span className="text-sm">
                  {t('cycleShort')}: <strong>{botState.currentCycle}</strong>
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Control Buttons */}
      <div className="flex gap-2" style={{ marginBottom: 'var(--spacer)' }}>
        {!isRunning ? (
          <button
            onClick={startBot}
            disabled={!canStart()}
            className="btn btn-primary flex-1"
            style={{
              background: canStart()
                ? 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)'
                : 'var(--background)',
              border: 'none',
              opacity: canStart() ? 1 : 0.5,
            }}
          >
            <Play className="w-5 h-5" />
            {mode === 'realtime'
              ? (t('startRealtime') || 'Start Real-time')
              : (t('startSlide') || 'Start DM Slide')}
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
            {t('stopBot')}
          </button>
        )}
      </div>

      {/* Logs */}
      <div
        style={{
          flex: 1,
          minHeight: '180px',
          maxHeight: '260px',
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
              <div key={i} className="mb-1">{log}</div>
            ))
          )}
          <div ref={logsEndRef} />
        </div>
      </div>
    </div>
  );
}

// ==================== ModeButton Sub-component ====================

function ModeButton({
  active,
  onClick,
  icon,
  label,
  description,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  description: string;
}) {
  return (
    <button
      onClick={onClick}
      className="flex-1 text-left p-3 rounded-lg transition-all"
      style={{
        background: active ? 'rgba(225, 48, 108, 0.1)' : 'var(--background-secondary)',
        border: active ? '2px solid #E1306C' : '2px solid var(--border)',
      }}
    >
      <div className="flex items-center gap-2 mb-1">
        <span style={{ color: active ? '#E1306C' : 'var(--text-secondary)' }}>{icon}</span>
        <span className="text-sm font-medium" style={{ color: active ? '#E1306C' : 'var(--text)' }}>
          {label}
        </span>
      </div>
      <p className="text-xs text-muted">{description}</p>
    </button>
  );
}
