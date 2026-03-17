import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getTeamProgress } from '../../api/rop';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import './TeamProgress.scss';

const STATUS_COLORS = {
  completed:    '#22c55e',
  in_progress:  '#3b82f6',
  pending:      '#f59e0b',
  not_assigned: '#e5e7eb',
};

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #6366f1, #818cf8)',
  'linear-gradient(135deg, #ec4899, #f472b6)',
  'linear-gradient(135deg, #14b8a6, #2dd4bf)',
  'linear-gradient(135deg, #f59e0b, #fbbf24)',
  'linear-gradient(135deg, #3b82f6, #60a5fa)',
  'linear-gradient(135deg, #ef4444, #f87171)',
  'linear-gradient(135deg, #8b5cf6, #a78bfa)',
  'linear-gradient(135deg, #10b981, #34d399)',
];

function getAvatarGradient(id) {
  return AVATAR_GRADIENTS[id % AVATAR_GRADIENTS.length];
}

function getInitials(name, lastName) {
  const first = (name || '')[0] || '';
  const last = (lastName || '')[0] || '';
  return (first + last).toUpperCase() || '?';
}

const STATUS_I18N_MAP = {
  completed: 'completed',
  in_progress: 'in_progress',
  pending: 'pending',
  not_assigned: 'not_assigned',
};

function StatusCell({ cell, trainingName, operatorName, t }) {
  const status = cell?.status || 'not_assigned';
  const color = STATUS_COLORS[status] || STATUS_COLORS.not_assigned;

  const tooltipLines = [operatorName, trainingName, t(STATUS_I18N_MAP[status] || status)];
  if (cell?.score != null) tooltipLines.push(`${cell.score}%`);
  if (cell?.completed_at) tooltipLines.push(new Date(cell.completed_at).toLocaleDateString());

  return (
    <td className="tp-matrix__cell">
      <div className="tp-matrix__cell-inner" data-tooltip={tooltipLines.join('\n')}>
        <span className="tp-matrix__dot" style={{ background: color }} />
        {cell?.score != null && (
          <span className="tp-matrix__cell-score">{cell.score}%</span>
        )}
      </div>
    </td>
  );
}

export default function TeamProgress() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getTeamProgress()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  const completionByTraining = useMemo(() => {
    if (!data) return {};
    const map = {};
    for (const tr of data.trainings) {
      const entries = data.matrix.filter(m => m.training_id === tr.id && m.status === 'completed');
      const total = data.operators.length;
      map[tr.id] = total > 0 ? Math.round((entries.length / total) * 100) : 0;
    }
    return map;
  }, [data]);

  if (loading) return <LoadingSpinner />;
  if (!data || data.trainings.length === 0) {
    return (
      <div className="tp-page">
        <h1 className="page-title">{t('team_progress')}</h1>
        <EmptyState icon="solar:graph-up-line-duotone" />
      </div>
    );
  }

  return (
    <div className="tp-page">
      <div className="tp-page__header">
        <h1 className="page-title">{t('team_progress')}</h1>
        <div className="tp-page__legend">
          {Object.entries(STATUS_COLORS).map(([key, color]) => (
            <span key={key} className="tp-page__legend-item">
              <span className="tp-page__legend-dot" style={{ background: color }} />
              {t(key)}
            </span>
          ))}
        </div>
      </div>

      <div className="tp-matrix">
        <div className="tp-matrix__scroll">
          <table className="tp-matrix__table">
            <thead>
              <tr>
                <th className="tp-matrix__th-op">{t('name')}</th>
                {data.trainings.map(tr => (
                  <th key={tr.id} className="tp-matrix__th-tr">
                    <span className="tp-matrix__tr-name">{tr.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.operators.map(op => {
                const fullName = `${op.name} ${op.last_name || ''}`.trim();
                return (
                  <tr key={op.id}>
                    <td className="tp-matrix__td-op">
                      <div className="tp-matrix__op-info">
                        <div className="avatar sm" style={{ background: getAvatarGradient(op.id) }}>
                          {getInitials(op.name, op.last_name)}
                        </div>
                        <span className="tp-matrix__op-name">{fullName}</span>
                      </div>
                    </td>
                    {data.trainings.map(tr => {
                      const cell = data.matrix.find(
                        m => m.operator_id === op.id && m.training_id === tr.id
                      );
                      return (
                        <StatusCell
                          key={tr.id}
                          cell={cell}
                          trainingName={tr.name}
                          operatorName={fullName}
                          t={t}
                        />
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="tp-matrix__summary-row">
                <td className="tp-matrix__td-op">
                  <span className="tp-matrix__summary-label">{t('completed')} %</span>
                </td>
                {data.trainings.map(tr => (
                  <td key={tr.id} className="tp-matrix__cell tp-matrix__summary-cell">
                    <span className={`tp-matrix__pct ${completionByTraining[tr.id] === 100 ? 'full' : ''}`}>
                      {completionByTraining[tr.id]}%
                    </span>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
