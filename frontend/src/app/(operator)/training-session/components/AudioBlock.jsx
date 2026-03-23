import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .audio-block {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(34, 197, 94, 0.3);
    padding: 24px;
    margin-bottom: 20px;
  }

  .audio-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }

  .audio-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: rgba(34, 197, 94, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .audio-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .audio-duration {
    font-size: 13px;
    color: #787B84;
    margin-top: 4px;
  }

  .audio-description {
    font-size: 14px;
    color: #a0a3ab;
    margin-bottom: 20px;
    line-height: 1.6;
  }

  .audio-placeholder {
    background: rgba(0, 0, 0, 0.3);
    border-radius: 12px;
    padding: 32px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    border: 2px dashed rgba(34, 197, 94, 0.3);
  }

  .audio-placeholder-icon {
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: rgba(34, 197, 94, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .audio-placeholder-text {
    color: #787B84;
    font-size: 14px;
  }

  .audio-player {
    width: 100%;
    height: 48px;
  }
`;

const getMediaUrl = (url) => {
  if (!url) return url;
  if (url.startsWith('/api/')) {
    const base = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
    return base.replace(/\/api$/, '') + url;
  }
  return url;
};

const AudioBlock = ({ block, isCompleted, onComplete }) => {
  const { t } = useTranslation();

  return (
    <>
      <style>{styles}</style>
      <div className="audio-block">
        <div className="audio-header">
          <div className="audio-icon">
            <IconifyIcon icon="solar:music-note-slider-bold" width={24} style={{ color: '#22c55e' }} />
          </div>
          <div>
            <div className="audio-title">{block.title}</div>
            {block.duration && (
              <div className="audio-duration">
                <IconifyIcon icon="solar:clock-circle-linear" width={14} style={{ marginRight: 4 }} />
                {block.duration}
              </div>
            )}
          </div>
          {isCompleted && (
            <IconifyIcon
              icon="solar:check-circle-bold"
              width={24}
              style={{ color: '#22c55e', marginLeft: 'auto' }}
            />
          )}
        </div>

        {block.description && (
          <p className="audio-description">{block.description}</p>
        )}

        {(block.audio_url || block.url) ? (
          <audio
            className="audio-player"
            controls
            src={getMediaUrl(block.audio_url || block.url)}
            onEnded={onComplete}
          />
        ) : (
          <div className="audio-placeholder">
            <div className="audio-placeholder-icon">
              <IconifyIcon icon="solar:music-note-slider-bold-duotone" width={32} style={{ color: '#22c55e' }} />
            </div>
            <span className="audio-placeholder-text">
              {t('operator.audioComingSoon', 'Audio content coming soon')}
            </span>
          </div>
        )}
      </div>
    </>
  );
};

export default AudioBlock;
