'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Save, Play, Rocket, MessageSquare, X, Download,
  Zap, Send, Trash2, Sparkles, Bot, Settings, Users, ListOrdered, Keyboard,
  FileText, Upload, File, CheckCircle, AlertCircle, Loader2,
  Database, ChevronDown, ChevronRight, Pencil, Check, RefreshCw,
  Package, Truck, Phone, Gift, ShieldAlert
} from 'lucide-react';
import type { BotVariables } from '@/lib/types';
import { FlowEditorWithProvider } from '@/components/flow/FlowEditor';
import { useFlowStore } from '@/lib/store';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';
import api from '@/lib/api';

// --- Variable Panel Helper Components ---

function VariableCategory({ icon, title, count, expanded, onToggle, children }: {
  icon: React.ReactNode;
  title: string;
  count: number;
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl" style={{ background: 'var(--background)', border: '1px solid var(--border)' }}>
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 p-3 text-left"
      >
        {expanded ? <ChevronDown className="w-3.5 h-3.5 text-muted" /> : <ChevronRight className="w-3.5 h-3.5 text-muted" />}
        <span className="text-primary">{icon}</span>
        <span className="font-medium text-sm flex-1">{title}</span>
        <span className="text-xs text-muted bg-transparent px-1.5 py-0.5 rounded-full" style={{ background: 'var(--card)' }}>{count}</span>
      </button>
      {expanded && <div className="px-3 pb-3 space-y-1.5">{children}</div>}
    </div>
  );
}

