import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .progress-sidebar {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.8) 0%, rgba(26, 31, 44, 0.6) 100%);
    backdrop-filter: blur(10px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.1);
    padding: 24px;
    position: sticky;
    top: 24px;
  }

  .progress-header {
    margin-bottom: 24px;
  }

  .progress-title {
    font-size: 14px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 12px;
  }

  .progress-bar-container {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 8px;
    height: 8px;
    overflow: hidden;
    margin-bottom: 8px;
  }

  .progress-bar-fill {
    height: 100%;
    background: linear-gradient(90deg, #BEFF1D 0%, #22c55e 100%);
    border-radius: 8px;
    transition: width 0.3s ease;
  }

  .progress-text {
    font-size: 13px;
    color: #a0a3ab;
    display: flex;
    justify-content: space-between;
  }

  .progress-section {
    margin-bottom: 24px;
  }

  .progress-section-title {
    font-size: 14px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .progress-time {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    color: #fff;
  }

  .blocks-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .block-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s ease;
    border: 1px solid transparent;
  }

  .block-item:hover {
    background: rgba(255, 255, 255, 0.05);
  }

  .block-item.active {
    background: rgba(190, 255, 29, 0.1);
    border-color: rgba(190, 255, 29, 0.3);
  }

  .block-item.completed {
    opacity: 0.7;
  }

  .block-item-icon {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .block-item-icon.video { background: rgba(139, 92, 246, 0.2); }
  .block-item-icon.audio { background: rgba(34, 197, 94, 0.2); }
  .block-item-icon.text { background: rgba(59, 130, 246, 0.2); }
  .block-item-icon.infographic { background: rgba(245, 158, 11, 0.2); }
  .block-item-icon.checklist { background: rgba(16, 185, 129, 0.2); }
  .block-item-icon.phrases { background: rgba(236, 72, 153, 0.2); }

  .block-item-name {
    font-size: 13px;
    color: #d1d5db;
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .block-item-status {
    flex-shrink: 0;
  }

  .goals-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .goal-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 13px;
    color: #a0a3ab;
    line-height: 1.4;
  }

  .goal-bullet {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #BEFF1D;
    margin-top: 6px;
    flex-shrink: 0;
  }

  .persona-card {
    background: rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    padding: 16px;
  }

  .persona-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 12px;
  }

  .persona-avatar {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .persona-name {
    font-size: 15px;
    font-weight: 600;
    color: #fff;
  }

  .persona-role {
    font-size: 13px;
    color: #787B84;
  }

  .persona-details {
    font-size: 13px;
    color: #a0a3ab;
    line-height: 1.5;
  }

  .persona-label {
    color: #787B84;
    margin-right: 4px;
  }
`;

const getBlockIcon = (type) => {
  const icons = {
    video: { icon: 'solar:video-frame-play-horizontal-bold', color: '#8b5cf6' },
    audio: { icon: 'solar:music-note-slider-bold', color: '#22c55e' },
    text: { icon: 'solar:book-bookmark-bold', color: '#3b82f6' },
    infographic: { icon: 'solar:diagram-up-bold', color: '#f59e0b' },
    checklist: { icon: 'solar:checklist-bold', color: '#10b981' },
    phrases: { icon: 'solar:chat-square-like-bold', color: '#ec4899' }
  };
  return icons[type] || { icon: 'solar:document-bold', color: '#787B84' };
};

const ProgressSidebar = ({
  blocks,
  completedBlocks,
  currentBlockId,
  durationMinutes,
  practiceGoals,
  clientPersona,
  onBlockClick
}) => {
  const { t } = useTranslation();

  const progressPercent = blocks.length > 0
    ? Math.round((completedBlocks.length / blocks.length) * 100)
    : 0;

  return (
    <>
      <style>{styles}</style>
      <div className="progress-sidebar">
        {/* Progress */}
        <div className="progress-header">
          <div className="progress-title">{t('operator.progress', 'Progress')}</div>
          <div className="progress-bar-container">
            <div
              className="progress-bar-fill"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <div className="progress-text">
            <span>{completedBlocks.length} / {blocks.length}</span>
            <span>{progressPercent}%</span>
          </div>
        </div>

        {/* Duration */}
        {durationMinutes && (
          <div className="progress-section">
            <div className="progress-section-title">
              <IconifyIcon icon="solar:clock-circle-bold" width={16} />
              {t('operator.estimatedTime', 'Estimated Time')}
            </div>
            <div className="progress-time">
              ~{durationMinutes} {t('operator.minutes', 'min')}
            </div>
          </div>
        )}

        {/* Blocks Navigation */}
        <div className="progress-section">
          <div className="progress-section-title">
            <IconifyIcon icon="solar:widget-5-bold" width={16} />
            {t('operator.content', 'Content')}
          </div>
          <div className="blocks-list">
            {blocks.map((block) => {
              const { icon, color } = getBlockIcon(block.type);
              const isCompleted = completedBlocks.includes(block.id);
              const isActive = block.id === currentBlockId;

              return (
                <div
                  key={block.id}
                  className={`block-item ${isActive ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}
                  onClick={() => onBlockClick(block.id)}
                >
                  <div className={`block-item-icon ${block.type}`}>
                    <IconifyIcon icon={icon} width={16} style={{ color }} />
                  </div>
                  <span className="block-item-name">{block.title}</span>
                  <div className="block-item-status">
                    {isCompleted ? (
                      <IconifyIcon icon="solar:check-circle-bold" width={18} style={{ color: '#22c55e' }} />
                    ) : isActive ? (
                      <IconifyIcon icon="solar:play-circle-bold" width={18} style={{ color: '#BEFF1D' }} />
                    ) : (
                      <IconifyIcon icon="solar:circle-linear" width={18} style={{ color: '#787B84' }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Practice Goals */}
        {practiceGoals && practiceGoals.length > 0 && (
          <div className="progress-section">
            <div className="progress-section-title">
              <IconifyIcon icon="solar:target-bold" width={16} />
              {t('operator.practiceGoals', 'Practice Goals')}
            </div>
            <div className="goals-list">
              {practiceGoals.map((goal, idx) => (
                <div key={idx} className="goal-item">
                  <span className="goal-bullet" />
                  <span>{goal}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Client Persona */}
        {clientPersona && (
          <div className="progress-section">
            <div className="progress-section-title">
              <IconifyIcon icon="solar:user-speak-bold" width={16} />
              {t('operator.clientPersona', 'Client Persona')}
            </div>
            <div className="persona-card">
              <div className="persona-header">
                <div className="persona-avatar">
                  <IconifyIcon icon="solar:user-bold" width={24} style={{ color: '#fff' }} />
                </div>
                <div>
                  <div className="persona-name">{clientPersona.name}</div>
                  <div className="persona-role">{clientPersona.role}</div>
                </div>
              </div>
              <div className="persona-details">
                {clientPersona.company && (
                  <div>
                    <span className="persona-label">{t('operator.company', 'Company')}:</span>
                    {clientPersona.company}
                  </div>
                )}
                {clientPersona.behavior && (
                  <div>
                    <span className="persona-label">{t('operator.behavior', 'Behavior')}:</span>
                    {clientPersona.behavior}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default ProgressSidebar;
