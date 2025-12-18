'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Save, Play, Rocket, MessageSquare, X,
  Zap, Send, Trash2, Sparkles, Bot
} from 'lucide-react';
import { FlowEditorWithProvider } from '@/components/flow/FlowEditor';
import { useFlowStore } from '@/lib/store';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';
import api from '@/lib/api';

export default function BotEditPage() {
  const params = useParams();
  const router = useRouter();
  const { t } = useLanguage();
  const botId = params.id as string;
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showTestChat, setShowTestChat] = useState(false);
  const [testMessage, setTestMessage] = useState('');
  const [testMessages, setTestMessages] = useState<Array<{ role: string; content: string }>>([]);

  const { bot, setBot, nodes, edges, setNodes, setEdges, isDirty, setDirty } = useFlowStore();

  useEffect(() => {
    loadBot();
  }, [botId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [testMessages]);

  const loadBot = async () => {
    try {
      const [botData, flowData] = await Promise.all([
        api.getBot(botId),
        api.getFlow(botId).catch(() => null)
      ]);

      setBot(botData);

      if (flowData) {
        setNodes(flowData.nodes || []);
        setEdges(flowData.edges || []);
      } else {
        setNodes([
          {
            id: 'start_1',
            type: 'start',
            position: { x: 100, y: 200 },
            data: { label: 'Start', trigger: 'message' }
          }
        ]);
        setEdges([]);
      }

      setDirty(false);
    } catch (error) {
      console.error('Failed to load bot:', error);
    } finally {
      setLoading(false);
    }
  };

  const saveFlow = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      await api.saveFlow(botId, {
        nodes: nodes as any,
        edges: edges as any
      });
      setDirty(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (error) {
      console.error('Failed to save flow:', error);
    } finally {
      setSaving(false);
    }
  }, [botId, nodes, edges, saving, setDirty]);

  // Auto-save when nodes or edges change (debounced)
  useEffect(() => {
    if (!isDirty || loading || !bot) return;

    const timer = setTimeout(() => {
      saveFlow().catch(err => {
        console.error('Auto-save failed:', err);
      });
    }, 2000); // 2 second debounce

    return () => clearTimeout(timer);
  }, [nodes, edges, isDirty, loading, bot, saveFlow]);

  // Warn before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const publishBot = async () => {
    if (!confirm(t('publishConfirm'))) return;
    try {
      await saveFlow();
      const updated = await api.publishBot(botId);
      setBot(updated);
    } catch (error) {
      console.error('Failed to publish bot:', error);
    }
  };

  const testBot = async () => {
    if (!testMessage.trim()) return;

    const userMsg = { role: 'user', content: testMessage };
    setTestMessages([...testMessages, userMsg]);
    setTestMessage('');
    setTesting(true);

    try {
      const result = await api.testBot(botId, testMessage);
      setTestMessages(prev => [...prev, { role: 'assistant', content: result.response }]);
    } catch (error) {
      setTestMessages(prev => [...prev, { role: 'assistant', content: t('testError') }]);
    } finally {
      setTesting(false);
    }
  };

  const clearChat = () => {
    setTestMessages([]);
  };

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4" style={{ background: 'var(--background)' }}>
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center animate-pulse"
          style={{ background: 'linear-gradient(135deg, var(--primary) 0%, #a0cc00 100%)' }}
        >
          <Zap className="w-8 h-8 text-black" />
        </div>
        <div className="spinner spinner-lg" />
        <p className="text-muted">{t('loading')}</p>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col" style={{ background: 'var(--background)' }}>
      {/* Header */}
      <header
        className="h-16 flex items-center justify-between px-4"
        style={{
          background: 'var(--card)',
          borderBottom: '1px solid var(--border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
        }}
      >
        {/* Left side - Back + Bot info */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => router.push('/')}
            className="icon-btn"
            title={t('back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{
                background: bot?.status === 'published'
                  ? 'linear-gradient(135deg, var(--success) 0%, #16a34a 100%)'
                  : 'linear-gradient(135deg, var(--secondary) 0%, #4f46e5 100%)'
              }}
            >
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-semibold text-base">{bot?.name || t('loading')}</h1>
              <div className="flex items-center gap-2">
                <span className={`badge ${bot?.status === 'published' ? 'badge-published' : 'badge-draft'}`}>
                  {bot?.status === 'published' ? t('active') : t('draft')}
                </span>
                {isDirty && (
                  <span className="text-xs font-medium" style={{ color: 'var(--warning)' }}>
                    • {t('unsaved')}
                  </span>
                )}
                {saveSuccess && (
                  <span className="text-xs font-medium animate-fade-in" style={{ color: 'var(--success)' }}>
                    ✓ {t('saved')}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right side - Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowTestChat(!showTestChat)}
            className={`btn ${showTestChat ? 'btn-primary' : 'btn-secondary'}`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">{t('test')}</span>
          </button>

          <div className="w-px h-8 mx-1" style={{ background: 'var(--border)' }} />

          <button
            onClick={saveFlow}
            disabled={saving || !isDirty}
            className="btn btn-secondary"
          >
            {saving ? (
              <div className="spinner" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">{t('save')}</span>
          </button>

          <button
            onClick={publishBot}
            className="btn btn-primary"
          >
            <Rocket className="w-4 h-4" />
            <span className="hidden sm:inline">{t('publish')}</span>
          </button>

          <div className="w-px h-8 mx-1" style={{ background: 'var(--border)' }} />
          <LanguageToggle />
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1">
          <FlowEditorWithProvider />
        </div>

        {/* Test Chat Panel */}
        {showTestChat && (
          <div
            className="w-96 flex flex-col animate-slide-in-right"
            style={{
              background: 'var(--card)',
              borderLeft: '1px solid var(--border)',
              boxShadow: '-4px 0 16px rgba(0,0,0,0.1)'
            }}
          >
            {/* Chat Header */}
            <div
              className="p-4 flex items-center justify-between"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ background: 'var(--primary-dim)' }}
                >
                  <Bot className="w-5 h-5" style={{ color: 'var(--primary)' }} />
                </div>
                <div>
                  <h3 className="font-semibold">{t('testChat')}</h3>
                  <p className="text-xs text-muted">{t('testBotDesc')}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                {testMessages.length > 0 && (
                  <button
                    onClick={clearChat}
                    className="icon-btn"
                    title={t('clear')}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setShowTestChat(false)}
                  className="icon-btn"
                  title={t('close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Chat Messages */}
            <div className="flex-1 overflow-y-auto p-4">
              {testMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
                    style={{ background: 'var(--background)' }}
                  >
                    <MessageSquare className="w-8 h-8 text-muted" />
                  </div>
                  <p className="text-muted mb-1">{t('sendMessage')}</p>
                  <p className="text-xs text-muted">{t('toTestBot')}</p>
                </div>
              ) : (
                <div
                  className="rounded-xl p-4 min-h-full"
                  style={{
                    background: 'rgba(30, 41, 59, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)'
                  }}
                >
                  <div className="space-y-3">
                    {testMessages.map((msg, idx) => (
                      <div
                        key={idx}
                        className="p-2 rounded-lg transition-colors hover:bg-white/[0.03]"
                      >
                        {/* Speaker label */}
                        <div
                          className="text-xs font-medium mb-1"
                          style={{ color: msg.role === 'user' ? '#3b82f6' : '#BEFF1D' }}
                        >
                          {msg.role === 'user' ? t('you') : t('assistant')}
                        </div>
                        {/* Message text */}
                        <p className="text-sm whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                      </div>
                    ))}
                    {testing && (
                      <div className="p-2 rounded-lg">
                        <div
                          className="text-xs font-medium mb-1"
                          style={{ color: '#BEFF1D' }}
                        >
                          {t('assistant')}
                        </div>
                        <div className="flex gap-1 py-2">
                          <span className="w-2 h-2 rounded-full bg-white/30 animate-bounce" style={{ animationDelay: '0ms' }} />
                          <span className="w-2 h-2 rounded-full bg-white/30 animate-bounce" style={{ animationDelay: '150ms' }} />
                          <span className="w-2 h-2 rounded-full bg-white/30 animate-bounce" style={{ animationDelay: '300ms' }} />
                        </div>
                      </div>
                    )}
                  </div>
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Chat Input */}
            <div className="p-4" style={{ borderTop: '1px solid var(--border)' }}>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && testBot()}
                  placeholder={t('typeMessage')}
                  disabled={testing}
                  className="flex-1"
                  style={{ borderRadius: '12px' }}
                />
                <button
                  onClick={testBot}
                  disabled={testing || !testMessage.trim()}
                  className="btn btn-primary"
                  style={{
                    borderRadius: '12px',
                    padding: '0 16px',
                    minWidth: '48px'
                  }}
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
