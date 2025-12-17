'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot, Plus, MoreVertical, Copy, Trash2, Edit3, Search,
  Sparkles, LogOut, ChevronRight, Zap
} from 'lucide-react';
import api from '@/lib/api';
import { Bot as BotType } from '@/lib/types';

export default function Dashboard() {
  const router = useRouter();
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
    if (!confirm('Bu botni o\'chirmoqchimisiz?')) return;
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

  return (
    <div className="min-h-screen" style={{ background: 'var(--background)' }}>
      {/* Header */}
      <header className="header justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ background: 'linear-gradient(135deg, var(--primary) 0%, #a0cc00 100%)' }}
            >
              <Zap className="w-5 h-5 text-black" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">AI Bot Builder</h1>
              <p className="text-xs text-muted">Xanavi Platform</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button onClick={logout} className="icon-btn" title="Chiqish">
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-6 py-8">
        {/* Top Section */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-bold mb-1">Botlarim</h2>
            <p className="text-muted">AI botlaringizni yarating va boshqaring</p>
          </div>
          <button onClick={() => setShowCreateModal(true)} className="btn btn-primary btn-lg">
            <Plus className="w-5 h-5" />
            Yangi Bot
          </button>
        </div>

        {/* Search */}
        <div className="relative mb-8">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted" />
          <input
            type="text"
            placeholder="Botlarni qidirish..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full max-w-md pl-12"
          />
        </div>

        {/* Loading */}
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <div className="spinner spinner-lg" />
          </div>
        ) : filteredBots.length === 0 ? (
          /* Empty State */
          <div className="empty-state py-32">
            <div className="empty-state-icon" style={{ background: 'var(--primary-dim)' }}>
              <Bot className="w-10 h-10" style={{ color: 'var(--primary)' }} />
            </div>
            <h3 className="empty-state-title">Hali botlar yo'q</h3>
            <p className="empty-state-desc">
              Birinchi AI botingizni yarating va mijozlaringiz bilan muloqotni avtomatlashtiring
            </p>
            <button onClick={() => setShowCreateModal(true)} className="btn btn-primary">
              <Plus className="w-5 h-5" />
              Birinchi Botni Yaratish
            </button>
          </div>
        ) : (
          /* Bot Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredBots.map((bot, index) => (
              <div
                key={bot.id}
                className="card card-clickable animate-fade-in"
                style={{ animationDelay: `${index * 50}ms` }}
                onClick={() => router.push(`/bots/${bot.id}/edit`)}
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{
                        background: bot.status === 'published'
                          ? 'linear-gradient(135deg, var(--success) 0%, #16a34a 100%)'
                          : 'linear-gradient(135deg, var(--secondary) 0%, #4f46e5 100%)'
                      }}
                    >
                      <Sparkles className="w-6 h-6 text-white" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-base">{bot.name}</h3>
                      <span className={`badge ${bot.status === 'published' ? 'badge-published' : 'badge-draft'}`}>
                        {bot.status === 'published' ? 'Faol' : 'Qoralama'}
                      </span>
                    </div>
                  </div>

                  <div className="relative">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMenuOpen(menuOpen === bot.id ? null : bot.id);
                      }}
                      className="icon-btn"
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>

                    {menuOpen === bot.id && (
                      <div className="dropdown-menu">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/bots/${bot.id}/edit`);
                          }}
                          className="dropdown-item"
                        >
                          <Edit3 className="w-4 h-4" />
                          Tahrirlash
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            duplicateBot(bot.id);
                          }}
                          className="dropdown-item"
                        >
                          <Copy className="w-4 h-4" />
                          Nusxalash
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteBot(bot.id);
                          }}
                          className="dropdown-item danger"
                        >
                          <Trash2 className="w-4 h-4" />
                          O'chirish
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

                <div className="flex items-center justify-between pt-4" style={{ borderTop: '1px solid var(--border)' }}>
                  <span className="text-xs text-muted">v{bot.version}</span>
                  <div className="flex items-center gap-1 text-xs text-muted">
                    <span>{new Date(bot.updated_at).toLocaleDateString('uz-UZ')}</span>
                    <ChevronRight className="w-4 h-4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create Modal */}
      {showCreateModal && (
        <div className="modal-overlay" onClick={() => setShowCreateModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-6">
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center"
                style={{ background: 'var(--primary-dim)' }}
              >
                <Bot className="w-6 h-6" style={{ color: 'var(--primary)' }} />
              </div>
              <div>
                <h2 className="text-xl font-bold">Yangi Bot Yaratish</h2>
                <p className="text-sm text-muted">AI botingizni sozlang</p>
              </div>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-sm font-medium mb-2">Bot nomi</label>
                <input
                  type="text"
                  placeholder="Masalan: Savdo Assistenti"
                  value={newBotName}
                  onChange={(e) => setNewBotName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && createBot()}
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">Tavsif (ixtiyoriy)</label>
                <textarea
                  placeholder="Bot nima qiladi?"
                  value={newBotDesc}
                  onChange={(e) => setNewBotDesc(e.target.value)}
                  rows={3}
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowCreateModal(false)}
                className="btn btn-secondary flex-1"
              >
                Bekor qilish
              </button>
              <button
                onClick={createBot}
                disabled={!newBotName.trim() || creating}
                className="btn btn-primary flex-1"
              >
                {creating ? <div className="spinner" /> : <>Yaratish</>}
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
