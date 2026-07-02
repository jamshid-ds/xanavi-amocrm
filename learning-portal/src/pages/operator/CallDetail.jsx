import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getMyCallDetail } from '../../api/operator';
import { Icon } from '@iconify/react';
import ScoreCircle from '../../components/common/ScoreCircle';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import './CallDetail.scss';

const SCORE_BLOCKS = [
  { key: 'opening_score', label: 'opening', max: 10 },
  { key: 'discovery_score', label: 'discovery', max: 25 },
  { key: 'presentation_score', label: 'presentation', max: 30 },
  { key: 'objection_score', label: 'objection', max: 20 },
  { key: 'closing_score', label: 'closing', max: 15 },
];

function barColor(score, max) {
  const pct = max > 0 ? (score / max) * 100 : 0;
  if (pct >= 70) return '#22c55e';
  if (pct >= 40) return '#f59e0b';
  return '#ef4444';
}

export default function CallDetail() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [call, setCall] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMyCallDetail(id)
      .then(setCall)
      .catch(() => navigate('/analytics'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <LoadingSpinner />;
  if (!call) return null;

  return (
    <div className="call-detail">
      <div className="call-detail__top-bar">
        <button className="back-btn" onClick={() => navigate('/analytics')}>
          <Icon icon="solar:arrow-left-bold" width={18} /> {t('back')}
        </button>
        <a
          className="btn btn-secondary btn-sm"
          href={`https://xanavi-ai.uz/calls?deal_id=${call.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Icon icon="solar:monitor-linear" width={14} /> {t('admin_panel')}
        </a>
      </div>

      <div className="detail-header card">
        <div className="header-info">
          <h1>{call.phone_number || `${t('call_number')} #${call.id}`}</h1>
          <div className="header-meta">
            {call.call_created_at && (
              <span>
                <Icon icon="solar:calendar-bold" width={14} />
                {new Date(call.call_created_at * 1000).toLocaleString()}
              </span>
            )}
            <span>{call.source_type}</span>
            {call.call_direction && (
              <span className={`direction-badge ${call.call_direction}`}>
                <Icon
                  icon={call.call_direction === 'inbound' ? 'solar:incoming-call-bold' : 'solar:outgoing-call-bold'}
                  width={14}
                />
                {t(call.call_direction)}
              </span>
            )}
          </div>
        </div>
        {call.total_score != null && (
          <ScoreCircle score={call.total_score} size={72} />
        )}
      </div>

      {call.total_score != null && (
        <div className="scores-breakdown card">
          <h3>{t('score_breakdown')}</h3>
          <div className="scores-list">
            {SCORE_BLOCKS.map(b => {
              const val = call[b.key] || 0;
              const pct = b.max > 0 ? (val / b.max) * 100 : 0;
              return (
                <div key={b.key} className="score-row">
                  <div className="score-row-label">{t(b.label)}</div>
                  <div className="score-row-bar">
                    <div
                      className="score-row-fill"
                      style={{ width: `${pct}%`, background: barColor(val, b.max) }}
                    />
                  </div>
                  <div className="score-row-value" style={{ color: barColor(val, b.max) }}>
                    {val}/{b.max}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {call.top_strengths?.length > 0 && (
        <div className="card insights strengths">
          <h3>
            <Icon icon="solar:star-bold" width={18} style={{ color: '#4ade80' }} />
            {t('strengths')}
          </h3>
          <ul>
            {call.top_strengths.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </div>
      )}

      {call.top_improvements?.length > 0 && (
        <div className="card insights improvements">
          <h3>
            <Icon icon="solar:arrow-up-bold" width={18} style={{ color: '#fbbf24' }} />
            {t('improvements')}
          </h3>
          <ul>
            {call.top_improvements.map((s, i) => <li key={i}>{s}</li>)}
          </ul>
        </div>
      )}

      {call.transcription && (
        <div className="card transcription">
          <h3>
            <Icon icon="solar:document-text-bold" width={18} style={{ color: '#00e5ff' }} />
            {t('transcription')}
          </h3>
          <pre>{call.transcription}</pre>
        </div>
      )}
    </div>
  );
}
