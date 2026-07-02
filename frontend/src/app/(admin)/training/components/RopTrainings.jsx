import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getRopTeamTrainings, assignRopTraining, getRopTrainingTypes } from '@/services/api';

const styles = `
  .rop-container {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 24px;
  }

  .rop-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
  }

  .rop-header-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .rop-count-badge {
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 12px;
    font-weight: 600;
    background: rgba(190, 255, 29, 0.15);
    color: #BEFF1D;
  }

  .rop-assign-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 20px;
    background: #BEFF1D;
    border: none;
    border-radius: 10px;
    color: #1A1F2C;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .rop-assign-btn:hover {
    background: #d4ff4d;
    transform: translateY(-1px);
  }

  .rop-assign-btn:disabled {
    background: rgba(190, 255, 29, 0.3);
    cursor: not-allowed;
    transform: none;
  }

  .rop-training-card {
    background: rgba(255, 255, 255, 0.03);
    border: 1px solid rgba(255, 255, 255, 0.06);
    border-radius: 12px;
    margin-bottom: 12px;
    transition: all 0.2s ease;
  }

  .rop-training-card:hover {
    border-color: rgba(255, 255, 255, 0.12);
  }

  .rop-card-main {
    padding: 20px;
    cursor: pointer;
    user-select: none;
  }

  .rop-card-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .rop-card-name {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 4px;
  }

  .rop-card-desc {
    font-size: 13px;
    color: #787B84;
    line-height: 1.5;
    margin-bottom: 12px;
  }

  .rop-status-badge {
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
    white-space: nowrap;
  }

  .rop-status-badge.pending {
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
  }

  .rop-status-badge.in_progress {
    background: rgba(59, 130, 246, 0.15);
    color: #3b82f6;
  }

  .rop-status-badge.completed {
    background: rgba(16, 185, 129, 0.15);
    color: #10b981;
  }

  .rop-status-badge.overdue {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
  }

  .rop-card-meta {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    margin-bottom: 16px;
  }

  .rop-meta-item {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #787B84;
  }

  .rop-progress-bar-container {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-progress-track {
    flex: 1;
    height: 6px;
    background: rgba(255, 255, 255, 0.08);
    border-radius: 3px;
    overflow: hidden;
  }

  .rop-progress-fill {
    height: 100%;
    border-radius: 3px;
    background: #BEFF1D;
    transition: width 0.3s ease;
  }

  .rop-progress-text {
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    white-space: nowrap;
  }

  .rop-expand-icon {
    transition: transform 0.2s ease;
    color: #787B84;
  }

  .rop-expand-icon.open {
    transform: rotate(180deg);
  }

  .rop-expanded-section {
    padding: 0 20px 20px;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
  }

  .rop-operators-table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 16px;
  }

  .rop-operators-table th {
    font-size: 11px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: 8px 12px;
    text-align: left;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  }

  .rop-operators-table td {
    font-size: 13px;
    color: #fff;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.03);
  }

  .rop-operators-table tr:last-child td {
    border-bottom: none;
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

  .rop-modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 2000;
    padding: 20px;
  }

  .rop-modal {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.98) 3.33%, rgba(26, 31, 44, 0.95) 100%);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
    padding: 28px;
    width: 100%;
    max-width: 480px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.4);
  }

  .rop-modal-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 24px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-modal-close {
    margin-left: auto;
    background: none;
    border: none;
    color: #787B84;
    cursor: pointer;
    padding: 4px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    transition: all 0.15s ease;
  }

  .rop-modal-close:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.08);
  }

  .rop-form-group {
    margin-bottom: 20px;
  }

  .rop-form-label {
    display: block;
    font-size: 13px;
    font-weight: 500;
    color: #787B84;
    margin-bottom: 8px;
  }

  .rop-form-select,
  .rop-form-input {
    width: 100%;
    padding: 12px 16px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    outline: none;
    transition: border-color 0.2s ease;
    box-sizing: border-box;
  }

  .rop-form-select:focus,
  .rop-form-input:focus {
    border-color: #BEFF1D;
  }

  .rop-form-select option {
    background: #1A1F2C;
    color: #fff;
  }

  .rop-preview-card {
    background: rgba(190, 255, 29, 0.05);
    border: 1px solid rgba(190, 255, 29, 0.15);
    border-radius: 10px;
    padding: 16px;
    margin-bottom: 20px;
  }

  .rop-preview-name {
    font-size: 15px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 6px;
  }

  .rop-preview-desc {
    font-size: 13px;
    color: #787B84;
    line-height: 1.5;
    margin-bottom: 12px;
  }

  .rop-preview-meta {
    display: flex;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
  }

  .rop-modal-submit {
    width: 100%;
    padding: 14px 20px;
    background: #BEFF1D;
    border: none;
    border-radius: 12px;
    color: #1A1F2C;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    transition: all 0.2s ease;
  }

  .rop-modal-submit:hover {
    background: #d4ff4d;
    transform: translateY(-1px);
  }

  .rop-modal-submit:disabled {
    background: rgba(190, 255, 29, 0.3);
    cursor: not-allowed;
    transform: none;
  }

  .rop-content-blocks {
    padding: 16px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  }

  .rop-content-block {
    margin-bottom: 16px;
    padding: 16px;
    background: rgba(0, 0, 0, 0.15);
    border-radius: 10px;
  }

  .rop-content-block-title {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 10px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .rop-media-player {
    width: 100%;
    border-radius: 8px;
    margin-bottom: 8px;
  }

  .rop-download-link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: #BEFF1D;
    text-decoration: none;
    padding: 6px 12px;
    background: rgba(190, 255, 29, 0.1);
    border-radius: 6px;
    transition: background 0.2s ease;
  }

  .rop-download-link:hover {
    background: rgba(190, 255, 29, 0.2);
  }

  @media (max-width: 768px) {
    .rop-header {
      flex-direction: column;
      align-items: flex-start;
      gap: 12px;
    }

    .rop-card-meta {
      gap: 10px;
    }

    .rop-operators-table th,
    .rop-operators-table td {
      padding: 8px 8px;
      font-size: 12px;
    }
  }
`;

