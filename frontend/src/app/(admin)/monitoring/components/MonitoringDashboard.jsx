import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getMonitoringQueue,
  getMonitoringStats,
  getMonitoringErrors,
  retryMonitoringError,
  retryMonitoringErrors,
  pauseAnalysis,
  resumeAnalysis,
  getMonitoringStatus,
} from '@/services/api';
import './MonitoringDashboard.css';

const POLL_INTERVAL = 3000;
const PAGE_SIZE = 8;

const STAGE_LABELS = ['transcription', 'qualityAssessment', 'objectionAnalysis'];

const getInitials = (name) => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

const AVATAR_COLORS = ['#C8E64A', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#10b981'];
const getColor = (name) => {
  let hash = 0;
  for (let i = 0; i < (name || '').length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
};

const formatDuration = (seconds) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

const MonitoringDashboard = () => {
  const { t } = useTranslation();
  const [tab, setTab] = useState('queue'); // 'queue' | 'errors'
  const [stats, setStats] = useState(null);
  const [queue, setQueue] = useState([]);
  const [errors, setErrors] = useState([]);
  const [status, setStatus] = useState('live'); // 'live' | 'paused' | 'idle'
  const [search, setSearch] = useState('');
  const [operatorFilter, setOperatorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState(null);
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);
  const [selectedErrors, setSelectedErrors] = useState(new Set());
  const [retrying, setRetrying] = useState(new Set());
  const [detailModal, setDetailModal] = useState(null);
  const pollRef = useRef(null);

  const fetchData = useCallback(async () => {
    try {
      const [statsRes, queueRes, errorsRes, statusRes] = await Promise.all([
        getMonitoringStats().catch(() => null),
        getMonitoringQueue().catch(() => null),
        getMonitoringErrors().catch(() => null),
        getMonitoringStatus().catch(() => null),
      ]);
      if (statsRes) setStats(statsRes);
      if (queueRes) setQueue(Array.isArray(queueRes) ? queueRes : queueRes?.items || []);
      if (errorsRes) setErrors(Array.isArray(errorsRes) ? errorsRes : errorsRes?.items || []);
      if (statusRes) setStatus(statusRes.status || 'live');
    } catch {}
  }, []);

  useEffect(() => {
    fetchData();
    pollRef.current = setInterval(fetchData, POLL_INTERVAL);
    return () => clearInterval(pollRef.current);
  }, [fetchData]);

  // Filter & sort queue
  const filteredQueue = queue.filter((item) => {
    if (search) {
      const q = search.toLowerCase();
      if (!item.operator_name?.toLowerCase().includes(q) && !item.phone_number?.includes(q)) return false;
    }
    if (operatorFilter && item.operator_name !== operatorFilter) return false;
    if (statusFilter && item.status !== statusFilter) return false;
    return true;
  });

  const sortedQueue = [...filteredQueue].sort((a, b) => {
    if (!sortBy) return 0;
    const aVal = a[sortBy] || '';
    const bVal = b[sortBy] || '';
    const cmp = typeof aVal === 'number' ? aVal - bVal : String(aVal).localeCompare(String(bVal));
    return sortDir === 'asc' ? cmp : -cmp;
  });

  const totalPages = Math.max(1, Math.ceil(sortedQueue.length / PAGE_SIZE));
  const pagedQueue = sortedQueue.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const uniqueOperators = [...new Set(queue.map(q => q.operator_name).filter(Boolean))];

  const toggleSort = (key) => {
    if (sortBy === key) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const handlePause = async () => {
    try {
      if (status === 'live') {
        await pauseAnalysis();
        setStatus('paused');
      } else {
        await resumeAnalysis();
        setStatus('live');
      }
    } catch {}
  };

  const handleRetry = async (errorId) => {
    setRetrying(prev => new Set([...prev, errorId]));
    try {
      await retryMonitoringError(errorId);
      setErrors(prev => prev.filter(e => e.id !== errorId));
    } catch {} finally {
      setRetrying(prev => { const s = new Set(prev); s.delete(errorId); return s; });
    }
  };

  const handleBulkRetry = async () => {
    const ids = [...selectedErrors];
    setRetrying(new Set(ids));
    try {
      await retryMonitoringErrors(ids);
      setErrors(prev => prev.filter(e => !selectedErrors.has(e.id)));
      setSelectedErrors(new Set());
    } catch {} finally {
      setRetrying(new Set());
    }
  };

  const toggleErrorSelect = (id) => {
    setSelectedErrors(prev => {
      const s = new Set(prev);
      s.has(id) ? s.delete(id) : s.add(id);
      return s;
    });
  };

  // Stats calculations
  const processing = stats?.processing || 0;
  const inQueue = stats?.in_queue || 0;
  const completed = stats?.completed || 0;
  const total = stats?.total || 0;
  const sessionCost = stats?.session_cost || 0;
  const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
  const avgSpeed = stats?.avg_speed || 0;
  const speedChange = stats?.speed_change || 0;
  const balance = stats?.balance;
  const hourlyData = stats?.hourly || [];

  return (
    <div className="mon">
      {/* Top bar */}
      <div className="mon-topbar">
        <div className="mon-breadcrumb">
          {t('dashboard.title')} &rsaquo; {t('monitoring.title')}
          <span className={`mon-status-badge mon-status-badge--${status}`}>
            <span className="mon-status-dot" />
            {status === 'live' ? t('monitoring.live') : status === 'paused' ? t('monitoring.pause') : t('monitoring.idle')}
          </span>
        </div>
        <div className="mon-topbar-actions">
          <button
            className={`mon-btn-pause ${status === 'paused' ? 'mon-btn-pause--paused' : ''}`}
            onClick={handlePause}
          >
            {status === 'paused' ? `▶ ${t('monitoring.resume')}` : `⏸ ${t('monitoring.pause')}`}
          </button>
        </div>
      </div>

      {/* Low balance warning */}
      {balance !== undefined && balance !== null && balance < 5 && (
        <div className="mon-alert">
          <span className="mon-alert-icon">⚠️</span>
          <div className="mon-alert-text">
            <strong>{t('monitoring.lowBalance', { balance: balance.toFixed(2) })}</strong>
            {' '}{t('monitoring.lowBalanceDesc', { calls: Math.round(balance / 0.06) })}
          </div>
          <button className="mon-btn-topup">{t('monitoring.topUp')}</button>
        </div>
      )}

      {/* Page title */}
      <div className="mon-page-header">
        <div>
          <div className="mon-page-label">{t('monitoring.title').toUpperCase()}</div>
          <h1 className="mon-page-title">{t('monitoring.pageTitle')}</h1>
          <p className="mon-page-subtitle">{t('monitoring.pageSubtitle')}</p>
        </div>
        <button className="mon-btn-today">📅 {t('monitoring.today')}</button>
      </div>

      {/* Stats cards */}
      <div className="mon-stats">
        {/* Ring chart */}
        <div className="mon-stat-card mon-stat-card--ring">
          <svg viewBox="0 0 120 120" className="mon-ring">
            <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="10" />
            <circle
              cx="60" cy="60" r="50" fill="none"
              stroke="#C8E64A" strokeWidth="10"
              strokeDasharray={`${completionPct * 3.14} ${314 - completionPct * 3.14}`}
              strokeDashoffset="78.5"
              strokeLinecap="round"
              style={{ transition: 'stroke-dasharray 0.5s ease' }}
            />
            <text x="60" y="55" textAnchor="middle" fill="#fff" fontSize="24" fontWeight="700">{completionPct}%</text>
            <text x="60" y="72" textAnchor="middle" fill="#C8E64A" fontSize="10">{t('monitoring.completed').toLowerCase()}</text>
          </svg>
          <div className="mon-ring-legend">
            <span><i style={{ background: '#C8E64A' }} /> {t('monitoring.done')}</span>
            <span><i style={{ background: '#f59e0b' }} /> {t('monitoring.inWork')}</span>
            <span><i style={{ background: '#64748b' }} /> {t('monitoring.waiting')}</span>
          </div>
        </div>

        {/* Processing */}
        <div className="mon-stat-card">
          <div className="mon-stat-icon">⚡</div>
          {processing > 0 && <span className="mon-stat-live-dot" />}
          <div className="mon-stat-value">{processing}</div>
          <div className="mon-stat-label">{t('monitoring.processing')}</div>
          <div className="mon-stat-sub">{t('monitoring.processingNow')}</div>
        </div>

        {/* In queue */}
        <div className="mon-stat-card">
          <div className="mon-stat-icon">⏳</div>
          <div className="mon-stat-value">{inQueue}</div>
          <div className="mon-stat-label">{t('monitoring.inQueue')}</div>
          <div className="mon-stat-sub">{inQueue > 0 ? t('monitoring.estimatedTime', { minutes: Math.ceil(inQueue * (avgSpeed || 2)) }) : '—'}</div>
        </div>

        {/* Completed */}
        <div className="mon-stat-card">
          <div className="mon-stat-icon">✅</div>
          <div className="mon-stat-value">{completed}</div>
          <div className="mon-stat-label">{t('monitoring.completed')}</div>
          <div className="mon-stat-sub">{t('monitoring.completedOf', { total })}</div>
        </div>

        {/* Session cost */}
        <div className="mon-stat-card">
          <div className="mon-stat-icon">💰</div>
          <div className="mon-stat-value">${sessionCost.toFixed(2)}</div>
          <div className="mon-stat-label">{t('monitoring.sessionCost')}</div>
          <div className="mon-stat-sub">{(sessionCost * 12800).toLocaleString()} {t('common.uzs', 'сум')}</div>
        </div>

        {/* Hourly chart */}
        <div className="mon-stat-card mon-stat-card--chart">
          <div className="mon-stat-chart-title">{t('monitoring.processedByHour').toUpperCase()}</div>
          <div className="mon-mini-chart">
            {(hourlyData.length > 0 ? hourlyData : Array(8).fill(0)).map((v, i) => (
              <div key={i} className="mon-bar-col">
                <div className="mon-bar" style={{ height: `${Math.max(4, (v / (Math.max(...hourlyData, 1))) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div className="mon-chart-labels">
            <span>09:00</span>
            <span>{t('monitoring.now')}</span>
          </div>
        </div>

        {/* Processing speed */}
        <div className="mon-stat-card mon-stat-card--speed">
          <div className="mon-stat-chart-title">{t('monitoring.processingSpeed').toUpperCase()}</div>
          <div className="mon-speed-value">{avgSpeed.toFixed(1)} <span>{t('monitoring.minPerCall')}</span></div>
          <div className={`mon-speed-change ${speedChange < 0 ? 'mon-speed-change--good' : speedChange > 0 ? 'mon-speed-change--bad' : ''}`}>
            {speedChange > 0 ? '↑' : speedChange < 0 ? '↓' : '—'} {Math.abs(speedChange)}% {t('monitoring.vsYesterday')}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mon-tabs-bar">
        <div className="mon-tabs">
          <button className={`mon-tab ${tab === 'queue' ? 'mon-tab--active' : ''}`} onClick={() => setTab('queue')}>
            {t('monitoring.queue')} <span className="mon-tab-count">{queue.length}</span>
          </button>
          <button className={`mon-tab ${tab === 'errors' ? 'mon-tab--active' : ''}`} onClick={() => setTab('errors')}>
            {t('monitoring.errors')} {errors.length > 0 && <span className="mon-tab-count mon-tab-count--red">{errors.length}</span>}
          </button>
        </div>
        {tab === 'queue' && (
          <div className="mon-filters">
            <div className="mon-search">
              <span className="mon-search-icon">🔍</span>
              <input
                placeholder={t('monitoring.search')}
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <select className="mon-filter-select" value={operatorFilter} onChange={(e) => { setOperatorFilter(e.target.value); setPage(1); }}>
              <option value="">{t('monitoring.allOperators')}</option>
              {uniqueOperators.map(op => <option key={op} value={op}>{op}</option>)}
            </select>
            <select className="mon-filter-select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">{t('monitoring.allStatuses')}</option>
              <option value="done">{t('monitoring.done')}</option>
              <option value="processing">{t('monitoring.inWork')}</option>
              <option value="waiting">{t('monitoring.waiting')}</option>
            </select>
          </div>
        )}
        {tab === 'errors' && selectedErrors.size > 0 && (
          <button className="mon-btn-bulk-retry" onClick={handleBulkRetry}>
            🔄 {t('monitoring.retrySelected')} ({selectedErrors.size})
          </button>
        )}
      </div>

      {/* Queue tab */}
      {tab === 'queue' && (
        <>
          {pagedQueue.length === 0 && completed > 0 && total > 0 && completed >= total ? (
            <div className="mon-empty-state">
              <div className="mon-empty-icon">🎉</div>
              <h3>{t('monitoring.allProcessed')}</h3>
              <p>{t('monitoring.allProcessedDesc', { done: completed, total })}</p>
              <p className="mon-empty-cost">{t('monitoring.sessionCost')}: <strong>${sessionCost.toFixed(2)}</strong></p>
            </div>
          ) : (
            <div className="mon-table-wrap">
              <table className="mon-table">
                <thead>
                  <tr>
                    <th />
                    <th className="mon-th-sort" onClick={() => toggleSort('operator_name')}>
                      {t('monitoring.operator')} {sortBy === 'operator_name' && (sortDir === 'asc' ? '▲' : '▼')}
                    </th>
                    <th className="mon-th-sort" onClick={() => toggleSort('phone_number')}>
                      {t('monitoring.client')} {sortBy === 'phone_number' && (sortDir === 'asc' ? '▲' : '▼')}
                    </th>
                    <th className="mon-th-sort" onClick={() => toggleSort('duration')}>
                      {t('monitoring.duration')} {sortBy === 'duration' && (sortDir === 'asc' ? '▲' : '▼')}
                    </th>
                    <th>{t('monitoring.progress')}</th>
                    <th className="mon-th-sort" onClick={() => toggleSort('cost')}>
                      {t('monitoring.cost')} {sortBy === 'cost' && (sortDir === 'asc' ? '▲' : '▼')}
                    </th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pagedQueue.map((item) => {
                    const color = getColor(item.operator_name);
                    return (
                      <tr key={item.id} className="mon-row" onClick={() => setDetailModal(item)}>
                        <td>
                          <div className="mon-avatar" style={{ background: `${color}20`, color }}>
                            {getInitials(item.operator_name)}
                          </div>
                        </td>
                        <td>
                          <div className="mon-cell-name">{item.operator_name || '—'}</div>
                          <div className="mon-cell-time">{item.time || ''}</div>
                        </td>
                        <td className="mon-cell-phone">{item.phone_number || '—'}</td>
                        <td>{item.duration ? formatDuration(item.duration) : '—'}</td>
                        <td>
                          <div className="mon-timeline">
                            {STAGE_LABELS.map((stage, i) => {
                              const stageIdx = item.stage_index ?? -1;
                              const isDone = i < stageIdx;
                              const isCurrent = i === stageIdx;
                              const progress = isCurrent ? (item.progress || 0) : 0;
                              return (
                                <div key={stage} className="mon-tl-step">
                                  <div className={`mon-tl-circle ${isDone ? 'mon-tl-circle--done' : isCurrent ? 'mon-tl-circle--active' : ''}`}>
                                    {isDone ? '✓' : isCurrent && progress > 0 ? (
                                      <svg viewBox="0 0 20 20" className="mon-tl-progress">
                                        <circle cx="10" cy="10" r="8" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="2" />
                                        <circle cx="10" cy="10" r="8" fill="none" stroke="#C8E64A" strokeWidth="2"
                                          strokeDasharray={`${progress * 0.5} ${50 - progress * 0.5}`}
                                          strokeDashoffset="12.5" strokeLinecap="round" />
                                      </svg>
                                    ) : null}
                                  </div>
                                  {i < STAGE_LABELS.length - 1 && <div className={`mon-tl-line ${isDone ? 'mon-tl-line--done' : ''}`} />}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="mon-cell-cost">${(item.cost || 0).toFixed(3)}</td>
                        <td>
                          <span className={`mon-status-chip mon-status-chip--${item.status || 'waiting'}`}>
                            {t(`monitoring.${item.status === 'done' ? 'done' : item.status === 'processing' ? 'inWork' : 'waiting'}`)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mon-pagination">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>←</button>
              {Array.from({ length: totalPages }, (_, i) => (
                <button key={i} className={page === i + 1 ? 'mon-page--active' : ''} onClick={() => setPage(i + 1)}>{i + 1}</button>
              ))}
              <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>→</button>
            </div>
          )}

          {/* Footer stats */}
          {queue.length > 0 && (
            <div className="mon-footer-stats">
              <span>{t('monitoring.totalCalls')}: <strong>{queue.length}</strong></span>
              <span>{t('monitoring.avgDuration')}: <strong>{formatDuration(Math.round(queue.reduce((a, b) => a + (b.duration || 0), 0) / queue.length || 0))}</strong></span>
              <span>{t('monitoring.errorRate')}: <strong>{errors.length > 0 ? `${((errors.length / (queue.length + errors.length)) * 100).toFixed(1)}%` : '0%'}</strong></span>
              <span>{t('monitoring.totalCost')}: <strong>${queue.reduce((a, b) => a + (b.cost || 0), 0).toFixed(2)}</strong></span>
            </div>
          )}
        </>
      )}

      {/* Errors tab */}
      {tab === 'errors' && (
        <div className="mon-errors-list">
          {errors.length === 0 ? (
            <div className="mon-empty-state">
              <div className="mon-empty-icon">✅</div>
              <h3>{t('monitoring.noErrors')}</h3>
            </div>
          ) : (
            errors.map((err) => {
              const color = getColor(err.operator_name);
              const isRetrying = retrying.has(err.id);
              return (
                <div key={err.id} className="mon-error-row">
                  <label className="mon-error-check">
                    <input
                      type="checkbox"
                      checked={selectedErrors.has(err.id)}
                      onChange={() => toggleErrorSelect(err.id)}
                    />
                  </label>
                  <div className="mon-avatar" style={{ background: `${color}20`, color }}>
                    {getInitials(err.operator_name)}
                  </div>
                  <div className="mon-error-info">
                    <div className="mon-error-header">
                      <strong>{err.operator_name}</strong>
                      <span className="mon-error-meta">{err.phone_number} · {err.duration ? formatDuration(err.duration) : ''} · {err.time}</span>
                    </div>
                    <div className="mon-error-msg">{err.error_message}</div>
                  </div>
                  <div className="mon-error-actions">
                    {err.can_retry ? (
                      <button className="mon-btn-retry" onClick={() => handleRetry(err.id)} disabled={isRetrying}>
                        {isRetrying ? '...' : `🔄 ${t('monitoring.retry')}`}
                      </button>
                    ) : (
                      <button className="mon-btn-skip">{t('monitoring.skip')}</button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Detail modal */}
      {detailModal && (
        <div className="mon-modal-overlay" onClick={() => setDetailModal(null)}>
          <div className="mon-modal" onClick={(e) => e.stopPropagation()}>
            <div className="mon-modal-header">
              <h3>{t('monitoring.errorDetail', 'Детали звонка')}</h3>
              <button className="mon-modal-close" onClick={() => setDetailModal(null)}>×</button>
            </div>
            <div className="mon-modal-body">
              <div className="mon-modal-row">
                <div className="mon-avatar" style={{ background: `${getColor(detailModal.operator_name)}20`, color: getColor(detailModal.operator_name), width: 48, height: 48, fontSize: 16 }}>
                  {getInitials(detailModal.operator_name)}
                </div>
                <div>
                  <div style={{ fontWeight: 600, color: '#fff' }}>{detailModal.operator_name}</div>
                  <div style={{ fontSize: 13, color: '#94a3b8' }}>{detailModal.phone_number}</div>
                </div>
              </div>
              <div className="mon-modal-fields">
                <div className="mon-modal-field">
                  <span className="mon-modal-field-label">{t('monitoring.duration')}</span>
                  <span>{detailModal.duration ? formatDuration(detailModal.duration) : '—'}</span>
                </div>
                <div className="mon-modal-field">
                  <span className="mon-modal-field-label">{t('monitoring.cost')}</span>
                  <span>${(detailModal.cost || 0).toFixed(3)}</span>
                </div>
                <div className="mon-modal-field">
                  <span className="mon-modal-field-label">{t('monitoring.status')}</span>
                  <span>{detailModal.status || '—'}</span>
                </div>
              </div>
              {/* Processing stages */}
              <div className="mon-modal-stages">
                {STAGE_LABELS.map((stage, i) => {
                  const stageIdx = detailModal.stage_index ?? -1;
                  const isDone = i < stageIdx;
                  const isCurrent = i === stageIdx;
                  return (
                    <div key={stage} className={`mon-modal-stage ${isDone ? 'mon-modal-stage--done' : isCurrent ? 'mon-modal-stage--active' : ''}`}>
                      <div className="mon-modal-stage-circle">{isDone ? '✓' : i + 1}</div>
                      <span>{t(`monitoring.${stage}`)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mon-modal-footer">
              <button className="mon-btn-close" onClick={() => setDetailModal(null)}>{t('common.close', 'Закрыть')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MonitoringDashboard;
