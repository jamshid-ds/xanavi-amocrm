'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Brain, Plus, MoreVertical, Copy, Trash2, Edit3, Search,
  Sparkles, ArrowLeft, ChevronRight, Zap, Package, Percent,
  ShoppingCart, MessageCircle, Bot, FileText
} from 'lucide-react';
import api from '@/lib/api';
import { Agent, AgentTemplate } from '@/lib/types';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';

const ICON_MAP: Record<string, React.ReactNode> = {
  'brain': <Brain className="w-6 h-6 text-white" />,
  'package': <Package className="w-6 h-6 text-white" />,
  'percent': <Percent className="w-6 h-6 text-white" />,
  'shopping-cart': <ShoppingCart className="w-6 h-6 text-white" />,
  'message-circle': <MessageCircle className="w-6 h-6 text-white" />,
  'bot': <Bot className="w-6 h-6 text-white" />,
  'sparkles': <Sparkles className="w-6 h-6 text-white" />,
};

const ICON_COLORS: Record<string, string> = {
  'brain': 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)',
  'package': 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
  'percent': 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
  'shopping-cart': 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
  'message-circle': 'linear-gradient(135deg, #06b6d4 0%, #0891b2 100%)',
  'bot': 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
  'sparkles': 'linear-gradient(135deg, #eab308 0%, #ca8a04 100%)',
};

