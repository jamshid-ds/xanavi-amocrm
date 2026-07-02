import { useState, useEffect, useRef, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { toast } from 'react-toastify';
import { getRecommendations, approveRecommendation, getRecommendationTaskStatus } from '../../api/rop';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import './Recommendations.scss';

const BLOCK_ICONS = {
  opening: 'solar:hand-shake-bold',
  discovery: 'solar:magnifer-bold',
  presentation: 'solar:presentation-graph-bold',
  objection: 'solar:shield-warning-bold',
  closing: 'solar:flag-bold',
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

export default function Recommendations() {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(90);
  const [expandedOps, setExpandedOps] = useState({});
  const [expandedEvidence, setExpandedEvidence] = useState({});
  const [generatingTasks, setGeneratingTasks] = useState({});
  const [confirmModal, setConfirmModal] = useState(null);
  const pollRefs = useRef({});

  const load = useCallback(() => {
    setLoading(true);
    getRecommendations(days, 3)
      .then(setData)
      .catch(() => toast.error(t('error')))
      .finally(() => setLoading(false));
  }, [t, days]);

  useEffect(() => { load(); }, [load]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      Object.values(pollRefs.current).forEach(clearInterval);
    };
  }, []);

  const toggleOp = (opId) => {
    setExpandedOps(prev => ({ ...prev, [opId]: !prev[opId] }));
  };

  const toggleEvidence = (key) => {
    setExpandedEvidence(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApprove = async () => {
    if (!confirmModal) return;
    const { operatorId, weakness, callIds, assignAll } = confirmModal;
    const includeAudio = confirmModal.includeAudio;

    // Build operator_ids: just this one, or all affected
    const operatorIds = assignAll
      ? [operatorId, ...(weakness.affected_operators || []).map(a => a.id)]
      : [operatorId];

    try {
      const res = await approveRecommendation({
        operator_ids: operatorIds,
        weakness_type: weakness.type,
        block: weakness.block || null,
        category_id: weakness.category_id || null,
        category_name: weakness.category_name || null,
        operator_score: weakness.operator_score,
        operator_pct: weakness.operator_pct,
        team_avg_pct: weakness.team_avg_pct,
        max_possible: weakness.max_possible,
        gap_pct: weakness.gap_pct,
        call_ids: callIds,
        generate_audio: includeAudio,
        generate_video: confirmModal.includeVideo || false,
        existing_training_id: weakness.existing_training_id || null,
      });

      // If it was an existing training assignment (no generation needed)
      if (res.status === 'assigned') {
        toast.success(res.message);
        setConfirmModal(null);
        load();
        return;
      }

      const taskId = res.task_id;
      const weaknessKey = `${operatorId}_${weakness.block || weakness.category_id}`;
      setGeneratingTasks(prev => ({ ...prev, [weaknessKey]: { taskId, progress: 0, message: '' } }));
      setConfirmModal(null);

      // Start polling
      const interval = setInterval(async () => {
        try {
          const status = await getRecommendationTaskStatus(taskId);
          setGeneratingTasks(prev => ({
            ...prev,
            [weaknessKey]: { taskId, progress: status.progress, message: status.progress_message },
          }));
          if (status.status === 'completed') {
            clearInterval(interval);
            delete pollRefs.current[weaknessKey];
            toast.success(t('training_generated'));
            setGeneratingTasks(prev => {
              const next = { ...prev };
              delete next[weaknessKey];
              return next;
            });
            load();
          } else if (status.status === 'failed') {
            clearInterval(interval);
            delete pollRefs.current[weaknessKey];
            toast.error(status.error || t('generation_failed'));
            setGeneratingTasks(prev => {
              const next = { ...prev };
              delete next[weaknessKey];
              return next;
            });
          }
        } catch {
          // ignore polling errors
        }
      }, 3000);
      pollRefs.current[weaknessKey] = interval;

    } catch (err) {
      toast.error(err.response?.data?.detail || t('error'));
    }
  };

  const openConfirm = (operatorId, weakness) => {
    const callIds = (weakness.evidence || []).map(e => e.call_id).filter(Boolean);
    setConfirmModal({
      operatorId,
      weakness,
      callIds,
      includeAudio: data?.audio_available || false,
      includeVideo: false,
      assignAll: weakness.affected_count > 1,
    });
  };

  if (loading) return <LoadingSpinner />;

  const operators = data?.operators || [];

  return (
    <div className="rec-page">
      <div className="rec-page__header">
        <h1 className="page-title">
          <Icon icon="solar:lightbulb-bolt-bold-duotone" width={26} />
          {t('recommendations')}
        </h1>
        <div className="period-selector">
          {[30, 90, 180, 365].map(d => (
            <button
              key={d}
              className={`period-btn ${days === d ? 'active' : ''}`}
              onClick={() => setDays(d)}
            >
              {d}{t('days_short')}
            </button>
          ))}
        </div>
      </div>

      {operators.length === 0 ? (
        <EmptyState
          icon="solar:check-circle-bold-duotone"
          message={t('all_operators_good')}
        />
      ) : (
        <div className="rec-list">
          {operators.map((op) => {
            const expanded = expandedOps[op.operator_id] !== false;
            const initials = op.operator_name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
            const gradient = AVATAR_GRADIENTS[op.operator_id % AVATAR_GRADIENTS.length];

            return (
              <div key={op.operator_id} className="rec-card card">
                {/* Operator header */}
                <div className="rec-card__header" onClick={() => toggleOp(op.operator_id)}>
                  <div className="rec-card__left">
                    <div className="avatar" style={{ background: gradient }}>{initials}</div>
                    <div className="rec-card__info">
                      <h3 className="rec-card__name">
                        {op.responsible_user_id ? (
                          <a
                            href={`https://xanavi-ai.uz/calls?view=calls&operator_id=${op.responsible_user_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={e => e.stopPropagation()}
                            className="rec-card__name-link"
                          >
                            {op.operator_name} ↗
                          </a>
                        ) : op.operator_name}
                      </h3>
                      <div className="rec-card__meta">
                        <span className="rec-card__score">{op.avg_total} / 100</span>
                        <span className="rec-card__calls">{op.calls_count} {t('total_calls').toLowerCase()}</span>
                        <span className="rec-card__weakness-count">
                          {t('weakness_count', { count: op.weaknesses.length })}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Icon
                    icon={expanded ? 'solar:alt-arrow-up-line-duotone' : 'solar:alt-arrow-down-line-duotone'}
                    width={20}
                    className="rec-card__chevron"
                  />
                </div>

                {/* Weaknesses */}
                {expanded && (
                  <div className="rec-card__weaknesses">
                    {op.weaknesses.map((w, wi) => {
                      const weakKey = `${op.operator_id}_${w.block || w.category_id}`;
                      const genTask = generatingTasks[weakKey];
                      const isGenerating = !!genTask;
                      const evidenceKey = `${op.operator_id}_${wi}`;
                      const showEvidence = expandedEvidence[evidenceKey];

                      return (
                        <div key={wi} className="weakness-item">
                          <div className="weakness-item__top">
                            <div className="weakness-item__icon">
                              <Icon
                                icon={w.type === 'quality_block'
                                  ? (BLOCK_ICONS[w.block] || 'solar:document-bold')
                                  : 'solar:shield-warning-bold'
                                }
                                width={18}
                              />
                            </div>
                            <div className="weakness-item__info">
                              <div className="weakness-item__name">
                                {w.type === 'quality_block' ? w.block_name_ru : w.category_name}
                              </div>
                              <div className="weakness-item__scores">
                                <span className="weakness-item__op-score">
                                  {w.operator_pct}%
                                </span>
                                <span className="weakness-item__vs">vs</span>
                                <span className="weakness-item__team-score">
                                  {t('team_average')} {w.team_avg_pct}%
                                </span>
                                <span className="weakness-item__gap">-{w.gap_pct}%</span>
                              </div>
                            </div>
                            <div className="weakness-item__badges">
                              {w.affected_count > 1 && (
                                <span className="weakness-item__affected-badge">
                                  <Icon icon="solar:users-group-rounded-linear" width={12} />
                                  {w.affected_count} {t('operators').toLowerCase()}
                                </span>
                              )}
                              {w.existing_training_id && (
                                <span className="weakness-item__existing-badge">
                                  <Icon icon="solar:check-circle-linear" width={12} />
                                  {t('training_generated')}
                                </span>
                              )}
                            </div>
                            <div className="weakness-item__actions">
                              {isGenerating ? (
                                <div className="weakness-item__generating">
                                  <div className="weakness-item__progress-bar">
                                    <div
                                      className="weakness-item__progress-fill"
                                      style={{ width: `${genTask.progress}%` }}
                                    />
                                  </div>
                                  <span className="weakness-item__progress-text">
                                    {genTask.progress}% — {genTask.message}
                                  </span>
                                </div>
                              ) : w.existing_training_id ? (
                                <button
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => openConfirm(op.operator_id, w)}
                                >
                                  <Icon icon="solar:link-bold" width={14} />
                                  {t('assign')}
                                </button>
                              ) : (
                                <button
                                  className="btn btn-primary btn-sm"
                                  onClick={() => openConfirm(op.operator_id, w)}
                                >
                                  <Icon icon="solar:magic-stick-3-bold" width={14} />
                                  {t('create_training')}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Evidence toggle */}
                          {w.evidence?.length > 0 && (
                            <>
                              <button
                                className="weakness-item__evidence-toggle"
                                onClick={() => toggleEvidence(evidenceKey)}
                              >
                                <Icon
                                  icon={showEvidence ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
                                  width={14}
                                />
                                {t('call_examples')} ({w.evidence.length})
                              </button>

                              {showEvidence && (
                                <div className="weakness-item__evidence">
                                  {w.evidence.map((ev, ei) => (
                                    <div key={ei} className="evidence-card">
                                      <div className="evidence-card__header">
                                        <a
                                          className="evidence-card__call evidence-card__call--link"
                                          href={`https://xanavi-ai.uz/calls?deal_id=${ev.call_id}`}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          onClick={e => e.stopPropagation()}
                                        >
                                          #{ev.call_id} ↗
                                        </a>
                                        {ev.score != null && (
                                          <span className="evidence-card__score">{ev.score}/{w.max_possible}</span>
                                        )}
                                        {ev.handling_score != null && (
                                          <span className="evidence-card__score">{ev.handling_score}/100</span>
                                        )}
                                      </div>
                                      {/* Quotes */}
                                      {ev.evidence_quotes?.map((q, qi) => (
                                        <div key={qi} className="evidence-card__quote">"{q}"</div>
                                      ))}
                                      {ev.objection_text && (
                                        <div className="evidence-card__quote">"{ev.objection_text}"</div>
                                      )}
                                      {/* Coaching tips */}
                                      {ev.coaching_tips?.map((tip, ti) => (
                                        <div key={ti} className="evidence-card__tip">
                                          <Icon icon="solar:lightbulb-minimalistic-bold" width={13} />
                                          {tip}
                                        </div>
                                      ))}
                                      {ev.recommendation && (
                                        <div className="evidence-card__tip">
                                          <Icon icon="solar:lightbulb-minimalistic-bold" width={13} />
                                          {ev.recommendation}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm Modal */}
      {confirmModal && (
        <div className="modal-overlay" onClick={() => setConfirmModal(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Icon icon={confirmModal.weakness.existing_training_id ? 'solar:link-bold' : 'solar:magic-stick-3-bold-duotone'} width={22} />
                {confirmModal.weakness.existing_training_id ? t('assign_training') : t('create_training')}
              </h2>
              <button className="close-btn" onClick={() => setConfirmModal(null)}>
                <Icon icon="solar:close-circle-linear" width={20} />
              </button>
            </div>
            <div className="modal-body">
              <p className="rec-modal__desc">
                {confirmModal.weakness.existing_training_id
                  ? t('assign_confirm') || 'Mavjud darslikni tayinlaysizmi?'
                  : t('approve_confirm')}
              </p>
              <div className="rec-modal__details">
                <div className="rec-modal__detail">
                  <span className="rec-modal__label">{t('operator')}:</span>
                  <span>{data?.operators?.find(o => o.operator_id === confirmModal.operatorId)?.operator_name}</span>
                </div>
                <div className="rec-modal__detail">
                  <span className="rec-modal__label">{t('weak_areas')}:</span>
                  <span>
                    {confirmModal.weakness.type === 'quality_block'
                      ? confirmModal.weakness.block_name_ru
                      : confirmModal.weakness.category_name}
                  </span>
                </div>
                <div className="rec-modal__detail">
                  <span className="rec-modal__label">{t('gap')}:</span>
                  <span className="weakness-item__gap">-{confirmModal.weakness.gap_pct}%</span>
                </div>
              </div>

              {confirmModal.weakness.affected_count > 1 && !confirmModal.weakness.existing_training_id && (
                <label className="rec-modal__audio-toggle">
                  <input
                    type="checkbox"
                    checked={confirmModal.assignAll}
                    onChange={e => setConfirmModal(prev => ({ ...prev, assignAll: e.target.checked }))}
                  />
                  <span>{t('assign')} {confirmModal.weakness.affected_count} {t('operators').toLowerCase()}</span>
                  <span className="rec-modal__audio-hint">
                    ({(confirmModal.weakness.affected_operators || []).map(a => a.name).join(', ')})
                  </span>
                </label>
              )}

              {data?.audio_available && !confirmModal.weakness.existing_training_id && (
                <>
                  <label className="rec-modal__audio-toggle">
                    <input
                      type="checkbox"
                      checked={confirmModal.includeAudio}
                      onChange={e => setConfirmModal(prev => ({ ...prev, includeAudio: e.target.checked }))}
                    />
                    <span>{t('include_audio')}</span>
                    <span className="rec-modal__audio-hint">
                      (~5-10 {t('min')})
                    </span>
                  </label>
                  <label className="rec-modal__audio-toggle">
                    <input
                      type="checkbox"
                      checked={confirmModal.includeVideo}
                      onChange={e => setConfirmModal(prev => ({ ...prev, includeVideo: e.target.checked }))}
                    />
                    <span>{t('include_video') || 'Video qo\'shish'}</span>
                    <span className="rec-modal__audio-hint">
                      (~5-10 {t('min')})
                    </span>
                  </label>
                </>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setConfirmModal(null)}>
                {t('cancel')}
              </button>
              <button className="btn btn-primary" onClick={handleApprove}>
                <Icon icon={confirmModal.weakness.existing_training_id ? 'solar:link-bold' : 'solar:check-circle-bold'} width={16} />
                {confirmModal.weakness.existing_training_id ? t('assign') : t('create_training')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
