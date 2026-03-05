'use client';

/**
 * Instagram API Runner Component
 *
 * Official Meta Instagram Graph API control panel.
 * Webhook-based — no device needed, bot auto-responds to DMs.
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Instagram,
  Play,
  Square,
  Loader2,
  MessageCircle,
  X,
  AlertCircle,
  CheckCircle,
  Terminal,
  Key,
  Lock,
  Settings,
  ExternalLink,
  Trash2,
  RefreshCw,
  Copy,
  Globe,
} from 'lucide-react';
import api from '@/lib/api';
import { useLanguage } from '@/lib/LanguageContext';

interface InstagramApiRunnerProps {
  botId: string;
  botName: string;
  onClose: () => void;
}

type ViewState = 'loading' | 'setup' | 'active';

export function InstagramApiRunner({ botId, botName, onClose }: InstagramApiRunnerProps) {
  const { t } = useLanguage();
  const logsEndRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  // State
  const [view, setView] = useState<ViewState>('loading');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedField, setCopiedField] = useState('');

  // Config form
  const [pageId, setPageId] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [appSecret, setAppSecret] = useState('');

  // Status
  const [status, setStatus] = useState<any>(null);

  // Logs
  const [logs, setLogs] = useState<string[]>([]);

  // Load config on mount
  useEffect(() => {
    loadStatus();
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [botId]);

  // Poll logs when active
  useEffect(() => {
    if (view === 'active') {
      pollLogs();
      pollRef.current = setInterval(pollLogs, 3000);
      return () => {
        if (pollRef.current) clearInterval(pollRef.current);
      };
    }
  }, [view]);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  const loadStatus = async () => {
    try {
      const data = await api.igGetStatus(botId);
      setStatus(data);
      setView(data.configured ? 'active' : 'setup');
    } catch (e: any) {
      setView('setup');
    }
  };

  const pollLogs = useCallback(async () => {
    try {
      const data = await api.igGetLogs();
      setLogs(data.logs || []);
    } catch {
      // ignore
    }
  }, []);

  const handleSave = async () => {
    if (!pageId.trim() || !accessToken.trim()) return;
    setSaving(true);
    setError('');

    try {
      const result = await api.igSaveConfig({
        bot_id: botId,
        page_id: pageId.trim(),
        access_token: accessToken.trim(),
        app_secret: appSecret.trim(),
      });

      if (result.success) {
        await loadStatus();
      }
    } catch (e: any) {
      setError(e.message || 'Failed to save config');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async () => {
    if (!confirm('Deactivate Instagram API for this bot?')) return;
    try {
      await api.igDeleteConfig(botId);
      setStatus(null);
      setView('setup');
      setPageId('');
      setAccessToken('');
      setAppSecret('');
    } catch (e: any) {
      setError(e.message || 'Failed to deactivate');
    }
  };

  const handleClearLogs = async () => {
    try {
      await api.igClearLogs();
      setLogs([]);
    } catch {
      // ignore
    }
  };

  const copyToClipboard = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(''), 2000);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content animate-scale-in"
        style={{
          background: 'var(--background-secondary)',
          border: '3px double var(--border)',
          maxWidth: '600px',
          maxHeight: '85vh',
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
                background: 'linear-gradient(135deg, #E1306C 0%, #F77737 50%, #FCAF45 100%)',
              }}
            >
              <Instagram className="w-7 h-7 text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold">Instagram (API)</h2>
              <p className="text-sm text-muted">{botName}</p>
            </div>
          </div>
          <button onClick={onClose} className="icon-btn">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Loading */}
        {view === 'loading' && (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted" />
          </div>
        )}

        {/* Setup Form */}
        {view === 'setup' && (
          <div
            style={{
              background: 'var(--background)',
              borderRadius: 'var(--radius-lg)',
              padding: 'var(--spacer-lg)',
              marginBottom: 'var(--spacer-lg)',
            }}
          >
            {/* Info */}
            <div
              className="flex items-center gap-3 mb-4 p-3"
              style={{
                background: 'rgba(225, 48, 108, 0.1)',
                borderRadius: 'var(--radius)',
              }}
            >
              <Settings className="w-5 h-5" style={{ color: '#E1306C' }} />
              <div>
                <p className="text-sm font-medium">Meta Graph API Configuration</p>
                <p className="text-xs text-muted">Connect your Instagram Business account via Meta Developer Console</p>
              </div>
            </div>

            <a
              href="https://developers.facebook.com/apps"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm mb-4 hover:underline"
              style={{ color: '#E1306C' }}
            >
              <ExternalLink className="w-4 h-4" />
              Meta Developer Console
            </a>

            {/* Page ID */}
            <div className="mb-3">
              <label className="block text-sm font-medium mb-2">
                <Globe className="w-4 h-4 inline mr-2" />
                Page ID
              </label>
              <input
                type="text"
                value={pageId}
                onChange={(e) => setPageId(e.target.value)}
                placeholder="e.g. 1010118212183590"
                className="input w-full"
                style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
              />
            </div>

            {/* Access Token */}
            <div className="mb-3">
              <label className="block text-sm font-medium mb-2">
                <Key className="w-4 h-4 inline mr-2" />
                Page Access Token
              </label>
              <input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="EAAt..."
                className="input w-full"
                style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
              />
            </div>

            {/* App Secret */}
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">
                <Lock className="w-4 h-4 inline mr-2" />
                App Secret
              </label>
              <input
                type="password"
                value={appSecret}
                onChange={(e) => setAppSecret(e.target.value)}
                placeholder="0036d0e2..."
                className="input w-full"
                style={{ padding: 'var(--spacer-sm) var(--spacer)' }}
              />
            </div>

            {/* Save */}
            <button
              onClick={handleSave}
              disabled={saving || !pageId.trim() || !accessToken.trim()}
              className="btn btn-primary w-full"
              style={{
                background: 'linear-gradient(135deg, #E1306C 0%, #F77737 100%)',
                border: 'none',
              }}
            >
              {saving ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                'Save & Connect'
              )}
            </button>

            {error && (
              <div className="mt-3 text-red-500 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                {error}
              </div>
            )}
          </div>
        )}

        {/* Active State */}
        {view === 'active' && status && (
          <>
            {/* Status Banner */}
            <div
              style={{
                background: status.status === 'active' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(107, 114, 128, 0.1)',
                border: `1px solid ${status.status === 'active' ? '#22c55e' : '#6b7280'}`,
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--spacer)',
                marginBottom: 'var(--spacer)',
              }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-3 h-3 rounded-full ${status.status === 'active' ? 'animate-pulse' : ''}`}
                    style={{ background: status.status === 'active' ? '#22c55e' : '#6b7280' }}
                  />
                  <div>
                    <span
                      className="font-medium"
                      style={{ color: status.status === 'active' ? '#22c55e' : '#6b7280' }}
                    >
                      {status.status === 'active' ? 'Webhook Active' : 'Inactive'}
                    </span>
                    {status.page_id && (
                      <p className="text-xs text-muted mt-0.5">Page: {status.page_id}</p>
                    )}
                  </div>
                </div>
                {status.status === 'active' ? (
                  <CheckCircle className="w-5 h-5" style={{ color: '#22c55e' }} />
                ) : (
                  <AlertCircle className="w-5 h-5 text-muted" />
                )}
              </div>

              {/* Stats */}
              <div className="flex items-center gap-4 mt-3">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-muted" />
                  <span className="text-sm">
                    Sent: <strong>{status.messages_sent || 0}</strong>
                  </span>
                </div>
                {status.rate_limit && (
                  <div className="flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 text-muted" />
                    <span className="text-sm">
                      Rate: <strong>{status.rate_limit.used}/{status.rate_limit.limit}</strong>/hr
                    </span>
                  </div>
                )}
              </div>

              {status.last_message_at && (
                <p className="text-xs text-muted mt-2">
                  Last: {new Date(status.last_message_at).toLocaleString()}
                </p>
              )}
            </div>

            {/* Webhook URL info */}
            <div
              style={{
                background: 'var(--background)',
                borderRadius: 'var(--radius-lg)',
                padding: 'var(--spacer)',
                marginBottom: 'var(--spacer)',
              }}
            >
              <p className="text-xs text-muted mb-2">Webhook URL (set in Meta Console):</p>
              <div className="flex items-center gap-2">
                <code
                  className="text-xs flex-1 p-2"
                  style={{
                    background: 'var(--background-secondary)',
                    borderRadius: 'var(--radius)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {window.location.origin}/api/ig/webhook
                </code>
                <button
                  onClick={() => copyToClipboard(`${window.location.origin}/api/ig/webhook`, 'webhook')}
                  className="icon-btn"
                  title="Copy"
                >
                  {copiedField === 'webhook' ? (
                    <CheckCircle className="w-4 h-4" style={{ color: '#22c55e' }} />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Controls */}
            <div className="flex gap-2" style={{ marginBottom: 'var(--spacer)' }}>
              <button
                onClick={loadStatus}
                className="btn btn-secondary flex-1"
              >
                <RefreshCw className="w-4 h-4" />
                Refresh
              </button>
              <button
                onClick={handleDeactivate}
                className="btn btn-secondary"
                style={{
                  background: 'rgba(239, 68, 68, 0.1)',
                  borderColor: '#ef4444',
                  color: '#ef4444',
                }}
              >
                <Trash2 className="w-4 h-4" />
                Disconnect
              </button>
            </div>
          </>
        )}

        {/* Logs */}
        {view !== 'loading' && (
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
                onClick={handleClearLogs}
                className="text-xs text-gray-500 hover:text-gray-300"
              >
                Clear
              </button>
            </div>
            <div
              className="flex-1 overflow-y-auto p-3 font-mono text-xs"
              style={{ color: '#c9d1d9' }}
            >
              {logs.length === 0 ? (
                <div className="text-gray-500">Waiting for webhook events...</div>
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

        {error && view === 'active' && (
          <div className="mt-3 text-red-500 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4" />
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
