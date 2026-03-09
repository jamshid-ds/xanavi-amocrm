import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getTeams, getTrainingDashboard } from '@/services/api';
import TeamSelector from './TeamSelector';
import CategoryCard from './CategoryCard';

const styles = `
  .training-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
    flex-wrap: wrap;
    gap: 16px;
  }

  .training-title {
    font-size: 24px;
    font-weight: 700;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .training-stats {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 24px;
  }

  .stat-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 20px 24px;
    min-width: 180px;
    flex: 1;
  }

  .stat-card-value {
    font-size: 28px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 4px;
  }

  .stat-card-label {
    font-size: 13px;
    color: #787B84;
  }

  .categories-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
    gap: 20px;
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

  .refresh-button {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .refresh-button:hover {
    background: rgba(255, 255, 255, 0.1);
  }

  @media (max-width: 768px) {
    .training-header {
      flex-direction: column;
      align-items: flex-start;
    }

    .training-stats {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }

    .stat-card {
      min-width: unset;
      padding: 14px 16px;
    }

    .stat-card-value {
      font-size: 20px;
    }

    .categories-grid {
      grid-template-columns: 1fr;
    }
  }
`;

const TrainingDashboard = () => {
  const { t } = useTranslation();
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Fetch teams
  useEffect(() => {
    const fetchTeams = async () => {
      try {
        const response = await getTeams();
        const teamsData = response?.teams || [];
        setTeams(teamsData);
        if (teamsData.length > 0) {
          setSelectedTeam(teamsData[0]);
        }
      } catch (err) {
        console.error('Error fetching teams:', err);
        setError('Failed to load teams');
      }
    };
    fetchTeams();
  }, []);

  // Fetch dashboard data when team changes
  const fetchDashboard = useCallback(async () => {
    if (!selectedTeam) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const data = await getTrainingDashboard(selectedTeam.id);
      setDashboardData(data);
    } catch (err) {
      console.error('Error fetching dashboard:', err);
      setError('Failed to load training dashboard');
    } finally {
      setLoading(false);
    }
  }, [selectedTeam]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Calculate stats
  const stats = {
    totalCategories: dashboardData?.categories?.length || 0,
    needsTraining: dashboardData?.categories?.filter(c => c.needs_training)?.length || 0,
    avgScore: dashboardData?.categories?.length
      ? Math.round(
          dashboardData.categories.reduce((sum, c) => sum + (c.team_avg_score || 0), 0) /
            dashboardData.categories.length
        )
      : 0,
    operatorsCount: selectedTeam?.operator_count || dashboardData?.operators_count || 0
  };

  return (
    <>
      <style>{styles}</style>

      <div style={{ marginTop: '20px', padding: '0 20px' }}>
        {/* Header */}
        <div className="training-header">
          <div className="training-title">
            <IconifyIcon icon="solar:diploma-bold-duotone" width={32} style={{ color: '#BEFF1D' }} />
            {t('training.title', 'Team Training')}
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <TeamSelector
              teams={teams}
              selectedTeam={selectedTeam}
              onSelect={setSelectedTeam}
            />
            <button className="refresh-button" onClick={fetchDashboard}>
              <IconifyIcon icon="solar:refresh-linear" width={18} />
              {t('common.refresh', 'Refresh')}
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="training-stats">
          <div className="stat-card">
            <div className="stat-card-value">{stats.totalCategories}</div>
            <div className="stat-card-label">{t('training.totalCategories', 'Objection Categories')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value" style={{ color: stats.needsTraining > 0 ? '#f59e0b' : '#10b981' }}>
              {stats.needsTraining}
            </div>
            <div className="stat-card-label">{t('training.needsTraining', 'Need Training')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{stats.avgScore}%</div>
            <div className="stat-card-label">{t('training.avgScore', 'Team Avg Score')}</div>
          </div>
          <div className="stat-card">
            <div className="stat-card-value">{stats.operatorsCount}</div>
            <div className="stat-card-label">{t('training.operatorsCount', 'Team Members')}</div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="text-center py-5">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('common.loading')}</span>
            </div>
          </div>
        ) : error ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <IconifyIcon icon="solar:danger-triangle-linear" width={40} style={{ color: '#ef4444' }} />
            </div>
            <div className="empty-state-title">{t('common.error', 'Error')}</div>
            <div className="empty-state-text">{error}</div>
          </div>
        ) : !selectedTeam ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <IconifyIcon icon="solar:users-group-rounded-linear" width={40} style={{ color: '#BEFF1D' }} />
            </div>
            <div className="empty-state-title">{t('training.noTeams', 'No Teams Found')}</div>
            <div className="empty-state-text">
              {t('training.noTeamsDesc', 'Create a team first to start managing training for your operators.')}
            </div>
          </div>
        ) : dashboardData?.categories?.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <IconifyIcon icon="solar:diploma-linear" width={40} style={{ color: '#BEFF1D' }} />
            </div>
            <div className="empty-state-title">{t('training.noCategories', 'No Categories')}</div>
            <div className="empty-state-text">
              {t('training.noCategoriesDesc', 'No objection categories found for this team.')}
            </div>
          </div>
        ) : (
          <div className="categories-grid">
            {dashboardData?.categories?.map((category) => (
              <CategoryCard
                key={category.category_id}
                category={category}
                teamId={selectedTeam.id}
                onRefresh={fetchDashboard}
              />
            ))}
          </div>
        )}
      </div>
    </>
  );
};

export default TrainingDashboard;
