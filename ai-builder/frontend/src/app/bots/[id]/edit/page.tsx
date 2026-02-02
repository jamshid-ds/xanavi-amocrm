'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Save, Play, Rocket, MessageSquare, X, Download,
  Zap, Send, Trash2, Sparkles, Bot, Settings, Users, ListOrdered, Keyboard,
  FileText, Upload, File, CheckCircle, AlertCircle, Loader2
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
  const [showSettings, setShowSettings] = useState(false);
  const [showDocuments, setShowDocuments] = useState(false);
  const [testMessage, setTestMessage] = useState('');
  const [testMessages, setTestMessages] = useState<Array<{ role: string; content: string }>>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);

  // Bot settings
  const [priorityMode, setPriorityMode] = useState<'priority' | 'sequential'>('priority');
  const [simulateTyping, setSimulateTyping] = useState(true);

  // Documents (RAG)
  const [documents, setDocuments] = useState<Array<{
    id: number;
    original_filename: string;
    file_type: string;
    file_size: number;
    processing_status: string;
    processing_error?: string;
    num_chunks?: number;
    num_tokens?: number;
    keywords?: string;
    created_at: string;
  }>>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

      // Load settings
      if (botData.settings) {
        setPriorityMode(botData.settings.priorityMode || 'priority');
        setSimulateTyping(botData.settings.simulateTyping !== false);
      }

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
      // Save flow
      await api.saveFlow(botId, {
        nodes: nodes as any,
        edges: edges as any
      });

      // Save bot settings
      await api.updateBot(botId, {
        settings: {
          ...bot?.settings,
          priorityMode,
          simulateTyping
        }
      });

      setDirty(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (error) {
      console.error('Failed to save flow:', error);
    } finally {
      setSaving(false);
    }
  }, [botId, nodes, edges, saving, setDirty, bot?.settings, priorityMode, simulateTyping]);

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
      // Use chatWithBot to maintain conversation history
      const result = await api.chatWithBot(botId, testMessage, conversationId);
      setTestMessages(prev => [...prev, { role: 'assistant', content: result.response }]);
      // Save conversation_id for next messages
      if (result.conversation_id) {
        setConversationId(result.conversation_id);
      }
    } catch (error) {
      setTestMessages(prev => [...prev, { role: 'assistant', content: t('testError') }]);
    } finally {
      setTesting(false);
    }
  };

  const clearChat = () => {
    setTestMessages([]);
    setConversationId(undefined);
  };

  // Document functions
  const loadDocuments = async () => {
    setLoadingDocs(true);
    try {
      const docs = await api.getBotDocuments(botId);
      setDocuments(docs);
    } catch (error) {
      console.error('Failed to load documents:', error);
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const file = files[0];
    const allowedTypes = ['pdf', 'docx', 'doc', 'txt', 'xlsx', 'xls'];
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (!ext || !allowedTypes.includes(ext)) {
      alert(t('supportedFormats'));
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      alert(t('supportedFormats'));
      return;
    }

    setUploadingDoc(true);
    try {
      await api.uploadBotDocument(botId, file);
      await loadDocuments();
    } catch (error) {
      console.error('Failed to upload document:', error);
      alert(t('uploadError'));
    } finally {
      setUploadingDoc(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const deleteDocument = async (docId: number) => {
    if (!confirm(t('deleteDocConfirm'))) return;

    try {
      await api.deleteBotDocument(botId, docId);
      setDocuments(docs => docs.filter(d => d.id !== docId));
    } catch (error) {
      console.error('Failed to delete document:', error);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Load documents when panel opens
  useEffect(() => {
    if (showDocuments && documents.length === 0) {
      loadDocuments();
    }
  }, [showDocuments]);

  // Poll for document processing status
  useEffect(() => {
    const hasProcessing = documents.some(d => d.processing_status === 'processing' || d.processing_status === 'pending');
    if (!hasProcessing) return;

    const interval = setInterval(loadDocuments, 3000);
    return () => clearInterval(interval);
  }, [documents]);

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
            onClick={() => { setShowDocuments(!showDocuments); setShowSettings(false); setShowTestChat(false); }}
            className={`btn ${showDocuments ? 'btn-primary' : 'btn-secondary'}`}
          >
            <FileText className="w-4 h-4" />
            <span className="hidden sm:inline">{t('documents')}</span>
          </button>

          <button
            onClick={() => { setShowSettings(!showSettings); setShowDocuments(false); setShowTestChat(false); }}
            className={`btn ${showSettings ? 'btn-primary' : 'btn-secondary'}`}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">{t('settings')}</span>
          </button>

          <button
            onClick={() => { setShowTestChat(!showTestChat); setShowDocuments(false); setShowSettings(false); }}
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
          <div style={{ marginRight: '12px' }}>
            <LanguageToggle />
          </div>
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
              className="p-4 flex items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--primary-dim)' }}
                >
                  <Bot className="w-5 h-5" style={{ color: 'var(--primary)' }} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{t('testChat')}</h3>
                  <p className="text-xs text-muted truncate">{t('testBotDesc')}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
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

        {/* Settings Panel */}
        {showSettings && (
          <div
            className="w-96 flex flex-col animate-slide-in-right"
            style={{
              background: 'var(--card)',
              borderLeft: '1px solid var(--border)',
              boxShadow: '-4px 0 16px rgba(0,0,0,0.1)'
            }}
          >
            {/* Settings Header */}
            <div
              className="p-4 flex items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--secondary-dim)' }}
                >
                  <Settings className="w-5 h-5" style={{ color: 'var(--secondary)' }} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{t('botSettings')}</h3>
                  <p className="text-xs text-muted truncate">{t('instagramBotSettings')}</p>
                </div>
              </div>
              <button
                onClick={() => setShowSettings(false)}
                className="icon-btn flex-shrink-0"
                title={t('close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Settings Content */}
            <div className="flex-1 overflow-y-auto p-4">
              {/* Priority Mode Section */}
              <div
                className="rounded-xl p-4 mb-4"
                style={{
                  background: 'var(--background)',
                  border: '1px solid var(--border)'
                }}
              >
                <div className="flex items-center gap-2 mb-3">
                  <Users className="w-4 h-4 text-muted" />
                  <span className="font-semibold text-sm">{t('responseOrder')}</span>
                </div>

                <div className="space-y-2">
                  {/* Priority Option */}
                  <div
                    onClick={() => { setPriorityMode('priority'); setDirty(true); }}
                    className="flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-all"
                    style={{
                      background: priorityMode === 'priority' ? 'var(--warning-dim)' : 'transparent',
                      border: priorityMode === 'priority' ? '1px solid var(--warning)' : '1px solid var(--border)'
                    }}
                  >
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center mt-0.5 flex-shrink-0"
                      style={{
                        background: priorityMode === 'priority' ? 'var(--warning)' : 'var(--card)',
                        border: priorityMode === 'priority' ? 'none' : '2px solid var(--border)'
                      }}
                    >
                      {priorityMode === 'priority' && (
                        <div className="w-2 h-2 rounded-full bg-black" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Zap className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--warning)' }} />
                        <span className="font-medium text-sm">{t('priorityMode')}</span>
                        <span className="badge badge-warning text-[10px] py-0.5 px-2 flex-shrink-0">{t('recommended')}</span>
                      </div>
                      <p className="text-xs text-muted mt-1.5 leading-relaxed">
                        {t('priorityModeDesc')}
                      </p>
                    </div>
                  </div>

                  {/* Sequential Option */}
                  <div
                    onClick={() => { setPriorityMode('sequential'); setDirty(true); }}
                    className="flex items-start gap-3 p-3 rounded-lg cursor-pointer transition-all"
                    style={{
                      background: priorityMode === 'sequential' ? 'var(--info-dim)' : 'transparent',
                      border: priorityMode === 'sequential' ? '1px solid var(--info)' : '1px solid var(--border)'
                    }}
                  >
                    <div
                      className="w-5 h-5 rounded-full flex items-center justify-center mt-0.5 flex-shrink-0"
                      style={{
                        background: priorityMode === 'sequential' ? 'var(--info)' : 'var(--card)',
                        border: priorityMode === 'sequential' ? 'none' : '2px solid var(--border)'
                      }}
                    >
                      {priorityMode === 'sequential' && (
                        <div className="w-2 h-2 rounded-full bg-white" />
                      )}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <ListOrdered className="w-4 h-4" style={{ color: 'var(--info)' }} />
                        <span className="font-medium text-sm">{t('sequentialMode')}</span>
                      </div>
                      <p className="text-xs text-muted mt-1.5 leading-relaxed">
                        {t('sequentialModeDesc')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Typing Simulation Section */}
              <div
                className="rounded-xl p-4 mb-4"
                style={{
                  background: 'var(--background)',
                  border: '1px solid var(--border)'
                }}
              >
                <div
                  className="flex items-center justify-between cursor-pointer"
                  onClick={() => { setSimulateTyping(!simulateTyping); setDirty(true); }}
                >
                  <div className="flex items-center gap-3">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center"
                      style={{ background: simulateTyping ? 'var(--success-dim)' : 'var(--muted-dim)' }}
                    >
                      <Keyboard className="w-4 h-4" style={{ color: simulateTyping ? 'var(--success)' : 'var(--muted)' }} />
                    </div>
                    <div>
                      <span className="font-medium text-sm block">{t('humanLikeTyping')}</span>
                      <span className="text-xs text-muted">{t('humanLikeTypingDesc')}</span>
                    </div>
                  </div>
                  <div
                    className="relative w-12 h-6 rounded-full transition-all duration-200"
                    style={{
                      background: simulateTyping ? 'var(--success)' : 'var(--border)'
                    }}
                  >
                    <div
                      className="absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-200 shadow-sm"
                      style={{
                        left: simulateTyping ? '26px' : '4px'
                      }}
                    />
                  </div>
                </div>
                {simulateTyping && (
                  <p className="text-xs text-muted mt-3 pl-11 leading-relaxed">
                    {t('typingDurationNote')}
                  </p>
                )}
              </div>

              {/* Info Card */}
              <div
                className="rounded-xl p-3 flex items-start gap-3"
                style={{
                  background: 'var(--primary-dim)',
                  border: '1px solid rgba(190, 255, 29, 0.2)'
                }}
              >
                <Sparkles className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--primary)' }} />
                <p className="text-xs leading-relaxed" style={{ color: 'var(--primary)' }}>
                  {t('settingsSaveNote')}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Documents Panel */}
        {showDocuments && (
          <div
            className="w-96 flex flex-col animate-slide-in-right"
            style={{
              background: 'var(--card)',
              borderLeft: '1px solid var(--border)',
              boxShadow: '-4px 0 16px rgba(0,0,0,0.1)'
            }}
          >
            {/* Documents Header */}
            <div
              className="p-4 flex items-center justify-between gap-3"
              style={{ borderBottom: '1px solid var(--border)' }}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0"
                  style={{ background: 'var(--info-dim)' }}
                >
                  <FileText className="w-5 h-5" style={{ color: 'var(--info)' }} />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold truncate">{t('documents')}</h3>
                  <p className="text-xs text-muted truncate">{t('documentsDesc')}</p>
                </div>
              </div>
              <button
                onClick={() => setShowDocuments(false)}
                className="icon-btn flex-shrink-0"
                title={t('close')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Upload Area */}
            <div className="p-4" style={{ borderBottom: '1px solid var(--border)' }}>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.doc,.txt,.xlsx,.xls"
                onChange={(e) => handleFileUpload(e.target.files)}
                className="hidden"
              />
              <div
                onClick={() => !uploadingDoc && fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFileUpload(e.dataTransfer.files);
                }}
                className="border-2 border-dashed rounded-xl text-center cursor-pointer transition-all"
                style={{
                  borderColor: dragOver ? 'var(--primary)' : 'var(--border)',
                  background: dragOver ? 'var(--primary-dim)' : 'var(--background)',
                  padding: '40px 24px'
                }}
              >
                {uploadingDoc ? (
                  <div className="flex flex-col items-center gap-2">
                    <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--primary)' }} />
                    <p className="text-sm text-muted">{t('processing')}</p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <Upload className="w-8 h-8 mb-2 text-muted" />
                    <p className="text-sm font-medium">{t('dragDropFiles')}</p>
                    <p className="text-xs text-muted mt-1">{t('orClickToUpload')}</p>
                    <p className="text-xs text-muted mt-2">{t('supportedFormats')}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Documents List */}
            <div className="flex-1 overflow-y-auto p-4">
              {loadingDocs ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted" />
                </div>
              ) : documents.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-center">
                  <div
                    className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
                    style={{ background: 'var(--background)' }}
                  >
                    <FileText className="w-8 h-8 text-muted" />
                  </div>
                  <p className="text-muted mb-1">{t('noDocuments')}</p>
                  <p className="text-xs text-muted">{t('noDocumentsDesc')}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="rounded-xl p-3 flex items-start gap-3"
                      style={{
                        background: 'var(--background)',
                        border: '1px solid var(--border)'
                      }}
                    >
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{
                          background: doc.processing_status === 'completed'
                            ? 'var(--success-dim)'
                            : doc.processing_status === 'failed'
                              ? 'var(--danger-dim)'
                              : 'var(--warning-dim)'
                        }}
                      >
                        {doc.processing_status === 'completed' ? (
                          <CheckCircle className="w-5 h-5" style={{ color: 'var(--success)' }} />
                        ) : doc.processing_status === 'failed' ? (
                          <AlertCircle className="w-5 h-5" style={{ color: 'var(--danger)' }} />
                        ) : (
                          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--warning)' }} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate" title={doc.original_filename}>
                          {doc.original_filename}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs text-muted uppercase">{doc.file_type}</span>
                          <span className="text-xs text-muted">•</span>
                          <span className="text-xs text-muted">{formatFileSize(doc.file_size)}</span>
                        </div>
                        {doc.processing_status === 'completed' && doc.num_chunks && (
                          <p className="text-xs text-muted mt-1">
                            {doc.num_chunks} {t('chunks')} • {doc.num_tokens?.toLocaleString()} {t('tokens')}
                          </p>
                        )}
                        {doc.processing_status === 'completed' && doc.keywords && (
                          <p className="text-xs mt-1" style={{ color: 'var(--primary)' }} title={doc.keywords}>
                            🔑 {doc.keywords.length > 60 ? doc.keywords.substring(0, 60) + '...' : doc.keywords}
                          </p>
                        )}
                        {doc.processing_status === 'processing' && (
                          <p className="text-xs mt-1" style={{ color: 'var(--warning)' }}>
                            {t('processingDoc')}...
                          </p>
                        )}
                        {doc.processing_status === 'failed' && doc.processing_error && (
                          <p className="text-xs mt-1" style={{ color: 'var(--danger)' }}>
                            {doc.processing_error}
                          </p>
                        )}
                      </div>
                      <button
                        onClick={() => api.downloadBotDocument(botId, doc.id, doc.original_filename)}
                        className="icon-btn flex-shrink-0"
                        title="Download"
                      >
                        <Download className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => deleteDocument(doc.id)}
                        className="icon-btn flex-shrink-0"
                        title={t('delete')}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Info Note */}
            {documents.length > 0 && (
              <div className="p-4" style={{ borderTop: '1px solid var(--border)' }}>
                <div
                  className="rounded-xl p-3 flex items-start gap-3"
                  style={{
                    background: 'var(--info-dim)',
                    border: '1px solid rgba(59, 130, 246, 0.2)'
                  }}
                >
                  <FileText className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--info)' }} />
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--info)' }}>
                    {t('nodeKnowledgeDesc')}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
