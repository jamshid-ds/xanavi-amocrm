import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { getTeamTrainings, assignTraining, getTrainingTypes } from '../../api/rop';
import { Icon } from '@iconify/react';
import { toast } from 'react-toastify';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import './TrainingAssignment.scss';

export default function TrainingAssignment() {
  const { t } = useTranslation();
  const [trainings, setTrainings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAssign, setShowAssign] = useState(false);
  const [assignForm, setAssignForm] = useState({ training_type_id: '', due_date: '' });
  const [trainingTypes, setTrainingTypes] = useState([]);
  const [typesLoading, setTypesLoading] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = () => {
    setLoading(true);
    getTeamTrainings()
      .then(d => setTrainings(d.trainings || []))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const openAssignModal = () => {
    setShowAssign(true);
    setAssignForm({ training_type_id: '', due_date: '' });
    setTypesLoading(true);
    getTrainingTypes()
      .then(d => setTrainingTypes(d.training_types || []))
      .catch(() => toast.error('Failed to load training types'))
      .finally(() => setTypesLoading(false));
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    if (!assignForm.training_type_id) return;
    setSubmitting(true);
    try {
      await assignTraining({
        training_type_id: parseInt(assignForm.training_type_id),
        due_date: assignForm.due_date || null,
      });
      toast.success(t('training_assigned') || 'Training assigned');
      setShowAssign(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Error assigning training');
    } finally {
      setSubmitting(false);
    }
  };

  const isOverdue = (tr) => {
    if (!tr.due_date) return false;
    return new Date(tr.due_date) < new Date() && tr.status !== 'completed';
  };

  const getOperatorStats = (operatorStatus) => {
    if (!operatorStatus) return { completed: 0, total: 0 };
    const entries = Object.values(operatorStatus);
    return {
      completed: entries.filter(s => s.status === 'completed').length,
      total: entries.length,
    };
  };

  const selectedType = useMemo(() => {
    if (!assignForm.training_type_id) return null;
    return trainingTypes.find(tt => tt.id === parseInt(assignForm.training_type_id));
  }, [assignForm.training_type_id, trainingTypes]);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="ta-page">
      {/* Header */}
      <div className="ta-page__header">
        <div className="ta-page__left">
          <h1 className="page-title">
            <Icon icon="solar:clipboard-check-bold-duotone" width={26} />
            {t('assign_training')}
          </h1>
          <p className="ta-page__subtitle">
            {trainings.length} {t('trainings') || 'trainings'} {t('assigned') || 'assigned'}
          </p>
        </div>
        <button className="btn btn-accent" onClick={openAssignModal}>
          <Icon icon="solar:add-circle-bold" width={18} />
          {t('assign')}
        </button>
      </div>

      {/* Trainings List */}
      {trainings.length === 0 ? (
        <EmptyState icon="solar:clipboard-list-line-duotone" />
      ) : (
        <div className="ta-list">
          {trainings.map(tr => {
            const stats = getOperatorStats(tr.operator_status);
            const overdue = isOverdue(tr);
            const expanded = expandedId === tr.id;
            const progressPct = stats.total > 0 ? (stats.completed / stats.total) * 100 : 0;

            return (
              <div
                key={tr.id}
                className={`ta-card ${expanded ? 'ta-card--expanded' : ''}`}
              >
                {/* Clickable top */}
                <div className="ta-card__top" onClick={() => setExpandedId(expanded ? null : tr.id)}>
                  <div className="ta-card__head">
                    <div className="ta-card__title-row">
                      <h3 className="ta-card__name">{tr.training_name}</h3>
                      <div className="ta-card__badges">
                        <span className={`status-badge ${tr.status}`}>{t(tr.status)}</span>
                        {overdue && (
                          <span className="status-badge overdue">
                            <Icon icon="solar:alarm-bold" width={12} />
                            {t('overdue') || 'Overdue'}
                          </span>
                        )}
                      </div>
                    </div>
                    {tr.description && <p className="ta-card__desc">{tr.description}</p>}
                  </div>

                  {/* Meta */}
                  <div className="ta-card__meta">
                    <div className="ta-card__meta-item">
                      <Icon icon="solar:clock-circle-line-duotone" width={15} />
                      <span>{tr.duration_minutes} {t('min')}</span>
                    </div>
                    {tr.assigned_at && (
                      <div className="ta-card__meta-item">
                        <Icon icon="solar:calendar-line-duotone" width={15} />
                        <span>{new Date(tr.assigned_at).toLocaleDateString()}</span>
                      </div>
                    )}
                    {tr.content_type && (
                      <div className="ta-card__meta-item">
                        <Icon icon="solar:document-text-line-duotone" width={15} />
                        <span>{tr.content_type}</span>
                      </div>
                    )}
                  </div>

                  {/* Progress */}
                  {stats.total > 0 && (
                    <div className="ta-card__progress">
                      <div className="ta-card__progress-head">
                        <span className="ta-card__progress-label">{t('progress') || 'Progress'}</span>
                        <span className="ta-card__progress-count">
                          {stats.completed}/{stats.total} {t('completed') || 'completed'}
                        </span>
                      </div>
                      <div className="ta-card__progress-track">
                        <div className="ta-card__progress-fill" style={{ width: `${progressPct}%` }} />
                      </div>
                    </div>
                  )}

                  {/* Expand hint */}
                  {tr.operator_status && Object.keys(tr.operator_status).length > 0 && (
                    <div className="ta-card__expand-hint">
                      <Icon
                        icon={expanded ? 'solar:alt-arrow-up-line-duotone' : 'solar:alt-arrow-down-line-duotone'}
                        width={16}
                      />
                      <span>{expanded ? (t('hide_details') || 'Hide') : (t('show_details') || 'Show operator details')}</span>
                    </div>
                  )}
                </div>

                {/* Expanded details */}
                {expanded && tr.operator_status && (
                  <div className="ta-card__details">
                    <table className="table ta-card__table">
                      <thead>
                        <tr>
                          <th>{t('operator') || 'Operator'}</th>
                          <th>{t('status') || 'Status'}</th>
                          <th>{t('score') || 'Score'}</th>
                          <th>{t('completed_at') || 'Completed'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(tr.operator_status).map(([opId, info]) => (
                          <tr key={opId}>
                            <td className="ta-card__op-name">
                              <Icon icon="solar:user-circle-line-duotone" width={16} />
                              #{opId}
                            </td>
                            <td>
                              <span className={`status-badge ${info.status}`}>{t(info.status)}</span>
                            </td>
                            <td>
                              {info.score != null ? (
                                <span className={info.score >= 80 ? 'score-good' : info.score >= 50 ? 'score-warning' : 'score-bad'}>
                                  {info.score}%
                                </span>
                              ) : (
                                <span style={{ color: 'rgba(255,255,255,0.3)' }}>--</span>
                              )}
                            </td>
                            <td style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>
                              {info.completed_at ? new Date(info.completed_at).toLocaleDateString() : '--'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Assign Modal ── */}
      {showAssign && (
        <div className="modal-overlay" onClick={() => setShowAssign(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                <Icon icon="solar:clipboard-add-bold-duotone" width={22} />
                {t('assign_training')}
              </h2>
              <button className="close-btn" onClick={() => setShowAssign(false)}>
                <Icon icon="solar:close-circle-linear" width={20} />
              </button>
            </div>

            <form onSubmit={handleAssign}>
              <div className="modal-body">
                {/* Training Type */}
                <div className="form-group">
                  <label className="form-label">{t('training_type') || 'Training Type'}</label>
                  {typesLoading ? (
                    <div className="ta-modal__loading">
                      <Icon icon="svg-spinners:ring-resize" width={18} />
                      <span>{t('loading') || 'Loading'}...</span>
                    </div>
                  ) : (
                    <select
                      className="form-select"
                      value={assignForm.training_type_id}
                      onChange={e => setAssignForm({ ...assignForm, training_type_id: e.target.value })}
                      required
                    >
                      <option value="">{t('select_training_type') || 'Select training type...'}</option>
                      {trainingTypes.map(tt => (
                        <option key={tt.id} value={tt.id}>
                          {tt.name} ({tt.duration_minutes} {t('min')})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Preview */}
                {selectedType && (
                  <div className="ta-modal__preview">
                    <div className="ta-modal__preview-name">{selectedType.name}</div>
                    {selectedType.description && (
                      <div className="ta-modal__preview-desc">{selectedType.description}</div>
                    )}
                    <div className="ta-modal__preview-meta">
                      <Icon icon="solar:clock-circle-line-duotone" width={13} />
                      {selectedType.duration_minutes} {t('min')}
                      {selectedType.content_type && (
                        <>
                          <span className="ta-modal__preview-dot" />
                          {selectedType.content_type}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Due Date */}
                <div className="form-group">
                  <label className="form-label">{t('due_date') || 'Due Date'}</label>
                  <input
                    type="date"
                    className="form-control"
                    value={assignForm.due_date}
                    onChange={e => setAssignForm({ ...assignForm, due_date: e.target.value })}
                  />
                  <span className="ta-modal__hint">{t('due_date_hint') || 'Optional. Leave empty for no deadline.'}</span>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-outline" onClick={() => setShowAssign(false)}>
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-accent"
                  disabled={submitting || !assignForm.training_type_id}
                >
                  {submitting ? (
                    <>
                      <Icon icon="svg-spinners:ring-resize" width={16} />
                      {t('assigning') || 'Assigning'}...
                    </>
                  ) : (
                    <>
                      <Icon icon="solar:check-circle-bold" width={16} />
                      {t('assign')}
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
