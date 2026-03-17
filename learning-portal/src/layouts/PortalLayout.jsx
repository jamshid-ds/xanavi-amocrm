import { useState, useEffect, useCallback } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import './PortalLayout.scss';

const LANGS = ['uz', 'ru', 'en'];
const THEME_KEY = '_LEARN_PORTAL_THEME_';

export default function PortalLayout() {
  const { user, logout } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // ── Dark mode ──
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  const toggleTheme = useCallback(() => setIsDark(prev => !prev), []);

  // ── Language cycling ──
  const cycleLang = useCallback(() => {
    const currentIdx = LANGS.indexOf(i18n.language);
    const nextIdx = (currentIdx + 1) % LANGS.length;
    const next = LANGS[nextIdx];
    i18n.changeLanguage(next);
    localStorage.setItem('_LEARN_PORTAL_LANG_', next);
  }, [i18n]);

  const isRop = user?.role === 'rop' || user?.role === 'admin';

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleNavClick = () => setMobileMenuOpen(false);

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : '?';
  const userName = user?.name || 'User';

  // Navigation — exactly 3 tabs like prototype
  const navItems = [
    { to: '/hub', label: t('program') },
    { to: '/analytics', label: t('analytics') },
  ];
  if (isRop) {
    navItems.push({ to: '/team', label: t('team') });
  }

  return (
    <div className="portal-layout">
      {/* ── Header ── */}
      <header className="top-header">
        <div className="top-header__inner">
          {/* Left: Logo */}
          <div className="top-header__left">
            <NavLink to={isRop ? '/team' : '/hub'} className="top-header__logo" onClick={handleNavClick}>
              <div className="top-header__logo-icon">
                <Icon icon="solar:graduation-cap-bold" width={20} />
              </div>
              <span className="top-header__logo-text">
                Xanavi <span className="top-header__logo-dim">Learn</span>
              </span>
            </NavLink>
          </div>

          {/* Center: Desktop Nav */}
          <nav className="top-header__nav">
            {navItems.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `top-header__nav-tab ${isActive ? 'active' : ''}`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Right: Controls */}
          <div className="top-header__right">
            {/* One-click language toggle */}
            <button className="pill-btn" onClick={cycleLang} title={t('language')}>
              <Icon icon="solar:global-linear" width={15} />
              <span>{i18n.language.toUpperCase()}</span>
            </button>

            {/* One-click theme toggle */}
            <button className="pill-btn" onClick={toggleTheme} title={isDark ? t('light_mode') : t('dark_mode')}>
              <Icon icon={isDark ? 'solar:sun-bold' : 'solar:moon-bold'} width={15} />
            </button>

            {/* User */}
            <div className="top-header__user">
              <div className="top-header__user-info">
                <div className="top-header__user-name">{userName}</div>
                <div className="top-header__user-role">{t(user?.role || 'operator')}</div>
              </div>
              <div className="top-header__avatar">{userInitial}</div>
            </div>

            {/* Logout */}
            <button className="pill-btn pill-btn--ghost" onClick={handleLogout} title={t('logout')}>
              <Icon icon="solar:logout-2-linear" width={16} />
            </button>

            {/* Mobile hamburger */}
            <button
              className="top-header__hamburger"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              {mobileMenuOpen
                ? <Icon icon="solar:close-circle-linear" width={24} />
                : <Icon icon="solar:hamburger-menu-linear" width={24} />
              }
            </button>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileMenuOpen && (
          <div className="mobile-menu">
            <div className="mobile-menu__nav">
              {navItems.map(item => (
                <NavLink key={item.to} to={item.to} className="mobile-menu__item" onClick={handleNavClick}>
                  {item.label}
                </NavLink>
              ))}
            </div>
            <div className="mobile-menu__footer">
              <div className="mobile-menu__user">
                <div className="top-header__avatar">{userInitial}</div>
                <div>
                  <div className="top-header__user-name">{userName}</div>
                  <div className="top-header__user-role">{t(user?.role || 'operator')}</div>
                </div>
              </div>
              <div className="mobile-menu__actions">
                <button className="pill-btn" onClick={cycleLang}>
                  <Icon icon="solar:global-linear" width={15} />
                  <span>{i18n.language.toUpperCase()}</span>
                </button>
                <button className="pill-btn" onClick={toggleTheme}>
                  <Icon icon={isDark ? 'solar:sun-bold' : 'solar:moon-bold'} width={15} />
                </button>
                <button className="pill-btn pill-btn--danger" onClick={handleLogout}>
                  <Icon icon="solar:logout-2-linear" width={15} />
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* ── Main Content ── */}
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}
