'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft, Save, Brain, Package, Percent, ShoppingCart, MessageCircle,
  Bot, Sparkles, Thermometer, Hash, FileText, Zap, Tag, Info
} from 'lucide-react';
import api from '@/lib/api';
import { Agent, AgentUpdate, UserDocument } from '@/lib/types';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';

interface LinkedDocument {
  id: number;
  document_id: number;
  filename: string;
  original_filename: string;
  display_name: string | null;
  file_type: string;
  processing_status: string;
}

const ICONS = [
  { id: 'brain', icon: Brain, label: 'Brain' },
  { id: 'package', icon: Package, label: 'Package' },
  { id: 'percent', icon: Percent, label: 'Percent' },
  { id: 'shopping-cart', icon: ShoppingCart, label: 'Cart' },
  { id: 'message-circle', icon: MessageCircle, label: 'Message' },
  { id: 'bot', icon: Bot, label: 'Bot' },
  { id: 'sparkles', icon: Sparkles, label: 'Sparkles' },
];

const ICON_COLORS: Record<string, string> = {
  'brain': '#8b5cf6',
  'package': '#3b82f6',
  'percent': '#f97316',
  'shopping-cart': '#22c55e',
  'message-circle': '#06b6d4',
  'bot': '#ec4899',
  'sparkles': '#eab308',
};

const VARIABLE_OPTIONS = [
  { key: 'products', label: 'Products', icon: Package },
  { key: 'delivery', label: 'Delivery', icon: Zap },
  { key: 'contacts', label: 'Contacts', icon: MessageCircle },
  { key: 'promotions', label: 'Promotions', icon: Percent },
  { key: 'rules', label: 'Rules', icon: Info },
];

const MEMORY_VARIABLE_OPTIONS = [
  { key: 'client_name', label: 'Client Name' },
  { key: 'client_phone', label: 'Client Phone' },
  { key: 'delivery_address', label: 'Delivery Address' },
  { key: 'selected_product', label: 'Selected Product' },
  { key: 'order_notes', label: 'Order Notes' },
];

const PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'anthropic', label: 'Anthropic' },
];

