import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { Icon } from '@iconify/react';
import { getMyScores, getMyCalls } from '../../api/operator';
import StatCard from '../../components/common/StatCard';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import './Analytics.scss';

const PERIODS = [7, 30, 90];
const CALLS_PER_PAGE = 15;

const LOCALE_MAP = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-GB' };

function getDateLocale() {
  return LOCALE_MAP[i18n.language] || 'en-GB';
}

function scoreColor(score) {
  if (score >= 80) return 'green';
  if (score >= 60) return 'amber';
  return 'red';
}

function categoryBarColor(pct) {
  if (pct >= 70) return 'green';
  if (pct >= 40) return 'blue';
  return 'amber';
}

function formatShortDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString(getDateLocale(), { day: 'numeric', month: 'short' });
}

function formatCallDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts * 1000);
  const date = d.toLocaleDateString(getDateLocale(), { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return `${date}, ${time}`;
}

function directionIcon(dir) {
  if (dir === 'inbound' || dir === 'incoming') {
    return { icon: 'solar:incoming-call-rounded-bold', cls: 'direction--inbound' };
  }
  return { icon: 'solar:outgoing-call-rounded-bold', cls: 'direction--outbound' };
}

export default function Analytics() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Scores state
  const [days, setDays] = useState(30);
  const [scores, setScores] = useState(null);
  const [scoresLoading, setScoresLoading] = useState(true);

  // Calls state
  const [calls, setCalls] = useState({ calls: [], total: 0, page: 1, per_page: CALLS_PER_PAGE, total_pages: 1 });
  const [callsPage, setCallsPage] = useState(1);
  const [callsSearch, setCallsSearch] = useState('');
  const [callsLoading, setCallsLoading] = useState(true);

  // Load scores when period changes
  useEffect(() => {
    setScoresLoading(true);
    getMyScores(days)
      .then(setScores)
      .catch(() => setScores(null))
      .finally(() => setScoresLoading(false));
  }, [days]);

  // Load calls when page changes
  useEffect(() => {
    setCallsLoading(true);
    getMyCalls({ page: callsPage, per_page: CALLS_PER_PAGE, search: callsSearch || undefined })
      .then(setCalls)
      .catch(() => setCalls({ calls: [], total: 0, page: 1, per_page: CALLS_PER_PAGE, total_pages: 1 }))
      .finally(() => setCallsLoading(false));
  }, [callsPage, callsSearch]);

  const handleSearch = useCallback((e) => {
    setCallsSearch(e.target.value);
    setCallsPage(1);
  }, []);

  // Derived values
  const bestCategory = scores?.categories?.length
    ? scores.categories.reduce((best, cat) => {
        const bestPct = best.max_possible > 0 ? best.avg_score / best.max_possible : 0;
        const catPct = cat.max_possible > 0 ? cat.avg_score / cat.max_possible : 0;
        return catPct > bestPct ? cat : best;
      }, scores.categories[0])
    : null;

  const maxTrendScore = scores?.trend?.length
    ? Math.max(...scores.trend.map(p => p.avg_score), 1)
    : 100;

  const isInitialLoad = scoresLoading && !scores;

  if (isInitialLoad) return <LoadingSpinner />;

  return (
    <div className="analytics-page">
      {/* ── Header ── */}
      <div className="analytics-page__header">
        <div>
          <h1 className="page-title">{t('analytics')}</h1>
          <p className="page-subtitle">{t('analytics_subtitle')}</p>
        </div>
        <div className="period-btns">
          {PERIODS.map(d => (
            <button
              key={d}
              className={`period-btn ${days === d ? 'active' : ''}`}
              onClick={() => setDays(d)}
            >
              {d}{t('days_short')}
            </button>
          ))}
        </div>
      </div>

      {/* ── Stats Grid ── */}
      {scores ? (
        <>
          <div className="stats-grid">
            <StatCard
              icon="solar:phone-calling-bold"
              label={t('total_calls')}
              value={scores.total_calls || 0}
              color="cyan"
            />
            <StatCard
              icon="solar:chart-2-bold"
              label={t('avg_score')}
              value={scores.avg_total != null ? Math.round(scores.avg_total) : 0}
              color="green"
            />
            <StatCard
              icon="solar:diploma-verified-bold"
              label={t('scored_calls')}
              value={scores.scored_calls || 0}
              color="purple"
            />
            <StatCard
              icon="solar:cup-star-bold"
              label={t('best_category')}
              value={bestCategory ? t(bestCategory.category) : '—'}
              color="orange"
            />
          </div>

          {/* ── Two-Column: Trend + Categories ── */}
          <div className="analytics-page__columns">
            {/* LEFT: Score Trend */}
            <div className="card analytics-card">
              <div className="analytics-card__header">
                <h3>
                  <Icon icon="solar:graph-up-bold" width={18} />
                  {t('trend')}
                </h3>
              </div>
              {scores.trend?.length > 0 ? (
                <div className="bar-chart">
                  {scores.trend.map((point, idx) => {
                    const heightPct = maxTrendScore > 0 ? (point.avg_score / maxTrendScore) * 100 : 0;
                    const color = scoreColor(point.avg_score);
                    return (
                      <div className="bar-chart__col" key={idx}>
                        <div className="bar-chart__value">{Math.round(point.avg_score)}</div>
                        <div className="bar-chart__track">
                          <div
                            className={`bar-chart__bar bar-chart__bar--${color}`}
                            style={{ height: `${Math.max(heightPct, 4)}%` }}
                          />
                        </div>
                        <span className="bar-chart__label">{formatShortDate(point.week ? new Date(point.week * 1000).toISOString() : null)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="analytics-card__empty">
                  <Icon icon="solar:graph-up-line-duotone" width={32} />
                  <span>{t('no_data')}</span>
                </div>
              )}
            </div>

            {/* RIGHT: Category Scores */}
            <div className="card analytics-card">
              <div className="analytics-card__header">
                <h3>
                  <Icon icon="solar:chart-square-bold" width={18} />
                  {t('category_scores')}
                </h3>
              </div>
              {scores.categories?.length > 0 ? (
                <div className="category-scores">
                  {scores.categories.map(cat => {
                    const pct = cat.max_possible > 0 ? (cat.avg_score / cat.max_possible) * 100 : 0;
                    const color = categoryBarColor(pct);
                    return (
                      <div className="category-scores__item" key={cat.category}>
                        <div className="category-scores__top">
                          <span className="category-scores__name">{t(cat.category)}</span>
                          <span className={`category-scores__value category-scores__value--${color}`}>
                            {cat.avg_score.toFixed(1)} / {cat.max_possible}
                          </span>
                        </div>
                        <div className="progress-bar">
                          <div
                            className={`progress-fill ${color}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="analytics-card__empty">
                  <Icon icon="solar:chart-square-line-duotone" width={32} />
                  <span>{t('no_data')}</span>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <EmptyState icon="solar:chart-2-line-duotone" message={t('no_data')} />
      )}

      {/* ── Call History ── */}
      <div className="card analytics-calls">
        <div className="analytics-calls__header">
          <h3>
            <Icon icon="solar:phone-bold" width={18} />
            {t('call_history')}
            {calls.total > 0 && <span className="analytics-calls__count">{calls.total}</span>}
          </h3>
          <div className="analytics-calls__search-wrap">
            <Icon icon="solar:magnifer-linear" width={16} className="analytics-calls__search-icon" />
            <input
              type="text"
              className="analytics-calls__search"
              placeholder={t('search')}
              value={callsSearch}
              onChange={handleSearch}
            />
          </div>
        </div>

        {callsLoading && callsPage === 1 ? (
          <div className="analytics-calls__loading">
            <LoadingSpinner />
          </div>
        ) : calls.calls.length === 0 ? (
          <EmptyState icon="solar:phone-calling-line-duotone" message={t('no_data')} />
        ) : (
          <>
            <div className="analytics-calls__list">
              {calls.calls.map(call => {
                const dir = directionIcon(call.call_direction);
                return (
                  <div
                    key={call.id}
                    className="call-row"
                    onClick={() => navigate(`/my-calls/${call.id}`)}
                  >
                    <div className="call-row__main">
                      <div className={`call-row__direction ${dir.cls}`}>
                        <Icon icon={dir.icon} width={18} />
                      </div>
                      <div className="call-row__info">
                        <span className="call-row__phone">{call.phone_number || '—'}</span>
                        <span className="call-row__date">{formatCallDate(call.call_created_at)}</span>
                      </div>
                    </div>
                    <div className="call-row__right">
                      {call.total_score != null ? (
                        <span className={`call-row__score call-row__score--${scoreColor(call.total_score)}`}>
                          {Math.round(call.total_score)}
                        </span>
                      ) : (
                        <span className="call-row__score call-row__score--none">—</span>
                      )}
                      {call.has_transcription && (
                        <span className="call-row__transcript-badge">
                          <Icon icon="solar:document-text-bold" width={14} />
                        </span>
                      )}
                      <Icon icon="solar:alt-arrow-right-linear" width={16} className="call-row__arrow" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination */}
            {(calls.total_pages > 1 || calls.pages > 1) && (
              <div className="pagination">
                <button
                  className="pagination-btn"
                  disabled={callsPage <= 1}
                  onClick={() => setCallsPage(p => p - 1)}
                >
                  <Icon icon="solar:arrow-left-bold" width={14} />
                  {t('prev')}
                </button>
                <span className="pagination-info">
                  {callsPage} / {calls.total_pages || calls.pages || 1}
                </span>
                <button
                  className="pagination-btn"
                  disabled={callsPage >= (calls.total_pages || calls.pages || 1)}
                  onClick={() => setCallsPage(p => p + 1)}
                >
                  {t('next')}
                  <Icon icon="solar:arrow-right-bold" width={14} />
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
