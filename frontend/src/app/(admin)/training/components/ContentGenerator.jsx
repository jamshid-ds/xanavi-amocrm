import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import {
  getLowScoreCalls,
  getNotebookLMStatus,
  generateTrainingContent,
  getGenerationTaskStatus,
  getTrainingTypes,
  getObjectionCategories
} from '@/services/api';

const styles = `
  .generator-container {
    padding: 0 20px;
    margin-top: 20px;
  }

  .generator-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 24px;
    flex-wrap: wrap;
    gap: 16px;
  }

  .generator-title {
    font-size: 24px;
    font-weight: 700;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .status-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 14px;
    border-radius: 20px;
    font-size: 13px;
    font-weight: 500;
  }

  .status-badge.available {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
    border: 1px solid rgba(34, 197, 94, 0.3);
  }

  .status-badge.unavailable {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
    border: 1px solid rgba(239, 68, 68, 0.3);
  }

  .generator-grid {
    display: grid;
    grid-template-columns: 1fr 380px;
    gap: 24px;
  }

  @media (max-width: 1200px) {
    .generator-grid {
      grid-template-columns: 1fr;
    }
  }

  .panel {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 24px;
  }

  .panel-title {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 20px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .filter-row {
    display: flex;
    gap: 12px;
    margin-bottom: 20px;
    flex-wrap: wrap;
  }

  .filter-select {
    flex: 1;
    min-width: 200px;
    padding: 12px 16px;
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    cursor: pointer;
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24'%3E%3Cpath fill='%23787B84' d='M7 10l5 5 5-5z'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 12px center;
  }

  .filter-select:focus {
    outline: none;
    border-color: rgba(190, 255, 29, 0.5);
  }

  .threshold-input {
    width: 100px;
    padding: 12px 16px;
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
  }

  .calls-list {
    max-height: 400px;
    overflow-y: auto;
    margin-bottom: 16px;
  }

  .call-item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 14px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 10px;
    margin-bottom: 10px;
    cursor: pointer;
    transition: all 0.2s ease;
    border: 1px solid transparent;
  }

  .call-item:hover {
    background: rgba(0, 0, 0, 0.3);
  }

  .call-item.selected {
    border-color: rgba(190, 255, 29, 0.5);
    background: rgba(190, 255, 29, 0.05);
  }

  .call-checkbox {
    width: 20px;
    height: 20px;
    border-radius: 4px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .call-checkbox.checked {
    background: #BEFF1D;
    border-color: #BEFF1D;
  }

  .call-info {
    flex: 1;
    min-width: 0;
  }

  .call-header {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 6px;
    flex-wrap: wrap;
  }

  .call-id {
    font-size: 13px;
    font-weight: 600;
    color: #fff;
  }

  .call-score {
    padding: 2px 8px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 600;
  }

  .call-score.low {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
  }

  .call-score.medium {
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
  }

  .call-category {
    font-size: 12px;
    color: #787B84;
    margin-bottom: 6px;
  }

  .call-preview {
    font-size: 12px;
    color: #9ca3af;
    line-height: 1.4;
    overflow: hidden;
    text-overflow: ellipsis;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .operator-name {
    font-size: 11px;
    color: #6366f1;
  }

  .empty-calls {
    text-align: center;
    padding: 40px 20px;
    color: #787B84;
  }

  .selection-info {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    background: rgba(190, 255, 29, 0.1);
    border-radius: 10px;
    margin-bottom: 16px;
  }

  .selection-count {
    font-size: 14px;
    color: #BEFF1D;
    font-weight: 500;
  }

  .select-all-btn {
    font-size: 13px;
    color: #787B84;
    background: none;
    border: none;
    cursor: pointer;
    text-decoration: underline;
  }

  .select-all-btn:hover {
    color: #fff;
  }

  /* Right Panel - Generation Settings */
  .settings-section {
    margin-bottom: 24px;
  }

  .settings-label {
    font-size: 13px;
    color: #787B84;
    margin-bottom: 8px;
  }

  .training-type-select {
    width: 100%;
    padding: 14px 16px;
    background: rgba(0, 0, 0, 0.3);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    cursor: pointer;
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24'%3E%3Cpath fill='%23787B84' d='M7 10l5 5 5-5z'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 12px center;
  }

  .content-options {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .content-option {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 16px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 10px;
    cursor: pointer;
    transition: all 0.2s ease;
    border: 1px solid transparent;
  }

  .content-option:hover {
    background: rgba(0, 0, 0, 0.3);
  }

  .content-option.selected {
    border-color: rgba(190, 255, 29, 0.5);
    background: rgba(190, 255, 29, 0.05);
  }

  .option-checkbox {
    width: 22px;
    height: 22px;
    border-radius: 6px;
    border: 2px solid rgba(255, 255, 255, 0.3);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .option-checkbox.checked {
    background: #BEFF1D;
    border-color: #BEFF1D;
  }

  .option-info {
    flex: 1;
  }

  .option-title {
    font-size: 14px;
    font-weight: 500;
    color: #fff;
    margin-bottom: 2px;
  }

  .option-desc {
    font-size: 12px;
    color: #787B84;
  }

  .generate-btn {
    width: 100%;
    padding: 16px;
    background: linear-gradient(135deg, #BEFF1D 0%, #9EE000 100%);
    border: none;
    border-radius: 12px;
    color: #0A0B0D;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    transition: all 0.2s ease;
  }

  .generate-btn:hover:not(:disabled) {
    transform: translateY(-2px);
    box-shadow: 0 4px 20px rgba(190, 255, 29, 0.3);
  }

  .generate-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
    transform: none;
  }

  /* Progress Section */
  .progress-section {
    margin-top: 24px;
    padding: 20px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    border: 1px solid rgba(190, 255, 29, 0.2);
  }

  .progress-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .progress-title {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .progress-status {
    font-size: 12px;
    padding: 4px 10px;
    border-radius: 6px;
  }

  .progress-status.running {
    background: rgba(59, 130, 246, 0.15);
    color: #3b82f6;
  }

  .progress-status.completed {
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
  }

  .progress-status.failed {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
  }

  .progress-bar-container {
    height: 8px;
    background: rgba(255, 255, 255, 0.1);
    border-radius: 4px;
    overflow: hidden;
    margin-bottom: 12px;
  }

  .progress-bar {
    height: 100%;
    background: linear-gradient(90deg, #BEFF1D 0%, #9EE000 100%);
    border-radius: 4px;
    transition: width 0.3s ease;
  }

  .progress-message {
    font-size: 13px;
    color: #787B84;
  }

  .progress-result {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid rgba(255, 255, 255, 0.1);
  }

  .result-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    background: rgba(34, 197, 94, 0.1);
    border-radius: 8px;
    margin-bottom: 8px;
  }

  .result-item a {
    color: #22c55e;
    text-decoration: none;
    font-size: 13px;
  }

  .result-item a:hover {
    text-decoration: underline;
  }

  .error-message {
    padding: 12px;
    background: rgba(239, 68, 68, 0.1);
    border-radius: 8px;
    color: #ef4444;
    font-size: 13px;
  }

  .loading-spinner {
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
`;

