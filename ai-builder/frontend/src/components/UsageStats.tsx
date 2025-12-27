'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  X, RefreshCw, TrendingUp, Zap, Clock,
  MessageSquare, Mic, Search, FileText, Sparkles,
  ExternalLink, Activity
} from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

interface UsageTotals {
  total_requests: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  total_cost: number;
  total_duration: number;
}

interface DailyUsage {
  date: string;
  requests: number;
  tokens: number;
  cost: number;
}

interface RecentLog {
  id: number;
  usage_type: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  duration_seconds: number;
  created_at: string;
  bot_id?: string;
  bot_name?: string;
}

interface UsageStats {
  period_days: number;
  totals: UsageTotals;
  by_type: Record<string, { count: number; tokens: number; cost: number }>;
  by_bot: Record<string, { count: number; tokens: number; cost: number; bot_name?: string }>;
  daily: DailyUsage[];
  recent: RecentLog[];
}

interface Props {
  onClose: () => void;
}

const TYPE_CONFIG: Record<string, { labelKey: string; icon: React.ElementType; color: string }> = {
  llm_chat: { labelKey: 'usageLlmChat', icon: MessageSquare, color: 'var(--secondary)' },
  llm_correction: { labelKey: 'usageVoiceFix', icon: Sparkles, color: '#ec4899' },
  embedding: { labelKey: 'usageEmbedding', icon: FileText, color: 'var(--success)' },
  voice_transcription: { labelKey: 'usageVoice', icon: Mic, color: 'var(--warning)' },
  rag_search: { labelKey: 'usageRagSearch', icon: Search, color: 'var(--info)' },
};

