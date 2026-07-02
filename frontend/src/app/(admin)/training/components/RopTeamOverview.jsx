import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getRopTeamDashboard, getRopTeamOperators } from '@/services/api';

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #6366f1, #818cf8)',
  'linear-gradient(135deg, #ec4899, #f472b6)',
  'linear-gradient(135deg, #14b8a6, #2dd4bf)',
  'linear-gradient(135deg, #f59e0b, #fbbf24)',
  'linear-gradient(135deg, #3b82f6, #60a5fa)',
];

const MEDAL_COLORS = {
  0: { bg: 'linear-gradient(135deg, #fbbf24, #f59e0b)', color: '#78350f', icon: 'solar:medal-ribbons-star-bold' },
  1: { bg: 'linear-gradient(135deg, #d1d5db, #9ca3af)', color: '#374151', icon: 'solar:medal-ribbons-star-bold' },
  2: { bg: 'linear-gradient(135deg, #d97706, #b45309)', color: '#451a03', icon: 'solar:medal-ribbons-star-bold' },
};

const TEAM_GOAL_TARGET = 85;

const styles = `
  .rop-overview-stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 16px;
    margin-bottom: 24px;
  }

  .rop-stat-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 20px 24px;
    display: flex;
    align-items: flex-start;
    gap: 16px;
    transition: border-color 0.2s ease;
  }

  .rop-stat-card:hover {
    border-color: rgba(255, 255, 255, 0.15);
  }

  .rop-stat-icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .rop-stat-value {
    font-size: 28px;
    font-weight: 700;
    color: #fff;
    line-height: 1.1;
    margin-bottom: 4px;
  }

  .rop-stat-label {
    font-size: 13px;
    color: #787B84;
  }

  .rop-columns {
    display: grid;
    grid-template-columns: 1fr 380px;
    gap: 20px;
    align-items: flex-start;
  }

  .rop-panel {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .rop-panel-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 24px 16px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .rop-panel-title {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-panel-badge {
    font-size: 12px;
    font-weight: 600;
    padding: 3px 10px;
    border-radius: 20px;
    background: rgba(190, 255, 29, 0.12);
    color: #BEFF1D;
  }

  .rop-table {
    width: 100%;
    border-collapse: collapse;
  }

  .rop-table th {
    text-align: left;
    padding: 12px 24px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: #787B84;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .rop-table td {
    padding: 14px 24px;
    font-size: 14px;
    color: #fff;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
  }

  .rop-table tr:last-child td {
    border-bottom: none;
  }

  .rop-table tr:hover td {
    background: rgba(255, 255, 255, 0.02);
  }

  .rop-member-cell {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-avatar {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 700;
    color: #fff;
    flex-shrink: 0;
  }

  .rop-member-name {
    font-weight: 500;
    line-height: 1.3;
  }

  .rop-member-role {
    font-size: 12px;
    color: #787B84;
  }

  .rop-rank {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    flex-shrink: 0;
  }

  .rop-progress-bar {
    width: 100%;
    height: 6px;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 3px;
    overflow: hidden;
  }

  .rop-progress-fill {
    height: 100%;
    border-radius: 3px;
    transition: width 0.6s ease;
  }

  .rop-leader-item {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 24px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    transition: background 0.15s ease;
  }

  .rop-leader-item:last-child {
    border-bottom: none;
  }

  .rop-leader-item:hover {
    background: rgba(255, 255, 255, 0.02);
  }

  .rop-medal {
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .rop-leader-info {
    flex: 1;
    min-width: 0;
  }

  .rop-leader-name {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .rop-leader-stat {
    font-size: 12px;
    color: #787B84;
    margin-top: 2px;
  }

  .rop-leader-score {
    font-size: 18px;
    font-weight: 700;
    color: #BEFF1D;
  }

  .rop-goal-section {
    padding: 20px 24px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
  }

  .rop-goal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
  }

  .rop-goal-title {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .rop-goal-pct {
    font-size: 14px;
    font-weight: 700;
  }

  .rop-goal-bar {
    width: 100%;
    height: 10px;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 5px;
    overflow: hidden;
    position: relative;
  }

  .rop-goal-fill {
    height: 100%;
    border-radius: 5px;
    transition: width 0.8s ease;
  }

  .rop-goal-marker {
    position: absolute;
    top: -6px;
    width: 2px;
    height: 22px;
    background: rgba(255, 255, 255, 0.3);
    border-radius: 1px;
  }

  .rop-goal-label {
    display: flex;
    justify-content: space-between;
    margin-top: 8px;
    font-size: 12px;
    color: #787B84;
  }

  .rop-loading {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 80px 20px;
    gap: 16px;
  }

  .rop-spinner {
    width: 40px;
    height: 40px;
    border: 3px solid rgba(255, 255, 255, 0.1);
    border-top-color: #BEFF1D;
    border-radius: 50%;
    animation: rop-spin 0.8s linear infinite;
  }

  @keyframes rop-spin {
    to { transform: rotate(360deg); }
  }

  .rop-empty-state {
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

  .rop-empty-icon {
    width: 80px;
    height: 80px;
    border-radius: 50%;
    background: rgba(190, 255, 29, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 20px;
  }

  .rop-empty-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 8px;
  }

  .rop-empty-text {
    font-size: 14px;
    color: #787B84;
    max-width: 400px;
  }

  .rop-sessions-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 500;
  }

  @media (max-width: 1024px) {
    .rop-columns {
      grid-template-columns: 1fr;
    }
  }

  @media (max-width: 768px) {
    .rop-overview-stats {
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }

    .rop-stat-card {
      padding: 14px 16px;
      gap: 10px;
    }

    .rop-stat-icon {
      width: 36px;
      height: 36px;
      border-radius: 10px;
    }

    .rop-stat-value {
      font-size: 20px;
    }

    .rop-table th,
    .rop-table td {
      padding: 10px 14px;
    }

    .rop-table th:nth-child(4),
    .rop-table td:nth-child(4) {
      display: none;
    }
  }
`;

