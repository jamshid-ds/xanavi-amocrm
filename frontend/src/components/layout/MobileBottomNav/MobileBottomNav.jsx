import { Link, useLocation } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useState, useEffect } from 'react';
import { getMenuItems } from '@/helpers/Manu';
import IconWrapper from '@/components/icons/IconWrapper';
import { useTranslation } from 'react-i18next';

const MobileBottomNav = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const menuItems = getMenuItems();
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);

  // Check window size
  useEffect(() => {
    const handleResize = () => {
      setWindowWidth(window.innerWidth);
      console.log('🔍 Window width:', window.innerWidth);
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Filter for the 6 main menu items (in order)
  const navOrder = ['dashboards', 'calls', 'operators', 'columns', 'documents', 'objections'];
  const bottomNavItems = navOrder
    .map(key => menuItems.find(item => item.key === key))
    .filter(Boolean);

  const isActive = (url) => {
    return pathname === url;
  };

  console.log('🚀 MobileBottomNav rendering, width:', windowWidth, 'pathname:', pathname);
  console.log('📱 Bottom nav items:', bottomNavItems.length);

  // FAQAT mobile ekranlarda ko'rsin (576px va undan kichik)
  const isMobile = windowWidth <= 576;

  console.log('📱 Is mobile?', isMobile);

  // Agar desktop bo'lsa, render qilma
  if (!isMobile) {
    console.log('❌ Desktop detected, not rendering mobile nav');
    return null;
  }

  console.log('✅ Mobile detected, rendering bottom nav');

  const navContent = (
    <div
      className="mobile-bottom-nav"
      style={{
        position: 'fixed',
        bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 9999,
        display: 'block',
        visibility: 'visible',
        pointerEvents: 'auto',
        width: 'auto',
        maxWidth: 'calc(100vw - 32px)'
      }}
    >
      <nav
        className="bottom-nav-container"
        style={{
          width: '360px',
          height: '68px',
          flexShrink: 0,
          borderRadius: '100px',
          background: 'rgba(0, 0, 0, 0)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 16px'
        }}
      >
        {bottomNavItems.map(item => (
          <Link
            key={item.key}
            to={item.url}
            className={`bottom-nav-item ${isActive(item.url) ? 'active' : ''}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '44px',
              height: '44px',
              borderRadius: '50px',
              color: isActive(item.url) ? '#BEFF1D' : 'rgba(255, 255, 255, 0.6)',
              transition: 'all 0.3s ease',
              textDecoration: 'none',
              flexShrink: 0,
              aspectRatio: '1/1',
              // Glassmorphism button style
              background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
              boxShadow: '-1px 1px 2px 0 #283044 inset',
              backdropFilter: 'blur(1.5px)',
              WebkitBackdropFilter: 'blur(1.5px)',
              border: '1px solid rgba(255, 255, 255, 0.08)'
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
            <span
              className="bottom-nav-icon"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '24px'
              }}
            >
              <IconWrapper icon={item.icon} />
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );

  // Render to body using portal to escape wrapper constraints
  return createPortal(navContent, document.body);
};

export default MobileBottomNav;
