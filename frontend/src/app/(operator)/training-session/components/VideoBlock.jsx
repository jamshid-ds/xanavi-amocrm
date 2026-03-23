import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .video-block {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(139, 92, 246, 0.3);
    padding: 24px;
    margin-bottom: 20px;
  }

  .video-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }

  .video-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: rgba(139, 92, 246, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .video-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .video-duration {
    font-size: 13px;
    color: #787B84;
    margin-top: 4px;
  }

  .video-description {
    font-size: 14px;
    color: #a0a3ab;
    margin-bottom: 20px;
    line-height: 1.6;
  }

  .video-placeholder {
    background: rgba(0, 0, 0, 0.3);
    border-radius: 12px;
    aspect-ratio: 16/9;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    border: 2px dashed rgba(139, 92, 246, 0.3);
  }

  .video-placeholder-icon {
    width: 80px;
    height: 80px;
    border-radius: 50%;
    background: rgba(139, 92, 246, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .video-placeholder-text {
    color: #787B84;
    font-size: 14px;
  }

  .video-player {
    width: 100%;
    border-radius: 12px;
    aspect-ratio: 16/9;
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

const VideoBlock = ({ block, isCompleted, onComplete }) => {
  const { t } = useTranslation();

  return (
    <>
      <style>{styles}</style>
      <div className="video-block">
        <div className="video-header">
          <div className="video-icon">
            <IconifyIcon icon="solar:video-frame-play-horizontal-bold" width={24} style={{ color: '#8b5cf6' }} />
          </div>
          <div>
            <div className="video-title">{block.title}</div>
            {block.duration && (
              <div className="video-duration">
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
          <p className="video-description">{block.description}</p>
        )}

        {(block.video_url || block.url) ? (
          <video
            className="video-player"
            controls
            src={getMediaUrl(block.video_url || block.url)}
            onEnded={onComplete}
          />
        ) : (
          <div className="video-placeholder">
            <div className="video-placeholder-icon">
              <IconifyIcon icon="solar:video-frame-play-horizontal-bold-duotone" width={40} style={{ color: '#8b5cf6' }} />
            </div>
            <span className="video-placeholder-text">
              {t('operator.videoComingSoon', 'Video content coming soon')}
            </span>
          </div>
        )}
      </div>
    </>
  );
};

export default VideoBlock;
