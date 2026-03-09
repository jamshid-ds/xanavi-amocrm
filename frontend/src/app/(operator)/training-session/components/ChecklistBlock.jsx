import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .checklist-block {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 16px;
    border: 1px solid rgba(16, 185, 129, 0.3);
    padding: 24px;
    margin-bottom: 20px;
  }

  .checklist-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 20px;
  }

  .checklist-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    background: rgba(16, 185, 129, 0.15);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .checklist-title {
    font-size: 18px;
    font-weight: 600;
    color: #fff;
  }

  .checklist-progress {
    font-size: 13px;
    color: #787B84;
    margin-top: 4px;
  }

  .checklist-items {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .checklist-item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 16px;
    background: rgba(0, 0, 0, 0.2);
    border-radius: 12px;
    cursor: pointer;
    transition: all 0.2s ease;
    border: 1px solid transparent;
  }

  .checklist-item:hover {
    background: rgba(16, 185, 129, 0.1);
    border-color: rgba(16, 185, 129, 0.2);
  }

  .checklist-item.checked {
    background: rgba(16, 185, 129, 0.1);
    border-color: rgba(16, 185, 129, 0.3);
  }

  .checklist-checkbox {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    border: 2px solid rgba(255, 255, 255, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.2s ease;
  }

  .checklist-item.checked .checklist-checkbox {
    background: #10b981;
    border-color: #10b981;
  }

  .checklist-item-text {
    color: #a0a3ab;
    font-size: 14px;
    line-height: 1.5;
    flex: 1;
  }

  .checklist-item.checked .checklist-item-text {
    color: #fff;
  }
`;

const ChecklistBlock = ({ block, isCompleted, checklistState, onChecklistChange }) => {
  const { t } = useTranslation();
  const items = block.items || [];
  const [localState, setLocalState] = useState(checklistState || {});

  useEffect(() => {
    if (checklistState) {
      setLocalState(checklistState);
    }
  }, [checklistState]);

  const handleToggle = (itemId) => {
    const newState = {
      ...localState,
      [itemId]: !localState[itemId]
    };
    setLocalState(newState);
    if (onChecklistChange) {
      onChecklistChange(newState);
    }
  };

  const checkedCount = Object.values(localState).filter(Boolean).length;

  return (
    <>
      <style>{styles}</style>
      <div className="checklist-block">
        <div className="checklist-header">
          <div className="checklist-icon">
            <IconifyIcon icon="solar:checklist-bold" width={24} style={{ color: '#10b981' }} />
          </div>
          <div>
            <div className="checklist-title">{block.title}</div>
            <div className="checklist-progress">
              {checkedCount} / {items.length} {t('operator.completed', 'completed')}
            </div>
          </div>
          {isCompleted && (
            <IconifyIcon
              icon="solar:check-circle-bold"
              width={24}
              style={{ color: '#22c55e', marginLeft: 'auto' }}
            />
          )}
        </div>

        <div className="checklist-items">
          {items.map((item) => (
            <div
              key={item.id}
              className={`checklist-item ${localState[item.id] ? 'checked' : ''}`}
              onClick={() => handleToggle(item.id)}
            >
              <div className="checklist-checkbox">
                {localState[item.id] && (
                  <IconifyIcon icon="solar:check-read-bold" width={16} style={{ color: '#fff' }} />
                )}
              </div>
              <span className="checklist-item-text">{item.text}</span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
};

export default ChecklistBlock;
