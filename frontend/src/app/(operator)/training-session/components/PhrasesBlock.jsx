import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .phrases-block {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(236, 72, 153, 0.3);
    padding: 24px;
    margin-bottom: 20px;
  }

  .phrases-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
  }

  .phrases-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: rgba(236, 72, 153, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .phrases-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .phrases-categories {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .phrases-category {
    background: rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    overflow: hidden;
  }

  .phrases-category-header {
    padding: 14px 16px;
    display: flex;
    align-items: center;
    gap: 10px;
    cursor: pointer;
    transition: background 0.2s ease;
  }

  .phrases-category-header:hover {
    background: rgba(255, 255, 255, 0.03);
  }

  .phrases-category-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .phrases-category-dot.blue { background: #3b82f6; }
  .phrases-category-dot.green { background: #22c55e; }
  .phrases-category-dot.purple { background: #8b5cf6; }
  .phrases-category-dot.yellow { background: #f59e0b; }
  .phrases-category-dot.pink { background: #ec4899; }

  .phrases-category-name {
    font-size: 15px;
    font-weight: 600;
    color: #fff;
    flex: 1;
  }

  .phrases-category-count {
    font-size: 13px;
    color: #787B84;
  }

  .phrases-category-toggle {
    color: #787B84;
    transition: transform 0.2s ease;
  }

  .phrases-category-toggle.open {
    transform: rotate(180deg);
  }

  .phrases-list {
    padding: 0 16px 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .phrase-item {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 8px;
    font-size: 14px;
    color: #d1d5db;
    line-height: 1.5;
    cursor: pointer;
    transition: all 0.2s ease;
    border: 1px solid transparent;
  }

  .phrase-item:hover {
    background: rgba(236, 72, 153, 0.1);
    border-color: rgba(236, 72, 153, 0.2);
  }

  .phrase-icon {
    color: #787B84;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .phrase-copied {
    position: fixed;
    bottom: 24px;
    left: 50%;
    transform: translateX(-50%);
    background: rgba(34, 197, 94, 0.9);
    color: #fff;
    padding: 12px 24px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 500;
    z-index: 1000;
    animation: fadeInOut 2s ease;
  }

  @keyframes fadeInOut {
    0% { opacity: 0; transform: translateX(-50%) translateY(10px); }
    10% { opacity: 1; transform: translateX(-50%) translateY(0); }
    90% { opacity: 1; transform: translateX(-50%) translateY(0); }
    100% { opacity: 0; transform: translateX(-50%) translateY(-10px); }
  }
`;

const PhrasesBlock = ({ block, isCompleted }) => {
  const { t } = useTranslation();
  const categories = block.categories || [];
  const [expandedCategories, setExpandedCategories] = useState(
    categories.reduce((acc, cat, idx) => ({ ...acc, [idx]: true }), {})
  );
  const [copiedPhrase, setCopiedPhrase] = useState(null);

  const toggleCategory = (idx) => {
    setExpandedCategories(prev => ({
      ...prev,
      [idx]: !prev[idx]
    }));
  };

  const copyPhrase = async (phrase) => {
    try {
      await navigator.clipboard.writeText(phrase);
      setCopiedPhrase(phrase);
      setTimeout(() => setCopiedPhrase(null), 2000);
    } catch (err) {
      console.error('Failed to copy:', err);
    }
  };

  return (
    <>
      <style>{styles}</style>
      <div className="phrases-block">
        <div className="phrases-header">
          <div className="phrases-icon">
            <IconifyIcon icon="solar:chat-square-like-bold" width={24} style={{ color: '#ec4899' }} />
          </div>
          <div className="phrases-title">{block.title}</div>
          {isCompleted && (
            <IconifyIcon
              icon="solar:check-circle-bold"
              width={24}
              style={{ color: '#22c55e', marginLeft: 'auto' }}
            />
          )}
        </div>

        <div className="phrases-categories">
          {categories.map((category, idx) => (
            <div key={idx} className="phrases-category">
              <div
                className="phrases-category-header"
                onClick={() => toggleCategory(idx)}
              >
                <span className={`phrases-category-dot ${category.color || 'blue'}`} />
                <span className="phrases-category-name">{category.name}</span>
                <span className="phrases-category-count">
                  {category.phrases?.length || 0} {t('operator.phrases', 'phrases')}
                </span>
                <IconifyIcon
                  icon="solar:alt-arrow-down-linear"
                  width={18}
                  className={`phrases-category-toggle ${expandedCategories[idx] ? 'open' : ''}`}
                />
              </div>

              {expandedCategories[idx] && category.phrases && (
                <div className="phrases-list">
                  {category.phrases.map((phrase, phraseIdx) => (
                    <div
                      key={phraseIdx}
                      className="phrase-item"
                      onClick={() => copyPhrase(phrase)}
                      title={t('operator.clickToCopy', 'Click to copy')}
                    >
                      <IconifyIcon
                        icon="solar:quote-up-square-bold"
                        width={18}
                        className="phrase-icon"
                      />
                      <span>{phrase}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {copiedPhrase && (
        <div className="phrase-copied">
          <IconifyIcon icon="solar:copy-bold" width={16} style={{ marginRight: 8 }} />
          {t('operator.phraseCopied', 'Phrase copied!')}
        </div>
      )}
    </>
  );
};

export default PhrasesBlock;