const RopTrainings = ({ selectedTeam }) => {
  const { t } = useTranslation();
  const [trainings, setTrainings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [trainingTypes, setTrainingTypes] = useState([]);
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [typesLoading, setTypesLoading] = useState(false);

  const fetchTrainings = useCallback(async () => {
    if (!selectedTeam?.id) return;
    setLoading(true);
    try {
      const data = await getRopTeamTrainings(selectedTeam.id);
      const raw = data?.trainings || data || [];
      // Map backend fields to what the component expects
      const mapped = raw.map(t => ({
        ...t,
        name: t.training_name || t.name || 'Untitled',
        operators: t.operator_status
          ? Object.entries(t.operator_status).map(([id, info]) => ({
              id: parseInt(id),
              name: info?.name || `#${id}`,
              status: info?.status || 'pending',
              score: info?.score,
              completed_at: info?.completed_at,
            }))
          : [],
      }));
      setTrainings(mapped);
    } catch (err) {
      console.error('Error fetching ROP trainings:', err?.response?.data || err?.message || err);
      setTrainings([]);
    } finally {
      setLoading(false);
    }
  }, [selectedTeam?.id]);

  useEffect(() => {
    setExpandedId(null);
    fetchTrainings();
  }, [fetchTrainings]);

  const openAssignModal = async () => {
    setShowModal(true);
    setSelectedTypeId('');
    setDueDate('');
    setTypesLoading(true);
    try {
      const data = await getRopTrainingTypes();
      setTrainingTypes(data?.training_types || data || []);
    } catch (err) {
      console.error('Error fetching training types:', err?.response?.data || err?.message || err);
      setTrainingTypes([]);
    } finally {
      setTypesLoading(false);
    }
  };

  const handleAssign = async () => {
    if (!selectedTypeId || !selectedTeam?.id) return;
    setAssigning(true);
    try {
      await assignRopTraining(selectedTeam.id, {
        training_type_id: parseInt(selectedTypeId, 10),
        due_date: dueDate || undefined,
      });
      setShowModal(false);
      fetchTrainings();
    } catch (err) {
      console.error('Error assigning training:', err?.response?.data || err?.message || err);
    } finally {
      setAssigning(false);
    }
  };

  const isOverdue = (training) => {
    if (!training.due_date) return false;
    if (training.status === 'completed') return false;
    return new Date(training.due_date) < new Date();
  };

  const getDisplayStatus = (training) => {
    if (isOverdue(training)) return 'overdue';
    return training.status || 'pending';
  };

  const getStatusLabel = (status) => {
    switch (status) {
      case 'pending': return t('ropTrainings.statusPending', 'Pending');
      case 'in_progress': return t('ropTrainings.statusInProgress', 'In Progress');
      case 'completed': return t('ropTrainings.statusCompleted', 'Completed');
      case 'overdue': return t('ropTrainings.statusOverdue', 'Overdue');
      default: return status || 'Unknown';
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      return new Date(dateStr).toLocaleDateString();
    } catch {
      return dateStr;
    }
  };

  const getCompletedCount = (training) => {
    if (!training.operators?.length) return { completed: 0, total: 0 };
    const completed = training.operators.filter(op => op.status === 'completed').length;
    return { completed, total: training.operators.length };
  };

  const selectedType = trainingTypes.find(t => String(t.id) === String(selectedTypeId));

  const getMediaUrl = (url) => {
    if (!url) return '';
    // Prefix with API base if relative
    if (url.startsWith('/api/')) {
      const base = typeof window !== 'undefined' ? (window.__API_BASE || '') : '';
      return base ? `${base}${url}` : url;
    }
    return url;
  };

  const renderContentBlock = (block, idx) => {
    if (!block) return null;

    if (block.type === 'video') {
      return (
        <div key={idx} className="rop-content-block">
          <div className="rop-content-block-title">
            <IconifyIcon icon="solar:video-frame-play-vertical-bold" width={18} style={{ color: '#6366f1' }} />
            {block.title || t('ropTrainings.video', 'Video')}
          </div>
          {block.description && (
            <div style={{ fontSize: 12, color: '#787B84', marginBottom: 10 }}>{block.description}</div>
          )}
          <video
            controls
            className="rop-media-player"
            src={getMediaUrl(block.url)}
            style={{ maxHeight: 360 }}
          />
          <a
            href={getMediaUrl(block.url)}
            download
            className="rop-download-link"
          >
            <IconifyIcon icon="solar:download-minimalistic-bold" width={14} />
            {t('ropTrainings.download', 'Download')}
          </a>
        </div>
      );
    }

    if (block.type === 'audio') {
      return (
        <div key={idx} className="rop-content-block">
          <div className="rop-content-block-title">
            <IconifyIcon icon="solar:music-note-2-bold" width={18} style={{ color: '#f59e0b' }} />
            {block.title || t('ropTrainings.audio', 'Audio')}
          </div>
          {block.description && (
            <div style={{ fontSize: 12, color: '#787B84', marginBottom: 10 }}>{block.description}</div>
          )}
          <audio
            controls
            className="rop-media-player"
            src={getMediaUrl(block.url)}
          />
          <a
            href={getMediaUrl(block.url)}
            download
            className="rop-download-link"
            style={{ marginTop: 8, display: 'inline-flex' }}
          >
            <IconifyIcon icon="solar:download-minimalistic-bold" width={14} />
            {t('ropTrainings.download', 'Download')}
          </a>
        </div>
      );
    }

    // Text, phrases, checklist — render as-is
    if (block.type === 'text') {
      return (
        <div key={idx} className="rop-content-block">
          <div className="rop-content-block-title">
            <IconifyIcon icon="solar:document-text-bold" width={18} style={{ color: '#22c55e' }} />
            {block.title || t('ropTrainings.analysis', 'Analysis')}
          </div>
          <div style={{ fontSize: 13, color: '#9ca3af', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
            {block.content}
          </div>
        </div>
      );
    }

    if (block.type === 'phrases') {
      return (
        <div key={idx} className="rop-content-block">
          <div className="rop-content-block-title">
            <IconifyIcon icon="solar:chat-round-dots-bold" width={18} style={{ color: '#3b82f6' }} />
            {block.title || t('ropTrainings.phrases', 'Ready Phrases')}
          </div>
          {(block.items || []).map((item, pi) => (
            <div key={pi} style={{
              padding: '10px 14px',
              background: 'rgba(0,0,0,0.15)',
              borderRadius: 8,
              marginBottom: 6,
            }}>
              {item.label && (
                <div style={{ fontSize: 11, fontWeight: 600, color: '#787B84', marginBottom: 4 }}>{item.label}</div>
              )}
              <div style={{ fontSize: 13, color: '#fff' }}>{item.text || item}</div>
            </div>
          ))}
        </div>
      );
    }

    if (block.type === 'checklist') {
      return (
        <div key={idx} className="rop-content-block">
          <div className="rop-content-block-title">
            <IconifyIcon icon="solar:checklist-bold" width={18} style={{ color: '#BEFF1D' }} />
            {block.title || t('ropTrainings.checklist', 'Checklist')}
          </div>
          {(block.items || []).map((item, ci) => (
            <div key={ci} style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              padding: '6px 0',
              fontSize: 13,
              color: '#9ca3af',
            }}>
              <span style={{ color: '#BEFF1D', fontWeight: 600 }}>{ci + 1}.</span>
              <span>{typeof item === 'string' ? item : item.text || JSON.stringify(item)}</span>
            </div>
          ))}
        </div>
      );
    }

    return null;
  };

  const toggleExpand = (id) => {
    setExpandedId(prev => prev === id ? null : id);
  };

  return (
    <>
      <style>{styles}</style>

      <div className="rop-container">
        {/* Header */}
        <div className="rop-header">
          <div className="rop-header-left">
            <div className="rop-title">
              {t('ropTrainings.title', 'Assigned Trainings')}
            </div>
            <span className="rop-count-badge">{trainings.length}</span>
          </div>
          <button
            className="rop-assign-btn"
            onClick={openAssignModal}
            disabled={!selectedTeam}
          >
            <IconifyIcon icon="solar:add-circle-bold" width={18} />
            {t('ropTrainings.assign', 'Assign')}
          </button>
        </div>

        {/* Loading */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('common.loading', 'Loading...')}</span>
            </div>
          </div>
        ) : trainings.length === 0 ? (
          /* Empty state */
          <div className="rop-empty-state">
            <div className="rop-empty-icon">
              <IconifyIcon icon="solar:clipboard-list-linear" width={32} style={{ color: '#BEFF1D' }} />
            </div>
            <div className="rop-empty-title">
              {t('ropTrainings.emptyTitle', 'No Trainings Assigned')}
            </div>
            <div className="rop-empty-text">
              {t('ropTrainings.emptyText', 'Assign trainings to this team to track their progress and completion.')}
            </div>
          </div>
        ) : (
          /* Training cards */
          <div>
            {trainings.map((training) => {
              const displayStatus = getDisplayStatus(training);
              const { completed, total } = getCompletedCount(training);
              const progressPct = total > 0 ? Math.round((completed / total) * 100) : 0;
              const isExpanded = expandedId === training.id;

              return (
                <div key={training.id} className="rop-training-card">
                  <div className="rop-card-main" onClick={() => toggleExpand(training.id)}>
                    {/* Top row: name + status */}
                    <div className="rop-card-top">
                      <div style={{ flex: 1, marginRight: 12 }}>
                        <div className="rop-card-name">{training.name || t('ropTrainings.unnamed', 'Untitled Training')}</div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className={`rop-status-badge ${displayStatus}`}>
                          {getStatusLabel(displayStatus)}
                        </span>
                        <IconifyIcon
                          icon="solar:alt-arrow-down-linear"
                          width={16}
                          className={`rop-expand-icon ${isExpanded ? 'open' : ''}`}
                        />
                      </div>
                    </div>

                    {/* Description */}
                    {training.description && (
                      <div className="rop-card-desc">{training.description}</div>
                    )}

                    {/* Meta */}
                    <div className="rop-card-meta">
                      {training.duration_minutes != null && (
                        <div className="rop-meta-item">
                          <IconifyIcon icon="solar:clock-circle-linear" width={14} />
                          {training.duration_minutes} {t('ropTrainings.minutes', 'min')}
                        </div>
                      )}
                      {training.assigned_at && (
                        <div className="rop-meta-item">
                          <IconifyIcon icon="solar:calendar-linear" width={14} />
                          {formatDate(training.assigned_at)}
                        </div>
                      )}
                      {training.due_date && (
                        <div className="rop-meta-item" style={isOverdue(training) ? { color: '#ef4444' } : undefined}>
                          <IconifyIcon icon="solar:calendar-mark-linear" width={14} />
                          {t('ropTrainings.due', 'Due')}: {formatDate(training.due_date)}
                        </div>
                      )}
                      {training.content_type && (
                        <div className="rop-meta-item">
                          <IconifyIcon icon="solar:document-text-linear" width={14} />
                          {training.content_type}
                        </div>
                      )}
                    </div>

                    {/* Progress bar */}
                    <div className="rop-progress-bar-container">
                      <div className="rop-progress-track">
                        <div
                          className="rop-progress-fill"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                      <div className="rop-progress-text">
                        {completed}/{total} {t('ropTrainings.completed', 'completed')}
                      </div>
                    </div>
                  </div>

                  {/* Expanded section: content blocks + per-operator table */}
                  {isExpanded && (
                    <div className="rop-expanded-section">
                      {/* Content blocks (video, audio, text, etc.) */}
                      {training.content_blocks?.length > 0 && (
                        <div className="rop-content-blocks">
                          {training.content_blocks.map((block, idx) => renderContentBlock(block, idx))}
                        </div>
                      )}

                      {training.operators?.length > 0 && (
                      <table className="rop-operators-table">
                        <thead>
                          <tr>
                            <th>{t('ropTrainings.operator', 'Operator')}</th>
                            <th>{t('ropTrainings.status', 'Status')}</th>
                            <th>{t('ropTrainings.score', 'Score')}</th>
                            <th>{t('ropTrainings.completedDate', 'Completed')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {training.operators.map((op) => {
                            const opStatus = (op.status === 'completed' || !training.due_date)
                              ? op.status
                              : (new Date(training.due_date) < new Date() && op.status !== 'completed')
                                ? 'overdue'
                                : op.status;

                            return (
                              <tr key={op.id || op.name}>
                                <td>{op.name || t('ropTrainings.unknownOperator', 'Unknown')}</td>
                                <td>
                                  <span className={`rop-status-badge ${opStatus || 'pending'}`}>
                                    {getStatusLabel(opStatus || 'pending')}
                                  </span>
                                </td>
                                <td style={{ color: op.score != null ? '#fff' : '#787B84' }}>
                                  {op.score != null ? `${op.score}%` : '-'}
                                </td>
                                <td style={{ color: '#787B84', fontSize: 12 }}>
                                  {formatDate(op.completed_at)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Assign Modal */}
      {showModal && (
        <div className="rop-modal-overlay" onClick={() => setShowModal(false)}>
          <div className="rop-modal" onClick={(e) => e.stopPropagation()}>
            <div className="rop-modal-title">
              <IconifyIcon icon="solar:add-circle-bold-duotone" width={22} style={{ color: '#BEFF1D' }} />
              {t('ropTrainings.assignTraining', 'Assign Training')}
              <button className="rop-modal-close" onClick={() => setShowModal(false)}>
                <IconifyIcon icon="solar:close-circle-linear" width={20} />
              </button>
            </div>

            {/* Training type dropdown */}
            <div className="rop-form-group">
              <label className="rop-form-label">
                {t('ropTrainings.trainingType', 'Training Type')}
              </label>
              {typesLoading ? (
                <div style={{ padding: '12px 0', color: '#787B84', fontSize: 13 }}>
                  {t('common.loading', 'Loading...')}
                </div>
              ) : (
                <select
                  className="rop-form-select"
                  value={selectedTypeId}
                  onChange={(e) => setSelectedTypeId(e.target.value)}
                >
                  <option value="">{t('ropTrainings.selectType', '-- Select training type --')}</option>
                  {trainingTypes.map((type) => (
                    <option key={type.id} value={type.id}>{type.name}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Preview */}
            {selectedType && (
              <div className="rop-preview-card">
                <div className="rop-preview-name">{selectedType.name}</div>
                {selectedType.description && (
                  <div className="rop-preview-desc">{selectedType.description}</div>
                )}
                <div className="rop-preview-meta">
                  {selectedType.duration_minutes != null && (
                    <div className="rop-meta-item">
                      <IconifyIcon icon="solar:clock-circle-linear" width={14} />
                      {selectedType.duration_minutes} {t('ropTrainings.minutes', 'min')}
                    </div>
                  )}
                  {selectedType.content_type && (
                    <div className="rop-meta-item">
                      <IconifyIcon icon="solar:document-text-linear" width={14} />
                      {selectedType.content_type}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Due date */}
            <div className="rop-form-group">
              <label className="rop-form-label">
                {t('ropTrainings.dueDate', 'Due Date')}
              </label>
              <input
                type="date"
                className="rop-form-input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            {/* Submit */}
            <button
              className="rop-modal-submit"
              onClick={handleAssign}
              disabled={!selectedTypeId || assigning}
            >
              {assigning ? (
                <>
                  <div className="spinner-border spinner-border-sm" role="status" />
                  {t('ropTrainings.assigning', 'Assigning...')}
                </>
              ) : (
                <>
                  <IconifyIcon icon="solar:check-circle-bold" width={18} />
                  {t('ropTrainings.confirmAssign', 'Assign Training')}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default RopTrainings;
