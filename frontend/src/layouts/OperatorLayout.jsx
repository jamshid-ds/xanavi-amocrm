import { Container } from 'react-bootstrap';
import { useAuthContext } from '@/context/useAuthContext';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const styles = `
  .operator-layout {
    min-height: 100vh;
    background: #0f1117;
  }

  .operator-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 24px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.95) 0%, rgba(26, 31, 44, 0.85) 100%);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    position: sticky;
    top: 0;
    z-index: 100;
    backdrop-filter: blur(10px);
  }

  .operator-logo {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .operator-logo-icon {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: linear-gradient(135deg, #BEFF1D 0%, #8BC34A 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .operator-logo-text {
    font-size: 18px;
    font-weight: 700;
    color: #fff;
  }

  .operator-user-info {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .operator-user-name {
    text-align: right;
  }

  .operator-user-name-text {
    font-size: 14px;
    font-weight: 600;
    color: #fff;
  }

  .operator-user-role {
    font-size: 12px;
    color: #787B84;
  }

  .operator-logout-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    background: rgba(239, 68, 68, 0.1);
    border: 1px solid rgba(239, 68, 68, 0.2);
    border-radius: 10px;
    color: #ef4444;
    font-size: 14px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.2s ease;
  }

  .operator-logout-btn:hover {
    background: rgba(239, 68, 68, 0.2);
    border-color: rgba(239, 68, 68, 0.4);
  }

  .operator-content {
    padding: 24px;
    min-height: calc(100vh - 73px);
  }

  @media (max-width: 768px) {
    .operator-header {
      padding: 12px 16px;
    }

    .operator-user-name {
      display: none;
    }

    .operator-logout-btn span {
      display: none;
    }

    .operator-content {
      padding: 16px;
    }
  }
`;

const OperatorLayout = ({ children }) => {
  const { t } = useTranslation();
  const { user, removeSession } = useAuthContext();

  const handleLogout = () => {
    removeSession();
  };

  return (
    <>
      <style>{styles}</style>
      <div className="operator-layout">
        {/* Header */}
        <header className="operator-header">
          <div className="operator-logo">
            <div className="operator-logo-icon">
              <IconifyIcon icon="solar:diploma-bold" width={24} style={{ color: '#1A1F2C' }} />
            </div>
            <span className="operator-logo-text">{t('operator.training', 'Training Portal')}</span>
          </div>

          <div className="operator-user-info">
            <div className="operator-user-name">
              <div className="operator-user-name-text">{user?.username || 'Operator'}</div>
              <div className="operator-user-role">{t('operator.role', 'Operator')}</div>
            </div>
            <button className="operator-logout-btn" onClick={handleLogout}>
              <IconifyIcon icon="solar:logout-2-linear" width={18} />
              <span>{t('common.logout', 'Logout')}</span>
            </button>
          </div>
        </header>

        {/* Content */}
        <main className="operator-content">
          <Container fluid>{children}</Container>
        </main>
      </div>
    </>
  );
};

export default OperatorLayout;
