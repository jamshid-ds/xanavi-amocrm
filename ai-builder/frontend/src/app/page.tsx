'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot, Plus, MoreVertical, Copy, Trash2, Edit3, Search,
  Sparkles, LogOut, ChevronRight, Zap, Smartphone, Send, Globe
} from 'lucide-react';
import api from '@/lib/api';
import { Bot as BotType } from '@/lib/types';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';
import { InstagramRunner } from '@/components/InstagramRunner';
import { InstagramAPIRunner } from '@/components/InstagramAPIRunner';
import { InstagramGraphRunner } from '@/components/InstagramGraphRunner';
import { TelegramRunner } from '@/components/TelegramRunner';
import { UsageStats } from '@/components/UsageStats';
import { UsageIndicator } from '@/components/UsageIndicator';

export default function Dashboard() {
  const router = useRouter();
  const { t } = useLanguage();
  const [bots, setBots] = useState<BotType[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newBotName, setNewBotName] = useState('');
  const [newBotDesc, setNewBotDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);

  // WebADB Instagram Runner state
  const [showWebAdbRunner, setShowWebAdbRunner] = useState(false);
  const [selectedBotForWebAdb, setSelectedBotForWebAdb] = useState<BotType | null>(null);

  // Telegram Runner state
  const [showTelegramRunner, setShowTelegramRunner] = useState(false);
  const [selectedBotForTelegram, setSelectedBotForTelegram] = useState<BotType | null>(null);

  // Instagram API Runner state (server-side, no device)
  const [showInstagramAPI, setShowInstagramAPI] = useState(false);
  const [selectedBotForInstagramAPI, setSelectedBotForInstagramAPI] = useState<BotType | null>(null);

  // Instagram Graph API Runner state (official Meta API)
  const [showInstagramGraph, setShowInstagramGraph] = useState(false);
  const [selectedBotForInstagramGraph, setSelectedBotForInstagramGraph] = useState<BotType | null>(null);

  // Usage Stats modal
  const [showUsageStats, setShowUsageStats] = useState(false);

  useEffect(() => {
    const token = api.getToken();
    if (!token) {
      router.push('/login');
      return;
    }
    loadBots();
  }, []);

  const loadBots = async () => {
    try {
      const data = await api.getBots();
      setBots(data);
    } catch (error: any) {
      if (error.message?.toLowerCase().includes('token') ||
          error.message?.toLowerCase().includes('authorization') ||
          error.message?.toLowerCase().includes('unauthorized')) {
        localStorage.removeItem('token');
        router.push('/login');
        return;
      }
      console.error('Failed to load bots:', error);
    } finally {
      setLoading(false);
    }
  };

  const createBot = async () => {
    if (!newBotName.trim()) return;
    setCreating(true);
    try {
      const bot = await api.createBot({
        name: newBotName,
        description: newBotDesc || undefined
      });
      router.push(`/bots/${bot.id}/edit`);
    } catch (error) {
      console.error('Failed to create bot:', error);
    } finally {
      setCreating(false);
    }
  };

  const deleteBot = async (id: string) => {
    if (!confirm(t('deleteNodeConfirm'))) return;
    try {
      await api.deleteBot(id);
      setBots(bots.filter(b => b.id !== id));
    } catch (error) {
      console.error('Failed to delete bot:', error);
    }
    setMenuOpen(null);
  };

  const duplicateBot = async (id: string) => {
    try {
      const bot = await api.duplicateBot(id);
      setBots([bot, ...bots]);
    } catch (error) {
      console.error('Failed to duplicate bot:', error);
    }
    setMenuOpen(null);
  };

  const logout = () => {
    localStorage.removeItem('token');
    router.push('/login');
  };

  const filteredBots = bots.filter(bot =>
    bot.name.toLowerCase().includes(search.toLowerCase())
  );

  const getStatusText = (status: string) => {
    switch(status) {
      case 'published': return t('published');
      case 'archived': return t('archived');
      default: return t('draft');
    }
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--background)' }}>
      {/* Header */}
      <header className="header justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg"
              style={{
                background: 'linear-gradient(135deg, var(--primary) 0%, #a0cc00 100%)',
                boxShadow: '0 4px 20px rgba(196, 255, 0, 0.3)'
              }}
            >
              <Zap className="w-6 h-6 text-black" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">{t('appName')}</h1>
              <p className="text-xs text-muted">{t('appSubtitle')}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <UsageIndicator onClick={() => setShowUsageStats(true)} />
          <LanguageToggle />
          <button onClick={logout} className="icon-btn" title={t('logout')}>
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content - using design system spacing */}
      <main className="max-w-6xl mx-auto" style={{ padding: 'var(--spacer-lg)' }}>
        {/* Top Section */}
        <div style={{ marginBottom: 'var(--spacer-lg)' }}>
          <h2 className="text-2xl sm:text-3xl font-bold" style={{ marginBottom: '6px' }}>{t('myBots')}</h2>
          <p className="text-muted text-sm sm:text-base">{t('myBotsDesc')}</p>
        </div>

        {/* Fixed New Bot Button */}
        <button
          onClick={() => setShowCreateModal(true)}
          className="btn btn-primary group"
          style={{
            position: 'fixed',
            top: '88px',
            right: '24px',
            boxShadow: '0 4px 20px rgba(196, 255, 0, 0.25)',
            padding: '12px 24px',
            fontSize: '15px',
            zIndex: 40
          }}
        >
          <Plus className="w-5 h-5 transition-transform group-hover:rotate-90" />
          {t('newBot')}
        </button>

        {/* Search - using design system spacing */}
        <div className="relative max-w-md" style={{ marginBottom: 'var(--spacer-lg)' }}>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder={t('searchBots')}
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
        ) : filteredBots.length === 0 ? (
          /* Empty State - centered on full screen */
          <div
            className="fixed inset-0 flex items-center justify-center pointer-events-none"
            style={{ zIndex: 10 }}
          >
            <div className="pointer-events-auto flex flex-col items-center text-center">
              <div
                className="w-24 h-24 rounded-3xl flex items-center justify-center mb-6"
                style={{
                  background: 'linear-gradient(135deg, var(--primary-dim) 0%, rgba(196, 255, 0, 0.1) 100%)',
                  boxShadow: '0 8px 32px rgba(196, 255, 0, 0.1)'
                }}
              >
                <Bot className="w-12 h-12" style={{ color: 'var(--primary)' }} />
              </div>
              <h3 className="text-xl font-bold mb-2">{t('createFirstBot')}</h3>
              <p className="text-muted mb-6 max-w-sm">
                {t('createFirstBotDesc')}
              </p>
              <button
                onClick={() => setShowCreateModal(true)}
                className="btn btn-primary"
                style={{ boxShadow: '0 4px 20px rgba(196, 255, 0, 0.25)' }}
              >
                <Plus className="w-5 h-5" />
                {t('newBot')}
              </button>
            </div>
          </div>
        ) : (
          /* Bot Grid - using design system spacing */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3" style={{ gap: 'var(--spacer)' }}>
            {filteredBots.map((bot, index) => (
              <div
                key={bot.id}
                className="group relative cursor-pointer transition-all duration-300 animate-fade-in"
                style={{
                  animationDelay: `${index * 50}ms`,
                  background: 'var(--card)',
                  border: '3px double var(--border)',
                  borderRadius: 'var(--radius-xl)',
                  padding: 'var(--spacer)',
                  boxShadow: 'var(--shadow)'
                }}
                onClick={() => router.push(`/bots/${bot.id}/edit`)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenuOpen(menuOpen === bot.id ? null : bot.id);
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
                        background: bot.status === 'published'
                          ? 'linear-gradient(135deg, var(--success) 0%, #16a34a 100%)'
                          : 'linear-gradient(135deg, var(--secondary) 0%, #4f46e5 100%)',
                        boxShadow: bot.status === 'published'
                          ? '0 4px 16px rgba(34, 197, 94, 0.3)'
                          : '0 4px 16px rgba(99, 102, 241, 0.3)'
                      }}
                    >
                      <Sparkles className="w-7 h-7 text-white" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-base mb-1">{bot.name}</h3>
                      <span
                        className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-medium"
                        style={{
                          background: bot.status === 'published' ? 'var(--success-dim)' : 'var(--background)',
                          color: bot.status === 'published' ? 'var(--success)' : 'var(--muted)'
                        }}
                      >
                        {getStatusText(bot.status)}
                      </span>
                    </div>
                  </div>

                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(menuOpen === bot.id ? null : bot.id);
                      }}
                      className="w-9 h-9 rounded-xl flex items-center justify-center transition-all hover:bg-[var(--background)]"
                    >
                      <MoreVertical className="w-5 h-5 text-muted" />
                    </button>

                    {menuOpen === bot.id && (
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
                            router.push(`/bots/${bot.id}/edit`);
                          }}
                          className="dropdown-item"
                        >
                          <Edit3 className="w-[18px] h-[18px]" />
                          {t('edit')}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateBot(bot.id);
                          }}
                          className="dropdown-item"
                        >
                          <Copy className="w-[18px] h-[18px]" />
                          {t('duplicate')}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBotForInstagramAPI(bot);
                            setShowInstagramAPI(true);
                            setMenuOpen(null);
                          }}
                          className="dropdown-item"
                          style={{ color: '#E1306C' }}
                        >
                          <Zap className="w-[18px] h-[18px]" />
                          Instagram (API)
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBotForInstagramGraph(bot);
                            setShowInstagramGraph(true);
                            setMenuOpen(null);
                          }}
                          className="dropdown-item"
                          style={{ color: '#833AB4' }}
                        >
                          <Globe className="w-[18px] h-[18px]" />
                          Instagram (Graph API)
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBotForWebAdb(bot);
                            setShowWebAdbRunner(true);
                            setMenuOpen(null);
                          }}
                          className="dropdown-item"
                          style={{ color: '#E1306C', opacity: 0.7 }}
                        >
                          <Smartphone className="w-[18px] h-[18px]" />
                          Instagram (Device)
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedBotForTelegram(bot);
                            setShowTelegramRunner(true);
                            setMenuOpen(null);
                          }}
                          className="dropdown-item"
                          style={{ color: '#0088cc' }}
                        >
                          <Send className="w-[18px] h-[18px]" />
                          {t('runOnTelegram' as any)}
                        </button>
                        <div className="divider" style={{ margin: '6px 0' }} />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteBot(bot.id);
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

                {bot.description && (
                  <p className="text-sm text-muted line-clamp-2" style={{ marginBottom: 'var(--spacer)' }}>
                    {bot.description}
                  </p>
                )}

                <div
                  className="flex items-center justify-between"
                  style={{ paddingTop: 'var(--spacer)', borderTop: '1px solid var(--border)' }}
                >
                  <span className="text-xs text-muted font-medium">v{bot.version}</span>
                  <div className="flex items-center gap-1 text-xs text-muted">
                    <span>{new Date(bot.updated_at).toLocaleDateString()}</span>
                    <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create Modal */}
      {showCreateModal && (
        <div
          className="modal-overlay"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="modal-content animate-scale-in"
            style={{
              background: 'var(--background-secondary)',
              border: '3px double var(--border)',
              maxWidth: '480px'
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
                  background: 'linear-gradient(135deg, var(--primary-dim) 0%, rgba(190, 255, 29, 0.1) 100%)'
                }}
              >
                <Bot className="w-7 h-7" style={{ color: 'var(--primary)' }} />
              </div>
              <div>
                <h2 className="text-xl font-bold">{t('createBot')}</h2>
                <p className="text-sm text-muted">{t('myBotsDesc')}</p>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacer)', marginBottom: 'var(--spacer-lg)' }}>
              <div>
                <label>{t('botName')}</label>
                <input
                  type="text"
                  placeholder={t('botNamePlaceholder')}
                  value={newBotName}
                  onChange={(e) => setNewBotName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createBot()}
                  autoFocus
                  style={{ borderRadius: 'var(--radius-lg)' }}
                />
              </div>
              <div>
                <label>{t('botDescription')}</label>
                <textarea
                  placeholder={t('botDescriptionPlaceholder')}
                  value={newBotDesc}
                  onChange={(e) => setNewBotDesc(e.target.value)}
                  rows={3}
                  style={{ borderRadius: 'var(--radius-lg)' }}
                />
              </div>
            </div>

            <div className="flex" style={{ gap: 'var(--spacer-sm)' }}>
              <button
                onClick={() => setShowCreateModal(false)}
                className="btn btn-secondary flex-1"
                style={{ borderRadius: 'var(--radius-lg)' }}
              >
                {t('cancel')}
              </button>
              <button
                onClick={createBot}
                disabled={!newBotName.trim() || creating}
                className="btn btn-primary flex-1"
                style={{ borderRadius: 'var(--radius-lg)' }}
              >
                {creating ? <div className="spinner" /> : t('create')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Click outside to close menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(null)} />
      )}

      {/* WebADB Instagram Runner */}
      {showWebAdbRunner && selectedBotForWebAdb && (
        <InstagramRunner
          botId={selectedBotForWebAdb.id}
          botName={selectedBotForWebAdb.name}
          onClose={() => {
            setShowWebAdbRunner(false);
            setSelectedBotForWebAdb(null);
          }}
        />
      )}

      {/* Telegram Runner */}
      {showTelegramRunner && selectedBotForTelegram && (
        <TelegramRunner
          botId={selectedBotForTelegram.id}
          botName={selectedBotForTelegram.name}
          onClose={() => {
            setShowTelegramRunner(false);
            setSelectedBotForTelegram(null);
          }}
        />
      )}

      {/* Instagram API Runner (server-side) */}
      {showInstagramAPI && selectedBotForInstagramAPI && (
        <InstagramAPIRunner
          botId={selectedBotForInstagramAPI.id}
          botName={selectedBotForInstagramAPI.name}
          onClose={() => {
            setShowInstagramAPI(false);
            setSelectedBotForInstagramAPI(null);
          }}
        />
      )}

      {/* Instagram Graph API Runner (Official Meta API) */}
      {showInstagramGraph && selectedBotForInstagramGraph && (
        <InstagramGraphRunner
          botId={selectedBotForInstagramGraph.id}
          botName={selectedBotForInstagramGraph.name}
          onClose={() => {
            setShowInstagramGraph(false);
            setSelectedBotForInstagramGraph(null);
          }}
        />
      )}

      {/* Usage Stats Modal */}
      {showUsageStats && (
        <UsageStats onClose={() => setShowUsageStats(false)} />
      )}
    </div>
  );
}
