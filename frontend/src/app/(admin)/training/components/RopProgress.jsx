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
];

const STATUS_META = {
  completed:    { color: '#22c55e', bg: 'rgba(34,197,94,0.12)',  label: 'Completed' },
  in_progress:  { color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', label: 'In Progress' },
  pending:      { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', label: 'Pending' },
  not_assigned: { color: '#4b5563', bg: 'rgba(75,85,99,0.08)',   label: 'Not Assigned' },
};

const styles = `
  .prg-wrap {
    margin-top: 24px;
  }

  .prg-header {
    background: linear-gradient(180deg, rgba(26,31,44,0.65) 3.33%, rgba(26,31,44,0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255,255,255,0.08);
    padding: 24px;
    margin-bottom: 16px;
  }

  .prg-header-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
  }

  .prg-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .prg-legend {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }

  .prg-legend-item {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: #787B84;
  }

  .prg-legend-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  /* Operator cards grid */
  .prg-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .prg-card {
    background: linear-gradient(180deg, rgba(26,31,44,0.65) 3.33%, rgba(26,31,44,0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 14px;
    border: 1px solid rgba(255,255,255,0.08);
    overflow: hidden;
    transition: border-color 0.2s;
  }

  .prg-card:hover {
    border-color: rgba(255,255,255,0.14);
  }

  .prg-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 20px;
    cursor: pointer;
    gap: 12px;
  }

  .prg-card-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .prg-avatar {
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

  .prg-op-name {
    font-size: 15px;
    font-weight: 600;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .prg-card-right {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-shrink: 0;
  }

  .prg-card-pct {
    font-size: 20px;
    font-weight: 700;
    color: #BEFF1D;
    min-width: 48px;
    text-align: right;
  }

  .prg-card-bar-wrap {
    width: 100px;
    height: 6px;
    background: rgba(255,255,255,0.06);
    border-radius: 3px;
    overflow: hidden;
  }

  .prg-card-bar {
    height: 100%;
    border-radius: 3px;
    background: #BEFF1D;
    transition: width 0.5s ease;
  }

  .prg-chevron {
    color: #787B84;
    transition: transform 0.2s;
    flex-shrink: 0;
  }

  .prg-chevron--open {
    transform: rotate(180deg);
  }

  /* Training rows inside card */
  .prg-trainings {
    border-top: 1px solid rgba(255,255,255,0.06);
  }

  .prg-tr-row {
    display: flex;
    align-items: center;
    padding: 12px 20px 12px 68px;
    gap: 12px;
    border-bottom: 1px solid rgba(255,255,255,0.04);
    transition: background 0.15s;
  }

  .prg-tr-row:last-child {
    border-bottom: none;
  }

  .prg-tr-row:hover {
    background: rgba(255,255,255,0.02);
  }

  .prg-tr-name {
    flex: 1;
    font-size: 13px;
    color: #c8cad0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .prg-tr-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    flex-shrink: 0;
  }

  .prg-tr-badge-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  .prg-tr-score {
    font-size: 13px;
    font-weight: 700;
    color: #fff;
    min-width: 40px;
    text-align: right;
    flex-shrink: 0;
  }

  /* Summary section */
  .prg-summary {
    background: linear-gradient(180deg, rgba(26,31,44,0.65) 3.33%, rgba(26,31,44,0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 14px;
    border: 1px solid rgba(255,255,255,0.08);
    padding: 20px;
    margin-top: 16px;
  }

  .prg-summary-title {
    font-size: 14px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 16px;
  }

  .prg-summary-row {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 12px;
  }

  .prg-summary-row:last-child {
    margin-bottom: 0;
  }

  .prg-summary-name {
    flex: 1;
    font-size: 13px;
    color: #c8cad0;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .prg-summary-bar-wrap {
    width: 140px;
    height: 8px;
    background: rgba(255,255,255,0.06);
    border-radius: 4px;
    overflow: hidden;
    flex-shrink: 0;
  }

  .prg-summary-bar {
    height: 100%;
    border-radius: 4px;
    background: linear-gradient(90deg, #BEFF1D, #7dd839);
    transition: width 0.5s ease;
  }

  .prg-summary-pct {
    font-size: 14px;
    font-weight: 700;
    color: #BEFF1D;
    min-width: 38px;
    text-align: right;
  }

  /* Loading & empty */
  .prg-loading {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 60px 20px;
  }

  .prg-spinner {
    width: 36px;
    height: 36px;
    border: 3px solid rgba(255,255,255,0.1);
    border-top-color: #BEFF1D;
    border-radius: 50%;
    animation: prg-spin 0.8s linear infinite;
  }

  @keyframes prg-spin {
    to { transform: rotate(360deg); }
  }

  .prg-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 48px 20px;
    text-align: center;
    background: linear-gradient(180deg, rgba(26,31,44,0.65) 3.33%, rgba(26,31,44,0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255,255,255,0.08);
  }

  .prg-empty-icon {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: rgba(190,255,29,0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 16px;
  }

  .prg-empty-title {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 6px;
  }

  .prg-empty-text {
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

const RopProgress = ({ selectedTeam }) => {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [expandedOps, setExpandedOps] = useState({});
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  const fetchProgress = useCallback(async () => {
    if (!selectedTeam?.id) { setData(null); setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const result = await getRopTeamProgress(selectedTeam.id);
      const normalized = {
        operators: Array.isArray(result?.operators) ? result.operators : [],
        trainings: Array.isArray(result?.trainings) ? result.trainings : [],
        matrix: Array.isArray(result?.matrix) ? result.matrix : [],
      };
      if (isMountedRef.current) setData(normalized);
    } catch (err) {
      console.error('Error fetching ROP progress:', err);
      if (isMountedRef.current) setError(t('training.progressLoadError', 'Failed to load team progress'));
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [selectedTeam?.id, t]);

  useEffect(() => { fetchProgress(); }, [fetchProgress]);

  // Build lookup
  const matrixLookup = {};
  if (data?.matrix) {
    data.matrix.forEach((e) => {
      if (e?.operator_id != null && e?.training_id != null) {
        matrixLookup[`${e.operator_id}-${e.training_id}`] = e;
      }
    });
  }

  const toggleOp = (opId) => {
    setExpandedOps((prev) => ({ ...prev, [opId]: !prev[opId] }));
  };

  // Expand all by default on first load
  useEffect(() => {
    if (data?.operators?.length) {
      const all = {};
      data.operators.forEach((op) => { all[op.id] = true; });
      setExpandedOps(all);
    }
  }, [data?.operators]);

  const operators = data?.operators || [];
  const trainings = data?.trainings || [];
  const hasData = operators.length > 0 && trainings.length > 0;

  // Compute per-operator completion
  const getOpCompletion = (opId) => {
    if (!trainings.length) return 0;
    let done = 0;
    trainings.forEach((tr) => {
      if (matrixLookup[`${opId}-${tr.id}`]?.status === 'completed') done++;
    });
    return Math.round((done / trainings.length) * 100);
  };

  // Compute per-training completion
  const getTrCompletion = (trId) => {
    if (!operators.length) return 0;
    let done = 0;
    operators.forEach((op) => {
      if (matrixLookup[`${op.id}-${trId}`]?.status === 'completed') done++;
    });
    return Math.round((done / operators.length) * 100);
  };

  return (
    <>
      <style>{styles}</style>

      <div className="prg-wrap">
        {/* Header */}
        <div className="prg-header">
          <div className="prg-header-top">
            <div className="prg-title">
              <IconifyIcon icon="solar:chart-square-bold-duotone" width={24} style={{ color: '#BEFF1D' }} />
              {t('training.teamProgress', 'Team Progress')}
            </div>
            <div className="prg-legend">
              {Object.entries(STATUS_META).map(([key, meta]) => (
                <div key={key} className="prg-legend-item">
                  <div className="prg-legend-dot" style={{ background: meta.color }} />
                  {t(`training.status_${key}`, meta.label)}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="prg-loading"><div className="prg-spinner" /></div>
        ) : error ? (
          <div className="prg-empty">
            <div className="prg-empty-icon">
              <IconifyIcon icon="solar:danger-triangle-linear" width={32} style={{ color: '#ef4444' }} />
            </div>
            <div className="prg-empty-title">{t('common.error', 'Error')}</div>
            <div className="prg-empty-text">{error}</div>
          </div>
        ) : !hasData ? (
          <div className="prg-empty">
            <div className="prg-empty-icon">
              <IconifyIcon icon="solar:chart-square-linear" width={32} style={{ color: '#BEFF1D' }} />
            </div>
            <div className="prg-empty-title">
              {operators.length === 0
                ? t('training.noOperators', 'No Operators')
                : t('training.noTrainings', 'No Trainings')}
            </div>
            <div className="prg-empty-text">
              {operators.length === 0
                ? t('training.noOperatorsDesc', 'No operators found in this team.')
                : t('training.noTrainingsDesc', 'No trainings have been assigned yet.')}
            </div>
          </div>
        ) : (
          <>
            {/* Operator cards */}
            <div className="prg-grid">
              {operators.map((op, idx) => {
                const pct = getOpCompletion(op.id);
                const isOpen = !!expandedOps[op.id];

                return (
                  <div key={op.id} className="prg-card">
                    <div className="prg-card-head" onClick={() => toggleOp(op.id)}>
                      <div className="prg-card-left">
                        <div className="prg-avatar" style={{ background: AVATAR_GRADIENTS[idx % AVATAR_GRADIENTS.length] }}>
                          {getInitials(op.name, op.last_name)}
                        </div>
                        <span className="prg-op-name">{op.name} {op.last_name || ''}</span>
                      </div>
                      <div className="prg-card-right">
                        <div className="prg-card-bar-wrap">
                          <div className="prg-card-bar" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="prg-card-pct">{pct}%</span>
                        <IconifyIcon
                          icon="solar:alt-arrow-down-linear"
                          width={18}
                          className={`prg-chevron ${isOpen ? 'prg-chevron--open' : ''}`}
                        />
                      </div>
                    </div>

                    {isOpen && (
                      <div className="prg-trainings">
                        {trainings.map((tr) => {
                          const entry = matrixLookup[`${op.id}-${tr.id}`];
                          const status = entry?.status || 'not_assigned';
                          const meta = STATUS_META[status] || STATUS_META.not_assigned;
                          const score = entry?.score;

                          return (
                            <div key={tr.id} className="prg-tr-row">
                              <span className="prg-tr-name" title={tr.name}>{tr.name}</span>
                              <span
                                className="prg-tr-badge"
                                style={{ background: meta.bg, color: meta.color }}
                              >
                                <span className="prg-tr-badge-dot" style={{ background: meta.color }} />
                                {t(`training.status_${status}`, meta.label)}
                              </span>
                              <span className="prg-tr-score">
                                {score != null ? `${score}%` : '—'}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Training completion summary */}
            <div className="prg-summary">
              <div className="prg-summary-title">
                {t('training.completionByTraining', 'Completion by Training')}
              </div>
              {trainings.map((tr) => {
                const pct = getTrCompletion(tr.id);
                return (
                  <div key={tr.id} className="prg-summary-row">
                    <span className="prg-summary-name" title={tr.name}>{tr.name}</span>
                    <div className="prg-summary-bar-wrap">
                      <div className="prg-summary-bar" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="prg-summary-pct">{pct}%</span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </>
  );
};

export default RopProgress;
