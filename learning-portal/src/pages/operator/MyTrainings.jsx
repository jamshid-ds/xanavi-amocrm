import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getMyTrainings } from '../../api/operator';
import { Icon } from '@iconify/react';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import EmptyState from '../../components/common/EmptyState';
import './MyTrainings.scss';

export default function MyTrainings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [trainings, setTrainings] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getMyTrainings()
      .then(data => setTrainings(data.trainings || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner />;

  return (
    <div className="trainings-page">
      <h1 className="page-title">{t('my_trainings')}</h1>

      {trainings.length === 0 ? (
        <EmptyState icon="solar:book-2-line-duotone" message={t('no_data')} />
      ) : (
        <div className="trainings-grid">
          {trainings.map(tr => (
            <div
              key={tr.id}
              className="training-card"
              onClick={() => navigate(`/training/${tr.id}`)}
            >
              <div className="training-header">
                <div className="training-icon">
                  <Icon icon="solar:book-2-bold" width={20} />
                </div>
                <span className={`status-badge ${tr.my_status}`}>{t(tr.my_status)}</span>
              </div>
              <h3 className="training-name">{tr.training_name}</h3>
              {tr.description && <p className="training-desc">{tr.description}</p>}
              <div className="training-meta">
                <span>
                  <Icon icon="solar:clock-circle-bold" width={14} />
                  {tr.duration_minutes} {t('min')}
                </span>
                <span className="training-type">{tr.content_type}</span>
              </div>
              <div className="training-action">
                {tr.my_status === 'pending' && (
                  <span className="action-text">{t('start_training') || 'Start'}</span>
                )}
                {tr.my_status === 'in_progress' && (
                  <span className="action-text">{t('continue') || 'Continue'}</span>
                )}
                {tr.my_status === 'completed' && (
                  <Icon icon="solar:verified-check-bold" width={18} style={{ color: '#4ade80' }} />
                )}
                <Icon icon="solar:arrow-right-bold" width={14} style={{ color: 'rgba(255,255,255,0.3)' }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
