import ProfileDropdown from './components/ProfileDropdown';
import LanguageToggle from './components/LanguageToggle';
import CallsFilters from './components/CallsFilters';
import OperatorsFilters from './components/OperatorsFilters';
import DashboardFilters from './components/DashboardFilters';
import ObjectionsFilters from './components/ObjectionsFilters';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import IconWrapper from '@/components/icons/IconWrapper';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';

const page = () => {
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [searchParams, setSearchParams] = useSearchParams();
  const [isHeaderHidden, setIsHeaderHidden] = useState(false);
  const lastScrollY = useRef(0);
  const navigate = useNavigate();

  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth);
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = windowWidth <= 576;

  // Simple scroll detection - hide on scroll down, show on scroll up
  useEffect(() => {
    if (!isMobile) {
      setIsHeaderHidden(false);
      return;
    }

    const handleScroll = () => {
      const currentScrollY = window.scrollY;

      // Always show at top
      if (currentScrollY < 50) {
        setIsHeaderHidden(false);
        lastScrollY.current = currentScrollY;
        return;
      }

      // Scrolling down - hide
      if (currentScrollY > lastScrollY.current + 10) {
        setIsHeaderHidden(true);
      }
      // Scrolling up - show
      else if (currentScrollY < lastScrollY.current - 10) {
        setIsHeaderHidden(false);
      }

      lastScrollY.current = currentScrollY;
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isMobile]);

  // Check if any filters are active
  const hasActiveFilters = () => {
    // Check URL params
    const hasUrlParams = Array.from(searchParams.keys()).length > 0;

    // Check localStorage for global time filter
    const hasTimeFilter = localStorage.getItem('xanavi_global_time_filter') ||
                          localStorage.getItem('xanavi_global_date_range');

    return hasUrlParams || hasTimeFilter;
  };

  // Handle reset all filters
  const handleResetFilters = () => {
    // Clear global time filter from localStorage
    localStorage.removeItem('xanavi_global_time_filter');
    localStorage.removeItem('xanavi_global_date_range');

    // Clear all URL parameters
    setSearchParams({});

    // Force reload to apply changes
    window.location.reload();
  };

  // Glassmorphism button style for mobile
  const mobileButtonStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '49px',
    height: '49px',
    borderRadius: '50px',
    flexShrink: 0,
    aspectRatio: '1/1',
    background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
    boxShadow: '-1px 1px 2px 0 #283044 inset',
    backdropFilter: 'blur(1.5px)',
    WebkitBackdropFilter: 'blur(1.5px)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    transition: 'all 0.3s ease',
    textDecoration: 'none',
    cursor: 'pointer',
    padding: 0
  };

  // Mobile layout
  if (isMobile) {
    return (
      <header className={`app-topbar ${isHeaderHidden ? 'header-hidden' : ''}`}>
        {/* First Row: Logo, Logout, Lang, Avatar */}
        <div
          className="navbar-header"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%',
            padding: 0,
            margin: 0,
            marginBottom: '12px'
          }}
        >
          {/* Left side: Logo + Logout */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flex: 'none' }}>
            {/* Logo Button */}
            <Link
              to="/dashboards"
              style={mobileButtonStyle}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'linear-gradient(180deg, rgba(26, 31, 44, 0.75) 3.33%, rgba(26, 31, 44, 0.63) 100%)';
                e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.12)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)';
                e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.08)';
              }}
            >
              <img
                src="/images/logo-icon.svg"
                alt="Logo"
                style={{
                  width: '24px',
                  height: '26px',
                  objectFit: 'contain'
                }}
              />
            </Link>

            {/* Logout Button */}
            <Link
              to="/auth/sign-in"
              style={{
                ...mobileButtonStyle,
                color: 'rgba(255, 255, 255, 0.6)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'linear-gradient(180deg, rgba(26, 31, 44, 0.75) 3.33%, rgba(26, 31, 44, 0.63) 100%)';
                e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.12)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)';
                e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.08)';
              }}
            >
              <IconWrapper icon="custom:logout" />
            </Link>
          </div>

          {/* Right side: Clear + Lang Toggle + Avatar */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flex: 'none' }}>
            {/* Clear Filters Button - Only show when filters are active */}
            {hasActiveFilters() && (
              <button
                onClick={handleResetFilters}
                style={{
                  ...mobileButtonStyle,
                  color: 'rgba(255, 255, 255, 0.6)'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'linear-gradient(180deg, rgba(26, 31, 44, 0.75) 3.33%, rgba(26, 31, 44, 0.63) 100%)';
                  e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.12)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)';
                  e.currentTarget.style.border = '1px solid rgba(255, 255, 255, 0.08)';
                }}
                title="Clear all filters"
              >
                <IconifyIcon icon="mdi:filter-off" style={{ fontSize: '24px' }} />
              </button>
            )}

            {/* Language Toggle */}
            <div style={mobileButtonStyle}>
              <LanguageToggle isMobileWrapped={true} />
            </div>

            {/* Avatar */}
            <div
              style={{
                ...mobileButtonStyle,
                overflow: 'hidden'
              }}
            >
              <img
                src="/ava.png"
                alt="Profile"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover'
                }}
              />
            </div>
          </div>
        </div>

        {/* Second Row: Search and Filters */}
        <div className={`filter-container mobile-filter-container ${isHeaderHidden ? 'filters-collapsed' : ''}`}>
          <CallsFilters />
          <OperatorsFilters />
          <DashboardFilters />
          <ObjectionsFilters />
        </div>
      </header>
    );
  }

  // Desktop layout (original)
  return (
    <header className="app-topbar">
      <div className="navbar-header">
        <div className="filter-container">
          <CallsFilters />
          <OperatorsFilters />
          <DashboardFilters />
          <ObjectionsFilters />
        </div>
        <div className="d-flex align-items-center gap-2">
          <LanguageToggle />
          <div className="topbar-item">
            <img src="/ava.png" alt="Profile" style={{ cursor: 'default' }} />
          </div>
        </div>
      </div>
    </header>
  );
};

export default page;