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

const styles = `
  .tp-tabs {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 8px 20px 0;
    overflow-x: auto;
    scrollbar-width: none;
    position: relative;
    z-index: 100;
  }
  .tp-tabs::-webkit-scrollbar { display: none; }

  .tp-tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 10px 18px;
    background: none;
    border: 1px solid transparent;
    border-bottom: none;
    border-radius: 10px 10px 0 0;
    color: #787B84;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: color 0.15s, background 0.15s;
    outline: none;
    -webkit-tap-highlight-color: transparent;
  }
  .tp-tab:hover { color: #ccc; background: rgba(255,255,255,0.04); }
  .tp-tab--active {
    color: #BEFF1D;
    background: linear-gradient(180deg, rgba(26,31,44,0.65), rgba(26,31,44,0.53));
    border-color: rgba(255,255,255,0.08);
  }

  .tp-sep {
    width: 1px;
    height: 24px;
    background: rgba(255,255,255,0.1);
    margin: 0 6px;
    flex-shrink: 0;
  }

  .tp-team-sel {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-left: 8px;
    flex-shrink: 0;
  }
  .tp-team-sel label {
    color: #787B84;
    font-size: 12px;
    white-space: nowrap;
  }
  .tp-team-sel select {
    background: rgba(26,31,44,0.65);
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 8px;
    color: #fff;
    padding: 6px 12px;
    font-size: 12px;
    cursor: pointer;
    outline: none;
  }
  .tp-team-sel select option {
    background: #1a1f2c;
    color: #fff;
  }

  .tp-content {
    padding: 20px;
  }

  .tp-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
    text-align: center;
    background: linear-gradient(180deg, rgba(26,31,44,0.65), rgba(26,31,44,0.53));
    border-radius: 16px;
    border: 1px solid rgba(255,255,255,0.08);
    margin: 20px;
  }
`;

const ALL_TABS = [
  // Analytics group
  { key: 'dashboard', icon: 'solar:diploma-bold-duotone', label: 'Dashboard', group: 'analytics' },
  { key: 'generator', icon: 'solar:magic-stick-3-bold-duotone', label: 'AI Generator', group: 'analytics' },
  // Management group
  { key: 'team-overview', icon: 'solar:users-group-rounded-bold-duotone', label: 'Team Overview', group: 'management' },
  { key: 'operators', icon: 'solar:user-id-bold-duotone', label: 'Operators', group: 'management' },
  { key: 'trainings', icon: 'solar:clipboard-check-bold-duotone', label: 'Trainings', group: 'management' },
  { key: 'progress', icon: 'solar:graph-up-bold-duotone', label: 'Progress', group: 'management' },
  { key: 'recommendations', icon: 'solar:lightbulb-bolt-bold-duotone', label: 'Recommendations', group: 'management' },
];

const TrainingPage = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [teamsLoading, setTeamsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const response = await getTeams();
        if (cancelled) return;
        const list = response?.teams || [];
        setTeams(list);
        if (list.length > 0) setSelectedTeam(list[0]);
      } catch (err) {
        console.error('Failed to load teams:', err);
      } finally {
        if (!cancelled) setTeamsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const isManagementTab = ALL_TABS.find(t => t.key === activeTab)?.group === 'management';

  const handleTabClick = useCallback((key) => {
    setActiveTab(key);
  }, []);

  const handleTeamChange = useCallback((e) => {
    const id = parseInt(e.target.value);
    const team = teams.find(t => t.id === id);
    if (team) setSelectedTeam(team);
  }, [teams]);

  const renderContent = () => {
    switch (activeTab) {
      case 'dashboard': return <TrainingDashboard />;
      case 'generator': return <ContentGenerator />;
      case 'team-overview': return selectedTeam ? <RopTeamOverview selectedTeam={selectedTeam} /> : null;
      case 'operators': return selectedTeam ? <RopOperators selectedTeam={selectedTeam} /> : null;
      case 'trainings': return selectedTeam ? <RopTrainings selectedTeam={selectedTeam} /> : null;
      case 'progress': return selectedTeam ? <RopProgress selectedTeam={selectedTeam} /> : null;
      case 'recommendations': return selectedTeam ? <RopRecommendations selectedTeam={selectedTeam} /> : null;
      default: return null;
    }
  };

  // Build tabs with separator between groups
  const tabElements = [];
  let lastGroup = null;
  ALL_TABS.forEach((tab) => {
    if (lastGroup && lastGroup !== tab.group) {
      tabElements.push(<div key="sep" className="tp-sep" />);
    }
    lastGroup = tab.group;
    tabElements.push(
      <button
        key={tab.key}
        type="button"
        className={`tp-tab ${activeTab === tab.key ? 'tp-tab--active' : ''}`}
        onClick={() => handleTabClick(tab.key)}
      >
        <IconifyIcon icon={tab.icon} width={16} />
        {tab.label}
      </button>
    );
  });

  return (
    <div>
      <style>{styles}</style>

      {/* Tab bar */}
      <div className="tp-tabs">
        {tabElements}

        {isManagementTab && teams.length > 0 && (
          <div className="tp-team-sel">
            <div className="tp-sep" />
            <label>{t('training.team', 'Team')}:</label>
            <select value={selectedTeam?.id || ''} onChange={handleTeamChange}>
              {teams.map(tm => (
                <option key={tm.id} value={tm.id}>
                  {tm.name} ({tm.operator_count || 0})
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Content */}
      {isManagementTab && !teamsLoading && teams.length === 0 ? (
        <div className="tp-empty">
          <IconifyIcon icon="solar:users-group-rounded-linear" width={48} style={{ color: '#BEFF1D', marginBottom: 16 }} />
          <div style={{ fontSize: 18, fontWeight: 600, color: '#fff', marginBottom: 8 }}>
            {t('training.noTeams', 'No Teams Found')}
          </div>
          <div style={{ fontSize: 14, color: '#787B84' }}>
            {t('training.noTeamsDesc', 'Create a team first to manage training.')}
          </div>
        </div>
      ) : isManagementTab && !selectedTeam ? (
        <div className="tp-empty">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : (
        <div className="tp-content">
          {renderContent()}
        </div>
      )}
    </div>
  );
};

export default TrainingPage;
