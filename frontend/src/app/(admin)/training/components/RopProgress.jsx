import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getRopTeamProgress } from '@/services/api';

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
  'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
  'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
  'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
  'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
  'linear-gradient(135deg, #a18cd1 0%, #fbc2eb 100%)',
  'linear-gradient(135deg, #fccb90 0%, #d57eeb 100%)',
  'linear-gradient(135deg, #e0c3fc 0%, #8ec5fc 100%)',
  'linear-gradient(135deg, #f5576c 0%, #ff6f91 100%)',
  'linear-gradient(135deg, #5ee7df 0%, #b490ca 100%)',
];

const STATUS_COLORS = {
  completed: '#22c55e',
  in_progress: '#3b82f6',
  pending: '#f59e0b',
  not_assigned: '#4b5563',
};

const STATUS_LABELS = {
  completed: 'Completed',
  in_progress: 'In Progress',
  pending: 'Pending',
  not_assigned: 'Not Assigned',
};

const styles = `
  .rop-progress-container {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 24px;
    margin-top: 24px;
  }

  .rop-progress-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
    flex-wrap: wrap;
    gap: 16px;
  }

  .rop-progress-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-legend {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }

  .rop-legend-item {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #787B84;
  }

  .rop-legend-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .rop-table-wrapper {
    overflow-x: auto;
    border-radius: 12px;
    border: 1px solid rgba(255, 255, 255, 0.06);
  }

  .rop-table-wrapper::-webkit-scrollbar {
    height: 6px;
  }

  .rop-table-wrapper::-webkit-scrollbar-track {
    background: rgba(255, 255, 255, 0.03);
    border-radius: 3px;
  }

  .rop-table-wrapper::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 3px;
  }

  .rop-table-wrapper::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.2);
  }

  .rop-table {
    width: 100%;
    border-collapse: collapse;
    min-width: 500px;
  }

  .rop-table th,
  .rop-table td {
    padding: 12px 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
    text-align: center;
    white-space: nowrap;
  }

  .rop-table th {
    background: rgba(255, 255, 255, 0.03);
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .rop-table th.rop-operator-col,
  .rop-table td.rop-operator-col {
    position: sticky;
    left: 0;
    z-index: 2;
    text-align: left;
    min-width: 200px;
    background: rgba(26, 31, 44, 0.95);
    backdrop-filter: blur(7.5px);
  }

  .rop-table th.rop-operator-col {
    background: rgba(26, 31, 44, 0.98);
  }

  .rop-table th.rop-training-col {
    min-width: 70px;
    max-width: 90px;
    vertical-align: bottom;
    padding: 12px 6px;
    height: 180px;
  }

  .rop-training-col-inner {
    writing-mode: vertical-rl;
    text-orientation: mixed;
    transform: rotate(180deg);
    display: -webkit-box;
    -webkit-line-clamp: 1;
    -webkit-box-orient: vertical;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-height: 155px;
    font-size: 11px;
    letter-spacing: 0.3px;
    text-transform: none;
    color: #9CA0A8;
    font-weight: 500;
  }

  .rop-operator-cell {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-operator-avatar {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 600;
    color: #fff;
    flex-shrink: 0;
  }

  .rop-operator-name {
    font-size: 14px;
    font-weight: 500;
    color: #fff;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 150px;
  }

  .rop-status-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
  }

  .rop-status-dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
    cursor: pointer;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
    flex-shrink: 0;
  }

  .rop-status-dot:hover {
    transform: scale(1.4);
    box-shadow: 0 0 8px rgba(255, 255, 255, 0.2);
  }

  .rop-score-text {
    font-size: 10px;
    font-weight: 600;
    color: #787B84;
    min-width: 28px;
  }

  .rop-summary-row td {
    background: rgba(255, 255, 255, 0.04);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom: none;
    font-size: 12px;
    font-weight: 600;
    color: #BEFF1D;
  }

  .rop-summary-row td.rop-operator-col {
    background: rgba(26, 31, 44, 0.98);
    color: #787B84;
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .rop-tooltip {
    position: fixed;
    z-index: 9999;
    padding: 12px 16px;
    background: rgba(26, 31, 44, 0.97);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 10px;
    backdrop-filter: blur(10px);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
    pointer-events: none;
    min-width: 180px;
  }

  .rop-tooltip-title {
    font-size: 13px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 8px;
  }

  .rop-tooltip-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    font-size: 12px;
    color: #787B84;
    margin-bottom: 4px;
  }

  .rop-tooltip-row:last-child {
    margin-bottom: 0;
  }

  .rop-tooltip-value {
    color: #fff;
    font-weight: 500;
  }

  .rop-tooltip-status {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .rop-tooltip-status-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .rop-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
  }

  .rop-spinner {
    width: 36px;
    height: 36px;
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
    padding: 48px 20px;
    text-align: center;
  }

  .rop-empty-icon {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: rgba(190, 255, 29, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 16px;
  }

  .rop-empty-title {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 6px;
  }

  .rop-empty-text {
    font-size: 13px;
    color: #787B84;
    max-width: 320px;
  }
`;

