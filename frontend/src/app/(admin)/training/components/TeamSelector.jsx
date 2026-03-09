import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .team-selector {
    position: relative;
  }

  .team-selector-button {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 20px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;
    color: #fff;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    min-width: 200px;
    transition: all 0.2s ease;
  }

  .team-selector-button:hover {
    border-color: rgba(255, 255, 255, 0.15);
    background: rgba(255, 255, 255, 0.05);
  }

  .team-selector-button.open {
    border-color: #BEFF1D;
  }

  .team-selector-dropdown {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    right: 0;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.95) 3.33%, rgba(26, 31, 44, 0.9) 100%);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 12px;
    padding: 8px;
    z-index: 1000;
    box-shadow: 0 10px 40px rgba(0, 0, 0, 0.3);
    backdrop-filter: blur(10px);
  }

  .team-option {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.15s ease;
    color: #787B84;
  }

  .team-option:hover {
    background: rgba(255, 255, 255, 0.05);
    color: #fff;
  }

  .team-option.selected {
    background: rgba(190, 255, 29, 0.1);
    color: #BEFF1D;
  }

  .team-option-icon {
    width: 36px;
    height: 36px;
    border-radius: 8px;
    background: rgba(255, 255, 255, 0.05);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .team-option-info {
    flex: 1;
  }

  .team-option-name {
    font-size: 14px;
    font-weight: 500;
  }

  .team-option-count {
    font-size: 12px;
    opacity: 0.7;
  }

  .team-selector-chevron {
    transition: transform 0.2s ease;
  }

  .team-selector-chevron.open {
    transform: rotate(180deg);
  }
`;

const TeamSelector = ({ teams, selectedTeam, onSelect }) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (team) => {
    onSelect(team);
    setIsOpen(false);
  };

  return (
    <>
      <style>{styles}</style>
      <div className="team-selector" ref={dropdownRef}>
        <button
          className={`team-selector-button ${isOpen ? 'open' : ''}`}
          onClick={() => setIsOpen(!isOpen)}
        >
          <IconifyIcon icon="solar:users-group-rounded-bold" width={20} />
          <span style={{ flex: 1, textAlign: 'left' }}>
            {selectedTeam ? selectedTeam.name : t('training.selectTeam', 'Select Team')}
          </span>
          <IconifyIcon
            icon="solar:alt-arrow-down-linear"
            width={16}
            className={`team-selector-chevron ${isOpen ? 'open' : ''}`}
          />
        </button>

        {isOpen && (
          <div className="team-selector-dropdown">
            {teams.length === 0 ? (
              <div className="team-option" style={{ cursor: 'default', color: '#787B84' }}>
                {t('training.noTeamsAvailable', 'No teams available')}
              </div>
            ) : (
              teams.map((team) => (
                <div
                  key={team.id}
                  className={`team-option ${selectedTeam?.id === team.id ? 'selected' : ''}`}
                  onClick={() => handleSelect(team)}
                >
                  <div className="team-option-icon">
                    <IconifyIcon icon="solar:users-group-rounded-linear" width={18} />
                  </div>
                  <div className="team-option-info">
                    <div className="team-option-name">{team.name}</div>
                    <div className="team-option-count">
                      {team.operator_count || 0} {t('training.members', 'members')}
                    </div>
                  </div>
                  {selectedTeam?.id === team.id && (
                    <IconifyIcon icon="solar:check-circle-bold" width={18} style={{ color: '#BEFF1D' }} />
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default TeamSelector;
