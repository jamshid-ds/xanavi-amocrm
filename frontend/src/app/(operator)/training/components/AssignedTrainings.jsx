import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .assigned-trainings {
    margin-bottom: 32px;
  }

  .trainings-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .training-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(245, 158, 11, 0.3);
    padding: 20px;
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .training-card.completed {
    border-color: rgba(34, 197, 94, 0.3);
    opacity: 0.85;
  }

  .training-icon {
    width: 56px;
    height: 56px;
    border-radius: 12px;
    background: rgba(245, 158, 11, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .training-card.completed .training-icon {
    background: rgba(34, 197, 94, 0.15);
  }

  .training-info {
    flex: 1;
  }

  .training-name {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 4px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .completed-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 10px;
    border-radius: 20px;
    background: rgba(34, 197, 94, 0.15);
    color: #22c55e;
    font-size: 11px;
    font-weight: 600;
  }

  .training-category {
    font-size: 13px;
    color: #787B84;
    margin-bottom: 8px;
  }

  .training-meta {
    display: flex;
    align-items: center;
    gap: 16px;
    font-size: 12px;
    color: #787B84;
    flex-wrap: wrap;
  }

  .training-meta-item {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .training-score {
    display: flex;
    align-items: center;
    gap: 4px;
    color: #22c55e;
    font-weight: 600;
  }

  .training-action {
    flex-shrink: 0;
  }

  .start-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 24px;
    background: #BEFF1D;
    border: none;
    border-radius: 10px;
    color: #1A1F2C;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .start-btn:hover {
    background: #d4ff4d;
    transform: translateY(-1px);
  }

  .start-btn:disabled {
    background: rgba(190, 255, 29, 0.3);
    cursor: not-allowed;
    transform: none;
  }

  .review-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 24px;
    background: rgba(34, 197, 94, 0.15);
    border: 1px solid rgba(34, 197, 94, 0.3);
    border-radius: 10px;
    color: #22c55e;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .review-btn:hover {
    background: rgba(34, 197, 94, 0.25);
    transform: translateY(-1px);
  }

  .due-date {
    padding: 4px 10px;
    border-radius: 6px;
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
    font-size: 12px;
    font-weight: 500;
  }

  .section-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 16px;
    display: flex;
    align-items: center;
    gap: 10px;
  }

  @media (max-width: 768px) {
    .training-card {
      flex-direction: column;
      align-items: stretch;
      text-align: center;
    }

    .training-icon {
      margin: 0 auto;
    }

    .training-name {
      justify-content: center;
      flex-wrap: wrap;
    }

    .training-meta {
      justify-content: center;
    }

    .training-action {
      margin-top: 12px;
    }

    .start-btn, .review-btn {
      width: 100%;
      justify-content: center;
    }
  }
`;

const AssignedTrainings = ({ trainings }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const handleStartTraining = (training) => {
    navigate(`/operator/training/${training.assignment_id}`);
  };

  const formatDueDate = (dateStr) => {
    if (!dateStr) return null;
    const date = new Date(dateStr);
    return date.toLocaleDateString();
  };

  const getContentIcon = (contentType) => {
    switch (contentType) {
      case 'video':
        return 'solar:video-frame-play-horizontal-bold';
      case 'quiz':
        return 'solar:clipboard-check-bold';
      case 'roleplay':
        return 'solar:users-group-rounded-bold';
      default:
        return 'solar:book-bookmark-bold';
    }
  };

  return (
    <>
      <style>{styles}</style>
      <div className="assigned-trainings">
        <h2 className="section-title">
          <IconifyIcon icon="solar:clipboard-list-bold-duotone" width={24} style={{ color: '#f59e0b' }} />
          {t('operator.assignedTrainings', 'Assigned Trainings')}
        </h2>

        <div className="trainings-list">
          {trainings.map((training) => {
            const isCompleted = training.status === 'completed';
            const iconColor = isCompleted ? '#22c55e' : '#f59e0b';

            return (
              <div
                key={training.assignment_id}
                className={`training-card ${isCompleted ? 'completed' : ''}`}
              >
                <div className="training-icon">
                  <IconifyIcon
                    icon={isCompleted ? 'solar:check-circle-bold' : getContentIcon(training.content_type)}
                    width={28}
                    style={{ color: iconColor }}
                  />
                </div>

                <div className="training-info">
                  <div className="training-name">
                    {training.training_name}
                    {isCompleted && (
                      <span className="completed-badge">
                        <IconifyIcon icon="solar:verified-check-bold" width={12} />
                        {t('operator.completed', 'Completed')}
                      </span>
                    )}
                  </div>
                  {training.category_name_ru && (
                    <div className="training-category">
                      {t('operator.forCategory', 'For: {{category}}', { category: training.category_name_ru })}
                    </div>
                  )}
                  <div className="training-meta">
                    <div className="training-meta-item">
                      <IconifyIcon icon="solar:clock-circle-linear" width={14} />
                      {training.duration_minutes} {t('operator.minutes', 'min')}
                    </div>
                    {isCompleted && training.score !== null ? (
                      <div className="training-score">
                        <IconifyIcon icon="solar:medal-ribbons-star-bold" width={14} />
                        {t('operator.yourScore', 'Score: {{score}}%', { score: training.score })}
                      </div>
                    ) : (
                      <div className="training-meta-item">
                        <IconifyIcon icon="solar:target-linear" width={14} />
                        {t('operator.passThreshold', 'Pass: {{score}}%', { score: training.pass_threshold })}
                      </div>
                    )}
                    {!isCompleted && training.due_date && (
                      <div className="due-date">
                        {t('operator.dueBy', 'Due: {{date}}', { date: formatDueDate(training.due_date) })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="training-action">
                  {isCompleted ? (
                    <button
                      className="review-btn"
                      onClick={() => handleStartTraining(training)}
                    >
                      <IconifyIcon icon="solar:eye-bold" width={16} />
                      {t('operator.reviewTraining', 'Review')}
                    </button>
                  ) : (
                    <button
                      className="start-btn"
                      onClick={() => handleStartTraining(training)}
                    >
                      <IconifyIcon icon="solar:play-bold" width={16} />
                      {t('operator.startTraining', 'Start')}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
};

export default AssignedTrainings;
