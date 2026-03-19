import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getTeams } from '@/services/api';
import TrainingDashboard from './components/TrainingDashboard';
import ContentGenerator from './components/ContentGenerator';
import RopTeamOverview from './components/RopTeamOverview';
import RopOperators from './components/RopOperators';
import RopTrainings from './components/RopTrainings';
import RopProgress from './components/RopProgress';
import RopRecommendations from './components/RopRecommendations';

const tabStyles = `
  .training-page-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 20px 0;
    flex-wrap: wrap;
    gap: 12px;
  }

  .training-tabs-wrap {
    display: flex;
    align-items: center;
    gap: 0;
    padding: 0 20px;
    margin-top: 16px;
    margin-bottom: -20px;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
    position: relative;
    z-index: 50;
  }

  .training-tabs-wrap::-webkit-scrollbar {
    display: none;
  }

  .training-tab-group {
    display: flex;
    gap: 4px;
    align-items: center;
  }

  .training-tab-divider {
    width: 1px;
    height: 28px;
    background: rgba(255, 255, 255, 0.1);
    margin: 0 8px;
    flex-shrink: 0;
  }

  .training-tab {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 16px;
    background: transparent;
    border: none;
    border-radius: 12px 12px 0 0;
    color: #787B84;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .training-tab:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.05);
  }

  .training-tab.active {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    color: #BEFF1D;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom: none;
  }

  .training-tab-icon {
    width: 18px;
    height: 18px;
  }

  .team-selector-inline {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .team-selector-inline select {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    color: #fff;
    padding: 8px 14px;
    font-size: 13px;
    cursor: pointer;
    outline: none;
    min-width: 160px;
  }

  .team-selector-inline select option {
    background: #1a1f2c;
    color: #fff;
  }

  .team-selector-inline label {
    color: #787B84;
    font-size: 13px;
    white-space: nowrap;
  }

  @media (max-width: 768px) {
    .training-tab {
      padding: 8px 12px;
      font-size: 12px;
    }
  }
`;

const ANALYTICS_TABS = [
  { key: 'dashboard', icon: 'solar:diploma-bold-duotone', label: 'training.dashboardTab', fallback: 'Dashboard' },
  { key: 'generator', icon: 'solar:magic-stick-3-bold-duotone', label: 'training.generatorTab', fallback: 'AI Generator' },
];

const MANAGEMENT_TABS = [
  { key: 'team-overview', icon: 'solar:users-group-rounded-bold-duotone', label: 'training.teamOverview', fallback: 'Team Overview' },
  { key: 'operators', icon: 'solar:user-id-bold-duotone', label: 'training.operatorsTab', fallback: 'Operators' },
  { key: 'trainings', icon: 'solar:clipboard-check-bold-duotone', label: 'training.trainingsTab', fallback: 'Trainings' },
  { key: 'progress', icon: 'solar:graph-up-bold-duotone', label: 'training.progressTab', fallback: 'Progress' },
  { key: 'recommendations', icon: 'solar:lightbulb-bolt-bold-duotone', label: 'training.recommendationsTab', fallback: 'Recommendations' },
];

const TrainingPage = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);

  // Fetch teams for the team selector
  useEffect(() => {
    const fetchTeams = async () => {
      try {
        const response = await getTeams();
        const teamsData = response?.teams || [];
        setTeams(teamsData);
        if (teamsData.length > 0 && !selectedTeam) {
          setSelectedTeam(teamsData[0]);
        }
      } catch (err) {
        console.error('Error fetching teams:', err);
      }
    };
    fetchTeams();
  }, []);

  const handleTeamChange = useCallback((e) => {
    const teamId = parseInt(e.target.value);
    const team = teams.find(t => t.id === teamId);
    if (team) setSelectedTeam(team);
  }, [teams]);

  // Check if current tab needs team selector
  const needsTeamSelector = MANAGEMENT_TABS.some(tab => tab.key === activeTab);

  const renderTabContent = () => {
    switch (activeTab) {
      case 'dashboard':
        return <TrainingDashboard />;
      case 'generator':
        return <ContentGenerator />;
      case 'team-overview':
        return selectedTeam ? <RopTeamOverview selectedTeam={selectedTeam} /> : null;
      case 'operators':
        return selectedTeam ? <RopOperators selectedTeam={selectedTeam} /> : null;
      case 'trainings':
        return selectedTeam ? <RopTrainings selectedTeam={selectedTeam} /> : null;
      case 'progress':
        return selectedTeam ? <RopProgress selectedTeam={selectedTeam} /> : null;
      case 'recommendations':
        return selectedTeam ? <RopRecommendations selectedTeam={selectedTeam} /> : null;
      default:
        return <TrainingDashboard />;
    }
  };

  return (
    <>
      <style>{tabStyles}</style>

      {/* Tabs */}
      <div className="training-tabs-wrap">
        {/* Analytics group */}
        <div className="training-tab-group">
          {ANALYTICS_TABS.map(tab => (
            <button
              key={tab.key}
              className={`training-tab ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <IconifyIcon icon={tab.icon} width={18} className="training-tab-icon" />
              {t(tab.label, tab.fallback)}
            </button>
          ))}
        </div>

        <div className="training-tab-divider" />

        {/* Management group */}
        <div className="training-tab-group">
          {MANAGEMENT_TABS.map(tab => (
            <button
              key={tab.key}
              className={`training-tab ${activeTab === tab.key ? 'active' : ''}`}
              onClick={() => setActiveTab(tab.key)}
            >
              <IconifyIcon icon={tab.icon} width={18} className="training-tab-icon" />
              {t(tab.label, tab.fallback)}
            </button>
          ))}
        </div>

        {/* Team selector (shown for management tabs) */}
        {needsTeamSelector && teams.length > 0 && (
          <>
            <div className="training-tab-divider" />
            <div className="team-selector-inline">
              <label>{t('training.team', 'Team')}:</label>
              <select
                value={selectedTeam?.id || ''}
                onChange={handleTeamChange}
              >
                {teams.map(team => (
                  <option key={team.id} value={team.id}>
                    {team.name} ({team.operator_count || 0})
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>

      {/* No team warning */}
      {needsTeamSelector && teams.length === 0 && (
        <div style={{
          margin: '40px 20px',
          padding: '40px',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          borderRadius: '16px',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          textAlign: 'center',
        }}>
          <div style={{
            width: 64, height: 64, borderRadius: '50%',
            background: 'rgba(190, 255, 29, 0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            margin: '0 auto 16px',
          }}>
            <IconifyIcon icon="solar:users-group-rounded-linear" width={32} style={{ color: '#BEFF1D' }} />
          </div>
          <div style={{ fontSize: 18, fontWeight: 600, color: '#fff', marginBottom: 8 }}>
            {t('training.noTeams', 'No Teams Found')}
          </div>
          <div style={{ fontSize: 14, color: '#787B84' }}>
            {t('training.noTeamsDesc', 'Create a team first to start managing training for your operators.')}
          </div>
        </div>
      )}

      {/* Tab Content */}
      {renderTabContent()}
    </>
  );
};

export default TrainingPage;
