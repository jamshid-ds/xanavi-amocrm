import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { assignTraining } from '@/services/api';

const styles = `
  .category-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 24px;
    transition: all 0.2s ease;
  }

  .category-card:hover {
    border-color: rgba(255, 255, 255, 0.15);
  }

  .category-card.needs-training {
    border-color: rgba(245, 158, 11, 0.3);
  }

  .category-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 20px;
  }

  .category-info {
    flex: 1;
  }

  .category-name {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 6px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .category-badge {
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
  }

  .category-badge.warning {
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
  }

  .category-badge.success {
    background: rgba(16, 185, 129, 0.15);
    color: #10b981;
  }

  .category-score {
    display: flex;
    align-items: baseline;
    gap: 4px;
  }

  .category-score-value {
    font-size: 32px;
    font-weight: 700;
  }

  .category-score-value.low {
    color: #ef4444;
  }

  .category-score-value.medium {
    color: #f59e0b;
  }

  .category-score-value.high {
    color: #10b981;
  }

  .category-score-label {
    font-size: 14px;
    color: #787B84;
  }

  .operators-section {
    margin-top: 20px;
  }

  .operators-title {
    font-size: 12px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-bottom: 12px;
  }

  .operators-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .operator-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 10px;
  }

  .operator-info {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .operator-avatar {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    font-weight: 600;
    color: #fff;
  }

  .operator-name {
    font-size: 14px;
    color: #fff;
  }

  .operator-score {
    font-size: 14px;
    font-weight: 600;
  }

  .operator-score.low {
    color: #ef4444;
  }

  .operator-score.medium {
    color: #f59e0b;
  }

  .operator-score.high {
    color: #10b981;
  }

  .auto-pass-badge {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    background: rgba(16, 185, 129, 0.15);
    border-radius: 6px;
    font-size: 11px;
    color: #10b981;
  }

  .assign-button {
    width: 100%;
    margin-top: 20px;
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

  .assign-button:hover {
    background: #d4ff4d;
    transform: translateY(-1px);
  }

  .assign-button:disabled {
    background: rgba(190, 255, 29, 0.3);
    cursor: not-allowed;
    transform: none;
  }

  .trainings-section {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
  }

  .training-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    background: rgba(190, 255, 29, 0.05);
    border-radius: 8px;
    margin-bottom: 8px;
  }

  .training-item-icon {
    width: 28px;
    height: 28px;
    border-radius: 6px;
    background: rgba(190, 255, 29, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .training-item-info {
    flex: 1;
  }

  .training-item-name {
    font-size: 13px;
    font-weight: 500;
    color: #fff;
  }

  .training-item-duration {
    font-size: 11px;
    color: #787B84;
  }
`;

const CategoryCard = ({ category, teamId, onRefresh }) => {
  const { t, i18n } = useTranslation();
  const [assigning, setAssigning] = useState(false);

  // Get localized category name based on current language
  const getCategoryName = () => {
    const lang = i18n.language?.split('-')[0];
    if (lang === 'ru' && category.category_name_ru) return category.category_name_ru;
    if (lang === 'uz' && category.category_name_uz) return category.category_name_uz;
    if (lang === 'en' && category.category_name_en) return category.category_name_en;
    // Fallback to any available localized name, then internal name
    return category.category_name_ru || category.category_name_en || category.category_name_uz || category.category_name;
  };

  const getScoreClass = (score) => {
    if (score < 50) return 'low';
    if (score < 70) return 'medium';
    return 'high';
  };

  const getInitials = (name) => {
    return name
      .split(' ')
      .map(part => part[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const handleAssignTraining = async () => {
    if (!category.recommended_trainings?.length) return;

    setAssigning(true);
    try {
      await assignTraining({
        team_id: teamId,
        training_type_id: category.recommended_trainings[0].id,
        category_id: category.category_id
      });
      onRefresh();
    } catch (error) {
      console.error('Error assigning training:', error);
    } finally {
      setAssigning(false);
    }
  };

  return (
    <>
      <style>{styles}</style>
      <div className={`category-card ${category.needs_training ? 'needs-training' : ''}`}>
        {/* Header */}
        <div className="category-header">
          <div className="category-info">
            <div className="category-name">
              {getCategoryName()}
              {category.needs_training ? (
                <span className="category-badge warning">
                  {t('training.needsTrainingBadge', 'Needs Training')}
                </span>
              ) : (
                <span className="category-badge success">
                  {t('training.goodBadge', 'Good')}
                </span>
              )}
            </div>
          </div>
          <div className="category-score">
            <span className={`category-score-value ${getScoreClass(category.team_avg_score || 0)}`}>
              {Math.round(category.team_avg_score || 0)}%
            </span>
          </div>
        </div>

        {/* Operators below threshold */}
        {category.operators_below_threshold?.length > 0 && (
          <div className="operators-section">
            <div className="operators-title">
              <IconifyIcon icon="solar:danger-triangle-linear" width={14} style={{ marginRight: 6 }} />
              {t('training.belowThreshold', 'Below 70% threshold')}
            </div>
            <div className="operators-list">
              {category.operators_below_threshold.map((op) => (
                <div key={op.id} className="operator-row">
                  <div className="operator-info">
                    <div className="operator-avatar">{getInitials(op.name)}</div>
                    <span className="operator-name">{op.name}</span>
                  </div>
                  <span className={`operator-score ${getScoreClass(op.avg_score)}`}>
                    {Math.round(op.avg_score)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Operators who auto-pass */}
        {category.operators_auto_pass?.length > 0 && (
          <div className="operators-section">
            <div className="operators-title">
              <IconifyIcon icon="solar:check-circle-linear" width={14} style={{ marginRight: 6, color: '#10b981' }} />
              {t('training.autoPass', 'Auto-pass (80%+)')}
            </div>
            <div className="operators-list">
              {category.operators_auto_pass.map((op) => (
                <div key={op.id} className="operator-row">
                  <div className="operator-info">
                    <div className="operator-avatar" style={{ background: 'rgba(16, 185, 129, 0.2)' }}>
                      {getInitials(op.name)}
                    </div>
                    <span className="operator-name">{op.name}</span>
                  </div>
                  <div className="auto-pass-badge">
                    <IconifyIcon icon="solar:check-circle-bold" width={12} />
                    {Math.round(op.avg_score)}%
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recommended trainings */}
        {category.recommended_trainings?.length > 0 && (
          <div className="trainings-section">
            <div className="operators-title">
              {t('training.recommendedTrainings', 'Recommended Trainings')}
            </div>
            {category.recommended_trainings.map((training) => (
              <div key={training.id} className="training-item">
                <div className="training-item-icon">
                  <IconifyIcon icon="solar:diploma-linear" width={16} style={{ color: '#BEFF1D' }} />
                </div>
                <div className="training-item-info">
                  <div className="training-item-name">{training.name}</div>
                  <div className="training-item-duration">
                    {training.duration_minutes} {t('training.minutes', 'min')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Assign button */}
        {category.needs_training && category.recommended_trainings?.length > 0 && (
          <button
            className="assign-button"
            onClick={handleAssignTraining}
            disabled={assigning}
          >
            {assigning ? (
              <>
                <div className="spinner-border spinner-border-sm" role="status" />
                {t('training.assigning', 'Assigning...')}
              </>
            ) : (
              <>
                <IconifyIcon icon="solar:add-circle-bold" width={18} />
                {t('training.assignTraining', 'Assign Training')}
              </>
            )}
          </button>
        )}
      </div>
    </>
  );
};

export default CategoryCard;
