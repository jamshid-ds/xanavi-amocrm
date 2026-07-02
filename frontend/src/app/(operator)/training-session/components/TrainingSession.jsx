import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getOperatorTrainingContent, updateTrainingProgress, completeOperatorTraining } from '@/services/api';

import VideoBlock from './VideoBlock';
import AudioBlock from './AudioBlock';
import TextBlock from './TextBlock';
import InfographicBlock from './InfographicBlock';
import ChecklistBlock from './ChecklistBlock';
import PhrasesBlock from './PhrasesBlock';
import ProgressSidebar from './ProgressSidebar';

const styles = `
  .training-session {
    min-height: 100vh;
    padding: 24px;
    background: linear-gradient(180deg, #0F1219 0%, #1A1F2C 100%);
  }

  .training-container {
    max-width: 1400px;
    margin: 0 auto;
  }

  .training-breadcrumbs {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 24px;
    font-size: 14px;
    color: #787B84;
  }

  .training-breadcrumbs a {
    color: #787B84;
    text-decoration: none;
    transition: color 0.2s ease;
  }

  .training-breadcrumbs a:hover {
    color: #BEFF1D;
  }

  .training-breadcrumbs span {
    color: #fff;
  }

  .training-header {
    margin-bottom: 32px;
  }

  .training-title {
    font-size: 28px;
    font-weight: 700;
    color: #fff;
    margin-bottom: 8px;
  }

  .training-description {
    font-size: 15px;
    color: #a0a3ab;
    line-height: 1.6;
    max-width: 800px;
  }

  .training-meta {
    display: flex;
    align-items: center;
    gap: 20px;
    margin-top: 16px;
    flex-wrap: wrap;
  }

  .training-meta-item {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    color: #787B84;
  }

  .training-content {
    display: grid;
    grid-template-columns: 1fr 320px;
    gap: 24px;
    align-items: start;
  }

  .training-blocks {
    display: flex;
    flex-direction: column;
  }

  .training-navigation {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 20px 24px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.8) 0%, rgba(26, 31, 44, 0.6) 100%);
    backdrop-filter: blur(10px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    margin-top: 24px;
  }

  .nav-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 20px;
    background: rgba(255, 255, 255, 0.1);
    border: none;
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .nav-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.15);
  }

  .nav-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .nav-progress {
    font-size: 14px;
    color: #787B84;
  }

  .complete-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    padding: 16px 24px;
    background: #BEFF1D;
    border: none;
    border-radius: 12px;
    color: #1A1F2C;
    font-size: 16px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
    margin-top: 24px;
  }

  .complete-btn:hover:not(:disabled) {
    background: #d4ff4d;
    transform: translateY(-2px);
  }

  .complete-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
    transform: none;
  }

  .loading-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 60vh;
    gap: 16px;
  }

  .loading-spinner {
    width: 48px;
    height: 48px;
    border: 3px solid rgba(190, 255, 29, 0.2);
    border-top-color: #BEFF1D;
    border-radius: 50%;
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .loading-text {
    color: #787B84;
    font-size: 14px;
  }

  .error-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-height: 60vh;
    gap: 16px;
    text-align: center;
  }

  .error-icon {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: rgba(239, 68, 68, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .error-title {
    font-size: 20px;
    font-weight: 600;
    color: #fff;
  }

  .error-message {
    color: #a0a3ab;
    font-size: 14px;
    max-width: 400px;
  }

  .back-btn {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 12px 24px;
    background: rgba(255, 255, 255, 0.1);
    border: none;
    border-radius: 10px;
    color: #fff;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
    margin-top: 16px;
  }

  .back-btn:hover {
    background: rgba(255, 255, 255, 0.15);
  }

  @media (max-width: 1024px) {
    .training-content {
      grid-template-columns: 1fr;
    }

    .training-sidebar {
      order: -1;
    }
  }

  @media (max-width: 768px) {
    .training-session {
      padding: 16px;
    }

    .training-title {
      font-size: 22px;
    }

    .training-navigation {
      flex-direction: column;
      gap: 16px;
    }

    .nav-btn {
      width: 100%;
      justify-content: center;
    }
  }
`;