function VariableItem({ enabled, onToggle, editing, onEdit, onSave, onCancel, editForm, setEditForm, fields, display }: {
  enabled: boolean;
  onToggle: () => void;
  editing: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  editForm: Record<string, string>;
  setEditForm: (form: Record<string, string>) => void;
  fields: { key: string; label: string }[];
  display: React.ReactNode;
}) {
  if (editing) {
    return (
      <div className="rounded-lg p-2.5 space-y-2" style={{ background: 'var(--card)', border: '1px solid var(--primary)' }}>
        {fields.map(f => (
          <input
            key={f.key}
            type="text"
            value={editForm[f.key] || ''}
            onChange={(e) => setEditForm({ ...editForm, [f.key]: e.target.value })}
            placeholder={f.label}
            className="w-full px-2 py-1.5 text-xs rounded-md"
            style={{ background: 'var(--background)', border: '1px solid var(--border)', color: 'var(--foreground)' }}
          />
        ))}
        <div className="flex gap-1.5 justify-end">
          <button onClick={onCancel} className="px-2 py-1 text-xs rounded-md" style={{ background: 'var(--background)', border: '1px solid var(--border)' }}>
            <X className="w-3 h-3" />
          </button>
          <button onClick={onSave} className="px-2 py-1 text-xs rounded-md text-white" style={{ background: 'var(--primary)' }}>
            <Check className="w-3 h-3" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 rounded-lg p-2 group"
      style={{ background: 'var(--card)', opacity: enabled ? 1 : 0.5 }}
    >
      {/* Checkbox */}
      <button
        onClick={onToggle}
        className="w-4 h-4 rounded border flex-shrink-0 flex items-center justify-center"
        style={{
          background: enabled ? 'var(--primary)' : 'transparent',
          borderColor: enabled ? 'var(--primary)' : 'var(--border)',
        }}
      >
        {enabled && <Check className="w-3 h-3 text-white" />}
      </button>

      {/* Content */}
      <div className="flex-1 text-xs leading-relaxed truncate">{display}</div>

      {/* Edit button */}
      <button
        onClick={onEdit}
        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 rounded"
        style={{ background: 'var(--background)' }}
      >
        <Pencil className="w-3 h-3 text-muted" />
      </button>
    </div>
  );
}

// --- Main Page Component ---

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

  // Variables
  const [showVariables, setShowVariables] = useState(false);
  const [botVariables, setBotVariables] = useState<BotVariables | null>(null);
  const [savingVars, setSavingVars] = useState(false);
  const [reExtracting, setReExtracting] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    products: true, delivery: true, contacts: true, promotions: true, rules: true
  });
  const [editingItem, setEditingItem] = useState<{ category: string; index: number } | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});

  // Documents (RAG) - all user documents
  const [documents, setDocuments] = useState<Array<{
    id: number;
    filename: string;
    original_filename: string;
    display_name: string | null;
    file_type: string;
    file_size: number;
    upload_date: string;
    processing_status: string;
    processing_error?: string | null;
    num_chunks?: number;
    num_tokens?: number | null;
    keywords?: string;
    active_version_id?: number | null;
    active_version_number?: number;
  }>>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [editingDocId, setEditingDocId] = useState<number | null>(null);
  const [editDocName, setEditDocName] = useState('');
  const [expandedDocId, setExpandedDocId] = useState<number | null>(null);
  const [docVersions, setDocVersions] = useState<Record<number, Array<{
    id: number;
    version_number: number;
    original_filename: string;
    file_type: string;
    file_size: number;
    processing_status: string;
    created_at: string;
    is_active: boolean;
  }>>>({});
  const [uploadingVersion, setUploadingVersion] = useState<number | null>(null);
  const [makeVersionActive, setMakeVersionActive] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const versionFileInputRef = useRef<HTMLInputElement>(null);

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

      // Load variables
      if (botData.variables) {
        setBotVariables(botData.variables);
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

  // Save variables to backend
  const saveVariables = useCallback(async (vars: BotVariables) => {
    setSavingVars(true);
    try {
      await api.updateBot(botId, { variables: vars } as any);
    } catch (err) {
      console.error('Failed to save variables:', err);
    } finally {
      setSavingVars(false);
    }
  }, [botId]);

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

  // Document functions - load ALL user documents (not just bot-specific)
  const loadDocuments = async () => {
    setLoadingDocs(true);
    try {
      const response = await api.getUserDocuments();
      const data = (response as any).data || response;
      setDocuments(Array.isArray(data) ? data : []);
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
      await api.uploadUserDocument(file);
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
      await api.deleteUserDocument(docId);
      setDocuments(docs => docs.filter(d => d.id !== docId));
    } catch (error) {
      console.error('Failed to delete document:', error);
    }
  };

  const startEditingDoc = (doc: typeof documents[0]) => {
    setEditingDocId(doc.id);
    setEditDocName(doc.display_name || doc.original_filename);
  };

  const saveDocDisplayName = async (docId: number) => {
    try {
      await api.updateDocumentDisplayName(docId, editDocName);
      setDocuments(docs => docs.map(d =>
        d.id === docId ? { ...d, display_name: editDocName } : d
      ));
    } catch (error) {
      console.error('Failed to update display name:', error);
    }
    setEditingDocId(null);
  };

  const cancelEditingDoc = () => {
    setEditingDocId(null);
    setEditDocName('');
  };

  // Version management functions
  const loadDocumentVersions = async (docId: number) => {
    try {
      const response = await api.getDocumentVersions(docId);
      setDocVersions(prev => ({ ...prev, [docId]: response.versions }));
    } catch (error) {
      console.error('Failed to load versions:', error);
    }
  };

  const toggleDocExpanded = async (docId: number) => {
    if (expandedDocId === docId) {
      setExpandedDocId(null);
    } else {
      setExpandedDocId(docId);
      if (!docVersions[docId]) {
        await loadDocumentVersions(docId);
      }
    }
  };

  const handleVersionUpload = async (docId: number, files: FileList | null) => {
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

    setUploadingVersion(docId);
    try {
      await api.uploadDocumentVersion(docId, file, makeVersionActive);
      await loadDocuments();
      await loadDocumentVersions(docId);
    } catch (error) {
      console.error('Failed to upload version:', error);
      alert(t('uploadError'));
    } finally {
      setUploadingVersion(null);
      if (versionFileInputRef.current) {
        versionFileInputRef.current.value = '';
      }
    }
  };

  const handleSetActiveVersion = async (docId: number, versionId: number) => {
    try {
      await api.setActiveVersion(docId, versionId);
      await loadDocuments();
      await loadDocumentVersions(docId);
    } catch (error) {
      console.error('Failed to set active version:', error);
    }
  };

  const handleDeleteVersion = async (docId: number, versionId: number) => {
    if (!confirm(t('deleteVersionConfirm') || 'Удалить эту версию?')) return;

    try {
      await api.deleteDocumentVersion(docId, versionId);
      await loadDocuments();
      await loadDocumentVersions(docId);
    } catch (error: any) {
      console.error('Failed to delete version:', error);
      if (error.response?.status === 400) {
        alert(t('cannotDeleteActiveVersion') || 'Нельзя удалить активную версию');
      }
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
            onClick={() => { setShowDocuments(!showDocuments); setShowSettings(false); setShowTestChat(false); setShowVariables(false); }}
            className={`btn ${showDocuments ? 'btn-primary' : 'btn-secondary'}`}
          >
            <FileText className="w-4 h-4" />
            <span className="hidden sm:inline">{t('documents')}</span>
          </button>

          <button
            onClick={() => { setShowVariables(!showVariables); setShowDocuments(false); setShowSettings(false); setShowTestChat(false); }}
            className={`btn ${showVariables ? 'btn-primary' : 'btn-secondary'}`}
          >
            <Database className="w-4 h-4" />
            <span className="hidden sm:inline">{t('variables')}</span>
          </button>

          <button
            onClick={() => { setShowSettings(!showSettings); setShowDocuments(false); setShowTestChat(false); setShowVariables(false); }}
            className={`btn ${showSettings ? 'btn-primary' : 'btn-secondary'}`}
          >
            <Settings className="w-4 h-4" />
            <span className="hidden sm:inline">{t('settings')}</span>
          </button>

          <button
            onClick={() => { setShowTestChat(!showTestChat); setShowDocuments(false); setShowSettings(false); setShowVariables(false); }}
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

        {/* Variables Panel */}
        {showVariables && (
          <div
            className="w-96 flex flex-col animate-slide-in-right"
            style={{
              background: 'var(--card)',
              borderLeft: '1px solid var(--border)',
            }}
          >
            {/* Header */}
            <div className="p-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border)' }}>
              <div>
                <div className="flex items-center gap-2">
                  <Database className="w-5 h-5 text-primary" />
                  <span className="font-semibold">{t('variables')}</span>
                </div>
                <p className="text-xs text-muted mt-1">{t('variablesDesc')}</p>
              </div>
              <button onClick={() => setShowVariables(false)} className="btn-icon">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {!botVariables || Object.values(botVariables).every(arr => !arr || (arr as unknown[]).length === 0) ? (
                <div className="text-center py-12">
                  <Database className="w-12 h-12 mx-auto mb-3 text-muted opacity-50" />
                  <p className="text-sm font-medium text-muted">{t('noVariables')}</p>
                  <p className="text-xs text-muted mt-1">{t('noVariablesDesc')}</p>
                </div>
              ) : (
                <>
                  {/* Products */}
                  {botVariables.products && botVariables.products.length > 0 && (
                    <VariableCategory
                      icon={<Package className="w-4 h-4" />}
                      title={t('products')}
                      count={botVariables.products.length}
                      expanded={expandedCategories.products}
                      onToggle={() => setExpandedCategories(prev => ({ ...prev, products: !prev.products }))}
                    >
                      {botVariables.products.map((item, idx) => (
                        <VariableItem
                          key={idx}
                          enabled={item.enabled !== false}
                          onToggle={() => {
                            const updated = { ...botVariables };
                            updated.products = [...updated.products!];
                            updated.products[idx] = { ...updated.products[idx], enabled: item.enabled === false };
                            setBotVariables(updated);
                            saveVariables(updated);
                          }}
                          editing={editingItem?.category === 'products' && editingItem?.index === idx}
                          onEdit={() => {
                            setEditingItem({ category: 'products', index: idx });
                            setEditForm({ name: item.name, price: item.price, description: item.description });
                          }}
                          onSave={() => {
                            const updated = { ...botVariables };
                            updated.products = [...updated.products!];
                            updated.products[idx] = { ...updated.products[idx], ...editForm };
                            setBotVariables(updated);
                            saveVariables(updated);
                            setEditingItem(null);
                          }}
                          onCancel={() => setEditingItem(null)}
                          editForm={editForm}
                          setEditForm={setEditForm}
                          fields={[
                            { key: 'name', label: 'Nomi' },
                            { key: 'price', label: 'Narxi' },
                            { key: 'description', label: 'Tavsif' },
                          ]}
                          display={<><span className="font-medium">{item.name}</span>{item.price && <span className="text-muted"> — {item.price}</span>}</>}
                        />
                      ))}
                    </VariableCategory>
                  )}

                  {/* Delivery */}
                  {botVariables.delivery && botVariables.delivery.length > 0 && (
                    <VariableCategory
                      icon={<Truck className="w-4 h-4" />}
                      title={t('delivery')}
                      count={botVariables.delivery.length}
                      expanded={expandedCategories.delivery}
                      onToggle={() => setExpandedCategories(prev => ({ ...prev, delivery: !prev.delivery }))}
                    >
                      {botVariables.delivery.map((item, idx) => (
                        <VariableItem
                          key={idx}
                          enabled={item.enabled !== false}
                          onToggle={() => {
                            const updated = { ...botVariables };
                            updated.delivery = [...updated.delivery!];
                            updated.delivery[idx] = { ...updated.delivery[idx], enabled: item.enabled === false };
                            setBotVariables(updated);
                            saveVariables(updated);
                          }}
                          editing={editingItem?.category === 'delivery' && editingItem?.index === idx}
                          onEdit={() => {
                            setEditingItem({ category: 'delivery', index: idx });
                            setEditForm({ region: item.region, price: item.price, time: item.time, payment: item.payment });
                          }}
                          onSave={() => {
                            const updated = { ...botVariables };
                            updated.delivery = [...updated.delivery!];
                            updated.delivery[idx] = { ...updated.delivery[idx], ...editForm };
                            setBotVariables(updated);
                            saveVariables(updated);
                            setEditingItem(null);
                          }}
                          onCancel={() => setEditingItem(null)}
                          editForm={editForm}
                          setEditForm={setEditForm}
                          fields={[
                            { key: 'region', label: 'Hudud' },
                            { key: 'price', label: 'Narxi' },
                            { key: 'time', label: 'Vaqti' },
                            { key: 'payment', label: 'To\'lov' },
                          ]}
                          display={<><span className="font-medium">{item.region}</span><span className="text-muted"> — {item.price}</span></>}
                        />
                      ))}
                    </VariableCategory>
                  )}

                  {/* Contacts */}
                  {botVariables.contacts && botVariables.contacts.length > 0 && (
                    <VariableCategory
                      icon={<Phone className="w-4 h-4" />}
                      title={t('contacts')}
                      count={botVariables.contacts.length}
                      expanded={expandedCategories.contacts}
                      onToggle={() => setExpandedCategories(prev => ({ ...prev, contacts: !prev.contacts }))}
                    >
                      {botVariables.contacts.map((item, idx) => (
                        <VariableItem
                          key={idx}
                          enabled={item.enabled !== false}
                          onToggle={() => {
                            const updated = { ...botVariables };
                            updated.contacts = [...updated.contacts!];
                            updated.contacts[idx] = { ...updated.contacts[idx], enabled: item.enabled === false };
                            setBotVariables(updated);
                            saveVariables(updated);
                          }}
                          editing={editingItem?.category === 'contacts' && editingItem?.index === idx}
                          onEdit={() => {
                            setEditingItem({ category: 'contacts', index: idx });
                            setEditForm({ type: item.type, value: item.value, note: item.note });
                          }}
                          onSave={() => {
                            const updated = { ...botVariables };
                            updated.contacts = [...updated.contacts!];
                            updated.contacts[idx] = { ...updated.contacts[idx], ...editForm };
                            setBotVariables(updated);
                            saveVariables(updated);
                            setEditingItem(null);
                          }}
                          onCancel={() => setEditingItem(null)}
                          editForm={editForm}
                          setEditForm={setEditForm}
                          fields={[
                            { key: 'type', label: 'Turi' },
                            { key: 'value', label: 'Qiymat' },
                            { key: 'note', label: 'Izoh' },
                          ]}
                          display={<><span className="text-muted text-xs">{item.type}:</span> <span className="font-medium">{item.value}</span></>}
                        />
                      ))}
                    </VariableCategory>
                  )}

                  {/* Promotions */}
                  {botVariables.promotions && botVariables.promotions.length > 0 && (
                    <VariableCategory
                      icon={<Gift className="w-4 h-4" />}
                      title={t('promotions')}
                      count={botVariables.promotions.length}
                      expanded={expandedCategories.promotions}
                      onToggle={() => setExpandedCategories(prev => ({ ...prev, promotions: !prev.promotions }))}
                    >
                      {botVariables.promotions.map((item, idx) => (
                        <VariableItem
                          key={idx}
                          enabled={item.enabled !== false}
                          onToggle={() => {
                            const updated = { ...botVariables };
                            updated.promotions = [...updated.promotions!];
                            updated.promotions[idx] = { ...updated.promotions[idx], enabled: item.enabled === false };
                            setBotVariables(updated);
                            saveVariables(updated);
                          }}
                          editing={editingItem?.category === 'promotions' && editingItem?.index === idx}
                          onEdit={() => {
                            setEditingItem({ category: 'promotions', index: idx });
                            setEditForm({ condition: item.condition, offer: item.offer });
                          }}
                          onSave={() => {
                            const updated = { ...botVariables };
                            updated.promotions = [...updated.promotions!];
                            updated.promotions[idx] = { ...updated.promotions[idx], ...editForm };
                            setBotVariables(updated);
                            saveVariables(updated);
                            setEditingItem(null);
                          }}
                          onCancel={() => setEditingItem(null)}
                          editForm={editForm}
                          setEditForm={setEditForm}
                          fields={[
                            { key: 'condition', label: 'Shart' },
                            { key: 'offer', label: 'Taklif' },
                          ]}
                          display={<><span className="font-medium">{item.condition}</span> <span className="text-muted">→ {item.offer}</span></>}
                        />
                      ))}
                    </VariableCategory>
                  )}

                  {/* Rules */}
                  {botVariables.rules && botVariables.rules.length > 0 && (
                    <VariableCategory
                      icon={<ShieldAlert className="w-4 h-4" />}
                      title={t('rules')}
                      count={botVariables.rules.length}
                      expanded={expandedCategories.rules}
                      onToggle={() => setExpandedCategories(prev => ({ ...prev, rules: !prev.rules }))}
                    >
                      {botVariables.rules.map((item, idx) => {
                        const ruleText = typeof item === 'string' ? item : item.text;
                        const ruleEnabled = typeof item === 'string' ? true : item.enabled !== false;
                        return (
                          <VariableItem
                            key={idx}
                            enabled={ruleEnabled}
                            onToggle={() => {
                              const updated = { ...botVariables };
                              updated.rules = [...updated.rules!];
                              updated.rules[idx] = { text: ruleText, enabled: !ruleEnabled };
                              setBotVariables(updated);
                              saveVariables(updated);
                            }}
                            editing={editingItem?.category === 'rules' && editingItem?.index === idx}
                            onEdit={() => {
                              setEditingItem({ category: 'rules', index: idx });
                              setEditForm({ text: ruleText });
                            }}
                            onSave={() => {
                              const updated = { ...botVariables };
                              updated.rules = [...updated.rules!];
                              updated.rules[idx] = { text: editForm.text, enabled: ruleEnabled };
                              setBotVariables(updated);
                              saveVariables(updated);
                              setEditingItem(null);
                            }}
                            onCancel={() => setEditingItem(null)}
                            editForm={editForm}
                            setEditForm={setEditForm}
                            fields={[{ key: 'text', label: 'Qoida' }]}
                            display={<span className="font-medium text-sm">{ruleText}</span>}
                          />
                        );
                      })}
                    </VariableCategory>
                  )}
                </>
              )}
            </div>

            {/* Footer - Re-extract button */}
            {botVariables && (
              <div className="p-4" style={{ borderTop: '1px solid var(--border)' }}>
                <button
                  onClick={async () => {
                    setReExtracting(true);
                    try {
                      const result = await api.reExtractVariables(botId);
                      setBotVariables(result.variables as BotVariables);
                    } catch (err) {
                      console.error('Re-extract failed:', err);
                    } finally {
                      setReExtracting(false);
                    }
                  }}
                  disabled={reExtracting}
                  className="btn btn-secondary w-full"
                >
                  {reExtracting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                  {reExtracting ? t('reExtracting') : t('reExtract')}
                </button>
              </div>
            )}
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
              <input
                ref={versionFileInputRef}
                type="file"
                accept=".pdf,.docx,.doc,.txt,.xlsx,.xls"
                onChange={(e) => {
                  if (expandedDocId) {
                    handleVersionUpload(expandedDocId, e.target.files);
                  }
                }}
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
                      className="rounded-xl overflow-hidden"
                      style={{
                        background: 'var(--background)',
                        border: '1px solid var(--border)'
                      }}
                    >
                      {/* Main document row */}
                      <div className="p-3 flex items-start gap-3">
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
                          {editingDocId === doc.id ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="text"
                                value={editDocName}
                                onChange={(e) => setEditDocName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveDocDisplayName(doc.id);
                                  if (e.key === 'Escape') cancelEditingDoc();
                                }}
                                className="flex-1 px-2 py-1 text-sm rounded"
                                style={{ background: 'var(--card)', border: '1px solid var(--primary)' }}
                                autoFocus
                              />
                              <button
                                onClick={() => saveDocDisplayName(doc.id)}
                                className="p-1 rounded"
                                style={{ background: 'var(--primary)' }}
                              >
                                <Check className="w-3 h-3 text-black" />
                              </button>
                              <button
                                onClick={cancelEditingDoc}
                                className="p-1 rounded"
                                style={{ background: 'var(--border)' }}
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 group">
                              <p className="font-medium text-sm truncate flex-1" title={doc.display_name || doc.original_filename}>
                                {doc.display_name || doc.original_filename}
                              </p>
                              <button
                                onClick={() => startEditingDoc(doc)}
                                className="p-1 rounded opacity-0 group-hover:opacity-100 transition-opacity"
                                style={{ background: 'var(--card)' }}
                                title={t('editName')}
                              >
                                <Pencil className="w-3 h-3 text-muted" />
                              </button>
                            </div>
                          )}
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="text-xs text-muted uppercase">{doc.file_type}</span>
                            <span className="text-xs text-muted">•</span>
                            <span className="text-xs text-muted">{formatFileSize(doc.file_size)}</span>
                            {doc.active_version_number && (
                              <>
                                <span className="text-xs text-muted">•</span>
                                <span
                                  className="text-xs px-1.5 py-0.5 rounded-full font-medium"
                                  style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
                                >
                                  v{doc.active_version_number}
                                </span>
                              </>
                            )}
                          </div>
                          {doc.processing_status === 'completed' && doc.num_chunks && (
                            <p className="text-xs text-muted mt-1">
                              {doc.num_chunks} {t('chunks')} • {doc.num_tokens?.toLocaleString()} {t('tokens')}
                            </p>
                          )}
                          {doc.processing_status === 'completed' && doc.keywords && (
                            <p className="text-xs mt-1" style={{ color: 'var(--primary)' }} title={doc.keywords}>
                              {doc.keywords.length > 60 ? doc.keywords.substring(0, 60) + '...' : doc.keywords}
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
                        {/* Expand versions button */}
                        <button
                          onClick={() => toggleDocExpanded(doc.id)}
                          className="icon-btn flex-shrink-0"
                          title={t('versions') || 'Версии'}
                        >
                          {expandedDocId === doc.id ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          onClick={() => api.downloadUserDocument(doc.id, doc.display_name || doc.original_filename)}
                          className="icon-btn flex-shrink-0"
                          title={t('download')}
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

                      {/* Expanded versions section */}
                      {expandedDocId === doc.id && (
                        <div
                          className="px-3 pb-3 pt-0"
                          style={{ borderTop: '1px solid var(--border)' }}
                        >
                          {/* Upload new version */}
                          <div className="flex items-center gap-2 mt-3 mb-2">
                            <button
                              onClick={() => versionFileInputRef.current?.click()}
                              disabled={uploadingVersion === doc.id}
                              className="btn btn-secondary text-xs py-1.5 px-3"
                            >
                              {uploadingVersion === doc.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Upload className="w-3 h-3" />
                              )}
                              {t('addVersion') || 'Добавить версию'}
                            </button>
                            <label className="flex items-center gap-1.5 text-xs text-muted cursor-pointer">
                              <input
                                type="checkbox"
                                checked={makeVersionActive}
                                onChange={(e) => setMakeVersionActive(e.target.checked)}
                                className="rounded"
                              />
                              {t('makeActive') || 'Сделать активной'}
                            </label>
                          </div>

                          {/* Version list */}
                          <div className="space-y-1.5">
                            {!docVersions[doc.id] ? (
                              <div className="flex items-center justify-center py-2">
                                <Loader2 className="w-4 h-4 animate-spin text-muted" />
                              </div>
                            ) : docVersions[doc.id].length === 0 ? (
                              <p className="text-xs text-muted py-2">{t('noVersions') || 'Нет версий'}</p>
                            ) : (
                              docVersions[doc.id].map((version) => (
                                <div
                                  key={version.id}
                                  className="flex items-center gap-2 p-2 rounded-lg"
                                  style={{
                                    background: version.is_active ? 'var(--primary-dim)' : 'var(--card)',
                                    border: version.is_active ? '1px solid var(--primary)' : '1px solid transparent'
                                  }}
                                >
                                  <span
                                    className="text-xs font-medium px-1.5 py-0.5 rounded"
                                    style={{
                                      background: version.is_active ? 'var(--primary)' : 'var(--border)',
                                      color: version.is_active ? 'black' : 'var(--foreground)'
                                    }}
                                  >
                                    v{version.version_number}
                                  </span>
                                  <span className="text-xs flex-1 truncate" title={version.original_filename}>
                                    {version.original_filename}
                                  </span>
                                  <span className="text-xs text-muted">
                                    {formatFileSize(version.file_size)}
                                  </span>
                                  {version.processing_status === 'processing' && (
                                    <Loader2 className="w-3 h-3 animate-spin" style={{ color: 'var(--warning)' }} />
                                  )}
                                  {version.processing_status === 'failed' && (
                                    <AlertCircle className="w-3 h-3" style={{ color: 'var(--danger)' }} />
                                  )}
                                  {!version.is_active && version.processing_status === 'completed' && (
                                    <button
                                      onClick={() => handleSetActiveVersion(doc.id, version.id)}
                                      className="text-xs px-2 py-0.5 rounded"
                                      style={{ background: 'var(--success-dim)', color: 'var(--success)' }}
                                      title={t('setActive') || 'Сделать активной'}
                                    >
                                      {t('activate') || 'Активировать'}
                                    </button>
                                  )}
                                  {!version.is_active && (
                                    <button
                                      onClick={() => handleDeleteVersion(doc.id, version.id)}
                                      className="p-1 rounded hover:bg-red-500/10"
                                      title={t('deleteVersion') || 'Удалить версию'}
                                    >
                                      <Trash2 className="w-3 h-3" style={{ color: 'var(--danger)' }} />
                                    </button>
                                  )}
                                  {version.is_active && (
                                    <span
                                      className="text-xs px-2 py-0.5 rounded"
                                      style={{ background: 'var(--primary)', color: 'black' }}
                                    >
                                      {t('active') || 'Активна'}
                                    </span>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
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
