import { useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import './PortalLayout.scss';

const LANGS = ['uz', 'ru', 'en'];

export default function PortalLayout() {
  const { user, logout } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const isRop = user?.role === 'rop' || user?.role === 'admin';

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const changeLang = (lng) => {
    i18n.changeLanguage(lng);
    localStorage.setItem('_LEARN_PORTAL_LANG_', lng);
  };

  const closeSidebar = () => setSidebarOpen(false);

  const handleNavClick = () => {
    if (window.innerWidth <= 768) {
      setSidebarOpen(false);
    }
  };

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : '?';

  return (
    <div className="portal-layout">
      {/* Mobile overlay */}
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={closeSidebar}
      />

      {/* Sidebar */}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        {/* Logo */}
        <div className="sidebar-logo">
          <div className="sidebar-logo-icon">
            <Icon icon="solar:graduation-cap-bold" width={24} />
          </div>
          <span className="sidebar-logo-text">Xanavi</span>
        </div>

        {/* Navigation */}
        <nav className="sidebar-nav">
          <div className="nav-section">
            <NavLink to="/dashboard" className="nav-item" onClick={handleNavClick} data-tooltip={t('dashboard')}>
              <Icon icon="solar:home-2-bold" width={20} />
              <span className="nav-label">{t('dashboard')}</span>
            </NavLink>
            <NavLink to="/my-trainings" className="nav-item" onClick={handleNavClick} data-tooltip={t('my_trainings')}>
              <Icon icon="solar:book-2-bold" width={20} />
              <span className="nav-label">{t('my_trainings')}</span>
            </NavLink>
            <NavLink to="/my-calls" className="nav-item" onClick={handleNavClick} data-tooltip={t('my_calls')}>
              <Icon icon="solar:phone-calling-bold" width={20} />
              <span className="nav-label">{t('my_calls')}</span>
            </NavLink>
            <NavLink to="/my-scores" className="nav-item" onClick={handleNavClick} data-tooltip={t('my_scores')}>
              <Icon icon="solar:chart-2-bold" width={20} />
              <span className="nav-label">{t('my_scores')}</span>
            </NavLink>
          </div>

          {isRop && (
            <div className="nav-section">
              <div className="nav-divider" />
              <NavLink to="/team" end className="nav-item" onClick={handleNavClick} data-tooltip={t('team_dashboard')}>
                <Icon icon="solar:users-group-rounded-bold" width={20} />
                <span className="nav-label">{t('team_dashboard')}</span>
              </NavLink>
              <NavLink to="/team/operators" className="nav-item" onClick={handleNavClick} data-tooltip={t('operators')}>
                <Icon icon="solar:user-id-bold" width={20} />
                <span className="nav-label">{t('operators')}</span>
              </NavLink>
              <NavLink to="/team/assign-training" className="nav-item" onClick={handleNavClick} data-tooltip={t('assign_training')}>
                <Icon icon="solar:clipboard-add-bold" width={20} />
                <span className="nav-label">{t('assign_training')}</span>
              </NavLink>
              <NavLink to="/team/progress" className="nav-item" onClick={handleNavClick} data-tooltip={t('team_progress')}>
                <Icon icon="solar:graph-up-bold" width={20} />
                <span className="nav-label">{t('team_progress')}</span>
              </NavLink>
              <NavLink to="/team/recommendations" className="nav-item" onClick={handleNavClick} data-tooltip={t('recommendations')}>
                <Icon icon="solar:lightbulb-bolt-bold" width={20} />
                <span className="nav-label">{t('recommendations')}</span>
              </NavLink>
            </div>
          )}
        </nav>

        {/* Bottom section */}
        <div className="sidebar-bottom">
          <button className="nav-item logout-item" onClick={handleLogout} data-tooltip={t('logout')}>
            <Icon icon="solar:logout-2-bold" width={20} />
            <span className="nav-label">{t('logout')}</span>
          </button>
          <div className="sidebar-avatar" data-tooltip={user?.name}>
            <span>{userInitial}</span>
          </div>
        </div>
      </aside>

      {/* Header */}
      <header className="portal-header">
        <div className="header-left">
          <button className="mobile-menu-btn" onClick={() => setSidebarOpen(true)}>
            <Icon icon="solar:hamburger-menu-bold" width={22} />
          </button>
        </div>
        <div className="header-right">
          <div className="header-lang-switcher">
            {LANGS.map(lng => (
              <button
                key={lng}
                className={`header-lang-btn ${i18n.language === lng ? 'active' : ''}`}
                onClick={() => changeLang(lng)}
              >
                {lng.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="header-avatar">
            <span>{userInitial}</span>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
