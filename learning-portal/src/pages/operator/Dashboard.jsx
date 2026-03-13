import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import { getMyScores, getMyTrainings, getMyCalls } from '../../api/operator';
import StatCard from '../../components/common/StatCard';
import ScoreCircle from '../../components/common/ScoreCircle';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ScoreTrendChart from '../../components/charts/ScoreTrendChart';
import './Dashboard.scss';

export default function Dashboard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [scores, setScores] = useState(null);
  const [trainings, setTrainings] = useState(null);
  const [calls, setCalls] = useState(null);
  const [loading, setLoading] = useState(true);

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

  if (loading) return <LoadingSpinner />;

  const pendingTrainings = trainings?.trainings?.filter(t => t.my_status !== 'completed') || [];

  return (
    <div className="dashboard-page">
      <h1 className="page-title">{t('welcome')}, {user?.name}!</h1>

      <div className="stats-grid">
        <StatCard
          icon="solar:phone-calling-bold"
          label={t('total_calls')}
          value={calls?.total || 0}
          color="cyan"
        />
        <StatCard
          icon="solar:chart-2-bold"
          label={t('avg_score')}
          value={scores?.avg_total || 0}
          color="green"
        />
        <StatCard
          icon="solar:book-2-bold"
          label={t('active_trainings')}
          value={pendingTrainings.length}
          color="yellow"
        />
        <StatCard
          icon="solar:diploma-verified-bold"
          label={t('scored_calls')}
          value={scores?.scored_calls || 0}
          color="purple"
        />
      </div>

      {scores?.categories?.length > 0 && (
        <div className="glass-card score-breakdown">
          <h3>{t('my_scores')}</h3>
          <div className="categories-grid">
            {scores.categories.map(cat => (
              <div key={cat.category} className="category-item">
                <ScoreCircle score={cat.avg_score} max={cat.max_possible} size={56} />
                <div className="category-info">
                  <div className="category-name">{t(cat.category)}</div>
                  <div className="category-max">/ {cat.max_possible}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {scores?.trend?.length > 1 && (
        <div className="glass-card trend-card">
          <h3>{t('trend')}</h3>
          <ScoreTrendChart data={scores.trend} />
        </div>
      )}
    </div>
  );
}
