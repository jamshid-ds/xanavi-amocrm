import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyScores } from '../../api/operator';
import StatCard from '../../components/common/StatCard';
import ScoreCircle from '../../components/common/ScoreCircle';
import ScoreTrendChart from '../../components/charts/ScoreTrendChart';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import './MyScores.scss';

export default function MyScores() {
  const { t } = useTranslation();
  const [scores, setScores] = useState(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    getMyScores(days)
      .then(setScores)
      .finally(() => setLoading(false));
  }, [days]);

  if (loading) return <LoadingSpinner />;

  if (!scores || scores.scored_calls === 0) {
    return (
      <div>
        <h1 className="page-title">{t('my_scores')}</h1>
        <EmptyState icon="solar:chart-2-line-duotone" />
      </div>
    );
  }

  return (
    <div className="scores-page">
      <div className="scores-header">
        <h1 className="page-title">{t('my_scores')}</h1>
        <div className="period-selector">
          {[7, 30, 90].map(d => (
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

      <div className="stats-grid">
        <StatCard
          icon="solar:chart-2-bold"
          label={t('avg_score')}
          value={scores.avg_total || 0}
          color="green"
        />
        <StatCard
          icon="solar:phone-calling-bold"
          label={t('total_calls')}
          value={scores.total_calls || 0}
          color="cyan"
        />
        <StatCard
          icon="solar:diploma-verified-bold"
          label={t('scored_calls')}
          value={scores.scored_calls || 0}
          color="purple"
        />
      </div>

      <div className="categories-section glass-card">
        <h3>{t('details')}</h3>
        <div className="categories-grid-scores">
          {scores.categories.map(cat => (
            <div key={cat.category} className="category-score-item">
              <ScoreCircle score={cat.avg_score} max={cat.max_possible} size={52} />
              <div className="category-score-info">
                <div className="category-score-name">{t(cat.category)}</div>
                <div className="category-score-value">
                  {cat.avg_score.toFixed(1)} / {cat.max_possible}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="categories-bars glass-card">
        <h3>{t('details')}</h3>
        <div className="categories-list">
          {scores.categories.map(cat => {
            const pct = cat.max_possible > 0 ? (cat.avg_score / cat.max_possible) * 100 : 0;
            const color = pct >= 70 ? '#4ade80' : pct >= 40 ? '#fbbf24' : '#ff4757';
            return (
              <div key={cat.category} className="category-row">
                <div className="category-name">{t(cat.category)}</div>
                <div className="category-bar">
                  <div
                    className="category-fill"
                    style={{ width: `${pct}%`, background: color }}
                  />
                </div>
                <div className="category-value" style={{ color }}>
                  {cat.avg_score.toFixed(1)} / {cat.max_possible}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {scores.trend?.length > 1 && (
        <div className="glass-card trend-section">
          <h3>{t('trend')}</h3>
          <ScoreTrendChart data={scores.trend} />
        </div>
      )}
    </div>
  );
}