const MODELS_BY_PROVIDER: Record<string, Array<{ id: string; label: string }>> = {
  gemini: [
    { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
    { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    { id: 'gemini-1.5-flash', label: 'Gemini 1.5 Flash' },
    { id: 'gemini-1.5-pro', label: 'Gemini 1.5 Pro' },
  ],
  openai: [
    { id: 'gpt-4o', label: 'GPT-4o' },
    { id: 'gpt-4o-mini', label: 'GPT-4o Mini' },
    { id: 'gpt-4-turbo', label: 'GPT-4 Turbo' },
    { id: 'gpt-3.5-turbo', label: 'GPT-3.5 Turbo' },
  ],
  anthropic: [
    { id: 'claude-3-5-sonnet-20241022', label: 'Claude 3.5 Sonnet' },
    { id: 'claude-3-5-haiku-20241022', label: 'Claude 3.5 Haiku' },
    { id: 'claude-3-opus-20240229', label: 'Claude 3 Opus' },
  ],
};

export default function AgentEditorPage() {
  const params = useParams();
  const router = useRouter();
  const { t } = useLanguage();
  const agentId = params.id as string;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [isDirty, setDirty] = useState(false);

  // Agent form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('brain');
  const [provider, setProvider] = useState('gemini');
  const [model, setModel] = useState('gemini-2.5-flash');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [temperature, setTemperature] = useState(0.4);
  const [maxTokens, setMaxTokens] = useState(1024);
  const [variables, setVariables] = useState<string[]>([]);
  const [memoryVariables, setMemoryVariables] = useState<string[]>([]);
  const [useRag, setUseRag] = useState(false);
  const [ragTopK, setRagTopK] = useState(3);
  const [intentDescription, setIntentDescription] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  // Document states for RAG
  const [linkedDocumentIds, setLinkedDocumentIds] = useState<number[]>([]);
  const [allDocuments, setAllDocuments] = useState<UserDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);

  const [showIconPicker, setShowIconPicker] = useState(false);

  useEffect(() => {
    loadAgent();
    loadDocuments();
  }, [agentId]);

  // Load all user documents and agent's linked documents
  const loadDocuments = async () => {
    setDocumentsLoading(true);
    try {
      // Load all user documents
      const response = await api.getUserDocuments();
      const docs = (response as any).data || response;
      setAllDocuments(Array.isArray(docs) ? docs.filter((d: UserDocument) => d.processing_status === 'completed') : []);

      // Load agent's linked documents
      const linkedDocs = await api.getAgentDocuments(agentId);
      setLinkedDocumentIds(linkedDocs.map(d => d.document_id));
    } catch (error) {
      console.error('Failed to load documents:', error);
    } finally {
      setDocumentsLoading(false);
    }
  };

  const loadAgent = async () => {
    try {
      const agent = await api.getAgent(agentId);
      setName(agent.name);
      setDescription(agent.description || '');
      setIcon(agent.icon);
      setProvider(agent.provider || 'gemini');
      setModel(agent.model || 'gemini-2.5-flash');
      setSystemPrompt(agent.system_prompt);
      setTemperature(agent.temperature);
      setMaxTokens(agent.max_tokens);
      setVariables(agent.variables);
      setMemoryVariables(agent.memory_variables);
      setUseRag(agent.use_rag);
      setRagTopK(agent.rag_top_k);
      setIntentDescription(agent.intent_description || '');
      setIsDefault(agent.is_default);
    } catch (error) {
      console.error('Failed to load agent:', error);
      router.push('/agents');
    } finally {
      setLoading(false);
    }
  };

  const saveAgent = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const update: AgentUpdate = {
        name,
        description: description || undefined,
        icon,
        provider,
        model,
        system_prompt: systemPrompt,
        temperature,
        max_tokens: maxTokens,
        variables,
        memory_variables: memoryVariables,
        use_rag: useRag,
        rag_top_k: ragTopK,
        intent_description: intentDescription || undefined,
        is_default: isDefault,
      };
      await api.updateAgent(agentId, update);

      // Save linked documents if RAG is enabled
      if (useRag) {
        await api.updateAgentDocuments(agentId, linkedDocumentIds);
      }

      setDirty(false);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2000);
    } catch (error) {
      console.error('Failed to save agent:', error);
    } finally {
      setSaving(false);
    }
  }, [
    agentId, name, description, icon, provider, model, systemPrompt, temperature, maxTokens,
    variables, memoryVariables, useRag, ragTopK, intentDescription, isDefault, saving, linkedDocumentIds
  ]);

  const handleChange = () => {
    setDirty(true);
  };

  const toggleVariable = (key: string) => {
    if (variables.includes(key)) {
      setVariables(variables.filter(v => v !== key));
    } else {
      setVariables([...variables, key]);
    }
    handleChange();
  };

  const toggleMemoryVariable = (key: string) => {
    if (memoryVariables.includes(key)) {
      setMemoryVariables(memoryVariables.filter(v => v !== key));
    } else {
      setMemoryVariables([...memoryVariables, key]);
    }
    handleChange();
  };

  const toggleDocument = (docId: number) => {
    if (linkedDocumentIds.includes(docId)) {
      setLinkedDocumentIds(linkedDocumentIds.filter(id => id !== docId));
    } else {
      setLinkedDocumentIds([...linkedDocumentIds, docId]);
    }
    handleChange();
  };

  const getIconColor = () => ICON_COLORS[icon] || ICON_COLORS['brain'];
  const IconComponent = ICONS.find(i => i.id === icon)?.icon || Brain;

  // Highlight {{variables}} in prompt
  const highlightVariables = (text: string) => {
    const parts = text.split(/(\{\{[^}]+\}\})/g);
    return parts.map((part, i) => {
      if (part.match(/^\{\{[^}]+\}\}$/)) {
        return (
          <span key={i} style={{ color: 'var(--primary)', fontWeight: 600 }}>
            {part}
          </span>
        );
      }
      return part;
    });
  };

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4" style={{ background: 'var(--background)' }}>
        <div
          className="w-16 h-16 rounded-2xl flex items-center justify-center animate-pulse"
          style={{ background: `linear-gradient(135deg, ${getIconColor()} 0%, ${getIconColor()}88 100%)` }}
        >
          <Brain className="w-8 h-8 text-white" />
        </div>
        <div className="spinner spinner-lg" />
        <p className="text-muted">{t('loading')}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--background)' }}>
      {/* Header */}
      <header
        className="h-16 flex items-center justify-between px-4 sticky top-0 z-50"
        style={{
          background: 'var(--card)',
          borderBottom: '1px solid var(--border)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
        }}
      >
        {/* Left side */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => router.push('/agents')}
            className="icon-btn"
            title={t('back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
              style={{ background: `linear-gradient(135deg, ${getIconColor()} 0%, ${getIconColor()}88 100%)` }}
              onClick={() => setShowIconPicker(!showIconPicker)}
            >
              <IconComponent className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="font-semibold text-base">{name || t('loading')}</h1>
              <div className="flex items-center gap-2">
                {isDefault && (
                  <span className="badge badge-warning text-xs">Default</span>
                )}
                {isDirty && (
                  <span className="text-xs font-medium" style={{ color: 'var(--warning)' }}>
                    {t('unsaved')}
                  </span>
                )}
                {saveSuccess && (
                  <span className="text-xs font-medium animate-fade-in" style={{ color: 'var(--success)' }}>
                    {t('saved')}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Icon Picker Dropdown */}
          {showIconPicker && (
            <div
              className="absolute top-14 left-20 p-2 rounded-xl z-50"
              style={{
                background: 'var(--card)',
                border: '1px solid var(--border)',
                boxShadow: 'var(--shadow-xl)'
              }}
            >
              <div className="grid grid-cols-4 gap-1">
                {ICONS.map(({ id, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => { setIcon(id); setShowIconPicker(false); handleChange(); }}
                    className="w-10 h-10 rounded-lg flex items-center justify-center transition-all hover:scale-110"
                    style={{
                      background: icon === id
                        ? `linear-gradient(135deg, ${ICON_COLORS[id]} 0%, ${ICON_COLORS[id]}88 100%)`
                        : 'var(--background)'
                    }}
                  >
                    <Icon className="w-5 h-5" style={{ color: icon === id ? 'white' : ICON_COLORS[id] }} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right side */}
        <div className="flex items-center gap-2">
          <button
            onClick={saveAgent}
            disabled={saving || !isDirty}
            className="btn btn-primary"
            style={{
              background: `linear-gradient(135deg, ${getIconColor()} 0%, ${getIconColor()}88 100%)`
            }}
          >
            {saving ? <div className="spinner" /> : <Save className="w-4 h-4" />}
            <span className="hidden sm:inline">{t('save')}</span>
          </button>
          <LanguageToggle />
        </div>
      </header>

      {/* Content */}
      <main className="max-w-4xl mx-auto p-6 pb-24">
        {/* Basic Info */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-lg font-semibold mb-4">{t('basicInfo') || 'Basic Info'}</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2">{t('agentName') || 'Agent Name'}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => { setName(e.target.value); handleChange(); }}
                placeholder="Product Expert"
                className="w-full"
                style={{ borderRadius: 'var(--radius-lg)' }}
              />
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">{t('description') || 'Description'}</label>
              <input
                type="text"
                value={description}
                onChange={(e) => { setDescription(e.target.value); handleChange(); }}
                placeholder="Answers questions about products..."
                className="w-full"
                style={{ borderRadius: 'var(--radius-lg)' }}
              />
            </div>
          </div>
        </section>

        {/* System Prompt */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold">{t('systemPrompt') || 'System Prompt'}</h2>
            <div className="text-xs text-muted">
              {t('useVariables') || 'Use {{products}}, {{delivery}}, etc.'}
            </div>
          </div>

          <textarea
            value={systemPrompt}
            onChange={(e) => { setSystemPrompt(e.target.value); handleChange(); }}
            placeholder="You are a helpful AI assistant..."
            rows={12}
            className="w-full font-mono text-sm"
            style={{
              borderRadius: 'var(--radius-lg)',
              background: 'var(--background)',
              lineHeight: 1.6
            }}
          />

          <div className="mt-3 flex flex-wrap gap-2">
            {['{{products}}', '{{delivery}}', '{{contacts}}', '{{promotions}}', '{{rules}}'].map(v => (
              <button
                key={v}
                onClick={() => {
                  setSystemPrompt(systemPrompt + ' ' + v);
                  handleChange();
                }}
                className="px-2 py-1 text-xs rounded-lg transition-all"
                style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
              >
                {v}
              </button>
            ))}
          </div>
        </section>

        {/* LLM Settings */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-lg font-semibold mb-4">{t('llmSettings') || 'LLM Settings'}</h2>

          {/* Provider & Model */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            {/* Provider */}
            <div>
              <label className="block text-sm font-medium mb-2">{t('provider') || 'Provider'}</label>
              <select
                value={provider}
                onChange={(e) => {
                  const newProvider = e.target.value;
                  setProvider(newProvider);
                  // Reset model to first model of new provider
                  const models = MODELS_BY_PROVIDER[newProvider] || [];
                  if (models.length > 0) {
                    setModel(models[0].id);
                  }
                  handleChange();
                }}
                className="w-full px-3 py-2 rounded-lg"
                style={{
                  background: 'var(--background)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-lg)'
                }}
              >
                {PROVIDERS.map(p => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </div>

            {/* Model */}
            <div>
              <label className="block text-sm font-medium mb-2">{t('model') || 'Model'}</label>
              <select
                value={model}
                onChange={(e) => { setModel(e.target.value); handleChange(); }}
                className="w-full px-3 py-2 rounded-lg"
                style={{
                  background: 'var(--background)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-lg)'
                }}
              >
                {(MODELS_BY_PROVIDER[provider] || []).map(m => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Temperature */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium mb-3">
                <Thermometer className="w-4 h-4 text-orange-500" />
                Temperature: {temperature}
              </label>
              <input
                type="range"
                min="0"
                max="1"
                step="0.1"
                value={temperature}
                onChange={(e) => { setTemperature(parseFloat(e.target.value)); handleChange(); }}
                className="w-full"
                style={{ accentColor: getIconColor() }}
              />
              <div className="flex justify-between text-xs text-muted mt-1">
                <span>{t('precise') || 'Precise'}</span>
                <span>{t('creative') || 'Creative'}</span>
              </div>
            </div>

            {/* Max Tokens */}
            <div>
              <label className="flex items-center gap-2 text-sm font-medium mb-3">
                <Hash className="w-4 h-4 text-blue-500" />
                Max Tokens: {maxTokens}
              </label>
              <input
                type="range"
                min="256"
                max="4096"
                step="256"
                value={maxTokens}
                onChange={(e) => { setMaxTokens(parseInt(e.target.value)); handleChange(); }}
                className="w-full"
                style={{ accentColor: getIconColor() }}
              />
              <div className="flex justify-between text-xs text-muted mt-1">
                <span>256</span>
                <span>4096</span>
              </div>
            </div>
          </div>
        </section>

        {/* Variables */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-lg font-semibold mb-4">{t('botVariables') || 'Bot Variables'}</h2>
          <p className="text-sm text-muted mb-4">
            {t('botVariablesDesc') || 'Select which bot variables this agent should have access to'}
          </p>

          <div className="flex flex-wrap gap-2">
            {VARIABLE_OPTIONS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => toggleVariable(key)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all"
                style={{
                  background: variables.includes(key) ? `${getIconColor()}20` : 'var(--background)',
                  border: variables.includes(key) ? `2px solid ${getIconColor()}` : '2px solid var(--border)'
                }}
              >
                <Icon className="w-4 h-4" style={{ color: variables.includes(key) ? getIconColor() : 'var(--muted)' }} />
                <span className="text-sm">{label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Memory Variables */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <h2 className="text-lg font-semibold mb-4">{t('memoryVariables') || 'Memory Variables'}</h2>
          <p className="text-sm text-muted mb-4">
            {t('memoryVariablesDesc') || 'Variables that persist across conversation turns'}
          </p>

          <div className="flex flex-wrap gap-2">
            {MEMORY_VARIABLE_OPTIONS.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => toggleMemoryVariable(key)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg transition-all"
                style={{
                  background: memoryVariables.includes(key) ? `${getIconColor()}20` : 'var(--background)',
                  border: memoryVariables.includes(key) ? `2px solid ${getIconColor()}` : '2px solid var(--border)'
                }}
              >
                <span className="text-sm">{label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* RAG Settings */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <FileText className="w-5 h-5" style={{ color: 'var(--info)' }} />
              <h2 className="text-lg font-semibold">{t('ragSettings') || 'Knowledge Base (RAG)'}</h2>
            </div>
            <button
              onClick={() => { setUseRag(!useRag); handleChange(); }}
              className="relative w-12 h-6 rounded-full transition-all duration-200"
              style={{ background: useRag ? getIconColor() : 'var(--border)' }}
            >
              <div
                className="absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-200 shadow-sm"
                style={{ left: useRag ? '26px' : '4px' }}
              />
            </button>
          </div>

          {useRag && (
            <div className="mt-4 space-y-6">
              <div>
                <label className="block text-sm font-medium mb-2">
                  {t('ragTopK') || 'Top K Results'}: {ragTopK}
                </label>
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={ragTopK}
                  onChange={(e) => { setRagTopK(parseInt(e.target.value)); handleChange(); }}
                  className="w-full max-w-xs"
                  style={{ accentColor: getIconColor() }}
                />
                <p className="text-xs text-muted mt-2">
                  {t('ragTopKDesc') || 'Number of relevant document chunks to include in context'}
                </p>
              </div>

              {/* Document Selection */}
              <div>
                <label className="block text-sm font-medium mb-2">
                  {t('documents') || 'Documents'}
                </label>
                <p className="text-xs text-muted mb-3">
                  Select documents this agent should use for RAG context
                </p>

                {documentsLoading ? (
                  <div className="flex items-center gap-2 text-muted">
                    <div className="spinner" />
                    <span>{t('loading')}</span>
                  </div>
                ) : allDocuments.length === 0 ? (
                  <div className="p-4 rounded-lg text-center" style={{ background: 'var(--background)' }}>
                    <FileText className="w-8 h-8 mx-auto text-muted mb-2" />
                    <p className="text-sm text-muted">{t('noDocuments') || 'No documents'}</p>
                    <p className="text-xs text-muted mt-1">{t('noDocumentsDesc') || 'Upload documents first'}</p>
                  </div>
                ) : (
                  <div className="grid gap-2 max-h-64 overflow-y-auto p-1">
                    {allDocuments.map((doc) => (
                      <button
                        key={doc.id}
                        onClick={() => toggleDocument(doc.id)}
                        className="flex items-center gap-3 p-3 rounded-lg transition-all text-left"
                        style={{
                          background: linkedDocumentIds.includes(doc.id) ? `${getIconColor()}15` : 'var(--background)',
                          border: linkedDocumentIds.includes(doc.id) ? `2px solid ${getIconColor()}` : '2px solid var(--border)'
                        }}
                      >
                        <div
                          className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                          style={{
                            background: doc.file_type === 'pdf'
                              ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
                              : doc.file_type === 'docx' || doc.file_type === 'doc'
                              ? 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)'
                              : 'linear-gradient(135deg, #6b7280 0%, #4b5563 100%)'
                          }}
                        >
                          <span className="text-white text-xs font-bold uppercase">
                            {doc.file_type}
                          </span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-sm truncate">
                            {doc.display_name || doc.original_filename}
                          </p>
                          {doc.display_name && (
                            <p className="text-xs text-muted truncate">{doc.original_filename}</p>
                          )}
                          <p className="text-xs text-muted">
                            {doc.num_chunks} {t('chunks') || 'chunks'}
                          </p>
                        </div>
                        <div
                          className="w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0"
                          style={{
                            borderColor: linkedDocumentIds.includes(doc.id) ? getIconColor() : 'var(--border)',
                            background: linkedDocumentIds.includes(doc.id) ? getIconColor() : 'transparent'
                          }}
                        >
                          {linkedDocumentIds.includes(doc.id) && (
                            <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {linkedDocumentIds.length > 0 && (
                  <p className="text-xs text-muted mt-2">
                    {linkedDocumentIds.length} document{linkedDocumentIds.length !== 1 ? 's' : ''} selected
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Intent Classification */}
        <section
          className="rounded-xl p-6 mb-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center gap-3 mb-4">
            <Tag className="w-5 h-5" style={{ color: getIconColor() }} />
            <h2 className="text-lg font-semibold">{t('intentClassification') || 'Intent Classification'}</h2>
          </div>

          {/* Intent Description */}
          <div>
            <label className="block text-sm font-medium mb-2">
              {t('intentDescriptionLabel') || 'Intent Description'}
            </label>
            <p className="text-xs text-muted mb-3">
              {t('intentDescriptionHelp') || 'Describe when this agent should be used. This helps the LLM router select the right agent.'}
            </p>
            <textarea
              value={intentDescription}
              onChange={(e) => { setIntentDescription(e.target.value); handleChange(); }}
              placeholder={t('intentDescriptionPlaceholder') || 'When should this agent be used? E.g., "Questions about products, prices, and features"'}
              rows={3}
              className="w-full text-sm"
              style={{ borderRadius: 'var(--radius-lg)' }}
            />
          </div>
        </section>

        {/* Default Agent Toggle */}
        <section
          className="rounded-xl p-6"
          style={{ background: 'var(--card)', border: '1px solid var(--border)' }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">{t('defaultAgent') || 'Default Agent'}</h2>
              <p className="text-sm text-muted mt-1">
                {t('defaultAgentDesc') || 'Use this agent as fallback when no intent matches'}
              </p>
            </div>
            <button
              onClick={() => { setIsDefault(!isDefault); handleChange(); }}
              className="relative w-12 h-6 rounded-full transition-all duration-200"
              style={{ background: isDefault ? 'var(--warning)' : 'var(--border)' }}
            >
              <div
                className="absolute top-1 w-4 h-4 rounded-full bg-white transition-all duration-200 shadow-sm"
                style={{ left: isDefault ? '26px' : '4px' }}
              />
            </button>
          </div>
        </section>
      </main>

      {/* Click outside to close icon picker */}
      {showIconPicker && (
        <div className="fixed inset-0 z-40" onClick={() => setShowIconPicker(false)} />
      )}
    </div>
  );
}
