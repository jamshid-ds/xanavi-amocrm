import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getMyScores, getMyTrainings, getMyCalls } from '../../api/operator';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import { Icon } from '@iconify/react';
import './Dashboard.scss';

/* ── Circular Progress (SVG) ── */
function CircularProgress({ completed, total, size = 100, strokeWidth = 8 }) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const pct = total > 0 ? completed / total : 0;
  const offset = circumference * (1 - pct);

  return (
    <svg width={size} height={size} className="circular-progress">
      <circle
        className="circular-progress__track"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={strokeWidth}
        fill="none"
      />
      <circle
        className="circular-progress__fill"
        cx={size / 2}
        cy={size / 2}
        r={radius}
        strokeWidth={strokeWidth}
        fill="none"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x={size / 2}
        y={size / 2}
        textAnchor="middle"
        dominantBaseline="central"
        className="circular-progress__text"
      >
        {completed}/{total}
      </text>
    </svg>
  );
}

/* ── Status helpers ── */
const STATUS_MAP = {
  pending: 'not-started',
  in_progress: 'in-progress',
  completed: 'completed',
};

const TAG_COLORS = ['blue', 'purple', 'amber', 'green', 'red'];

function getTagColor(index) {
  return TAG_COLORS[index % TAG_COLORS.length];
}

function scoreColor(score) {
  if (score >= 70) return 'green';
  if (score >= 40) return 'amber';
  return 'red';
}

const FILTER_KEYS = ['all', 'pending', 'in_progress', 'completed'];