export function UsageStats({ onClose }: Props) {
  const { t } = useLanguage();
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [recentLogs, setRecentLogs] = useState<RecentLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [days, setDays] = useState(30);
  const [activeTab, setActiveTab] = useState<'overview' | 'activity' | 'bots'>('overview');
  const [refreshing, setRefreshing] = useState(false);

  const fetchStats = async (showRefresh = false) => {
    try {
      if (showRefresh) setRefreshing(true);
      else setLoading(true);

      const token = localStorage.getItem('token');
      const [statsRes, logsRes] = await Promise.all([
        fetch(`${API_BASE}/api/usage/stats?days=${days}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch(`${API_BASE}/api/usage/recent?limit=100`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);

      if (!statsRes.ok || !logsRes.ok) throw new Error('Failed to fetch usage data');

      const statsData = await statsRes.json();
      const logsData = await logsRes.json();

      setStats(statsData);
      setRecentLogs(logsData.logs || []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchStats(); }, [days]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (activeTab === 'activity') fetchStats(true);
    }, 10000);
    return () => clearInterval(interval);
  }, [activeTab]);

  const formatCost = (cost: number) => {
    if (cost < 0.001) return `$${cost.toFixed(6)}`;
    if (cost < 0.01) return `$${cost.toFixed(5)}`;
    if (cost < 1) return `$${cost.toFixed(4)}`;
    return `$${cost.toFixed(2)}`;
  };

  const formatTokens = (tokens: number) => {
    if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(2)}M`;
    if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}K`;
    return tokens.toString();
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);

    if (minutes < 1) return t('usageJustNow');
    if (minutes < 60) return `${minutes} ${t('usageMinAgo')}`;
    if (hours < 24) return `${hours} ${t('usageHourAgo')}`;

    return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const getMaxDailyTokens = () => stats?.daily.length ? Math.max(...stats.daily.map(d => d.tokens)) : 1;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="animate-fade-in"
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--card)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-2xl)',
          width: '100%',
          maxWidth: 900,
          maxHeight: '90vh',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div style={{
          padding: 'var(--spacer)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--spacer-sm)' }}>
            <div style={{
              width: 44,
              height: 44,
              borderRadius: 'var(--radius-xl)',
              background: 'var(--primary-dim)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <Activity style={{ width: 22, height: 22, color: 'var(--primary)' }} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.125rem', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                {t('usageAnalytics')}
              </h2>
              <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)', margin: 0 }}>
                {t('usageDesc')}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={() => fetchStats(true)}
              disabled={refreshing}
              className="icon-btn"
              title="Refresh"
            >
              <RefreshCw style={{ width: 18, height: 18 }} className={refreshing ? 'animate-spin' : ''} />
            </button>
            <button onClick={onClose} className="icon-btn">
              <X style={{ width: 18, height: 18 }} />
            </button>
          </div>
        </div>

        {/* Tabs & Period */}
        <div style={{
          padding: 'var(--spacer-sm) var(--spacer)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--background)',
        }}>
          <div style={{ display: 'flex', gap: 4 }}>
            {[
              { id: 'overview', labelKey: 'usageOverview', icon: TrendingUp },
              { id: 'activity', labelKey: 'usageLogs', icon: Activity },
              { id: 'bots', labelKey: 'usageBots', icon: Zap },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={activeTab === tab.id ? 'btn btn-soft' : 'btn btn-ghost'}
                style={{ padding: '8px 14px', fontSize: 'var(--font-size-sm)' }}
              >
                <tab.icon style={{ width: 14, height: 14 }} />
                {t(tab.labelKey as any)}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)' }}>{t('usagePeriod')}:</span>
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={days === d ? 'btn btn-soft btn-sm' : 'btn btn-ghost btn-sm'}
                style={{ padding: '4px 10px' }}
              >
                {d} {t('usageDays')}
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflow: 'auto', padding: 'var(--spacer)' }}>
          {loading ? (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 200 }}>
              <div className="spinner spinner-lg" />
            </div>
          ) : error ? (
            <div style={{ textAlign: 'center', color: 'var(--danger)', padding: 'var(--spacer-xl)' }}>
              {error}
            </div>
          ) : stats && activeTab === 'overview' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacer)' }}>
              {/* Stats Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 'var(--spacer-sm)' }}>
                {[
                  { labelKey: 'usageRequests', value: stats.totals.total_requests.toLocaleString(), icon: Zap, color: 'var(--info)' },
                  { labelKey: 'usageInputTokens', value: formatTokens(stats.totals.total_input_tokens), icon: TrendingUp, color: 'var(--success)' },
                  { labelKey: 'usageOutputTokens', value: formatTokens(stats.totals.total_output_tokens), icon: MessageSquare, color: 'var(--secondary)' },
                  { labelKey: 'usageCost', value: formatCost(stats.totals.total_cost), icon: Activity, color: 'var(--warning)' },
                ].map((stat, i) => (
                  <div key={i} style={{
                    background: 'var(--background)',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-xl)',
                    padding: 'var(--spacer-sm)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                      <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)' }}>{t(stat.labelKey as any)}</span>
                      <stat.icon style={{ width: 16, height: 16, color: stat.color }} />
                    </div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              {/* Usage by Type */}
              <div style={{
                background: 'var(--background)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-xl)',
                padding: 'var(--spacer)',
              }}>
                <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 600, marginBottom: 'var(--spacer-sm)', color: 'var(--text-primary)' }}>
                  {t('usageByType')}
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {Object.entries(stats.by_type).map(([type, data]) => {
                    const config = TYPE_CONFIG[type] || { labelKey: type, icon: Zap, color: 'var(--muted)' };
                    const Icon = config.icon;
                    const typeLabel = TYPE_CONFIG[type] ? t(config.labelKey as any) : type;
                    const maxCost = Math.max(...Object.values(stats.by_type).map(d => d.cost));
                    const percentage = maxCost > 0 ? (data.cost / maxCost) * 100 : 0;

                    return (
                      <div key={type} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div className="badge" style={{
                          background: `${config.color}15`,
                          color: config.color,
                          minWidth: 100,
                          justifyContent: 'flex-start',
                        }}>
                          <Icon style={{ width: 12, height: 12 }} />
                          {typeLabel}
                        </div>
                        <div style={{ flex: 1, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                          <div style={{
                            height: '100%',
                            width: `${percentage}%`,
                            background: config.color,
                            borderRadius: 3,
                            transition: 'width 0.5s ease',
                          }} />
                        </div>
                        <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)', minWidth: 60 }}>
                          {data.count} req
                        </span>
                        <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)', fontWeight: 500, minWidth: 70, textAlign: 'right' }}>
                          {formatCost(data.cost)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Daily Chart */}
              {stats.daily.length > 0 && (
                <div style={{
                  background: 'var(--background)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-xl)',
                  padding: 'var(--spacer)',
                }}>
                  <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 600, marginBottom: 'var(--spacer-sm)', color: 'var(--text-primary)' }}>
                    {t('usageDailyTrend')}
                  </h3>
                  <div style={{ height: 120, display: 'flex', alignItems: 'flex-end', gap: 4 }}>
                    {stats.daily.slice(0, 14).reverse().map((day, i) => {
                      const maxTokens = getMaxDailyTokens();
                      const height = maxTokens > 0 ? (day.tokens / maxTokens) * 100 : 0;
                      return (
                        <div
                          key={day.date}
                          style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}
                          title={`${day.date}: ${formatTokens(day.tokens)} tokens, ${formatCost(day.cost)}`}
                        >
                          <div style={{
                            width: '100%',
                            height: `${Math.max(height, 4)}%`,
                            background: 'var(--primary)',
                            borderRadius: '4px 4px 0 0',
                            minHeight: 4,
                            opacity: 0.8,
                            transition: 'opacity 0.2s',
                            cursor: 'pointer',
                          }}
                          onMouseEnter={e => (e.target as HTMLElement).style.opacity = '1'}
                          onMouseLeave={e => (e.target as HTMLElement).style.opacity = '0.8'}
                          />
                          <span style={{ fontSize: 9, color: 'var(--muted)', marginTop: 4 }}>
                            {day.date.slice(8)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'activity' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t('usageRecentLogs')}</span>
                  <span className="badge badge-primary">{t('usageLive')}</span>
                </div>
                <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)' }}>{recentLogs.length}</span>
              </div>

              {recentLogs.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    <Activity style={{ width: 32, height: 32, color: 'var(--muted)' }} />
                  </div>
                  <div className="empty-state-title">{t('usageNoLogs')}</div>
                  <div className="empty-state-desc">{t('usageNoLogsDesc')}</div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 500, overflow: 'auto' }}>
                  {recentLogs.map((log) => {
                    const config = TYPE_CONFIG[log.usage_type] || { label: log.usage_type, icon: Zap, color: 'var(--muted)' };
                    const Icon = config.icon;

                    return (
                      <div
                        key={log.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: 'var(--spacer-sm)',
                          background: 'var(--background)',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius-lg)',
                        }}
                      >
                        <div style={{
                          width: 32,
                          height: 32,
                          borderRadius: 'var(--radius-lg)',
                          background: `${config.color}15`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}>
                          <Icon style={{ width: 16, height: 16, color: config.color }} />
                        </div>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontWeight: 500, fontSize: 'var(--font-size-sm)', color: 'var(--text-primary)' }}>
                              {log.model}
                            </span>
                            {log.bot_name && (
                              <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--muted)' }}>
                                • {log.bot_name}
                              </span>
                            )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--font-size-xs)', color: 'var(--muted)' }}>
                            <Clock style={{ width: 10, height: 10 }} />
                            {formatDate(log.created_at)}
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: 'var(--font-size-sm)' }}>
                            <span style={{ color: 'var(--info)' }}>{log.input_tokens}</span>
                            <span style={{ color: 'var(--muted)' }}> → </span>
                            <span style={{ color: 'var(--secondary)' }}>{log.output_tokens}</span>
                          </div>
                          <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--success)' }}>
                            {formatCost(log.cost_usd)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacer-sm)' }}>
              <h3 style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 8 }}>{t('usageByBot')}</h3>

              {Object.keys(stats?.by_bot || {}).length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    <Zap style={{ width: 32, height: 32, color: 'var(--muted)' }} />
                  </div>
                  <div className="empty-state-title">{t('usageNoBotStats')}</div>
                </div>
              ) : (
                Object.entries(stats?.by_bot || {}).map(([botId, data]: [string, any]) => {
                  const maxCost = Math.max(...Object.values(stats?.by_bot || {}).map((d: any) => d.cost));
                  const percentage = maxCost > 0 ? (data.cost / maxCost) * 100 : 0;
                  const botName = data.bot_name || `Bot ${botId.slice(0, 8)}...`;

                  return (
                    <div
                      key={botId}
                      style={{
                        background: 'var(--background)',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-xl)',
                        padding: 'var(--spacer)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <div style={{
                            width: 40,
                            height: 40,
                            borderRadius: 'var(--radius-lg)',
                            background: 'var(--secondary-dim)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}>
                            <Sparkles style={{ width: 20, height: 20, color: 'var(--secondary)' }} />
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{botName}</div>
                            <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)' }}>{data.count} {t('usageReq')}</div>
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                            {formatCost(data.cost)}
                          </div>
                          <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--muted)' }}>
                            {formatTokens(data.tokens)} tokens
                          </div>
                        </div>
                      </div>
                      <div style={{ height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                        <div style={{
                          height: '100%',
                          width: `${percentage}%`,
                          background: 'var(--secondary)',
                          borderRadius: 3,
                        }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{
          padding: 'var(--spacer-sm) var(--spacer)',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 'var(--font-size-sm)',
          color: 'var(--muted)',
        }}>
          <a
            href="https://ai.google.dev/gemini-api/docs/pricing"
            target="_blank"
            rel="noopener noreferrer"
            style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--primary)' }}
          >
            Gemini API Pricing
            <ExternalLink style={{ width: 12, height: 12 }} />
          </a>
          <span>{t('usageLast')} {days} {t('usageDays')}</span>
        </div>
      </div>
    </div>
  );
}
