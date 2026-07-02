import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getOperatorDashboard } from '@/services/api';
import PersonalScoreCard from './PersonalScoreCard';
import AssignedTrainings from './AssignedTrainings';

const styles = `
  .operator-dashboard {
    max-width: 1200px;
    margin: 0 auto;
  }

  .welcome-section {
    margin-bottom: 32px;
  }

  .welcome-title {
    font-size: 28px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 8px;
  }

  .welcome-subtitle {
    font-size: 14px;
    color: #787B84;
  }

  .overall-stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
    gap: 16px;
    margin-bottom: 32px;
  }

  .stat-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 24px;
    text-align: center;
  }

  .stat-value {
    font-size: 36px;
    font-weight: 700;
    margin-bottom: 4px;
  }

  .stat-value.excellent { color: #10b981; }
  .stat-value.good { color: #BEFF1D; }
  .stat-value.needs-work { color: #f59e0b; }
  .stat-value.poor { color: #ef4444; }

  .stat-label {
    font-size: 13px;
    color: #787B84;
  }

  .stat-comparison {
    font-size: 12px;
    margin-top: 8px;
    padding: 4px 12px;
    border-radius: 20px;
    display: inline-block;
  }

  .stat-comparison.above {
    background: rgba(16, 185, 129, 0.15);
    color: #10b981;
  }

  .stat-comparison.below {
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
  }

  .section-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .categories-section {
    margin-bottom: 32px;
  }

  .categories-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
    gap: 16px;
  }

  .empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
    text-align: center;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .empty-state-icon {
    width: 80px;
    height: 80px;
    border-radius: 50%;
    background: rgba(190, 255, 29, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 20px;
  }

  .empty-state-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 8px;
  }

  .empty-state-text {
    font-size: 14px;
    color: #787B84;
    max-width: 400px;
  }

  .loading-container {
    display: flex;
    justify-content: center;
    align-items: center;
    min-height: 300px;
  }

  @media (max-width: 768px) {
    .welcome-title {
      font-size: 22px;
    }

    .overall-stats {
      grid-template-columns: repeat(2, 1fr);
    }

    .stat-value {
      font-size: 28px;
    }

    .categories-grid {
      grid-template-columns: 1fr;
    }
  }
`;

const OperatorDashboard = () => {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const result = await getOperatorDashboard();
        setData(result);
      } catch (err) {
        console.error('Error fetching operator dashboard:', err);
        setError(err.message || 'Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const getScoreClass = (score) => {
    if (score >= 80) return 'excellent';
    if (score >= 70) return 'good';
    if (score >= 50) return 'needs-work';
    return 'poor';
  };

  const getCategoryName = (category) => {
    const lang = i18n.language?.split('-')[0];
    if (lang === 'ru' && category.category_name_ru) return category.category_name_ru;
    if (lang === 'uz' && category.category_name_uz) return category.category_name_uz;
    if (lang === 'en' && category.category_name_en) return category.category_name_en;
    return category.category_name_ru || category.category_name_en || category.category_name;
  };

  if (loading) {
    return (
      <>
        <style>{styles}</style>
        <div className="loading-container">
          <div className="spinner-border text-primary" role="status">
            <span className="visually-hidden">{t('common.loading', 'Loading...')}</span>
          </div>
        </div>
      </>
    );
  }

  if (error) {
    return (
      <>
        <style>{styles}</style>
        <div className="empty-state">
          <div className="empty-state-icon">
            <IconifyIcon icon="solar:danger-triangle-linear" width={40} style={{ color: '#ef4444' }} />
          </div>
          <div className="empty-state-title">{t('common.error', 'Error')}</div>
          <div className="empty-state-text">{error}</div>
        </div>
      </>
    );
  }

  // Calculate comparison with team
  const teamComparison = data?.categories?.length > 0
    ? (() => {
        const filtered = data.categories.filter(c => c.team_avg_score != null && c.my_avg_score != null);
        const filteredCount = filtered.length;
        return filtered.reduce((sum, c) => sum + (c.my_avg_score - c.team_avg_score), 0) / (filteredCount || 1);
      })()
    : 0;

  return (
    <>
      <style>{styles}</style>
      <div className="operator-dashboard">
        {/* Welcome Section */}
        <div className="welcome-section">
          <h1 className="welcome-title">
            {t('operator.welcome', 'Welcome')}, {data?.operator_name || 'Operator'}!
          </h1>
          <p className="welcome-subtitle">
            {data?.team_name
              ? t('operator.teamMember', 'Team: {{team}}', { team: data.team_name })
              : t('operator.noTeam', 'Not assigned to a team')}
          </p>
        </div>

        {/* Overall Stats */}
        <div className="overall-stats">
          <div className="stat-card">
            <div className={`stat-value ${getScoreClass(data?.overall_avg || 0)}`}>
              {Math.round(data?.overall_avg || 0)}%
            </div>
            <div className="stat-label">{t('operator.overallScore', 'Overall Score')}</div>
            {teamComparison !== 0 && (
              <div className={`stat-comparison ${teamComparison >= 0 ? 'above' : 'below'}`}>
                {teamComparison >= 0 ? '+' : ''}{Math.round(teamComparison)}% {t('operator.vsTeam', 'vs team avg')}
              </div>
            )}
          </div>

          <div className="stat-card">
            <div className="stat-value" style={{ color: '#BEFF1D' }}>
              {data?.total_instances || 0}
            </div>
            <div className="stat-label">{t('operator.totalCalls', 'Calls Analyzed')}</div>
          </div>

          <div className="stat-card">
            <div className="stat-value" style={{ color: '#fff' }}>
              {data?.categories?.length || 0}
            </div>
            <div className="stat-label">{t('operator.categoriesTracked', 'Categories Tracked')}</div>
          </div>

          <div className="stat-card">
            <div className="stat-value" style={{ color: data?.assigned_trainings?.length > 0 ? '#f59e0b' : '#10b981' }}>
              {data?.assigned_trainings?.length || 0}
            </div>
            <div className="stat-label">{t('operator.pendingTrainings', 'Pending Trainings')}</div>
          </div>
        </div>

        {/* Assigned Trainings */}
        {data?.assigned_trainings?.length > 0 && (
          <AssignedTrainings trainings={data.assigned_trainings} />
        )}

        {/* Categories Section */}
        <div className="categories-section">
          <h2 className="section-title">
            <IconifyIcon icon="solar:chart-2-bold-duotone" width={24} style={{ color: '#BEFF1D' }} />
            {t('operator.yourScores', 'Your Scores by Category')}
          </h2>

          {data?.categories?.length > 0 ? (
            <div className="categories-grid">
              {data.categories.map((category) => (
                <PersonalScoreCard
                  key={category.category_id}
                  category={category}
                  categoryName={getCategoryName(category)}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-state-icon">
                <IconifyIcon icon="solar:chart-2-linear" width={40} style={{ color: '#BEFF1D' }} />
              </div>
              <div className="empty-state-title">{t('operator.noData', 'No Data Yet')}</div>
              <div className="empty-state-text">
                {t('operator.noDataDesc', 'Your call analysis results will appear here once your calls are processed.')}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};

export default OperatorDashboard;