const getInitials = (name, lastName) => {
  const first = (name || '').charAt(0).toUpperCase();
  const last = (lastName || '').charAt(0).toUpperCase();
  return `${first}${last}` || '?';
};

const getAvatarGradient = (index) => {
  return AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];
};

const getScoreColor = (score) => {
  if (score >= 80) return '#10b981';
  if (score >= 60) return '#f59e0b';
  return '#ef4444';
};

const getProgressColor = (pct) => {
  if (pct >= 80) return '#10b981';
  if (pct >= 50) return '#3b82f6';
  if (pct >= 25) return '#f59e0b';
  return '#ef4444';
};

const RopTeamOverview = ({ selectedTeam }) => {
  const { t } = useTranslation();
  const [dashboardData, setDashboardData] = useState(null);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const teamId = selectedTeam?.id ?? null;

  const fetchData = useCallback(async () => {
    if (!teamId) return;

    setLoading(true);
    setError(null);

    try {
      const [dashRes, opsRes] = await Promise.all([
        getRopTeamDashboard(teamId),
        getRopTeamOperators(teamId),
      ]);

      // dashRes is a flat object (httpClient strips response.data)
      setDashboardData(dashRes ?? null);
      // opsRes is { operators: [...] }
      setOperators(Array.isArray(opsRes?.operators) ? opsRes.operators : []);
    } catch (err) {
      console.error('Error fetching team overview:', err);
      setError(err?.response?.data?.detail || err?.message || t('ropOverview.fetchError', 'Failed to load team data'));
    } finally {
      setLoading(false);
    }
  }, [teamId, t]);

  useEffect(() => {
    if (!teamId) {
      setDashboardData(null);
      setOperators([]);
      setError(null);
      return;
    }
    fetchData();
  }, [teamId, fetchData]);

  // Sorted operators by avg_score descending for ranking
  const rankedOperators = useMemo(() => {
    return [...operators].sort((a, b) => (b.avg_score || 0) - (a.avg_score || 0));
  }, [operators]);

  // Weekly leaders (top 3)
  const weeklyLeaders = useMemo(() => {
    return rankedOperators.slice(0, 3);
  }, [rankedOperators]);

  // Active today count
  const activeToday = useMemo(() => {
    return operators.filter((op) => op.is_active).length;
  }, [operators]);

  // Courses on time percentage for team goal
  const coursesOnTimePct = dashboardData?.courses_on_time_pct ?? 0;

  // Stats cards data
  const statsCards = [
    {
      icon: 'solar:users-group-rounded-bold',
      iconBg: 'rgba(99, 102, 241, 0.15)',
      iconColor: '#818cf8',
      value: dashboardData?.operator_count ?? operators.length,
      label: t('ropOverview.teamMembers', 'Team Members'),
    },
    {
      icon: 'solar:chart-bold',
      iconBg: 'rgba(16, 185, 129, 0.15)',
      iconColor: '#10b981',
      value: `${Math.round(dashboardData?.avg_score ?? 0)}%`,
      label: t('ropOverview.avgScore', 'Avg Score'),
      valueColor: getScoreColor(dashboardData?.avg_score ?? 0),
    },
    {
      icon: 'solar:diploma-verified-bold',
      iconBg: 'rgba(59, 130, 246, 0.15)',
      iconColor: '#3b82f6',
      value: `${Math.round(coursesOnTimePct)}%`,
      label: t('ropOverview.coursesCompleted', 'Courses Completed'),
      valueColor: getProgressColor(coursesOnTimePct),
    },
    {
      icon: 'solar:bolt-circle-bold',
      iconBg: 'rgba(190, 255, 29, 0.12)',
      iconColor: '#BEFF1D',
      value: activeToday,
      label: t('ropOverview.activeToday', 'Active Today'),
    },
  ];

  // No team selected — check first before loading/error
  if (!selectedTeam) {
    return (
      <>
        <style>{styles}</style>
        <div className="rop-empty-state">
          <div className="rop-empty-icon">
            <IconifyIcon icon="solar:users-group-rounded-linear" width={40} style={{ color: '#BEFF1D' }} />
          </div>
          <div className="rop-empty-title">{t('ropOverview.noTeam', 'No Team Selected')}</div>
          <div className="rop-empty-text">
            {t('ropOverview.noTeamDesc', 'Select a team to view the overview and member statistics.')}
          </div>
        </div>
      </>
    );
  }

  // Loading state
  if (loading) {
    return (
      <>
        <style>{styles}</style>
        <div className="rop-loading">
          <div className="rop-spinner" />
          <span style={{ color: '#787B84', fontSize: 14 }}>
            {t('common.loading', 'Loading...')}
          </span>
        </div>
      </>
    );
  }

  // Error state
  if (error) {
    return (
      <>
        <style>{styles}</style>
        <div className="rop-empty-state">
          <div className="rop-empty-icon">
            <IconifyIcon icon="solar:danger-triangle-linear" width={40} style={{ color: '#ef4444' }} />
          </div>
          <div className="rop-empty-title">{t('common.error', 'Error')}</div>
          <div className="rop-empty-text">{error}</div>
        </div>
      </>
    );
  }

  // Empty state - no data
  if (!dashboardData && operators.length === 0) {
    return (
      <>
        <style>{styles}</style>
        <div className="rop-empty-state">
          <div className="rop-empty-icon">
            <IconifyIcon icon="solar:chart-2-linear" width={40} style={{ color: '#BEFF1D' }} />
          </div>
          <div className="rop-empty-title">{t('ropOverview.noData', 'No Data Available')}</div>
          <div className="rop-empty-text">
            {t('ropOverview.noDataDesc', 'No training data found for this team yet.')}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{styles}</style>

      {/* Stats Grid */}
      <div className="rop-overview-stats">
        {statsCards.map((card, idx) => (
          <div className="rop-stat-card" key={idx}>
            <div className="rop-stat-icon" style={{ background: card.iconBg }}>
              <IconifyIcon icon={card.icon} width={22} style={{ color: card.iconColor }} />
            </div>
            <div>
              <div className="rop-stat-value" style={card.valueColor ? { color: card.valueColor } : undefined}>
                {card.value}
              </div>
              <div className="rop-stat-label">{card.label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Two-column layout */}
      <div className="rop-columns">
        {/* LEFT: Members Table */}
        <div className="rop-panel">
          <div className="rop-panel-header">
            <div className="rop-panel-title">
              <IconifyIcon icon="solar:users-group-rounded-linear" width={20} style={{ color: '#787B84' }} />
              {t('ropOverview.members', 'Members')}
            </div>
            <span className="rop-panel-badge">
              {rankedOperators.length} {t('ropOverview.total', 'total')}
            </span>
          </div>

          {rankedOperators.length === 0 ? (
            <div style={{ padding: '40px 24px', textAlign: 'center', color: '#787B84', fontSize: 14 }}>
              {t('ropOverview.noMembers', 'No members in this team')}
            </div>
          ) : (
            <table className="rop-table">
              <thead>
                <tr>
                  <th style={{ width: 50 }}>#</th>
                  <th>{t('ropOverview.member', 'Member')}</th>
                  <th style={{ width: 80 }}>{t('ropOverview.score', 'Score')}</th>
                  <th style={{ width: 100 }}>{t('ropOverview.sessions', 'Sessions')}</th>
                  <th style={{ width: 160 }}>{t('ropOverview.progress', 'Progress')}</th>
                </tr>
              </thead>
              <tbody>
                {rankedOperators.map((op, idx) => {
                  const completedCourses = op.completed_courses || 0;
                  const totalCourses = op.total_assigned_courses || 0;
                  const progressPct = totalCourses > 0 ? Math.round((completedCourses / totalCourses) * 100) : 0;

                  return (
                    <tr key={op.id}>
                      <td>
                        <div className="rop-rank">{idx + 1}</div>
                      </td>
                      <td>
                        <div className="rop-member-cell">
                          <div
                            className="rop-avatar"
                            style={{ background: getAvatarGradient(idx) }}
                          >
                            {getInitials(op.name, op.last_name)}
                          </div>
                          <div>
                            <div className="rop-member-name">
                              {[op.name, op.last_name].filter(Boolean).join(' ') || '?'}
                            </div>
                            {op.role && (
                              <div className="rop-member-role">{op.role}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <span style={{ fontWeight: 600, color: getScoreColor(op.avg_score || 0) }}>
                          {Math.round(op.avg_score || 0)}%
                        </span>
                      </td>
                      <td>
                        <span
                          className="rop-sessions-badge"
                          style={{
                            background: op.is_active ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.06)',
                            color: op.is_active ? '#10b981' : '#787B84',
                          }}
                        >
                          <IconifyIcon
                            icon={op.is_active ? 'solar:record-circle-bold' : 'solar:record-circle-linear'}
                            width={10}
                          />
                          {op.calls_count || 0}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div className="rop-progress-bar" style={{ flex: 1 }}>
                            <div
                              className="rop-progress-fill"
                              style={{
                                width: `${progressPct}%`,
                                background: getProgressColor(progressPct),
                              }}
                            />
                          </div>
                          <span style={{ fontSize: 12, color: '#787B84', minWidth: 35, textAlign: 'right' }}>
                            {progressPct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* RIGHT: Leaders + Team Goal */}
        <div className="rop-panel">
          {/* Weekly Leaders */}
          <div className="rop-panel-header">
            <div className="rop-panel-title">
              <IconifyIcon icon="solar:cup-star-bold" width={20} style={{ color: '#fbbf24' }} />
              {t('ropOverview.weeklyLeaders', 'Weekly Leaders')}
            </div>
          </div>

          {weeklyLeaders.length === 0 ? (
            <div style={{ padding: '32px 24px', textAlign: 'center', color: '#787B84', fontSize: 14 }}>
              {t('ropOverview.noLeaders', 'No leaders data available')}
            </div>
          ) : (
            weeklyLeaders.map((leader, idx) => {
              const medal = MEDAL_COLORS[idx];
              return (
                <div className="rop-leader-item" key={leader.id}>
                  <div
                    className="rop-medal"
                    style={{ background: medal.bg }}
                  >
                    <IconifyIcon icon={medal.icon} width={20} style={{ color: medal.color }} />
                  </div>
                  <div className="rop-leader-info">
                    <div className="rop-leader-name">
                      {[leader.name, leader.last_name].filter(Boolean).join(' ') || '?'}
                    </div>
                    <div className="rop-leader-stat">
                      {leader.calls_count || 0} {t('ropOverview.sessionsLower', 'sessions')}
                    </div>
                  </div>
                  <div className="rop-leader-score">
                    {Math.round(leader.avg_score || 0)}%
                  </div>
                </div>
              );
            })
          )}

          {/* Team Goal */}
          <div className="rop-goal-section">
            <div className="rop-goal-header">
              <div className="rop-goal-title">
                <IconifyIcon icon="solar:target-bold" width={18} style={{ color: '#BEFF1D' }} />
                {t('ropOverview.teamGoal', 'Team Goal')}
              </div>
              <span
                className="rop-goal-pct"
                style={{ color: coursesOnTimePct >= TEAM_GOAL_TARGET ? '#10b981' : '#f59e0b' }}
              >
                {Math.round(coursesOnTimePct)}%
              </span>
            </div>
            <div className="rop-goal-bar">
              <div
                className="rop-goal-fill"
                style={{
                  width: `${Math.min(coursesOnTimePct, 100)}%`,
                  background: coursesOnTimePct >= TEAM_GOAL_TARGET
                    ? 'linear-gradient(90deg, #10b981, #34d399)'
                    : 'linear-gradient(90deg, #f59e0b, #fbbf24)',
                }}
              />
              <div
                className="rop-goal-marker"
                style={{ left: `${TEAM_GOAL_TARGET}%` }}
              />
            </div>
            <div className="rop-goal-label">
              <span>{t('ropOverview.current', 'Current')}</span>
              <span>{t('ropOverview.target', 'Target')}: {TEAM_GOAL_TARGET}%</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default RopTeamOverview;
