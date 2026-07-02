import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getRopRecommendations, approveRopRecommendation, getRopRecommendationTaskStatus, getActiveRecommendationTasks } from '@/services/api';

const BLOCK_ICONS = {
  opening: 'solar:hand-shake-bold',
  discovery: 'solar:magnifer-bold',
  presentation: 'solar:presentation-graph-bold',
  objection: 'solar:shield-warning-bold',
  closing: 'solar:flag-bold',
};

const PERIOD_OPTIONS = [
  { label: '30d', value: 30 },
  { label: '90d', value: 90 },
  { label: '180d', value: 180 },
  { label: '365d', value: 365 },
];

const styles = `
  .rop-container {
    margin-top: 20px;
  }

  .rop-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
    flex-wrap: wrap;
    gap: 16px;
  }

  .rop-title {
    font-size: 24px;
    font-weight: 700;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .rop-period-buttons {
    display: flex;
    gap: 6px;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 10px;
    padding: 4px;
  }

  .rop-period-btn {
    padding: 8px 16px;
    border: none;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 500;
    color: #787B84;
    background: transparent;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .rop-period-btn:hover {
    color: #fff;
  }

  .rop-period-btn.active {
    background: rgba(190, 255, 29, 0.15);
    color: #BEFF1D;
  }

  .rop-operator-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    margin-bottom: 16px;
    overflow: hidden;
    transition: border-color 0.2s ease;
  }

  .rop-operator-card:hover {
    border-color: rgba(255, 255, 255, 0.15);
  }

  .rop-card-header {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 20px 24px;
    cursor: pointer;
    user-select: none;
    transition: background 0.2s ease;
  }

  .rop-card-header:hover {
    background: rgba(255, 255, 255, 0.02);
  }

  .rop-avatar {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: linear-gradient(135deg, rgba(190, 255, 29, 0.2), rgba(190, 255, 29, 0.05));
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 16px;
    font-weight: 700;
    color: #BEFF1D;
    flex-shrink: 0;
  }

  .rop-operator-info {
    flex: 1;
    min-width: 0;
  }

  .rop-operator-name {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 4px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .rop-operator-name a {
    color: #fff;
    text-decoration: none;
  }

  .rop-operator-name a:hover {
    color: #BEFF1D;
    text-decoration: underline;
  }

  .rop-operator-meta {
    display: flex;
    align-items: center;
    gap: 14px;
    font-size: 13px;
    color: #787B84;
  }

  .rop-meta-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .rop-collapse-icon {
    transition: transform 0.2s ease;
    color: #787B84;
    flex-shrink: 0;
  }

  .rop-collapse-icon.collapsed {
    transform: rotate(-90deg);
  }

  .rop-card-body {
    padding: 0 24px 20px 24px;
  }

  .rop-weakness-item {
    padding: 16px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    margin-bottom: 10px;
    border: 1px solid transparent;
    transition: border-color 0.2s ease;
  }

  .rop-weakness-item:hover {
    border-color: rgba(255, 255, 255, 0.06);
  }

  .rop-weakness-top {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .rop-weakness-icon {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .rop-weakness-content {
    flex: 1;
    min-width: 0;
  }

  .rop-weakness-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 8px;
    flex-wrap: wrap;
  }

  .rop-weakness-name {
    font-size: 15px;
    font-weight: 600;
    color: #fff;
  }

  .rop-weakness-scores {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 13px;
  }

  .rop-score-operator {
    color: #ef4444;
    font-weight: 600;
  }

  .rop-score-separator {
    color: #787B84;
  }

  .rop-score-team {
    color: #787B84;
  }

  .rop-gap-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 600;
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
  }

  .rop-weakness-badges {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
    flex-wrap: wrap;
  }

  .rop-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border-radius: 6px;
    font-size: 11px;
    font-weight: 500;
  }

  .rop-badge.affected {
    background: rgba(99, 102, 241, 0.15);
    color: #818cf8;
  }

  .rop-badge.training-exists {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
  }

  .rop-badge.repeat {
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
  }

  .rop-weakness-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .rop-btn-primary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    background: #BEFF1D;
    border: none;
    border-radius: 8px;
    color: #1A1F2C;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .rop-btn-primary:hover:not(:disabled) {
    background: #d4ff4d;
    transform: translateY(-1px);
  }

  .rop-btn-primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    transform: none;
  }

  .rop-btn-secondary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    color: #fff;
    font-size: 13px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .rop-btn-secondary:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.12);
  }

  .rop-btn-secondary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .rop-progress-bar-container {
    height: 6px;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 3px;
    overflow: hidden;
    margin-top: 10px;
    margin-bottom: 6px;
  }

  .rop-progress-bar {
    height: 100%;
    background: linear-gradient(90deg, #BEFF1D 0%, #9EE000 100%);
    border-radius: 3px;
    transition: width 0.3s ease;
  }

  .rop-progress-text {
    font-size: 12px;
    color: #787B84;
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .rop-evidence-toggle {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 0;
    background: none;
    border: none;
    color: #787B84;
    font-size: 12px;
    cursor: pointer;
    transition: color 0.2s ease;
  }

  .rop-evidence-toggle:hover {
    color: #BEFF1D;
  }

  .rop-evidence-list {
    margin-top: 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rop-evidence-card {
    padding: 12px 14px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.04);
  }

  .rop-evidence-header {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 8px;
  }

  .rop-evidence-call-link {
    font-size: 13px;
    font-weight: 600;
    color: #6366f1;
    text-decoration: none;
  }

  .rop-evidence-call-link:hover {
    text-decoration: underline;
  }

  .rop-evidence-score {
    font-size: 11px;
    font-weight: 600;
    padding: 2px 8px;
    border-radius: 4px;
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
  }

  .rop-evidence-section {
    margin-bottom: 8px;
  }

  .rop-evidence-section:last-child {
    margin-bottom: 0;
  }

  .rop-evidence-section-title {
    font-size: 11px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.3px;
    margin-bottom: 4px;
  }

  .rop-evidence-quote {
    font-size: 13px;
    color: #9ca3af;
    line-height: 1.5;
    padding-left: 10px;
    border-left: 2px solid rgba(255, 255, 255, 0.08);
    margin-bottom: 4px;
  }

  .rop-evidence-tip {
    font-size: 13px;
    color: #a5b4fc;
    line-height: 1.5;
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }

  .rop-evidence-tip::before {
    content: '';
    display: none;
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

  /* Confirm Modal */
  .rop-modal-overlay {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.6);
    backdrop-filter: blur(4px);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  }

  .rop-modal {
    background: linear-gradient(180deg, #1E2333 0%, #1A1F2C 100%);
    border-radius: 20px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    padding: 28px;
    width: 100%;
    max-width: 480px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  .rop-modal-title {
    font-size: 18px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 20px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .rop-modal-info {
    padding: 14px 16px;
    background: rgba(0, 0, 0, 0.25);
    border-radius: 10px;
    margin-bottom: 20px;
  }

  .rop-modal-info-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 0;
  }

  .rop-modal-info-label {
    font-size: 13px;
    color: #787B84;
  }

  .rop-modal-info-value {
    font-size: 13px;
    font-weight: 600;
    color: #fff;
  }

  .rop-modal-options {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 24px;
  }

  .rop-modal-option {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 10px;
    cursor: pointer;
    transition: background 0.2s ease;
  }

  .rop-modal-option:hover {
    background: rgba(0, 0, 0, 0.3);
  }

  .rop-modal-checkbox {
    width: 20px;
    height: 20px;
    border-radius: 6px;
    border: 2px solid rgba(255, 255, 255, 0.25);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.2s ease;
  }

  .rop-modal-checkbox.checked {
    background: #BEFF1D;
    border-color: #BEFF1D;
  }

  .rop-modal-option-text {
    font-size: 14px;
    color: #fff;
    flex: 1;
  }

  .rop-modal-option-hint {
    font-size: 12px;
    color: #787B84;
  }

  .rop-modal-actions {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
  }

  .rop-modal-cancel {
    padding: 10px 20px;
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: background 0.2s ease;
  }

  .rop-modal-cancel:hover {
    background: rgba(255, 255, 255, 0.12);
  }

  .rop-modal-confirm {
    padding: 10px 20px;
    background: #BEFF1D;
    border: none;
    border-radius: 10px;
    color: #1A1F2C;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: 6px;
    transition: all 0.2s ease;
  }

  .rop-modal-confirm:hover:not(:disabled) {
    background: #d4ff4d;
  }

  .rop-modal-confirm:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .rop-loading-spinner {
    animation: rop-spin 1s linear infinite;
  }

  @keyframes rop-spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }

  @media (max-width: 768px) {
    .rop-header {
      flex-direction: column;
      align-items: flex-start;
    }

    .rop-card-header {
      padding: 16px;
    }

    .rop-card-body {
      padding: 0 16px 16px 16px;
    }

    .rop-weakness-header {
      flex-direction: column;
      align-items: flex-start;
    }

    .rop-weakness-actions {
      width: 100%;
    }

    .rop-btn-primary,
    .rop-btn-secondary {
      flex: 1;
      justify-content: center;
    }
  }
`;

