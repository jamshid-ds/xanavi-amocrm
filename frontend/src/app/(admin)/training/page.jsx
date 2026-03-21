import { useState, useEffect, useCallback, useRef } from 'react';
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

const ALL_TABS = [
  { key: 'dashboard', icon: 'solar:diploma-bold-duotone', labelKey: 'training.tabs.dashboard', group: 'analytics' },
  { key: 'generator', icon: 'solar:magic-stick-3-bold-duotone', labelKey: 'training.tabs.generator', group: 'analytics' },
  { key: 'team-overview', icon: 'solar:users-group-rounded-bold-duotone', labelKey: 'training.tabs.teamOverview', group: 'management' },
  { key: 'operators', icon: 'solar:user-id-bold-duotone', labelKey: 'training.tabs.operators', group: 'management' },
  { key: 'trainings', icon: 'solar:clipboard-check-bold-duotone', labelKey: 'training.tabs.trainings', group: 'management' },
  { key: 'progress', icon: 'solar:graph-up-bold-duotone', labelKey: 'training.tabs.progress', group: 'management' },
  { key: 'recommendations', icon: 'solar:lightbulb-bolt-bold-duotone', labelKey: 'training.tabs.recommendations', group: 'management' },
];

const TrainingPage = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [teams, setTeams] = useState([]);
  const [selectedTeam, setSelectedTeam] = useState(null);
  const [teamsLoading, setTeamsLoading] = useState(true);
  const [hoveredTab, setHoveredTab] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const tabsRef = useRef(null);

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
      case 'dashboard': return <TrainingDashboard key={refreshKey} />;
      case 'generator': return <ContentGenerator key={refreshKey} />;
      case 'team-overview': return selectedTeam ? <RopTeamOverview key={refreshKey} selectedTeam={selectedTeam} /> : null;
      case 'operators': return selectedTeam ? <RopOperators key={refreshKey} selectedTeam={selectedTeam} /> : null;
      case 'trainings': return selectedTeam ? <RopTrainings key={refreshKey} selectedTeam={selectedTeam} /> : null;
      case 'progress': return selectedTeam ? <RopProgress key={refreshKey} selectedTeam={selectedTeam} /> : null;
      case 'recommendations': return selectedTeam ? <RopRecommendations key={refreshKey} selectedTeam={selectedTeam} /> : null;
      default: return null;
    }
  };

  const getTabStyle = (tab) => {
    const isActive = activeTab === tab.key;
    const isHovered = hoveredTab === tab.key;
    return {
      display: 'inline-flex',
      alignItems: 'center',
      gap: '6px',
      padding: '10px 18px',
      background: isActive
        ? 'linear-gradient(180deg, rgba(26,31,44,0.65), rgba(26,31,44,0.53))'
        : isHovered ? 'rgba(255,255,255,0.04)' : 'none',
      border: isActive ? '1px solid rgba(255,255,255,0.08)' : '1px solid transparent',
      borderBottom: 'none',
      borderRadius: '10px 10px 0 0',
      color: isActive ? '#BEFF1D' : isHovered ? '#ccc' : '#787B84',
      fontSize: '13px',
      fontWeight: 500,
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      transition: 'color 0.15s, background 0.15s',
      outline: 'none',
      WebkitTapHighlightColor: 'transparent',
      position: 'relative',
      zIndex: 2,
    };
  };

  const sepStyle = {
    width: '1px',
    height: '24px',
    background: 'rgba(255,255,255,0.1)',
    margin: '0 6px',
    flexShrink: 0,
  };

  let lastGroup = null;
  const tabElements = [];
  ALL_TABS.forEach((tab) => {
    if (lastGroup && lastGroup !== tab.group) {
      tabElements.push(<div key="sep" style={sepStyle} />);
    }
    lastGroup = tab.group;
    tabElements.push(
      <button
        key={tab.key}
        type="button"
        style={getTabStyle(tab)}
        onMouseEnter={() => setHoveredTab(tab.key)}
        onMouseLeave={() => setHoveredTab(null)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleTabClick(tab.key);
        }}
      >
        <IconifyIcon icon={tab.icon} width={16} />
        {t(tab.labelKey)}
      </button>
    );
  });

  return (
    <div style={{ position: 'relative', zIndex: 1 }}>
      {/* Tab bar */}
      <div
        ref={tabsRef}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          padding: '8px 20px 0',
          overflowX: 'auto',
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
          position: 'relative',
          zIndex: 2,
        }}
      >
        {tabElements}

        {isManagementTab && teams.length > 0 && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', marginLeft: '8px', flexShrink: 0 }}>
            <div style={sepStyle} />
            <label style={{ color: '#787B84', fontSize: '12px', whiteSpace: 'nowrap' }}>
              {t('training.team', 'Team')}:
            </label>
            <select
              value={selectedTeam?.id || ''}
              onChange={handleTeamChange}
              style={{
                background: 'rgba(26,31,44,0.65)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: '8px',
                color: '#fff',
                padding: '6px 12px',
                fontSize: '12px',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              {teams.map(tm => (
                <option key={tm.id} value={tm.id} style={{ background: '#1a1f2c', color: '#fff' }}>
                  {tm.name} ({tm.operator_count || 0})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Refresh button */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setRefreshKey(k => k + 1);
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '34px',
            height: '34px',
            marginLeft: 'auto',
            flexShrink: 0,
            background: 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '8px',
            color: '#787B84',
            cursor: 'pointer',
            transition: 'all 0.15s',
            outline: 'none',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.color = '#BEFF1D'; e.currentTarget.style.borderColor = 'rgba(190,255,29,0.3)'; }}
          onMouseLeave={(e) => { e.currentTarget.style.color = '#787B84'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; }}
          title={t('common.refresh', 'Refresh')}
        >
          <IconifyIcon icon="solar:refresh-bold" width={16} />
        </button>
      </div>

      {/* Content */}
      {isManagementTab && !teamsLoading && teams.length === 0 ? (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 20px',
          textAlign: 'center',
          background: 'linear-gradient(180deg, rgba(26,31,44,0.65), rgba(26,31,44,0.53))',
          borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.08)',
          margin: '20px',
        }}>
          <IconifyIcon icon="solar:users-group-rounded-linear" width={48} style={{ color: '#BEFF1D', marginBottom: 16 }} />
          <div style={{ fontSize: 18, fontWeight: 600, color: '#fff', marginBottom: 8 }}>
            {t('training.noTeams', 'No Teams Found')}
          </div>
          <div style={{ fontSize: 14, color: '#787B84' }}>
            {t('training.noTeamsDesc', 'Create a team first to manage training.')}
          </div>
        </div>
      ) : isManagementTab && !selectedTeam ? (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 20px',
          textAlign: 'center',
          background: 'linear-gradient(180deg, rgba(26,31,44,0.65), rgba(26,31,44,0.53))',
          borderRadius: '16px',
          border: '1px solid rgba(255,255,255,0.08)',
          margin: '20px',
        }}>
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : (
        <div style={{ padding: '20px' }}>
          {renderContent()}
        </div>
      )}
    </div>
  );
};

export default TrainingPage;