const ContentGenerator = () => {
  const { t } = useTranslation();

  // State
  const [notebookLMStatus, setNotebookLMStatus] = useState(null);
  const [categories, setCategories] = useState([]);
  const [trainingTypes, setTrainingTypes] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [threshold, setThreshold] = useState(70);
  const [calls, setCalls] = useState([]);
  const [selectedCalls, setSelectedCalls] = useState([]);
  const [selectedTrainingType, setSelectedTrainingType] = useState('');
  const [generateAudio, setGenerateAudio] = useState(true);
  const [generateVideo, setGenerateVideo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingCalls, setLoadingCalls] = useState(false);
  const [error, setError] = useState(null);
  const [generating, setGenerating] = useState(false);
  const [currentTask, setCurrentTask] = useState(null);

  const pollInterval = useRef(null);

  // Load initial data
  useEffect(() => {
    const loadInitialData = async () => {
      setLoading(true);
      setError(null);
      try {
        // Load categories and training types first (these should always work)
        const [categoriesRes, typesRes] = await Promise.all([
          getObjectionCategories(),
          getTrainingTypes()
        ]);

        setCategories(Array.isArray(categoriesRes) ? categoriesRes : (categoriesRes?.categories || []));
        setTrainingTypes(Array.isArray(typesRes) ? typesRes : (typesRes?.training_types || []));

        // Try to load NotebookLM status (may fail if not configured)
        try {
          const statusRes = await getNotebookLMStatus();
          setNotebookLMStatus(statusRes);
        } catch (statusErr) {
          console.warn('NotebookLM status check failed:', statusErr);
          setNotebookLMStatus({ library_installed: false, client_initialized: false });
        }
      } catch (err) {
        console.error('Error loading data:', err);
        setError(err.message || 'Failed to load data');
      } finally {
        setLoading(false);
      }
    };

    loadInitialData();

    return () => {
      if (pollInterval.current) {
        clearInterval(pollInterval.current);
      }
    };
  }, []);

  // Load calls when category or threshold changes
  const loadCalls = useCallback(async () => {
    setLoadingCalls(true);
    try {
      const params = { threshold, limit: 50 };
      if (selectedCategory) {
        params.category_id = selectedCategory;
      }
      const response = await getLowScoreCalls(params);
      setCalls(response || []);
      setSelectedCalls([]);
    } catch (err) {
      console.error('Error loading calls:', err);
      setCalls([]);
    } finally {
      setLoadingCalls(false);
    }
  }, [selectedCategory, threshold]);

  useEffect(() => {
    loadCalls();
  }, [loadCalls]);

  // Toggle call selection
  const toggleCallSelection = (callId) => {
    setSelectedCalls(prev =>
      prev.includes(callId)
        ? prev.filter(id => id !== callId)
        : [...prev, callId]
    );
  };

  // Select/deselect all
  const toggleSelectAll = () => {
    if (selectedCalls.length === calls.length) {
      setSelectedCalls([]);
    } else {
      setSelectedCalls(calls.map(c => c.call_id));
    }
  };

  // Start generation
  const startGeneration = async () => {
    if (!selectedTrainingType || selectedCalls.length === 0) return;
    if (!generateAudio && !generateVideo) return;

    setGenerating(true);

    try {
      const response = await generateTrainingContent({
        training_type_id: parseInt(selectedTrainingType),
        call_ids: selectedCalls,
        language: 'ru',
        generate_audio: generateAudio,
        generate_video: generateVideo
      });

      setCurrentTask({
        task_id: response.task_id,
        status: 'pending',
        progress: 0,
        progress_message: 'Starting...'
      });

      // Start polling
      pollInterval.current = setInterval(async () => {
        try {
          const taskStatus = await getGenerationTaskStatus(response.task_id);
          setCurrentTask(taskStatus);

          if (taskStatus.status === 'completed' || taskStatus.status === 'failed') {
            clearInterval(pollInterval.current);
            pollInterval.current = null;
            setGenerating(false);
          }
        } catch (err) {
          console.error('Error polling task:', err);
        }
      }, 2000);

    } catch (err) {
      console.error('Error starting generation:', err);
      setGenerating(false);
      setCurrentTask({
        status: 'failed',
        error: err.message || 'Failed to start generation'
      });
    }
  };

  const isAvailable = notebookLMStatus?.library_installed && notebookLMStatus?.client_initialized;
  const canGenerate = selectedCalls.length > 0 && selectedTrainingType && (generateAudio || generateVideo) && !generating;

  return (
    <>
      <style>{styles}</style>

      <div className="generator-container">
        {/* Header */}
        <div className="generator-header">
          <div className="generator-title">
            <IconifyIcon icon="solar:magic-stick-3-bold-duotone" width={32} style={{ color: '#BEFF1D' }} />
            {t('training.contentGenerator', 'AI Content Generator')}
          </div>

          {notebookLMStatus && (
            <div className={`status-badge ${isAvailable ? 'available' : 'unavailable'}`}>
              <IconifyIcon
                icon={isAvailable ? 'solar:check-circle-bold' : 'solar:close-circle-bold'}
                width={16}
              />
              {isAvailable
                ? t('training.notebookLMReady', 'NotebookLM Ready')
                : t('training.notebookLMUnavailable', 'NotebookLM Unavailable')
              }
            </div>
          )}
        </div>

        {loading ? (
          <div className="panel" style={{ textAlign: 'center', padding: '60px' }}>
            <IconifyIcon icon="solar:refresh-linear" width={32} className="loading-spinner" style={{ color: '#BEFF1D' }} />
            <p style={{ color: '#787B84', marginTop: '16px' }}>{t('common.loading', 'Loading...')}</p>
          </div>
        ) : error ? (
          <div className="panel" style={{ textAlign: 'center', padding: '60px' }}>
            <IconifyIcon icon="solar:danger-triangle-linear" width={48} style={{ color: '#ef4444', marginBottom: '16px' }} />
            <h3 style={{ color: '#fff', marginBottom: '8px' }}>{t('common.error', 'Error')}</h3>
            <p style={{ color: '#787B84', fontSize: '14px' }}>{error}</p>
          </div>
        ) : !isAvailable ? (
          <div className="panel">
            <div style={{ textAlign: 'center', padding: '40px' }}>
              <IconifyIcon icon="solar:danger-triangle-linear" width={48} style={{ color: '#f59e0b', marginBottom: '16px' }} />
              <h3 style={{ color: '#fff', marginBottom: '8px' }}>{t('training.notebookLMNotConfigured', 'NotebookLM Not Configured')}</h3>
              <p style={{ color: '#787B84', fontSize: '14px', maxWidth: '400px', margin: '0 auto' }}>
                {t('training.notebookLMSetupInstructions', 'Run "pip install notebooklm-py[browser]" and "notebooklm login" to configure.')}
              </p>
              {notebookLMStatus?.note && (
                <p style={{ color: '#6366f1', fontSize: '13px', marginTop: '12px' }}>
                  {notebookLMStatus.note}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="generator-grid">
            {/* Left Panel - Calls Selection */}
            <div className="panel">
              <div className="panel-title">
                <IconifyIcon icon="solar:phone-calling-rounded-bold-duotone" width={22} style={{ color: '#6366f1' }} />
                {t('training.selectCalls', 'Select Calls with Low Scores')}
              </div>

              {/* Filters */}
              <div className="filter-row">
                <select
                  className="filter-select"
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                >
                  <option value="">{t('training.allCategories', 'All Categories')}</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name_ru || cat.name}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  className="threshold-input"
                  value={threshold}
                  onChange={(e) => setThreshold(parseInt(e.target.value) || 70)}
                  min="0"
                  max="100"
                  placeholder="Threshold"
                />
              </div>

              {/* Selection Info */}
              {calls.length > 0 && (
                <div className="selection-info">
                  <span className="selection-count">
                    {t('training.selectedCalls', '{{count}} calls selected', { count: selectedCalls.length })}
                  </span>
                  <button className="select-all-btn" onClick={toggleSelectAll}>
                    {selectedCalls.length === calls.length
                      ? t('training.deselectAll', 'Deselect All')
                      : t('training.selectAll', 'Select All')
                    }
                  </button>
                </div>
              )}

              {/* Calls List */}
              <div className="calls-list">
                {loadingCalls ? (
                  <div className="empty-calls">
                    <IconifyIcon icon="solar:refresh-linear" width={24} className="loading-spinner" />
                  </div>
                ) : calls.length === 0 ? (
                  <div className="empty-calls">
                    <IconifyIcon icon="solar:inbox-linear" width={40} style={{ marginBottom: '12px', opacity: 0.5 }} />
                    <p>{t('training.noLowScoreCalls', 'No calls with scores below {{threshold}}%', { threshold })}</p>
                  </div>
                ) : (
                  calls.map((call, idx) => (
                    <div
                      key={`${call.call_id}-${call.category_id || idx}`}
                      className={`call-item ${selectedCalls.includes(call.call_id) ? 'selected' : ''}`}
                      onClick={() => toggleCallSelection(call.call_id)}
                    >
                      <div className={`call-checkbox ${selectedCalls.includes(call.call_id) ? 'checked' : ''}`}>
                        {selectedCalls.includes(call.call_id) && (
                          <IconifyIcon icon="solar:check-bold" width={14} style={{ color: '#0A0B0D' }} />
                        )}
                      </div>
                      <div className="call-info">
                        <div className="call-header">
                          <span className="call-id">Call #{call.call_id}</span>
                          <span className={`call-score ${call.handling_score < 50 ? 'low' : 'medium'}`}>
                            {call.handling_score}%
                          </span>
                          {call.operator_name && (
                            <span className="operator-name">{call.operator_name}</span>
                          )}
                        </div>
                        <div className="call-category">
                          {call.category_name_ru || call.category_name}
                        </div>
                        {call.transcription_preview && (
                          <div className="call-preview">{call.transcription_preview}</div>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Right Panel - Generation Settings */}
            <div className="panel">
              <div className="panel-title">
                <IconifyIcon icon="solar:settings-bold-duotone" width={22} style={{ color: '#f59e0b' }} />
                {t('training.generationSettings', 'Generation Settings')}
              </div>

              {/* Target Training Type */}
              <div className="settings-section">
                <div className="settings-label">
                  {t('training.targetTrainingType', 'Target Training Type')}
                </div>
                <select
                  className="training-type-select"
                  value={selectedTrainingType}
                  onChange={(e) => setSelectedTrainingType(e.target.value)}
                >
                  <option value="">{t('training.selectTrainingType', 'Select training type...')}</option>
                  {trainingTypes.map(type => (
                    <option key={type.id} value={type.id}>
                      {type.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Content Type Options */}
              <div className="settings-section">
                <div className="settings-label">
                  {t('training.contentTypes', 'Content to Generate')}
                </div>
                <div className="content-options">
                  <div
                    className={`content-option ${generateAudio ? 'selected' : ''}`}
                    onClick={() => setGenerateAudio(!generateAudio)}
                  >
                    <div className={`option-checkbox ${generateAudio ? 'checked' : ''}`}>
                      {generateAudio && (
                        <IconifyIcon icon="solar:check-bold" width={14} style={{ color: '#0A0B0D' }} />
                      )}
                    </div>
                    <div className="option-info">
                      <div className="option-title">
                        <IconifyIcon icon="solar:microphone-2-bold" width={16} style={{ marginRight: '6px' }} />
                        {t('training.audioDialogue', 'Audio Dialogue')}
                      </div>
                      <div className="option-desc">
                        {t('training.audioDialogueDesc', 'Example of correct client-operator conversation')}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`content-option ${generateVideo ? 'selected' : ''}`}
                    onClick={() => setGenerateVideo(!generateVideo)}
                  >
                    <div className={`option-checkbox ${generateVideo ? 'checked' : ''}`}>
                      {generateVideo && (
                        <IconifyIcon icon="solar:check-bold" width={14} style={{ color: '#0A0B0D' }} />
                      )}
                    </div>
                    <div className="option-info">
                      <div className="option-title">
                        <IconifyIcon icon="solar:video-frame-play-vertical-bold" width={16} style={{ marginRight: '6px' }} />
                        {t('training.videoInstruction', 'Video Instruction')}
                      </div>
                      <div className="option-desc">
                        {t('training.videoInstructionDesc', 'Tutorial on objection handling technique')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Generate Button */}
              <button
                className="generate-btn"
                onClick={startGeneration}
                disabled={!canGenerate}
              >
                {generating ? (
                  <>
                    <IconifyIcon icon="solar:refresh-linear" width={18} className="loading-spinner" />
                    {t('training.generating', 'Generating...')}
                  </>
                ) : (
                  <>
                    <IconifyIcon icon="solar:magic-stick-3-bold" width={18} />
                    {t('training.generateContent', 'Generate Content')}
                  </>
                )}
              </button>

              {/* Progress Section */}
              {currentTask && (
                <div className="progress-section">
                  <div className="progress-header">
                    <div className="progress-title">
                      <IconifyIcon
                        icon={currentTask.status === 'completed' ? 'solar:check-circle-bold' : 'solar:hourglass-bold'}
                        width={18}
                        style={{ color: currentTask.status === 'completed' ? '#22c55e' : '#3b82f6' }}
                      />
                      {t('training.generationProgress', 'Generation Progress')}
                    </div>
                    <span className={`progress-status ${currentTask.status}`}>
                      {currentTask.status}
                    </span>
                  </div>

                  <div className="progress-bar-container">
                    <div
                      className="progress-bar"
                      style={{ width: `${currentTask.progress || 0}%` }}
                    />
                  </div>

                  {currentTask.progress_message && (
                    <div className="progress-message">{currentTask.progress_message}</div>
                  )}

                  {currentTask.status === 'completed' && (
                    <div className="progress-result">
                      {currentTask.video_url && (
                        <div className="result-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                            <IconifyIcon icon="solar:video-frame-play-vertical-bold" width={18} style={{ color: '#22c55e' }} />
                            <span style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>{t('training.videoReady', 'Video Ready')}</span>
                          </div>
                          <video controls style={{ width: '100%', borderRadius: 8, marginBottom: 8 }} src={currentTask.video_url} />
                          <a href={currentTask.video_url} download style={{ color: '#22c55e', fontSize: 13, textDecoration: 'none' }}>
                            <IconifyIcon icon="solar:download-minimalistic-bold" width={14} style={{ marginRight: 4 }} />
                            {t('training.downloadVideo', 'Download Video')}
                          </a>
                        </div>
                      )}
                      {currentTask.audio_url && (
                        <div className="result-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                            <IconifyIcon icon="solar:music-note-2-bold" width={18} style={{ color: '#22c55e' }} />
                            <span style={{ color: '#fff', fontSize: 14, fontWeight: 600 }}>{t('training.audioReady', 'Audio Ready')}</span>
                          </div>
                          <audio controls style={{ width: '100%', marginBottom: 8 }} src={currentTask.audio_url} />
                          <a href={currentTask.audio_url} download style={{ color: '#22c55e', fontSize: 13, textDecoration: 'none' }}>
                            <IconifyIcon icon="solar:download-minimalistic-bold" width={14} style={{ marginRight: 4 }} />
                            {t('training.downloadAudio', 'Download Audio')}
                          </a>
                        </div>
                      )}
                    </div>
                  )}

                  {currentTask.status === 'failed' && currentTask.error && (
                    <div className="error-message">
                      <IconifyIcon icon="solar:danger-triangle-bold" width={16} style={{ marginRight: '8px' }} />
                      {currentTask.error}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default ContentGenerator;
