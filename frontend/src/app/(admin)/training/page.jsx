import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import TrainingDashboard from './components/TrainingDashboard';
import ContentGenerator from './components/ContentGenerator';

const tabStyles = `
  .training-tabs {
    display: flex;
    gap: 8px;
    padding: 0 20px;
    margin-top: 20px;
    margin-bottom: -20px;
  }

  .training-tab {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 24px;
    background: transparent;
    border: none;
    border-radius: 12px 12px 0 0;
    color: #787B84;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .training-tab:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.05);
  }

  .training-tab.active {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    color: #BEFF1D;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom: none;
  }

  .training-tab-icon {
    width: 20px;
    height: 20px;
  }
`;

const TrainingPage = () => {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('dashboard');

  return (
    <>
      <style>{tabStyles}</style>

      {/* Tabs */}
      <div className="training-tabs">
        <button
          className={`training-tab ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setActiveTab('dashboard')}
        >
          <IconifyIcon
            icon="solar:diploma-bold-duotone"
            width={20}
            className="training-tab-icon"
          />
          {t('training.dashboardTab', 'Team Dashboard')}
        </button>

        <button
          className={`training-tab ${activeTab === 'generator' ? 'active' : ''}`}
          onClick={() => setActiveTab('generator')}
        >
          <IconifyIcon
            icon="solar:magic-stick-3-bold-duotone"
            width={20}
            className="training-tab-icon"
          />
          {t('training.generatorTab', 'AI Content Generator')}
        </button>
      </div>

      {/* Tab Content */}
      {activeTab === 'dashboard' ? (
        <TrainingDashboard />
      ) : (
        <ContentGenerator />
      )}
    </>
  );
};

export default TrainingPage;