export default function Dashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [scores, setScores] = useState(null);
  const [trainings, setTrainings] = useState(null);
  const [calls, setCalls] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('all');

  const STATUS_LABELS = {
    pending: t('not_started'),
    in_progress: t('in_progress'),
    completed: t('completed'),
  };

  const FILTER_TABS = FILTER_KEYS.map(key => ({
    key,
    label: key === 'all' ? t('all') : key === 'pending' ? t('not_started') : key === 'in_progress' ? t('in_progress') : t('completed'),
  }));

  useEffect(() => {
    Promise.all([
      getMyScores(30).catch(() => null),
      getMyTrainings().catch(() => ({ trainings: [] })),
      getMyCalls({ page: 1, per_page: 5 }).catch(() => ({ calls: [], total: 0 })),
    ]).then(([s, tr, c]) => {
      setScores(s);
      setTrainings(tr);
      setCalls(c);
      setLoading(false);
    });
  }, []);

  /* ── Derived data ── */
  const allTrainings = trainings?.trainings || [];

  const completedCount = useMemo(
    () => allTrainings.filter(tr => tr.my_status === 'completed').length,
    [allTrainings],
  );

  const inProgressTraining = useMemo(
    () => allTrainings.find(tr => tr.my_status === 'in_progress') ||
          allTrainings.find(tr => tr.my_status === 'pending'),
    [allTrainings],
  );

  const filteredTrainings = useMemo(() => {
    if (activeFilter === 'all') return allTrainings;
    return allTrainings.filter(tr => tr.my_status === activeFilter);
  }, [allTrainings, activeFilter]);

  const avgScore = scores?.avg_total ?? 0;
  const modulePct = allTrainings.length > 0
    ? Math.round((completedCount / allTrainings.length) * 100)
    : 0;

  const recentCalls = calls?.calls || [];

  if (loading) return <LoadingSpinner />;

  return (
    <div className="hub-page">

      {/* ══════════ Hero Section ══════════ */}
      <section className="hub-hero">
        {/* LEFT — Gradient welcome card */}
        <div className="hub-hero__welcome">
          <div className="hub-hero__welcome-content">
            <p className="hub-hero__greeting">
              {t('welcome')}, {user?.name || 'User'}
            </p>
            <p className="hub-hero__stats-text">
              {completedCount > 0
                ? t('hub_modules_completed', { done: completedCount, total: allTrainings.length })
                : t('hub_modules_available', { count: allTrainings.length })
              }
            </p>

            {/* Module progress bar */}
            <div className="hub-hero__progress">
              <div className="hub-hero__progress-header">
                <span className="hub-hero__progress-label">{t('module_progress')}</span>
                <span className="hub-hero__progress-pct">{modulePct}%</span>
              </div>
              <div className="hub-hero__progress-track">
                <div
                  className="hub-hero__progress-fill"
                  style={{ width: `${modulePct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Average score */}
          <div className="hub-hero__score">
            <div className="hub-hero__score-value">{Math.round(avgScore)}</div>
            <div className="hub-hero__score-label">/ 100</div>
            <div className="hub-hero__score-caption">{t('avg_score')}</div>
          </div>
        </div>

        {/* RIGHT — Daily goal card */}
        <div className="hub-hero__goal card">
          <div className="hub-hero__goal-header">
            <Icon icon="solar:target-bold" width={20} className="hub-hero__goal-icon" />
            <span className="hub-hero__goal-title">{t('daily_goal')}</span>
          </div>

          <div className="hub-hero__goal-ring">
            <CircularProgress
              completed={completedCount}
              total={Math.max(allTrainings.length, 1)}
              size={110}
              strokeWidth={10}
            />
          </div>

          <p className="hub-hero__goal-desc">
            {completedCount < allTrainings.length
              ? t('hub_remaining', { count: allTrainings.length - completedCount })
              : t('hub_all_completed')
            }
          </p>

          {inProgressTraining && (
            <button
              className="btn btn-primary btn-sm hub-hero__goal-btn"
              onClick={() => navigate(`/training/${inProgressTraining.id}/practice`)}
            >
              <Icon icon="solar:play-bold" width={16} />
              {t('start_practice')}
            </button>
          )}
        </div>
      </section>

      {/* ══════════ Continue Learning Banner ══════════ */}
      {inProgressTraining && (
        <section className="hub-continue card">
          <div className="hub-continue__left">
            <div className="hub-continue__icon-wrap">
              <Icon icon="solar:bolt-bold" width={20} />
            </div>
            <div className="hub-continue__info">
              <span className="hub-continue__label">{t('continue_learning')}</span>
              <span className="hub-continue__title">{inProgressTraining.training_name}</span>
              {inProgressTraining.content_blocks?.length > 0 && (
                <span className="hub-continue__section">
                  {inProgressTraining.content_blocks.length} {t('blocks_count')}
                  {inProgressTraining.duration_minutes && ` · ${inProgressTraining.duration_minutes} ${t('min')}`}
                </span>
              )}
            </div>
          </div>
          <div className="hub-continue__actions">
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => navigate(`/training/${inProgressTraining.id}`)}
            >
              {t('to_materials')}
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => navigate(`/training/${inProgressTraining.id}/practice`)}
            >
              <Icon icon="solar:play-bold" width={14} />
              {t('practice')}
            </button>
          </div>
        </section>
      )}

      {/* ══════════ Filter Tabs + Trainings Grid ══════════ */}
      <section className="hub-trainings">
        <div className="hub-trainings__header">
          <h2 className="hub-trainings__title">{t('trainings')}</h2>
          <div className="filter-tabs">
            {FILTER_TABS.map(tab => (
              <button
                key={tab.key}
                className={`filter-tab ${activeFilter === tab.key ? 'active' : ''}`}
                onClick={() => setActiveFilter(tab.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTrainings.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              <Icon icon="solar:book-2-line-duotone" width={28} />
            </div>
            <p>{t('no_data')}</p>
          </div>
        ) : (
          <div className="hub-trainings__grid">
            {filteredTrainings.map((tr, idx) => {
              const cssStatus = STATUS_MAP[tr.my_status] || 'not-started';
              const statusLabel = STATUS_LABELS[tr.my_status] || tr.my_status;

              return (
                <div key={tr.id} className={`scenario-card fade-in-${(idx % 8) + 1}`}>
                  <div className="scenario-card__top">
                    <span className={`tag ${getTagColor(idx)}`}>
                      <Icon icon="solar:document-text-bold" width={12} />
                      {t(tr.content_type || 'scenario')}
                    </span>
                    <div className="scenario-card__meta-right">
                      {tr.duration_minutes && (
                        <span className="scenario-card__duration">
                          <Icon icon="solar:clock-circle-bold" width={13} />
                          {tr.duration_minutes} {t('min')}
                        </span>
                      )}
                      <span className={`status-badge ${cssStatus}`}>{statusLabel}</span>
                    </div>
                  </div>

                  <h3 className="scenario-card__title">{tr.training_name}</h3>

                  {tr.description && (
                    <p className="scenario-card__desc">{tr.description}</p>
                  )}

                  <div className="scenario-card__actions">
                    <button
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/training/${tr.id}`)}
                    >
                      <Icon icon="solar:book-2-linear" width={15} />
                      {t('view_materials')}
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => navigate(`/training/${tr.id}/practice`)}
                    >
                      <Icon icon="solar:play-bold" width={14} />
                      {tr.my_status === 'completed' ? t('try_again') : t('practice_with_ai')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ══════════ Recent Activity ══════════ */}
      {recentCalls.length > 0 && (
        <section className="hub-activity">
          <div className="hub-activity__header">
            <h2 className="hub-activity__title">{t('my_calls')}</h2>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => navigate('/my-calls')}
            >
              {t('all_calls')}
              <Icon icon="solar:arrow-right-linear" width={14} />
            </button>
          </div>

          <div className="hub-activity__list card">
            {recentCalls.map((call, idx) => {
              const dateStr = call.call_created_at
                ? new Date(call.call_created_at * 1000).toLocaleDateString()
                : '—';
              const scoreVal = call.total_score ?? null;

              return (
                <div
                  key={call.id}
                  className={`hub-activity__row ${idx < recentCalls.length - 1 ? 'hub-activity__row--border' : ''}`}
                  onClick={() => navigate(`/my-calls/${call.id}`)}
                >
                  <div className="hub-activity__row-left">
                    <div className="hub-activity__row-icon">
                      <Icon icon="solar:phone-calling-bold" width={16} />
                    </div>
                    <div className="hub-activity__row-info">
                      <span className="hub-activity__row-phone">
                        {call.phone_number || `${t('call_number')} #${call.id}`}
                      </span>
                      <span className="hub-activity__row-date">{dateStr}</span>
                    </div>
                  </div>
                  {scoreVal != null && (
                    <div className={`hub-activity__row-score hub-activity__row-score--${scoreColor(scoreVal)}`}>
                      {Math.round(scoreVal)}
                    </div>
                  )}
                  <Icon icon="solar:arrow-right-linear" width={14} className="hub-activity__row-arrow" />
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
