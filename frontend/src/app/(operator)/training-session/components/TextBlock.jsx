import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .text-block {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(59, 130, 246, 0.3);
    padding: 24px;
    margin-bottom: 20px;
  }

  .text-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
  }

  .text-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: rgba(59, 130, 246, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .text-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .text-read-time {
    font-size: 13px;
    color: #787B84;
    margin-top: 4px;
  }

  .text-intro {
    font-size: 15px;
    color: #d1d5db;
    margin-bottom: 24px;
    line-height: 1.7;
    padding: 16px;
    background: rgba(59, 130, 246, 0.1);
    border-radius: 12px;
    border-left: 4px solid #3b82f6;
  }

  .text-section {
    margin-bottom: 24px;
  }

  .text-section:last-child {
    margin-bottom: 0;
  }

  .text-section-title {
    font-size: 16px;
    font-weight: 600;
    color: #fff;
    margin-bottom: 12px;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .text-points {
    list-style: none;
    padding: 0;
    margin: 0;
  }

  .text-point {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 10px 0;
    color: #a0a3ab;
    font-size: 14px;
    line-height: 1.6;
    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
  }

  .text-point:last-child {
    border-bottom: none;
  }

  .text-point-bullet {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #3b82f6;
    margin-top: 8px;
    flex-shrink: 0;
  }
`;

const TextBlock = ({ block, isCompleted }) => {
  const { t } = useTranslation();
  const content = block.content || {};

  return (
    <>
      <style>{styles}</style>
      <div className="text-block">
        <div className="text-header">
          <div className="text-icon">
            <IconifyIcon icon="solar:book-bookmark-bold" width={24} style={{ color: '#3b82f6' }} />
          </div>
          <div>
            <div className="text-title">{block.title}</div>
            {block.read_time && (
              <div className="text-read-time">
                <IconifyIcon icon="solar:clock-circle-linear" width={14} style={{ marginRight: 4 }} />
                {block.read_time}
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

        {content.intro && (
          <div className="text-intro">{content.intro}</div>
        )}

        {content.sections && content.sections.map((section, idx) => (
          <div key={idx} className="text-section">
            <h4 className="text-section-title">
              <IconifyIcon icon="solar:bookmark-bold" width={18} style={{ color: '#3b82f6' }} />
              {section.title}
            </h4>
            <ul className="text-points">
              {section.points && section.points.map((point, pointIdx) => (
                <li key={pointIdx} className="text-point">
                  <span className="text-point-bullet" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
};

export default TextBlock;
