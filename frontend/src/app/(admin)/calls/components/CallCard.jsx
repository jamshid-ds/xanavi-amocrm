import { Card, Badge } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';
import './CallCard.css';

const CallCard = ({ call, columns, activeFilters, onCallClick }) => {
  const { t, i18n } = useTranslation();

  // Format date
  const dateObj = new Date(call.created_at);
  const locale = i18n.language === 'ru' ? 'ru-RU' : i18n.language === 'uz' ? 'uz-UZ' : 'en-US';
  const formattedDate = dateObj.toLocaleString(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tashkent'
  });

  // Format contact based on source type
  const contactDisplay = call.source_type === 'instagram'
    ? (call.phone_number ? `@${call.phone_number}` : '-')
    : (call.phone_number || '-');

  // Get source type icon
  const getSourceIcon = () => {
    if (call.source_type === 'instagram') {
      return 'mdi:instagram';
    } else if (call.source_type === 'call') {
      return call.call_direction === 'incoming' ? 'mdi:phone-incoming' : 'mdi:phone-outgoing';
    }
    return 'mdi:phone';
  };

  // Quality columns with their max scores and translation keys
  const qualityColumns = {
    'opening_score': { maxScore: 10, label: t('quality.opening') || 'Ochilish' },
    'discovery_score': { maxScore: 25, label: t('quality.discovery') || 'Aniqlash' },
    'presentation_score': { maxScore: 30, label: t('quality.presentation') || 'Taqdimot' },
    'objection_score': { maxScore: 20, label: t('quality.objection') || "E'tirozlar" },
    'closing_score': { maxScore: 15, label: t('quality.closing') || 'Yakunlash' },
  };

  // For backwards compatibility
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

  // Calculate total score
  const calculateTotalScore = () => {
    const qualityColumns = ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
    let totalPercentage = 0;
    qualityColumns.forEach(colName => {
      const score = call.dynamic_columns?.[colName];
      if (score !== null && score !== undefined) {
        totalPercentage += parseFloat(score) || 0;
      }
    });
    return totalPercentage.toFixed(0);
  };

  const totalScore = calculateTotalScore();

  return (
    <Card className="call-card mb-3" onClick={() => onCallClick && onCallClick(call)} style={{ cursor: 'pointer' }}>
      <Card.Body>
        {/* Header section with main info */}
        <div className="call-card-header">
          <div className="call-card-main-info">
            <div className="d-flex align-items-center gap-2 mb-2">
              <IconifyIcon icon={getSourceIcon()} width={20} height={20} />
              <span className="call-card-contact">{contactDisplay}</span>
              {call.operator_name && (
                <>
                  <span className="text-muted">•</span>
                  <span className="call-card-operator">{call.operator_name}</span>
                </>
              )}
            </div>
            <div className="call-card-date text-muted">{formattedDate}</div>
          </div>
          <div className="call-card-score">
            <Badge bg={getScoreBadgeColor(parseFloat(totalScore))} className="call-card-score-badge">
              {totalScore}%
            </Badge>
          </div>
        </div>

        {/* Divider */}
        <hr className="call-card-divider" />

        {/* Key-value fields */}
        <div className="call-card-fields">
          {/* Response time */}
          {call.response_time && (
            <div className="call-card-field">
              <span className="call-card-field-label">{t('calls.responseTime')}:</span>
              <span className="call-card-field-value">{call.response_time}s</span>
            </div>
          )}

          {/* Quality scores */}
          {Object.entries(qualityColumns).map(([colName, colInfo]) => {
            const isVisible = activeFilters?.columnVisibility?.[colName] !== false;
            if (!isVisible) return null;

            const value = call.dynamic_columns?.[colName];
            if (value === null || value === undefined) return null;

            const score = parseFloat(value);
            if (isNaN(score)) return null;
            const percentage = (score / colInfo.maxScore) * 100;
            return (
              <div key={colName} className="call-card-field">
                <span className="call-card-field-label">
                  {colInfo.label}:
                </span>
                <Badge bg={getScoreBadgeColor(percentage)} className="call-card-field-badge">
                  {percentage.toFixed(0)}%
                </Badge>
              </div>
            );
          })}

          {/* Custom dynamic columns */}
          {columns
            .filter(col =>
              !qualityColumnsMaxScores[col.column_name] &&
              col.column_name !== 'source_type' &&
              col.column_name !== 'response_time' &&
              activeFilters?.columnVisibility?.[col.column_name] !== false
            )
            .map(column => {
              const value = call.dynamic_columns?.[column.column_name];
              if (value === null || value === undefined || value === '-') return null;

              return (
                <div key={column.column_name} className="call-card-field">
                  <span className="call-card-field-label">
                    {getColumnTitle(column, i18n.language)}:
                  </span>
                  <span className="call-card-field-value">{value}</span>
                </div>
              );
            })}

          {/* Token count */}
          {call.token_count && (
            <div className="call-card-field">
              <span className="call-card-field-label">Tokens:</span>
              <span className="call-card-field-value">{call.token_count}</span>
            </div>
          )}
        </div>

        {/* Transcription preview */}
        {call.transcription && (
          <>
            <hr className="call-card-divider" />
            <div className="call-card-transcription">
              <div className="call-card-field-label mb-1">{t('calls.transcription')}:</div>
              <div className="call-card-transcription-text">
                {call.transcription.substring(0, 150)}
                {call.transcription.length > 150 && '...'}
              </div>
            </div>
          </>
        )}
      </Card.Body>
    </Card>
  );
};

export default CallCard;