export default function AgentsPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [agents, setAgents] = useState<Agent[]>([]);
  const [templates, setTemplates] = useState<AgentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);

  useEffect(() => {
    const token = api.getToken();
    if (!token) {
      router.push('/login');
      return;
    }
    loadAgents();
    loadTemplates();
  }, []);

  const loadAgents = async () => {
    try {
      const data = await api.getAgents();
      setAgents(data);
    } catch (error: any) {
      if (error.message?.toLowerCase().includes('token') ||
          error.message?.toLowerCase().includes('authorization') ||
          error.message?.toLowerCase().includes('unauthorized')) {
        localStorage.removeItem('token');
        router.push('/login');
        return;
      }
      console.error('Failed to load agents:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadTemplates = async () => {
    try {
      const data = await api.getAgentTemplates();
      setTemplates(data);
    } catch (error) {
      console.error('Failed to load templates:', error);
    }
  };

  const createFromTemplate = async (templateId: string) => {
    setCreating(true);
    try {
      const agent = await api.createAgentFromTemplate(templateId);
      router.push(`/agents/${agent.id}`);
    } catch (error) {
      console.error('Failed to create agent:', error);
    } finally {
      setCreating(false);
      setShowTemplateModal(false);
    }
  };

  const createCustomAgent = async () => {
    setCreating(true);
    try {
      const agent = await api.createCustomAgent();
      router.push(`/agents/${agent.id}`);
    } catch (error) {
      console.error('Failed to create custom agent:', error);
    } finally {
      setCreating(false);
      setShowTemplateModal(false);
    }
  };

  const deleteAgent = async (id: string) => {
    if (!confirm(t('deleteAgentConfirm') || 'Are you sure you want to delete this agent?')) return;
    try {
      await api.deleteAgent(id);
      setAgents(agents.filter(a => a.id !== id));
    } catch (error) {
      console.error('Failed to delete agent:', error);
    }
    setMenuOpen(null);
  };

  const duplicateAgent = async (id: string) => {
    try {
      const agent = await api.duplicateAgent(id);
      setAgents([agent, ...agents]);
    } catch (error) {
      console.error('Failed to duplicate agent:', error);
    }
    setMenuOpen(null);
  };

  const filteredAgents = agents.filter(agent =>
    agent.name.toLowerCase().includes(search.toLowerCase()) ||
    agent.description?.toLowerCase().includes(search.toLowerCase())
  );

  const getIconComponent = (iconName: string) => {
    return ICON_MAP[iconName] || ICON_MAP['brain'];
  };

  const getIconGradient = (iconName: string) => {
    return ICON_COLORS[iconName] || ICON_COLORS['brain'];
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--background)' }}>
      {/* Header */}
      <header className="header justify-between">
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
              className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg"
              style={{
                background: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)',
                boxShadow: '0 4px 20px rgba(139, 92, 246, 0.3)'
              }}
            >
              <Brain className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">{t('agents') || 'AI Agents'}</h1>
              <p className="text-xs text-muted">{t('agentsSubtitle') || 'Manage your AI agents'}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <LanguageToggle />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto" style={{ padding: 'var(--spacer-lg)' }}>
        {/* Top Section */}
        <div style={{ marginBottom: 'var(--spacer-lg)' }}>
          <h2 className="text-2xl sm:text-3xl font-bold" style={{ marginBottom: '6px' }}>
            {t('myAgents') || 'My Agents'}
          </h2>
          <p className="text-muted text-sm sm:text-base">
            {t('myAgentsDesc') || 'Create and manage AI agents for your chatbots'}
          </p>
        </div>

        {/* Fixed New Agent Button */}
        <button
          onClick={() => setShowTemplateModal(true)}
          className="btn btn-primary group"
          style={{
            position: 'fixed',
            top: '88px',
            right: '24px',
            boxShadow: '0 4px 20px rgba(139, 92, 246, 0.25)',
            padding: '12px 24px',
            fontSize: '15px',
            zIndex: 40,
            background: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)'
          }}
        >
          <Plus className="w-5 h-5 transition-transform group-hover:rotate-90" />
          {t('newAgent') || 'New Agent'}
        </button>

        {/* Search */}
        <div className="relative max-w-md" style={{ marginBottom: 'var(--spacer-lg)' }}>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder={t('searchAgents') || 'Search agents...'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full"
            style={{
              background: 'var(--card)',
              borderRadius: 'var(--radius-xl)',
              paddingLeft: '48px',
              fontSize: 'var(--font-size-lg)',
              height: '48px'
            }}
          />
        </div>

        {/* Loading */}
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <div className="spinner spinner-lg" />
          </div>
        ) : filteredAgents.length === 0 ? (
          /* Empty State */
          <div
            className="fixed inset-0 flex items-center justify-center pointer-events-none"
            style={{ zIndex: 10 }}
          >
            <div className="pointer-events-auto flex flex-col items-center text-center">
              <div
                className="w-24 h-24 rounded-3xl flex items-center justify-center mb-6"
                style={{
                  background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.2) 0%, rgba(109, 40, 217, 0.1) 100%)',
                  boxShadow: '0 8px 32px rgba(139, 92, 246, 0.1)'
                }}
              >
                <Brain className="w-12 h-12" style={{ color: '#8b5cf6' }} />
              </div>
              <h3 className="text-xl font-bold mb-2">{t('createFirstAgent') || 'Create Your First Agent'}</h3>
              <p className="text-muted mb-6 max-w-sm">
                {t('createFirstAgentDesc') || 'AI agents handle specific tasks like answering product questions, collecting orders, or managing promotions.'}
              </p>
              <button
                onClick={() => setShowTemplateModal(true)}
                className="btn btn-primary"
                style={{
                  boxShadow: '0 4px 20px rgba(139, 92, 246, 0.25)',
                  background: 'linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)'
                }}
              >
                <Plus className="w-5 h-5" />
                {t('newAgent') || 'New Agent'}
              </button>
            </div>
          </div>
        ) : (
          /* Agent Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3" style={{ gap: 'var(--spacer)' }}>
            {filteredAgents.map((agent, index) => (
              <div
                key={agent.id}
                className="group relative cursor-pointer transition-all duration-300 animate-fade-in"
                style={{
                  animationDelay: `${index * 50}ms`,
                  background: 'var(--card)',
                  border: '3px double var(--border)',
                  borderRadius: 'var(--radius-xl)',
                  padding: 'var(--spacer)',
                  boxShadow: 'var(--shadow)'
                }}
                onClick={() => router.push(`/agents/${agent.id}`)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenuOpen(menuOpen === agent.id ? null : agent.id);
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-light)';
                  e.currentTarget.style.boxShadow = 'var(--shadow-lg)';
                  e.currentTarget.style.background = 'var(--card-hover)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.boxShadow = 'var(--shadow)';
                  e.currentTarget.style.background = 'var(--card)';
                }}
              >
                <div className="flex items-start justify-between" style={{ marginBottom: 'var(--spacer)' }}>
                  <div className="flex items-center" style={{ gap: 'var(--spacer-sm)' }}>
                    <div
                      className="flex items-center justify-center transition-transform group-hover:scale-105"
                      style={{
                        width: '56px',
                        height: '56px',
                        borderRadius: 'var(--radius-xl)',
                        background: getIconGradient(agent.icon),
                        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.2)'
                      }}
                    >
                      {getIconComponent(agent.icon)}
                    </div>
                    <div>
                      <h3 className="font-semibold text-base mb-1">{agent.name}</h3>
                      <div className="flex items-center gap-2">
                        {agent.is_default && (
                          <span
                            className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium"
                            style={{
                              background: 'var(--warning-dim)',
                              color: 'var(--warning)'
                            }}
                          >
                            Default
                          </span>
                        )}
                        {agent.use_rag && (
                          <span
                            className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium"
                            style={{
                              background: 'var(--info-dim)',
                              color: 'var(--info)'
                            }}
                          >
                            <FileText className="w-3 h-3 mr-1" />
                            RAG
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(menuOpen === agent.id ? null : agent.id);
                      }}
                      className="w-9 h-9 rounded-xl flex items-center justify-center transition-all hover:bg-[var(--background)]"
                    >
                      <MoreVertical className="w-5 h-5 text-muted" />
                    </button>

                    {menuOpen === agent.id && (
                      <div
                        className="absolute right-0 top-full mt-2 w-48 overflow-hidden z-50 animate-scale-in"
                        style={{
                          background: 'var(--background-secondary)',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius-lg)',
                          padding: '6px',
                          boxShadow: 'var(--shadow-xl)',
                          backdropFilter: 'blur(12px)'
                        }}
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/agents/${agent.id}`);
                          }}
                          className="dropdown-item"
                        >
                          <Edit3 className="w-[18px] h-[18px]" />
                          {t('edit')}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateAgent(agent.id);
                          }}
                          className="dropdown-item"
                        >
                          <Copy className="w-[18px] h-[18px]" />
                          {t('duplicate')}
                        </button>
                        <div className="divider" style={{ margin: '6px 0' }} />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteAgent(agent.id);
                          }}
                          className="dropdown-item danger"
                        >
                          <Trash2 className="w-[18px] h-[18px]" />
                          {t('delete')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {agent.description && (
                  <p className="text-sm text-muted line-clamp-2" style={{ marginBottom: 'var(--spacer)' }}>
                    {agent.description}
                  </p>
                )}

                <div
                  className="flex items-center justify-between"
                  style={{ paddingTop: 'var(--spacer)', borderTop: '1px solid var(--border)' }}
                >
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <span>T: {agent.temperature}</span>
                    <span>|</span>
                    <span>{agent.max_tokens} tokens</span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-muted">
                    <span>{new Date(agent.updated_at).toLocaleDateString()}</span>
                    <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Template Selection Modal */}
      {showTemplateModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowTemplateModal(false)}
        >
          <div
            className="modal-content animate-scale-in"
            style={{
              background: 'var(--background-secondary)',
              border: '3px double var(--border)',
              maxWidth: '640px',
              maxHeight: '80vh',
              overflow: 'auto'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center" style={{ gap: 'var(--spacer)', marginBottom: 'var(--spacer-lg)' }}>
              <div
                className="flex items-center justify-center"
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: 'var(--radius-xl)',
                  background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.2) 0%, rgba(109, 40, 217, 0.1) 100%)'
                }}
              >
                <Brain className="w-7 h-7" style={{ color: '#8b5cf6' }} />
              </div>
              <div>
                <h2 className="text-xl font-bold">{t('chooseTemplate') || 'Choose a Template'}</h2>
                <p className="text-sm text-muted">{t('chooseTemplateDesc') || 'Start with a pre-configured agent template'}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" style={{ marginBottom: 'var(--spacer-lg)' }}>
              {templates.map((template) => (
                <button
                  key={template.id}
                  onClick={() => createFromTemplate(template.id)}
                  disabled={creating}
                  className="text-left p-4 rounded-xl transition-all"
                  style={{
                    background: 'var(--card)',
                    border: '2px solid var(--border)',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = '#8b5cf6';
                    e.currentTarget.style.background = 'var(--card-hover)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'var(--border)';
                    e.currentTarget.style.background = 'var(--card)';
                  }}
                >
                  <div className="flex items-center gap-3 mb-2">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center"
                      style={{ background: getIconGradient(template.icon) }}
                    >
                      {getIconComponent(template.icon)}
                    </div>
                    <div>
                      <h3 className="font-semibold">{template.name}</h3>
                    </div>
                  </div>
                  <p className="text-xs text-muted line-clamp-2">{template.description}</p>
                </button>
              ))}

              {/* Custom Agent Button */}
              <button
                onClick={() => createCustomAgent()}
                disabled={creating}
                className="text-left p-4 rounded-xl transition-all"
                style={{
                  background: 'var(--card)',
                  border: '2px dashed var(--border)',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#eab308';
                  e.currentTarget.style.background = 'var(--card-hover)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.background = 'var(--card)';
                }}
              >
                <div className="flex items-center gap-3 mb-2">
                  <div
                    className="w-10 h-10 rounded-lg flex items-center justify-center"
                    style={{ background: getIconGradient('sparkles') }}
                  >
                    {getIconComponent('sparkles')}
                  </div>
                  <div>
                    <h3 className="font-semibold">{t('customAgent')}</h3>
                  </div>
                </div>
                <p className="text-xs text-muted line-clamp-2">{t('customAgentDesc')}</p>
              </button>
            </div>

            <div className="flex" style={{ gap: 'var(--spacer-sm)' }}>
              <button
                onClick={() => setShowTemplateModal(false)}
                className="btn btn-secondary flex-1"
                style={{ borderRadius: 'var(--radius-lg)' }}
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click outside to close menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(null)} />
      )}
    </div>
  );
}
