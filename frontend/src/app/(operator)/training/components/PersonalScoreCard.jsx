import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .personal-score-card {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    padding: 20px;
    transition: all 0.2s ease;
  }

  .personal-score-card:hover {
    border-color: rgba(255, 255, 255, 0.15);
  }

  .personal-score-card.needs-improvement {
    border-color: rgba(245, 158, 11, 0.3);
  }

  .psc-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 16px;
  }

  .psc-name {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    flex: 1;
    margin-right: 12px;
  }

  .psc-badge {
    padding: 4px 10px;
    border-radius: 20px;
    font-size: 11px;
    font-weight: 600;
    text-transform: uppercase;
  }

  .psc-badge.excellent {
    background: rgba(16, 185, 129, 0.15);
    color: #10b981;
  }

  .psc-badge.good {
    background: rgba(190, 255, 29, 0.15);
    color: #BEFF1D;
  }

  .psc-badge.needs-work {
    background: rgba(245, 158, 11, 0.15);
    color: #f59e0b;
  }

  .psc-badge.poor {
    background: rgba(239, 68, 68, 0.15);
    color: #ef4444;
  }

  .psc-scores {
    display: flex;
    align-items: center;
    gap: 24px;
  }

  .psc-my-score {
    text-align: center;
  }

  .psc-score-value {
    font-size: 32px;
    font-weight: 700;
  }

  .psc-score-value.excellent { color: #10b981; }
  .psc-score-value.good { color: #BEFF1D; }
  .psc-score-value.needs-work { color: #f59e0b; }
  .psc-score-value.poor { color: #ef4444; }

  .psc-score-label {
    font-size: 12px;
    color: #787B84;
    margin-top: 2px;
  }

  .psc-comparison {
    flex: 1;
    padding: 12px 16px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 10px;
  }

  .psc-team-score {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .psc-team-label {
    font-size: 12px;
    color: #787B84;
  }

  .psc-team-value {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
  }

  .psc-diff {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 500;
  }

  .psc-diff.above {
    color: #10b981;
  }

  .psc-diff.below {
    color: #f59e0b;
  }

  .psc-diff.equal {
    color: #787B84;
  }

  .psc-footer {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.05);
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #787B84;
  }
`;

const PersonalScoreCard = ({ category, categoryName }) => {
  const { t } = useTranslation();

  const getScoreClass = (score) => {
    if (score >= 80) return 'excellent';
    if (score >= 70) return 'good';
    if (score >= 50) return 'needs-work';
    return 'poor';
  };

  const getBadgeText = (score) => {
    if (score >= 80) return t('operator.excellent', 'Excellent');
    if (score >= 70) return t('operator.good', 'Good');
    if (score >= 50) return t('operator.needsWork', 'Needs Work');
    return t('operator.poor', 'Poor');
  };

  const diff = category.team_avg_score
    ? Math.round(category.my_avg_score - category.team_avg_score)
    : 0;

  const diffClass = diff > 0 ? 'above' : diff < 0 ? 'below' : 'equal';

  return (
    <>
      <style>{styles}</style>
      <div className={`personal-score-card ${category.needs_improvement ? 'needs-improvement' : ''}`}>
        {/* Header */}
        <div className="psc-header">
          <div className="psc-name">{categoryName}</div>
          <span className={`psc-badge ${getScoreClass(category.my_avg_score)}`}>
            {getBadgeText(category.my_avg_score)}
          </span>
        </div>

        {/* Scores */}
        <div className="psc-scores">
          <div className="psc-my-score">
            <div className={`psc-score-value ${getScoreClass(category.my_avg_score)}`}>
              {Math.round(category.my_avg_score)}%
            </div>
            <div className="psc-score-label">{t('operator.yourScore', 'Your Score')}</div>
          </div>

          {category.team_avg_score && (
            <div className="psc-comparison">
              <div className="psc-team-score">
                <span className="psc-team-label">{t('operator.teamAvg', 'Team Average')}</span>
                <span className="psc-team-value">{Math.round(category.team_avg_score)}%</span>
              </div>
              <div className={`psc-diff ${diffClass}`}>
                {diff > 0 ? (
                  <>
                    <IconifyIcon icon="solar:arrow-up-linear" width={14} />
                    +{diff}% {t('operator.aboveAvg', 'above average')}
                  </>
                ) : diff < 0 ? (
                  <>
                    <IconifyIcon icon="solar:arrow-down-linear" width={14} />
                    {diff}% {t('operator.belowAvg', 'below average')}
                  </>
                ) : (
                  <>
                    <IconifyIcon icon="solar:minus-circle-linear" width={14} />
                    {t('operator.atAvg', 'At team average')}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="psc-footer">
          <IconifyIcon icon="solar:phone-calling-linear" width={14} />
          {t('operator.basedOnCalls', 'Based on {{count}} calls', { count: category.my_instance_count })}
        </div>
      </div>
    </>
  );
};

export default PersonalScoreCard;