const getInitials = (name, lastName) => {
  const first = name?.[0] || '';
  const last = lastName?.[0] || '';
  return (first + last).toUpperCase() || '?';
};

const getAvatarGradient = (index) => {
  return AVATAR_GRADIENTS[index % AVATAR_GRADIENTS.length];
};

const RopProgress = ({ selectedTeam }) => {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [tooltip, setTooltip] = useState(null);
  const tooltipTimeout = useRef(null);
  const isMountedRef = useRef(true);

  // Cleanup timeout on unmount to prevent setState on unmounted component
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (tooltipTimeout.current) {
        clearTimeout(tooltipTimeout.current);
        tooltipTimeout.current = null;
      }
    };
  }, []);

  const fetchProgress = useCallback(async () => {
    if (!selectedTeam?.id) {
      setData(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await getRopTeamProgress(selectedTeam.id);
      // Normalize response: ensure operators, trainings, matrix are always arrays
      const normalized = {
        operators: Array.isArray(result?.operators) ? result.operators : [],
        trainings: Array.isArray(result?.trainings) ? result.trainings : [],
        matrix: Array.isArray(result?.matrix) ? result.matrix : [],
      };
      if (isMountedRef.current) setData(normalized);
    } catch (err) {
      console.error('Error fetching ROP progress:', err);
      if (isMountedRef.current) {
        setError(t('training.progressLoadError', 'Failed to load team progress'));
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [selectedTeam?.id, t]);

  useEffect(() => {
    fetchProgress();
  }, [fetchProgress]);

  // Build lookup: { "opId-trId": matrixEntry }
  const matrixLookup = {};
  if (data?.matrix) {
    data.matrix.forEach((entry) => {
      if (entry?.operator_id != null && entry?.training_id != null) {
        matrixLookup[`${entry.operator_id}-${entry.training_id}`] = entry;
      }
    });
  }

  // Compute completion % per training
  const computeTrainingCompletion = (trainingId) => {
    if (!data?.operators?.length) return 0;
    let completed = 0;
    data.operators.forEach((op) => {
      const entry = matrixLookup[`${op.id}-${trainingId}`];
      if (entry?.status === 'completed') completed++;
    });
    return Math.round((completed / data.operators.length) * 100);
  };

  const handleDotMouseEnter = (e, operator, training, entry) => {
    if (tooltipTimeout.current) {
      clearTimeout(tooltipTimeout.current);
      tooltipTimeout.current = null;
    }
    const rect = e.target.getBoundingClientRect();
    const tooltipHeight = 140; // approximate tooltip height
    const tooltipWidth = 200;  // approximate tooltip width

    let x = rect.left + rect.width / 2;
    let y = rect.top - 8;
    let flipBelow = false;

    // If tooltip would overflow above the viewport, show it below the dot
    if (y - tooltipHeight < 0) {
      y = rect.bottom + 8;
      flipBelow = true;
    }

    // Clamp horizontally so tooltip stays within viewport
    const halfWidth = tooltipWidth / 2;
    if (x - halfWidth < 8) x = halfWidth + 8;
    if (x + halfWidth > window.innerWidth - 8) x = window.innerWidth - halfWidth - 8;

    setTooltip({
      x,
      y,
      flipBelow,
      operator,
      training,
      entry,
    });
  };

  const handleDotMouseLeave = () => {
    tooltipTimeout.current = setTimeout(() => {
      if (isMountedRef.current) setTooltip(null);
    }, 100);
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    try {
      return new Date(dateStr).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  const operators = data?.operators || [];
  const trainings = data?.trainings || [];
  const hasData = operators.length > 0 && trainings.length > 0;

  return (
    <>
      <style>{styles}</style>

      <div className="rop-progress-container">
        {/* Header */}
        <div className="rop-progress-header">
          <div className="rop-progress-title">
            <IconifyIcon icon="solar:chart-square-bold-duotone" width={24} style={{ color: '#BEFF1D' }} />
            {t('training.teamProgress', 'Team Progress')}
          </div>

          <div className="rop-legend">
            {Object.entries(STATUS_COLORS).map(([status, color]) => (
              <div key={status} className="rop-legend-item">
                <div className="rop-legend-dot" style={{ background: color }} />
                {t(`training.status_${status}`, STATUS_LABELS[status])}
              </div>
            ))}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="rop-loading">
            <div className="rop-spinner" />
          </div>
        ) : error ? (
          <div className="rop-empty-state">
            <div className="rop-empty-icon">
              <IconifyIcon icon="solar:danger-triangle-linear" width={32} style={{ color: '#ef4444' }} />
            </div>
            <div className="rop-empty-title">{t('common.error', 'Error')}</div>
            <div className="rop-empty-text">{error}</div>
          </div>
        ) : !hasData ? (
          <div className="rop-empty-state">
            <div className="rop-empty-icon">
              <IconifyIcon icon="solar:chart-square-linear" width={32} style={{ color: '#BEFF1D' }} />
            </div>
            <div className="rop-empty-title">
              {operators.length === 0
                ? t('training.noOperators', 'No Operators')
                : t('training.noTrainings', 'No Trainings')}
            </div>
            <div className="rop-empty-text">
              {operators.length === 0
                ? t('training.noOperatorsDesc', 'No operators found in this team.')
                : t('training.noTrainingsDesc', 'No trainings have been assigned yet.')}
            </div>
          </div>
        ) : (
          <div className="rop-table-wrapper">
            <table className="rop-table">
              <thead>
                <tr>
                  <th className="rop-operator-col">
                    {t('training.operator', 'Operator')}
                  </th>
                  {trainings.map((tr) => (
                    <th key={tr.id} className="rop-training-col" title={tr.name}>
                      <span className="rop-training-col-inner">{tr.name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {operators.map((op, opIndex) => (
                  <tr key={op.id}>
                    <td className="rop-operator-col">
                      <div className="rop-operator-cell">
                        <div
                          className="rop-operator-avatar"
                          style={{ background: getAvatarGradient(opIndex) }}
                        >
                          {getInitials(op.name, op.last_name)}
                        </div>
                        <span className="rop-operator-name" title={`${op.name} ${op.last_name || ''}`}>
                          {op.name} {op.last_name || ''}
                        </span>
                      </div>
                    </td>
                    {trainings.map((tr) => {
                      const entry = matrixLookup[`${op.id}-${tr.id}`];
                      const status = entry?.status || 'not_assigned';
                      const color = STATUS_COLORS[status] || STATUS_COLORS.not_assigned;
                      const score = entry?.score;

                      return (
                        <td key={tr.id}>
                          <div className="rop-status-cell">
                            <div
                              className="rop-status-dot"
                              style={{ background: color }}
                              onMouseEnter={(e) => handleDotMouseEnter(e, op, tr, entry)}
                              onMouseLeave={handleDotMouseLeave}
                            />
                            {score != null && (
                              <span className="rop-score-text">{score}%</span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* Summary row */}
                <tr className="rop-summary-row">
                  <td className="rop-operator-col">
                    {t('training.completion', 'Completion')}
                  </td>
                  {trainings.map((tr) => (
                    <td key={tr.id}>
                      {computeTrainingCompletion(tr.id)}%
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Tooltip */}
      {tooltip && (
        <div
          className="rop-tooltip"
          style={{
            left: tooltip.x,
            top: tooltip.y,
            transform: tooltip.flipBelow ? 'translate(-50%, 0)' : 'translate(-50%, -100%)',
          }}
        >
          <div className="rop-tooltip-title">
            {tooltip.operator?.name || ''} {tooltip.operator?.last_name || ''}
          </div>
          <div className="rop-tooltip-row">
            <span>{t('training.training', 'Training')}</span>
            <span className="rop-tooltip-value">{tooltip.training?.name || ''}</span>
          </div>
          <div className="rop-tooltip-row">
            <span>{t('training.status', 'Status')}</span>
            <span className="rop-tooltip-value">
              <span className="rop-tooltip-status">
                <span
                  className="rop-tooltip-status-dot"
                  style={{ background: STATUS_COLORS[tooltip.entry?.status || 'not_assigned'] }}
                />
                {t(
                  `training.status_${tooltip.entry?.status || 'not_assigned'}`,
                  STATUS_LABELS[tooltip.entry?.status || 'not_assigned']
                )}
              </span>
            </span>
          </div>
          {tooltip.entry?.score != null && (
            <div className="rop-tooltip-row">
              <span>{t('training.score', 'Score')}</span>
              <span className="rop-tooltip-value">{tooltip.entry.score}%</span>
            </div>
          )}
          {tooltip.entry?.completed_at && (
            <div className="rop-tooltip-row">
              <span>{t('training.completedAt', 'Completed')}</span>
              <span className="rop-tooltip-value">{formatDate(tooltip.entry.completed_at)}</span>
            </div>
          )}
        </div>
      )}
    </>
  );
};

export default RopProgress;
