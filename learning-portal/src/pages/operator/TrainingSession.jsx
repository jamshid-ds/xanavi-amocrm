import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getTrainingDetail, startTraining, completeTraining } from '../../api/operator';
import { Icon } from '@iconify/react';
import { toast } from 'react-toastify';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import './TrainingSession.scss';

const BLOCK_ICONS = {
  video: 'solar:videocamera-record-bold',
  audio: 'solar:music-note-2-bold',
  text: 'solar:document-text-bold',
  infographic: 'solar:gallery-bold',
  checklist: 'solar:checklist-bold',
  phrases: 'solar:chat-round-dots-bold',
};

export default function TrainingSession() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [training, setTraining] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const load = () => {
    getTrainingDetail(id)
      .then(setTraining)
      .catch(() => navigate('/my-trainings'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [id]);

  const handleStart = async () => {
    setActionLoading(true);
    try {
      await startTraining(id);
      toast.success(t('training_started'));
      load();
    } catch { toast.error(t('error')); }
    finally { setActionLoading(false); }
  };

  const handleComplete = async () => {
    setActionLoading(true);
    try {
      await completeTraining(id);
      toast.success(t('training_completed'));
      load();
    } catch { toast.error(t('error')); }
    finally { setActionLoading(false); }
  };

  if (loading) return <LoadingSpinner />;
  if (!training) return null;

  const blocks = training.content_blocks || [];
  const status = training.my_status;

  return (
    <div className="training-session">
      <button className="back-btn" onClick={() => navigate('/my-trainings')}>
        <Icon icon="solar:arrow-left-bold" width={18} /> {t('back')}
      </button>

      <div className="session-header glass-card">
        <div className="session-header-top">
          <div className="session-header-info">
            <h1>{training.training_name}</h1>
            {training.description && <p className="session-desc">{training.description}</p>}
            <div className="session-meta">
              <span className={`status-badge ${status}`}>{t(status)}</span>
              <span className="session-duration">
                <Icon icon="solar:clock-circle-bold" width={14} />
                {training.duration_minutes} {t('min')}
              </span>
            </div>
          </div>
          <div className="session-actions">
            {status === 'pending' && (
              <button className="btn btn-accent" onClick={handleStart} disabled={actionLoading}>
                <Icon icon="solar:play-bold" width={16} /> {t('start_training')}
              </button>
            )}
            {status === 'in_progress' && (
              <button className="btn btn-accent" onClick={handleComplete} disabled={actionLoading}>
                <Icon icon="solar:check-circle-bold" width={16} /> {t('complete_training')}
              </button>
            )}
            {status === 'completed' && (
              <span className="completed-badge">
                <Icon icon="solar:verified-check-bold" width={20} /> {t('completed')}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="content-blocks">
        {blocks.map((block, i) => (
          <div key={i} className="content-block glass-card">
            <div className="block-header">
              <div className="block-icon-wrap">
                <Icon icon={BLOCK_ICONS[block.type] || 'solar:document-bold'} width={18} />
              </div>
              <span className="block-type">{t(block.type)}</span>
            </div>
            {block.title && <h3 className="block-title">{block.title}</h3>}

            {block.type === 'video' && block.url && (
              <div className="block-video">
                <video controls src={block.url} style={{ width: '100%', borderRadius: 10 }} />
              </div>
            )}

            {block.type === 'audio' && block.url && (
              <audio controls src={block.url} style={{ width: '100%' }} />
            )}

            {block.type === 'text' && (
              <div className="block-text">{block.content}</div>
            )}

            {block.type === 'infographic' && block.url && (
              <img src={block.url} alt="" style={{ width: '100%', borderRadius: 10 }} />
            )}

            {block.type === 'checklist' && block.items && (
              <ul className="block-checklist">
                {block.items.map((item, j) => (
                  <li key={j}><Icon icon="solar:check-circle-bold" width={16} /> {item}</li>
                ))}
              </ul>
            )}

            {block.type === 'phrases' && block.items && (
              <div className="block-phrases">
                {block.items.map((phrase, j) => (
                  <div key={j} className="phrase-item">
                    <div className="phrase-label">{phrase.label || `#${j + 1}`}</div>
                    <div className="phrase-text">{phrase.text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {status === 'in_progress' && blocks.length > 0 && (
        <div className="bottom-action">
          <button className="btn btn-accent btn-lg" onClick={handleComplete} disabled={actionLoading}>
            <Icon icon="solar:check-circle-bold" width={20} /> {t('complete_training')}
          </button>
        </div>
      )}
    </div>
  );
}