const getInitials = (name) => {
  if (!name) return '?';
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
};

const getScoreColor = (score) => {
  if (score < 50) return '#ef4444';
  if (score < 70) return '#f59e0b';
  return '#10b981';
};

const RopRecommendations = ({ selectedTeam }) => {
  const { t } = useTranslation();

  const [days, setDays] = useState(90);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Collapsed state per operator (true = collapsed)
  const [collapsedOps, setCollapsedOps] = useState({});
  // Evidence expanded state per weakness key
  const [expandedEvidence, setExpandedEvidence] = useState({});

  // Generating state: { [weaknessKey]: { taskId, progress, message, status } }
  const [generatingMap, setGeneratingMap] = useState({});

  // Confirm modal state
  const [confirmModal, setConfirmModal] = useState(null);
  const [modalAssignAll, setModalAssignAll] = useState(true);
  const [modalIncludeAudio, setModalIncludeAudio] = useState(true);
  const [modalIncludeVideo, setModalIncludeVideo] = useState(false);

  const pollIntervalsRef = useRef({});

  // Build a unique key for a weakness
  const getWeaknessKey = (operatorId, weakness) => {
    const suffix = weakness.category_id
      ? `cat_${weakness.category_id}`
      : `block_${weakness.block}`;
    return `${operatorId}_${suffix}`;
  };

  // Fetch recommendations
  const fetchRecommendations = useCallback(async () => {
    if (!selectedTeam?.id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await getRopRecommendations(selectedTeam.id, days);
      setData(result);
    } catch (err) {
      console.error('Error fetching ROP recommendations:', err);
      setError(typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : err?.message || 'Failed to load recommendations');
    } finally {
      setLoading(false);
    }
  }, [selectedTeam?.id, days]);

  useEffect(() => {
    fetchRecommendations();
  }, [fetchRecommendations]);

  // Restore active tasks after page load/refresh
  useEffect(() => {
    const restoreActiveTasks = async () => {
      try {
        const result = await getActiveRecommendationTasks();
        const tasks = result?.tasks || [];
        if (tasks.length === 0) return;

        const restoredMap = {};
        for (const task of tasks) {
          // Build weakness key from task metadata
          const suffix = task.category_id
            ? `cat_${task.category_id}`
            : `block_${task.block}`;
          // Try each operator_id to find matching key
          for (const opId of (task.operator_ids || [])) {
            const weaknessKey = `${opId}_${suffix}`;
            restoredMap[weaknessKey] = {
              taskId: task.task_id,
              progress: task.progress || 0,
              message: task.progress_message || '',
              status: task.status,
            };
            startPolling(weaknessKey, task.task_id);
          }
        }
        if (Object.keys(restoredMap).length > 0) {
          setGeneratingMap((prev) => ({ ...prev, ...restoredMap }));
        }
      } catch (err) {
        // Silent fail — not critical
        console.warn('Could not restore active tasks:', err);
      }
    };
    restoreActiveTasks();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cleanup poll intervals on unmount
  useEffect(() => {
    const intervals = pollIntervalsRef.current;
    return () => {
      Object.values(intervals).forEach((intervalId) => {
        clearInterval(intervalId);
      });
    };
  }, []);

  // Toggle operator collapse
  const toggleOperator = (operatorId) => {
    setCollapsedOps((prev) => ({
      ...prev,
      [operatorId]: !prev[operatorId],
    }));
  };

  // Toggle evidence expansion
  const toggleEvidence = (weaknessKey) => {
    setExpandedEvidence((prev) => ({
      ...prev,
      [weaknessKey]: !prev[weaknessKey],
    }));
  };

  // Open confirm modal
  const openConfirmModal = (operator, weakness, action) => {
    const weaknessKey = getWeaknessKey(operator.operator_id, weakness);
    setConfirmModal({ operator, weakness, weaknessKey, action });
    setModalAssignAll(weakness.affected_count > 1);
    setModalIncludeAudio(data?.audio_available !== false);
    setModalIncludeVideo(false);
  };

  const closeConfirmModal = () => {
    setConfirmModal(null);
  };

  // Start polling for a task
  const startPolling = (weaknessKey, taskId) => {
    // Clear any existing interval for this key
    if (pollIntervalsRef.current[weaknessKey]) {
      clearInterval(pollIntervalsRef.current[weaknessKey]);
    }

    pollIntervalsRef.current[weaknessKey] = setInterval(async () => {
      try {
        const taskStatus = await getRopRecommendationTaskStatus(taskId);

        setGeneratingMap((prev) => ({
          ...prev,
          [weaknessKey]: {
            taskId,
            progress: taskStatus.progress || 0,
            message: taskStatus.progress_message || '',
            status: taskStatus.status,
          },
        }));

        if (taskStatus.status === 'completed' || taskStatus.status === 'failed') {
          clearInterval(pollIntervalsRef.current[weaknessKey]);
          delete pollIntervalsRef.current[weaknessKey];

          if (taskStatus.status === 'completed') {
            // Refresh data to pick up the new training
            setTimeout(() => fetchRecommendations(), 1500);
          }
        }
      } catch (err) {
        console.error('Error polling task status:', err);
      }
    }, 3000);
  };

  // Handle confirm action (create or assign)
  const handleConfirm = async () => {
    if (!confirmModal) return;

    const { operator, weakness, weaknessKey, action } = confirmModal;

    closeConfirmModal();

    setGeneratingMap((prev) => ({
      ...prev,
      [weaknessKey]: {
        taskId: null,
        progress: 0,
        message: t('rop.starting', 'Starting...'),
        status: 'pending',
      },
    }));

    try {
      // Build operator_ids list
      // operator has operator_id, affected_operators have id
      let operatorIds = [operator.operator_id];
      if (modalAssignAll && weakness.affected_operators?.length > 1) {
        operatorIds = [operator.operator_id, ...weakness.affected_operators.map(op => op.id)].filter(Boolean);
      }

      const payload = {
        operator_ids: operatorIds,
        weakness_type: weakness.type,
        block: weakness.block || null,
        category_id: weakness.category_id || null,
        category_name: weakness.category_name || null,
        operator_score: weakness.operator_score || null,
        operator_pct: weakness.operator_pct || null,
        team_avg_pct: weakness.team_avg_pct || null,
        max_possible: weakness.max_possible || null,
        gap_pct: weakness.gap_pct || null,
        call_ids: weakness.call_ids || [],
        generate_audio: modalIncludeAudio,
        generate_video: modalIncludeVideo,
        previous_training_id: weakness.previous_training_id || null,
      };

      if (action === 'assign' && weakness.existing_training_id) {
        payload.existing_training_id = weakness.existing_training_id;
      }

      const response = await approveRopRecommendation(selectedTeam.id, payload);

      if (response?.task_id) {
        setGeneratingMap((prev) => ({
          ...prev,
          [weaknessKey]: {
            taskId: response.task_id,
            progress: 0,
            message: t('rop.generationQueued', 'Queued for generation...'),
            status: 'running',
          },
        }));
        startPolling(weaknessKey, response.task_id);
      } else {
        // No task (immediate assign), refresh
        setGeneratingMap((prev) => {
          const next = { ...prev };
          delete next[weaknessKey];
          return next;
        });
        fetchRecommendations();
      }
    } catch (err) {
      console.error('Error approving recommendation:', err);
      setGeneratingMap((prev) => ({
        ...prev,
        [weaknessKey]: {
          taskId: null,
          progress: 0,
          message: typeof err?.response?.data?.detail === 'string' ? err.response.data.detail : err?.message || 'Failed',
          status: 'failed',
        },
      }));
    }
  };

  // Render evidence card
  const renderEvidenceCard = (ev, idx) => (
    <div key={idx} className="rop-evidence-card">
      <div className="rop-evidence-header">
        <a
          href={`/calls?call_id=${ev.call_id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rop-evidence-call-link"
        >
          Call #{ev.call_id}
        </a>
        <span className="rop-evidence-score">
          {ev.score}/5
        </span>
      </div>

      {ev.evidence_quotes?.length > 0 && (
        <div className="rop-evidence-section">
          <div className="rop-evidence-section-title">
            {t('rop.quotes', 'Quotes')}
          </div>
          {ev.evidence_quotes.map((q, qi) => (
            <div key={qi} className="rop-evidence-quote">{q}</div>
          ))}
        </div>
      )}

      {ev.coaching_tips?.length > 0 && (
        <div className="rop-evidence-section">
          <div className="rop-evidence-section-title">
            {t('rop.coachingTips', 'Coaching Tips')}
          </div>
          {ev.coaching_tips.map((tip, ti) => (
            <div key={ti} className="rop-evidence-tip">
              <IconifyIcon icon="solar:lightbulb-bold" width={14} style={{ color: '#f59e0b', flexShrink: 0, marginTop: 2 }} />
              <span>{tip}</span>
            </div>
          ))}
        </div>
      )}

      {ev.recommendations?.length > 0 && (
        <div className="rop-evidence-section">
          <div className="rop-evidence-section-title">
            {t('rop.recommendations', 'Recommendations')}
          </div>
          {ev.recommendations.map((rec, ri) => (
            <div key={ri} className="rop-evidence-tip">
              <IconifyIcon icon="solar:star-bold" width={14} style={{ color: '#BEFF1D', flexShrink: 0, marginTop: 2 }} />
              <span>{rec}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  // Render weakness row
  const renderWeakness = (operator, weakness) => {
    const weaknessKey = getWeaknessKey(operator.operator_id, weakness);
    const gen = generatingMap[weaknessKey];
    const isGenerating = gen && (gen.status === 'pending' || gen.status === 'running');
    const evidenceExpanded = expandedEvidence[weaknessKey];
    const blockIcon = BLOCK_ICONS[weakness.block] || 'solar:question-circle-bold';
    const evidenceCount = weakness.evidence?.length || 0;

    return (
      <div key={weaknessKey} className="rop-weakness-item">
        <div className="rop-weakness-top">
          <div className="rop-weakness-icon">
            <IconifyIcon icon={blockIcon} width={18} style={{ color: '#787B84' }} />
          </div>

          <div className="rop-weakness-content">
            {/* Name + Scores */}
            <div className="rop-weakness-header">
              <span className="rop-weakness-name">
                {weakness.block_name_ru || weakness.category_name || weakness.block}
              </span>

              <div className="rop-weakness-scores">
                <span className="rop-score-operator">{weakness.operator_pct}%</span>
                <span className="rop-score-separator">vs</span>
                <span className="rop-score-team">{weakness.team_avg_pct}%</span>
                <span className="rop-gap-badge">
                  <IconifyIcon icon="solar:arrow-down-bold" width={10} />
                  -{weakness.gap_pct}%
                </span>
              </div>
            </div>

            {/* Badges */}
            <div className="rop-weakness-badges">
              {weakness.is_repeat && (
                <span className="rop-badge repeat">
                  <IconifyIcon icon="solar:restart-bold" width={12} />
                  {t('rop.repeatRecommendation', 'Repeat')}
                </span>
              )}
              {weakness.affected_count > 1 && (
                <span className="rop-badge affected">
                  <IconifyIcon icon="solar:users-group-rounded-bold" width={12} />
                  {t('rop.affectedOperators', '{{count}} operators', { count: weakness.affected_count })}
                </span>
              )}
              {weakness.existing_training_id && (
                <span className="rop-badge training-exists">
                  <IconifyIcon icon="solar:check-circle-bold" width={12} />
                  {t('rop.trainingExists', 'Training exists')}
                </span>
              )}
            </div>

            {/* Actions */}
            {isGenerating ? (
              <div>
                <div className="rop-progress-bar-container">
                  <div
                    className="rop-progress-bar"
                    style={{ width: `${gen.progress || 0}%` }}
                  />
                </div>
                <div className="rop-progress-text">
                  <IconifyIcon icon="solar:refresh-linear" width={12} className="rop-loading-spinner" />
                  {gen.progress > 0 && <span>{gen.progress}%</span>}
                  <span>{gen.message}</span>
                </div>
              </div>
            ) : gen?.status === 'failed' ? (
              <div style={{ fontSize: 13, color: '#ef4444', marginBottom: 8 }}>
                <IconifyIcon icon="solar:danger-triangle-bold" width={14} style={{ marginRight: 4 }} />
                {gen.message || t('rop.generationFailed', 'Generation failed')}
              </div>
            ) : gen?.status === 'completed' ? (
              <div style={{ fontSize: 13, color: '#22c55e', marginBottom: 8 }}>
                <IconifyIcon icon="solar:check-circle-bold" width={14} style={{ marginRight: 4 }} />
                {t('rop.generationCompleted', 'Training created successfully')}
              </div>
            ) : (
              <div className="rop-weakness-actions">
                {weakness.existing_training_id ? (
                  <button
                    className="rop-btn-secondary"
                    onClick={() => openConfirmModal(operator, weakness, 'assign')}
                  >
                    <IconifyIcon icon="solar:user-plus-bold" width={14} />
                    {t('rop.assign', 'Assign')}
                  </button>
                ) : (
                  <button
                    className="rop-btn-primary"
                    onClick={() => openConfirmModal(operator, weakness, 'create')}
                  >
                    <IconifyIcon icon="solar:magic-stick-3-bold" width={14} />
                    {t('rop.createTraining', 'Create Training')}
                  </button>
                )}
              </div>
            )}

            {/* Evidence toggle */}
            {evidenceCount > 0 && (
              <>
                <button
                  className="rop-evidence-toggle"
                  onClick={() => toggleEvidence(weaknessKey)}
                >
                  <IconifyIcon
                    icon="solar:alt-arrow-down-linear"
                    width={14}
                    style={{
                      transition: 'transform 0.2s ease',
                      transform: evidenceExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                    }}
                  />
                  {t('rop.callExamples', 'Call examples ({{count}})', { count: evidenceCount })}
                </button>

                {evidenceExpanded && (
                  <div className="rop-evidence-list">
                    {weakness.evidence.map((ev, idx) => renderEvidenceCard(ev, idx))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  // Render operator card
  const renderOperatorCard = (operator) => {
    const isCollapsed = collapsedOps[operator.operator_id] === true;
    const weaknessCount = operator.weaknesses?.length || 0;

    return (
      <div key={operator.operator_id} className="rop-operator-card">
        <div
          className="rop-card-header"
          onClick={() => toggleOperator(operator.operator_id)}
        >
          <div className="rop-avatar">
            {getInitials(operator.operator_name)}
          </div>

          <div className="rop-operator-info">
            <div className="rop-operator-name">
              {operator.responsible_user_id ? (
                <a
                  href={`/calls?operator_id=${operator.responsible_user_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                >
                  {operator.operator_name}
                </a>
              ) : (
                operator.operator_name
              )}
            </div>
            <div className="rop-operator-meta">
              <span className="rop-meta-item" style={{ color: getScoreColor(operator.avg_total) }}>
                <IconifyIcon icon="solar:chart-bold" width={14} />
                {operator.avg_total}/100
              </span>
              <span className="rop-meta-item">
                <IconifyIcon icon="solar:phone-calling-rounded-linear" width={14} />
                {operator.calls_count} {t('rop.calls', 'calls')}
              </span>
              <span className="rop-meta-item" style={{ color: weaknessCount > 0 ? '#ef4444' : '#10b981' }}>
                <IconifyIcon icon="solar:danger-triangle-linear" width={14} />
                {weaknessCount} {t('rop.weaknesses', 'weaknesses')}
              </span>
            </div>
          </div>

          <IconifyIcon
            icon="solar:alt-arrow-down-linear"
            width={20}
            className={`rop-collapse-icon ${isCollapsed ? 'collapsed' : ''}`}
          />
        </div>

        {!isCollapsed && weaknessCount > 0 && (
          <div className="rop-card-body">
            {operator.weaknesses.map((w) => renderWeakness(operator, w))}
          </div>
        )}
      </div>
    );
  };

  // Render loading
  if (loading) {
    return (
      <>
        <style>{styles}</style>
        <div className="rop-container">
          <div className="rop-empty-state">
            <IconifyIcon
              icon="solar:refresh-linear"
              width={32}
              className="rop-loading-spinner"
              style={{ color: '#BEFF1D', marginBottom: 16 }}
            />
            <div className="rop-empty-text">{t('common.loading', 'Loading...')}</div>
          </div>
        </div>
      </>
    );
  }

  const operators = data?.operators || [];

  return (
    <>
      <style>{styles}</style>

      <div className="rop-container">
        {/* Header */}
        <div className="rop-header">
          <div className="rop-title">
            <IconifyIcon icon="solar:lightbulb-bolt-bold-duotone" width={28} style={{ color: '#BEFF1D' }} />
            {t('rop.title', 'Recommendations')}
          </div>

          <div className="rop-period-buttons">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                className={`rop-period-btn ${days === opt.value ? 'active' : ''}`}
                onClick={() => setDays(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="rop-empty-state" style={{ marginBottom: 20 }}>
            <div className="rop-empty-icon">
              <IconifyIcon icon="solar:danger-triangle-linear" width={40} style={{ color: '#ef4444' }} />
            </div>
            <div className="rop-empty-title">{t('common.error', 'Error')}</div>
            <div className="rop-empty-text">{error}</div>
          </div>
        )}

        {/* Empty state */}
        {!error && operators.length === 0 && (
          <div className="rop-empty-state">
            <div className="rop-empty-icon">
              <IconifyIcon icon="solar:check-circle-bold" width={40} style={{ color: '#BEFF1D' }} />
            </div>
            <div className="rop-empty-title">
              {t('rop.allGood', 'All operators performing well')}
            </div>
            <div className="rop-empty-text">
              {t('rop.allGoodDesc', 'No significant weaknesses detected in the selected period.')}
            </div>
          </div>
        )}

        {/* Operator cards */}
        {operators.map((op) => renderOperatorCard(op))}
      </div>

      {/* Confirm Modal */}
      {confirmModal && (
        <div className="rop-modal-overlay" onClick={closeConfirmModal}>
          <div className="rop-modal" onClick={(e) => e.stopPropagation()}>
            <div className="rop-modal-title">
              <IconifyIcon
                icon={confirmModal.action === 'create' ? 'solar:magic-stick-3-bold' : 'solar:user-plus-bold'}
                width={22}
                style={{ color: '#BEFF1D' }}
              />
              {confirmModal.action === 'create'
                ? t('rop.confirmCreate', 'Create Training')
                : t('rop.confirmAssign', 'Assign Training')}
            </div>

            <div className="rop-modal-info">
              <div className="rop-modal-info-row">
                <span className="rop-modal-info-label">{t('rop.operator', 'Operator')}</span>
                <span className="rop-modal-info-value">{confirmModal.operator.operator_name}</span>
              </div>
              <div className="rop-modal-info-row">
                <span className="rop-modal-info-label">{t('rop.weakness', 'Weakness')}</span>
                <span className="rop-modal-info-value">
                  {confirmModal.weakness.block_name_ru || confirmModal.weakness.category_name || confirmModal.weakness.block}
                </span>
              </div>
              <div className="rop-modal-info-row">
                <span className="rop-modal-info-label">{t('rop.gap', 'Gap')}</span>
                <span className="rop-modal-info-value" style={{ color: '#ef4444' }}>
                  -{confirmModal.weakness.gap_pct}%
                </span>
              </div>
            </div>

            {confirmModal.weakness.is_repeat && (
              <div style={{
                padding: '12px 16px',
                background: 'rgba(245, 158, 11, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.2)',
                borderRadius: 10,
                marginBottom: 20,
                fontSize: 13,
                color: '#f59e0b',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}>
                <IconifyIcon icon="solar:restart-bold" width={16} />
                {t('rop.repeatNote', 'A new course will be created based on recent calls (old course will be archived)')}
              </div>
            )}

            {(modalIncludeVideo || modalIncludeAudio) && (
              <div style={{
                padding: '10px 16px',
                background: 'rgba(99, 102, 241, 0.1)',
                borderRadius: 10,
                marginBottom: 20,
                fontSize: 12,
                color: '#818cf8',
              }}>
                {modalIncludeVideo
                  ? t('rop.videoEstimate', 'Video generation takes ~15-20 minutes')
                  : t('rop.audioEstimate', 'Audio generation takes ~5-10 minutes')
                }
              </div>
            )}

            <div className="rop-modal-options">
              {/* Assign to all affected */}
              {confirmModal.weakness.affected_count > 1 && (
                <div
                  className="rop-modal-option"
                  onClick={() => setModalAssignAll(!modalAssignAll)}
                >
                  <div className={`rop-modal-checkbox ${modalAssignAll ? 'checked' : ''}`}>
                    {modalAssignAll && (
                      <IconifyIcon icon="solar:check-bold" width={12} style={{ color: '#1A1F2C' }} />
                    )}
                  </div>
                  <div>
                    <div className="rop-modal-option-text">
                      {t('rop.assignToAll', 'Assign to all {{count}} affected operators', {
                        count: confirmModal.weakness.affected_count,
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* Include audio */}
              <div
                className="rop-modal-option"
                onClick={() => setModalIncludeAudio(!modalIncludeAudio)}
              >
                <div className={`rop-modal-checkbox ${modalIncludeAudio ? 'checked' : ''}`}>
                  {modalIncludeAudio && (
                    <IconifyIcon icon="solar:check-bold" width={12} style={{ color: '#1A1F2C' }} />
                  )}
                </div>
                <div>
                  <div className="rop-modal-option-text">
                    {t('rop.includeAudio', 'Include audio')}
                  </div>
                  <div className="rop-modal-option-hint">~5-10 min</div>
                </div>
              </div>

              {/* Include video */}
              <div
                className="rop-modal-option"
                onClick={() => setModalIncludeVideo(!modalIncludeVideo)}
              >
                <div className={`rop-modal-checkbox ${modalIncludeVideo ? 'checked' : ''}`}>
                  {modalIncludeVideo && (
                    <IconifyIcon icon="solar:check-bold" width={12} style={{ color: '#1A1F2C' }} />
                  )}
                </div>
                <div>
                  <div className="rop-modal-option-text">
                    {t('rop.includeVideo', 'Include video')}
                  </div>
                  <div className="rop-modal-option-hint">~5-10 min</div>
                </div>
              </div>
            </div>

            <div className="rop-modal-actions">
              <button className="rop-modal-cancel" onClick={closeConfirmModal}>
                {t('common.cancel', 'Cancel')}
              </button>
              <button className="rop-modal-confirm" onClick={handleConfirm}>
                <IconifyIcon
                  icon={confirmModal.action === 'create' ? 'solar:magic-stick-3-bold' : 'solar:user-plus-bold'}
                  width={16}
                />
                {confirmModal.action === 'create'
                  ? t('rop.createTraining', 'Create Training')
                  : t('rop.assign', 'Assign')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default RopRecommendations;
