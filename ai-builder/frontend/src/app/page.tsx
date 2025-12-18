'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot, Plus, MoreVertical, Copy, Trash2, Edit3, Search,
  Sparkles, LogOut, ChevronRight, Zap, Globe
} from 'lucide-react';
import api from '@/lib/api';
import { Bot as BotType } from '@/lib/types';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';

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
          <LanguageToggle />
          <button onClick={logout} className="icon-btn" title={t('logout')}>
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-6 py-8">
        {/* Top Section */}
        <div className="mb-8">
          <h2 className="text-2xl sm:text-3xl font-bold mb-1">{t('myBots')}</h2>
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

        {/* Search */}
        <div className="relative max-w-md" style={{ marginBottom: '32px' }}>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder={t('searchBots')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full"
            style={{
              background: 'var(--card)',
              borderRadius: '14px',
              paddingLeft: '48px',
              fontSize: '15px',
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
            className="fixed inset-0 flex flex-col items-center justify-center text-center pointer-events-none"
            style={{ zIndex: 10 }}
          >
            <div className="pointer-events-auto flex flex-col items-center">
              <div
                className="w-24 h-24 rounded-3xl flex items-center justify-center mb-6"
                style={{
                  background: 'linear-gradient(135deg, var(--primary-dim) 0%, rgba(196, 255, 0, 0.1) 100%)',
                  boxShadow: '0 8px 32px rgba(196, 255, 0, 0.1)'
                }}
              >
                <Bot className="w-12 h-12" style={{ color: 'var(--primary)' }} />
              </div>
              <h3 className="text-xl font-bold mb-2 text-center">{t('createFirstBot')}</h3>
              <p className="text-muted mb-6 max-w-sm text-center">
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
          /* Bot Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredBots.map((bot, index) => (
              <div
                key={bot.id}
                className="group relative rounded-2xl p-5 cursor-pointer transition-all duration-300 animate-fade-in"
                style={{
                  animationDelay: `${index * 50}ms`,
                  background: 'var(--card)',
                  border: '3px double var(--border)',
                  boxShadow: '0 4px 20px rgba(0, 0, 0, 0.15)'
                }}
                onClick={() => router.push(`/bots/${bot.id}/edit`)}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border-light)';
                  e.currentTarget.style.boxShadow = '0 8px 32px rgba(0, 0, 0, 0.3)';
                  e.currentTarget.style.background = 'var(--card-hover)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                  e.currentTarget.style.boxShadow = '0 4px 20px rgba(0, 0, 0, 0.15)';
                  e.currentTarget.style.background = 'var(--card)';
                }}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-14 h-14 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105"
                      style={{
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
                        className="absolute right-0 top-full mt-2 w-48 rounded-xl overflow-hidden z-50 animate-scale-in p-2"
                        style={{
                          background: 'var(--background-secondary)',
                          border: '1px solid var(--border)',
                          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
                          backdropFilter: 'blur(12px)'
                        }}
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/bots/${bot.id}/edit`);
                          }}
                          className="w-full flex items-center gap-4 px-4 py-3 text-[15px] rounded-lg transition-colors hover:bg-[var(--card-hover)]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Edit3 className="w-[18px] h-[18px]" />
                          {t('edit')}
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateBot(bot.id);
                          }}
                          className="w-full flex items-center gap-4 px-4 py-3 text-[15px] rounded-lg transition-colors hover:bg-[var(--card-hover)]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <Copy className="w-[18px] h-[18px]" />
                          {t('duplicate')}
                        </button>
                        <div className="my-1.5" style={{ borderTop: '1px solid var(--border)' }} />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteBot(bot.id);
                          }}
                          className="w-full flex items-center gap-4 px-4 py-3 text-[15px] rounded-lg transition-colors hover:bg-[var(--danger-dim)]"
                          style={{ color: 'var(--danger)' }}
                        >
                          <Trash2 className="w-[18px] h-[18px]" />
                          {t('delete')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {bot.description && (
                  <p className="text-sm text-muted mb-4 line-clamp-2">
                    {bot.description}
                  </p>
                )}

                <div
                  className="flex items-center justify-between pt-4"
                  style={{ borderTop: '1px solid var(--border)' }}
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
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.8)', backdropFilter: 'blur(8px)' }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl p-6 animate-scale-in"
            style={{
              background: 'var(--background-secondary)',
              border: '3px double var(--border)',
              boxShadow: '0 16px 64px rgba(0, 0, 0, 0.5)'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-4 mb-6">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, var(--primary-dim) 0%, rgba(196, 255, 0, 0.1) 100%)'
                }}
              >
                <Bot className="w-7 h-7" style={{ color: 'var(--primary)' }} />
              </div>
              <div>
                <h2 className="text-xl font-bold">{t('createBot')}</h2>
                <p className="text-sm text-muted">{t('myBotsDesc')}</p>
              </div>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium mb-2">{t('botName')}</label>
                <input
                  type="text"
                  placeholder={t('botNamePlaceholder')}
                  value={newBotName}
                  onChange={(e) => setNewBotName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createBot()}
                  autoFocus
                  style={{ borderRadius: '12px' }}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">{t('botDescription')}</label>
                <textarea
                  placeholder={t('botDescriptionPlaceholder')}
                  value={newBotDesc}
                  onChange={(e) => setNewBotDesc(e.target.value)}
                  rows={3}
                  style={{ borderRadius: '12px' }}
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowCreateModal(false)}
                className="btn btn-secondary flex-1"
                style={{ borderRadius: '12px' }}
              >
                {t('cancel')}
              </button>
              <button
                onClick={createBot}
                disabled={!newBotName.trim() || creating}
                className="btn btn-primary flex-1"
                style={{ borderRadius: '12px' }}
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
    </div>
  );
}
