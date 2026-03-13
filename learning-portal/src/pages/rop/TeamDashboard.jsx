import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { Icon } from '@iconify/react';
import { getTeamDashboard, getTeamOperators } from '../../api/rop';
import StatCard from '../../components/common/StatCard';
import TeamComparisonChart from '../../components/charts/TeamComparisonChart';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import './TeamDashboard.scss';

const DONUT_COLORS = ['#4ade80', '#fbbf24', '#a78bfa'];

const STATUS_CONFIG = {
  norma:     { color: '#4ade80', bg: 'rgba(74,222,128,0.12)',  icon: 'solar:check-circle-bold',    label: 'norma' },
  snizhen:   { color: '#fbbf24', bg: 'rgba(251,191,36,0.12)',  icon: 'solar:danger-triangle-bold',  label: 'snizhen' },
  kritichny: { color: '#ff4757', bg: 'rgba(255,71,87,0.12)',   icon: 'solar:close-circle-bold',     label: 'kritichny' },
};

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

  const chartData = useMemo(() =>
    operators
      .filter(op => op.avg_score != null)
      .map(op => ({ name: op.name, avg_score: op.avg_score })),
    [operators]
  );

  const courseDonutData = useMemo(() => {
    if (!operators.length) return [];
    let completed = 0;
    let inProgress = 0;
    let pending = 0;
    operators.forEach(op => {
      completed += op.completed_courses || 0;
      const assigned = op.assigned_courses || 0;
      const total = op.total_assigned_courses || 0;
      inProgress += assigned;
      pending += Math.max(0, total - (op.completed_courses || 0) - assigned);
    });
    return [
      { name: t('completed'), value: completed },
      { name: t('in_progress'), value: inProgress },
      { name: t('pending'), value: pending },
    ].filter(d => d.value > 0);
  }, [operators, t]);

  if (loading) return <LoadingSpinner />;
  if (!dashboard) return null;

  const statusItems = [
    { key: 'norma',     count: dashboard.norma_count },
    { key: 'snizhen',   count: dashboard.snizhen_count },
    { key: 'kritichny', count: dashboard.kritichny_count },
  ];

  const totalDonut = courseDonutData.reduce((s, d) => s + d.value, 0);

  return (
    <div className="td">
      <h1 className="td__title">{dashboard.team_name}</h1>

      {/* Stat Cards */}
      <div className="td__stats">
        <StatCard
          icon="solar:users-group-rounded-bold"
          label={t('total_operators')}
          value={dashboard.operator_count}
          color="accent"
        />
        <StatCard
          icon="solar:chart-2-bold"
          label={t('team_score')}
          value={dashboard.avg_score}
          color="green"
        />
        <StatCard
          icon="solar:phone-calling-bold"
          label={t('total_calls')}
          value={dashboard.total_calls}
          color="cyan"
        />
        <StatCard
          icon="solar:book-2-bold"
          label={t('active_trainings')}
          value={dashboard.active_trainings}
          color="yellow"
        />
        <StatCard
          icon="solar:diploma-verified-bold"
          label={t('courses_on_time')}
          value={dashboard.courses_on_time_pct}
          suffix="%"
          color="purple"
        />
      </div>

      {/* Status Distribution */}
      <div className="td__section-label">{t('status_distribution')}</div>
      <div className="td__status-row">
        {statusItems.map(({ key, count }) => {
          const cfg = STATUS_CONFIG[key];
          return (
            <div key={key} className="td__status-card" style={{ '--sc': cfg.color, '--sc-bg': cfg.bg }}>
              <div className="td__status-icon">
                <Icon icon={cfg.icon} width={20} />
              </div>
              <div className="td__status-body">
                <span className="td__status-val">{count}</span>
                <span className="td__status-lbl">{t(key)}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="td__charts">
        {chartData.length > 0 && (
          <div className="td__chart-card">
            <h3 className="td__chart-title">{t('operators')} — {t('team_score')}</h3>
            <TeamComparisonChart data={chartData} />
          </div>
        )}

        {courseDonutData.length > 0 && (
          <div className="td__chart-card td__chart-card--donut">
            <h3 className="td__chart-title">{t('course_status')}</h3>
            <div className="td__donut-wrap">
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie
                    data={courseDonutData}
                    cx="50%"
                    cy="50%"
                    innerRadius={70}
                    outerRadius={100}
                    paddingAngle={3}
                    dataKey="value"
                    stroke="none"
                  >
                    {courseDonutData.map((_, i) => (
                      <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: '#111114',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: 10,
                      color: '#f0f0f2',
                      fontSize: 12,
                    }}
                    formatter={(value) => [`${value} (${Math.round((value / totalDonut) * 100)}%)`, '']}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="td__donut-center">
                <span className="td__donut-num">{totalDonut}</span>
                <span className="td__donut-lbl">{t('total_courses')}</span>
              </div>
            </div>
            <div className="td__donut-legend">
              {courseDonutData.map((entry, i) => (
                <div key={entry.name} className="td__legend-item">
                  <span className="td__legend-dot" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                  <span className="td__legend-text">{entry.name}</span>
                  <span className="td__legend-val">{entry.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
