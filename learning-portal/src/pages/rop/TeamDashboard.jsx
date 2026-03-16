import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getTeamDashboard, getTeamOperators } from '../../api/rop';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import './TeamDashboard.scss';

// Avatar color palette
const AVATAR_COLORS = ['#3b82f6', '#ec4899', '#14b8a6', '#f59e0b', '#6366f1', '#ef4444', '#8b5cf6', '#10b981'];
function getAvatarColor(name) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

function getInitials(name) {
  return name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
}

const TEAM_GOAL = 85; // Target avg score

export default function TeamDashboard() {
  const { t } = useTranslation();
  const [dashboard, setDashboard] = useState(null);
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      getTeamDashboard(),
      getTeamOperators().then(d => d.operators || []),
    ]).then(([dash, ops]) => {
      setDashboard(dash);
      setOperators(ops);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  // Sort members by score descending
  const members = useMemo(() =>
    [...operators]
      .filter(op => op.is_active !== false)
      .sort((a, b) => (b.avg_score || 0) - (a.avg_score || 0)),
    [operators]
  );

  // Top 3 leaders
  const leaders = useMemo(() =>
    members.slice(0, 3).map(op => ({
      name: `${op.name || ''} ${op.last_name || ''}`.trim() || `Operator #${op.id}`,
      improvement: op.avg_score ? `${op.avg_score}%` : '—',
    })),
    [members]
  );

  if (loading) return <LoadingSpinner />;
  if (!dashboard) return null;

  const teamName = dashboard.team_name || 'Sales';
  const avgScore = dashboard.avg_score || 0;
  const completionRate = dashboard.courses_on_time_pct || 0;
  const remaining = Math.max(0, TEAM_GOAL - avgScore);

  // Stats — centered, no icons, like prototype
  const stats = [
    { label: t('team_members') || 'Участников', value: members.length },
    { label: t('avg_score'), value: `${avgScore}%` },
    { label: t('courses_completed'), value: `${completionRate}%` },
    { label: t('active_today') || 'Активных сегодня', value: members.length },
  ];

  return (
    <div className="team-page">
      {/* Header */}
      <div className="team-page__header">
        <h1 className="team-page__title">{t('team')}</h1>
        <p className="team-page__subtitle">
          {t('team_subtitle') || 'Прогресс участников'} {teamName}
        </p>
      </div>

      {/* Stats Grid — 4 cards, centered text, no icons */}
      <div className="team-page__stats">
        {stats.map((s, i) => (
          <div key={i} className="team-stat">
            <div className="team-stat__value">{s.value}</div>
            <div className="team-stat__label">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Two-column layout */}
      <div className="team-page__columns">
        {/* LEFT — Members table */}
        <div className="team-members card">
          <div className="team-members__header">
            <h3>{t('team_members_title') || 'Участники команды'}</h3>
          </div>
          <div className="team-members__list">
            {members.map((op, idx) => {
              const fullName = `${op.name || ''} ${op.last_name || ''}`.trim() || `Operator #${op.id}`;
              const role = op.role === 'rop' ? 'ROP' : 'Operator';
              const score = op.avg_score || 0;
              const sessions = op.total_calls || 0;
              const completedCourses = op.completed_courses || 0;
              const totalCourses = op.total_assigned_courses || 1;
              const progress = Math.round((completedCourses / Math.max(totalCourses, 1)) * 100);

              return (
                <div key={op.id} className="team-member">
                  <div className="team-member__rank">{idx + 1}</div>
                  <div className="team-member__avatar" style={{ background: getAvatarColor(fullName) }}>
                    {getInitials(fullName)}
                  </div>
                  <div className="team-member__info">
                    <div className="team-member__name">{fullName}</div>
                    <div className="team-member__role">{role}</div>
                  </div>
                  <div className="team-member__score">
                    <div className="team-member__score-val">{score}</div>
                    <div className="team-member__score-lbl">{t('score')}</div>
                  </div>
                  <div className="team-member__sessions">
                    <div className="team-member__sessions-val">{sessions}</div>
                    <div className="team-member__sessions-lbl">{t('sessions_label') || 'Сессий'}</div>
                  </div>
                  <div className="team-member__progress">
                    <div className="team-member__progress-pct">{progress}%</div>
                    <div className="team-member__progress-bar">
                      <div className="team-member__progress-fill" style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                </div>
              );
            })}
            {members.length === 0 && (
              <div className="team-members__empty">{t('no_data')}</div>
            )}
          </div>
        </div>

        {/* RIGHT — Weekly Leaders + Team Goal */}
        <div className="team-sidebar">
          <div className="team-leaders card">
            <h3>{t('weekly_leaders') || 'Лидеры недели'}</h3>
            <div className="team-leaders__list">
              {leaders.map((leader, idx) => {
                const medalColors = ['#f59e0b', '#9ca3af', '#fb923c'];
                return (
                  <div key={idx} className="team-leader">
                    <div className="team-leader__rank" style={{ background: medalColors[idx] || '#e5e7eb' }}>
                      {idx + 1}
                    </div>
                    <div className="team-leader__name">{leader.name}</div>
                    <div className="team-leader__improvement">{leader.improvement}</div>
                  </div>
                );
              })}
            </div>

            {/* Team Goal */}
            <div className="team-goal">
              <h4>{t('team_goal') || 'Цель команды'}</h4>
              <div className="team-goal__row">
                <span className="team-goal__label">{t('avg_score')} {TEAM_GOAL}%</span>
                <span className="team-goal__value">{avgScore}/{TEAM_GOAL}</span>
              </div>
              <div className="team-goal__bar">
                <div
                  className="team-goal__fill"
                  style={{ width: `${Math.min(100, (avgScore / TEAM_GOAL) * 100)}%` }}
                />
              </div>
              <p className="team-goal__remaining">
                {remaining > 0
                  ? `${t('remaining') || 'Осталось'} +${remaining}% ${t('to_goal') || 'до цели'}`
                  : t('goal_reached') || 'Цель достигнута!'
                }
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