const TrainingSession = () => {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const blockRefs = useRef({});

  const [training, setTraining] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [currentBlockIndex, setCurrentBlockIndex] = useState(0);
  const [completedBlocks, setCompletedBlocks] = useState([]);
  const [checklistState, setChecklistState] = useState({});
  const [completing, setCompleting] = useState(false);

  useEffect(() => {
    loadTraining();
  }, [id]);

  const loadTraining = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getOperatorTrainingContent(id);
      setTraining(response);

      // Restore progress
      if (response.progress) {
        setCompletedBlocks(response.progress.completed_blocks || []);
        setChecklistState(response.progress.checklist_state || {});

        // Set current block index
        if (response.progress.current_block && response.content_blocks) {
          const idx = response.content_blocks.findIndex(
            b => b.id === response.progress.current_block
          );
          if (idx >= 0) {
            setCurrentBlockIndex(idx);
          }
        }
      }
    } catch (err) {
      console.error('Error loading training:', err);
      setError(err.response?.data?.detail || 'Failed to load training content');
    } finally {
      setLoading(false);
    }
  };

  const saveProgress = async (blockId, newChecklistState = null) => {
    try {
      await updateTrainingProgress(id, {
        block_id: blockId,
        checklist_state: newChecklistState || checklistState
      });
    } catch (err) {
      console.error('Error saving progress:', err);
    }
  };

  const handleBlockComplete = async (blockId) => {
    if (!completedBlocks.includes(blockId)) {
      const newCompleted = [...completedBlocks, blockId];
      setCompletedBlocks(newCompleted);
      await saveProgress(blockId);
    }
  };

  const handleChecklistChange = async (newState) => {
    setChecklistState(newState);
    const currentBlock = training?.content_blocks?.[currentBlockIndex];
    if (currentBlock) {
      await saveProgress(currentBlock.id, newState);
    }
  };

  const handleBlockClick = (blockId) => {
    const idx = training?.content_blocks?.findIndex(b => b.id === blockId);
    if (idx >= 0) {
      setCurrentBlockIndex(idx);
      // Scroll to block
      if (blockRefs.current[blockId]) {
        blockRefs.current[blockId].scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handlePrevious = () => {
    if (currentBlockIndex > 0) {
      const newIndex = currentBlockIndex - 1;
      setCurrentBlockIndex(newIndex);
      const block = training?.content_blocks?.[newIndex];
      if (block && blockRefs.current[block.id]) {
        blockRefs.current[block.id].scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleNext = async () => {
    const currentBlock = training?.content_blocks?.[currentBlockIndex];
    if (currentBlock) {
      await handleBlockComplete(currentBlock.id);
    }

    if (currentBlockIndex < (training?.content_blocks?.length || 0) - 1) {
      const newIndex = currentBlockIndex + 1;
      setCurrentBlockIndex(newIndex);
      const block = training?.content_blocks?.[newIndex];
      if (block && blockRefs.current[block.id]) {
        blockRefs.current[block.id].scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleComplete = async () => {
    try {
      setCompleting(true);

      // Mark last block as complete
      const lastBlock = training?.content_blocks?.[training.content_blocks.length - 1];
      if (lastBlock && !completedBlocks.includes(lastBlock.id)) {
        await handleBlockComplete(lastBlock.id);
      }

      // Complete training with score based on checklist completion
      const allBlocks = training?.content_blocks || [];
      const score = allBlocks.length > 0 ? Math.round(completedBlocks.length / allBlocks.length * 100) : 0;
      await completeOperatorTraining(id, score);

      // Navigate back to dashboard
      navigate('/operator/training', {
        state: { completed: true, trainingName: training.training_name }
      });
    } catch (err) {
      console.error('Error completing training:', err);
    } finally {
      setCompleting(false);
    }
  };

  const renderBlock = (block) => {
    const isCompleted = completedBlocks.includes(block.id);
    const props = {
      block,
      isCompleted,
      onComplete: () => handleBlockComplete(block.id)
    };

    const blockElement = (() => {
      switch (block.type) {
        case 'video':
          return <VideoBlock {...props} />;
        case 'audio':
          return <AudioBlock {...props} />;
        case 'text':
          return <TextBlock {...props} />;
        case 'infographic':
          return <InfographicBlock {...props} />;
        case 'checklist':
          return (
            <ChecklistBlock
              {...props}
              checklistState={checklistState}
              onChecklistChange={handleChecklistChange}
            />
          );
        case 'phrases':
          return <PhrasesBlock {...props} />;
        default:
          return null;
      }
    })();

    return (
      <div
        key={block.id}
        ref={el => blockRefs.current[block.id] = el}
      >
        {blockElement}
      </div>
    );
  };

  if (loading) {
    return (
      <>
        <style>{styles}</style>
        <div className="training-session">
          <div className="loading-container">
            <div className="loading-spinner" />
            <span className="loading-text">{t('operator.loadingTraining', 'Loading training...')}</span>
          </div>
        </div>
      </>
    );
  }

  if (error) {
    return (
      <>
        <style>{styles}</style>
        <div className="training-session">
          <div className="error-container">
            <div className="error-icon">
              <IconifyIcon icon="solar:danger-triangle-bold" width={32} style={{ color: '#ef4444' }} />
            </div>
            <div className="error-title">{t('operator.errorLoading', 'Error Loading Training')}</div>
            <div className="error-message">{error}</div>
            <button className="back-btn" onClick={() => navigate('/operator/training')}>
              <IconifyIcon icon="solar:arrow-left-linear" width={18} />
              {t('operator.backToDashboard', 'Back to Dashboard')}
            </button>
          </div>
        </div>
      </>
    );
  }

  const blocks = training?.content_blocks || [];
  const currentBlock = blocks[currentBlockIndex];
  const allBlocksCompleted = blocks.length > 0 && completedBlocks.length >= blocks.length;

  return (
    <>
      <style>{styles}</style>
      <div className="training-session">
        <div className="training-container">
          {/* Breadcrumbs */}
          <div className="training-breadcrumbs">
            <a href="#" onClick={(e) => { e.preventDefault(); navigate('/operator/training'); }}>
              {t('operator.training', 'Training')}
            </a>
            <IconifyIcon icon="solar:alt-arrow-right-linear" width={16} />
            {training?.category_name_ru && (
              <>
                <span>{training.category_name_ru}</span>
                <IconifyIcon icon="solar:alt-arrow-right-linear" width={16} />
              </>
            )}
            <span>{training?.training_name}</span>
          </div>

          {/* Header */}
          <div className="training-header">
            <h1 className="training-title">{training?.training_name}</h1>
            {training?.training_description && (
              <p className="training-description">{training.training_description}</p>
            )}
            <div className="training-meta">
              {training?.duration_minutes && (
                <div className="training-meta-item">
                  <IconifyIcon icon="solar:clock-circle-bold" width={18} style={{ color: '#f59e0b' }} />
                  ~{training.duration_minutes} {t('operator.minutes', 'min')}
                </div>
              )}
              {training?.pass_threshold && (
                <div className="training-meta-item">
                  <IconifyIcon icon="solar:target-bold" width={18} style={{ color: '#22c55e' }} />
                  {t('operator.passThreshold', 'Pass: {{score}}%', { score: training.pass_threshold })}
                </div>
              )}
              <div className="training-meta-item">
                <IconifyIcon icon="solar:widget-5-bold" width={18} style={{ color: '#3b82f6' }} />
                {blocks.length} {t('operator.blocks', 'blocks')}
              </div>
            </div>
          </div>

          {/* Main Content */}
          <div className="training-content">
            {/* Blocks */}
            <div className="training-blocks">
              {blocks.length === 0 && (
                <div style={{ textAlign: 'center', padding: '3rem 1.5rem', color: '#9ca3af' }}>
                  <IconifyIcon icon="solar:document-text-outline" width={48} style={{ opacity: 0.4, display: 'block', margin: '0 auto 1rem' }} />
                  <h3 style={{ color: '#6b7280', marginBottom: '0.5rem' }}>
                    {t('training.noContent', 'Kontent hali tayyor emas')}
                  </h3>
                  <p>{t('training.noContentDesc', 'Trening materiallari tayyorlanmoqda. Iltimos, keyinroq qaytib keling.')}</p>
                </div>
              )}
              {blocks.map((block, index) => renderBlock(block, index))}

              {/* Navigation */}
              <div className="training-navigation">
                <button
                  className="nav-btn"
                  onClick={handlePrevious}
                  disabled={currentBlockIndex === 0}
                >
                  <IconifyIcon icon="solar:arrow-left-linear" width={18} />
                  {t('operator.previous', 'Previous')}
                </button>

                <span className="nav-progress">
                  {t('operator.stepOf', 'Step {{current}} of {{total}}', {
                    current: currentBlockIndex + 1,
                    total: blocks.length
                  })}
                </span>

                <button
                  className="nav-btn"
                  onClick={handleNext}
                  disabled={currentBlockIndex === blocks.length - 1}
                >
                  {t('operator.next', 'Next')}
                  <IconifyIcon icon="solar:arrow-right-linear" width={18} />
                </button>
              </div>

              {/* Complete Button */}
              <button
                className="complete-btn"
                onClick={handleComplete}
                disabled={completing || !allBlocksCompleted}
              >
                {completing ? (
                  <>
                    <div className="loading-spinner" style={{ width: 20, height: 20, borderWidth: 2 }} />
                    {t('operator.completing', 'Completing...')}
                  </>
                ) : (
                  <>
                    <IconifyIcon icon="solar:check-circle-bold" width={22} />
                    {t('operator.completeTraining', 'Complete Training')}
                  </>
                )}
              </button>
            </div>

            {/* Sidebar */}
            <div className="training-sidebar">
              <ProgressSidebar
                blocks={blocks}
                completedBlocks={completedBlocks}
                currentBlockId={currentBlock?.id}
                durationMinutes={training?.duration_minutes}
                practiceGoals={training?.practice_goals}
                clientPersona={training?.client_persona}
                onBlockClick={handleBlockClick}
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
};

export default TrainingSession;
