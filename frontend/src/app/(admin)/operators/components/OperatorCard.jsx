import { Card, Badge } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';
import './OperatorCard.css';

const OperatorCard = ({ operator, activeFilters, managedOperator, onEdit, onDelete }) => {
  const { t, i18n } = useTranslation();

  // Quality columns
  const qualityColumnsMaxScores = {
    'opening_score': 10,
    'discovery_score': 25,
    'presentation_score': 30,
    'objection_score': 20,
    'closing_score': 15,
    'total_score': 100,
  };

  // Get score badge color
  const getScoreBadgeColor = (percentage) => {
    if (percentage >= 80) return 'success';
    if (percentage >= 60) return 'warning';
    return 'danger';
  };

  // Calculate total score percentage
  const calculateTotalScore = () => {
    const qualityColumns = ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
    let totalScore = 0;
    operator.metrics.forEach(metric => {
      if (qualityColumns.includes(metric.column_name)) {
        totalScore += parseFloat(metric.value) || 0;
      }
    });
    const percentage = totalScore;
    return percentage.toFixed(0);
  };

  const totalScore = calculateTotalScore();

  // Check if column is visible
  const isVisible = (columnName) => {
    return activeFilters?.columnVisibility?.[columnName] !== false;
  };

  return (
    <Card className="operator-card mb-3">
      <Card.Body>
        {/* Header section with main info */}
        <div className="operator-card-header">
          <div className="operator-card-main-info">
            <div className="d-flex align-items-center gap-2 mb-2">
              <IconifyIcon icon="mdi:account" width={20} height={20} />
              <span className="operator-card-name">{operator.operator_name}</span>
            </div>
            <div className="operator-card-calls text-muted">
              {operator.total_calls} {t('dashboard.calls')}
            </div>
          </div>
          <div className="d-flex align-items-center gap-2">
            {managedOperator && (
              <div className="d-flex gap-1">
                <button
                  onClick={(e) => { e.stopPropagation(); onEdit?.(managedOperator); }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'rgba(255,255,255,0.5)',
                    padding: '3px',
                    cursor: 'pointer',
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); onDelete?.(managedOperator.id, managedOperator.name); }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'rgba(255,255,255,0.5)',
                    padding: '3px',
                    cursor: 'pointer',
                  }}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                </button>
              </div>
            )}
            <div className="operator-card-score">
              <Badge bg={getScoreBadgeColor(parseFloat(totalScore))} className="operator-card-score-badge">
                {totalScore}%
              </Badge>
            </div>
          </div>
        </div>

        {/* Divider */}
        <hr className="operator-card-divider" />

        {/* Key-value fields */}
        <div className="operator-card-fields">
          {/* Quality scores */}
          {operator.metrics
            .filter(metric => qualityColumnsMaxScores[metric.column_name] && isVisible(metric.column_name))
            .map(metric => {
              const value = metric.value;
              if (value === null || value === undefined || value === '-') return null;

              const maxScore = qualityColumnsMaxScores[metric.column_name];
              const score = parseFloat(value);
              if (isNaN(score)) return null;
              const percentage = (score / maxScore) * 100;
              return (
                <div key={metric.column_name} className="operator-card-field">
                  <span className="operator-card-field-label">
                    {getColumnTitle(metric.column_name, i18n.language)}:
                  </span>
                  <Badge bg={getScoreBadgeColor(percentage)} className="operator-card-field-badge">
                    {percentage.toFixed(0)}%
                  </Badge>
                </div>
              );
            })}

          {/* Custom metrics */}
          {operator.metrics
            .filter(metric =>
              !qualityColumnsMaxScores[metric.column_name] &&
              metric.column_name !== 'total_score' &&
              isVisible(metric.column_name)
            )
            .map(metric => {
              const value = metric.value;
              if (value === null || value === undefined || value === '-') return null;

              return (
                <div key={metric.column_name} className="operator-card-field">
                  <span className="operator-card-field-label">
                    {getColumnTitle(metric.column_name, i18n.language)}:
                  </span>
                  <span className="operator-card-field-value">{value}</span>
                </div>
              );
            })}
        </div>
      </Card.Body>
    </Card>
  );
};

export default OperatorCard;
