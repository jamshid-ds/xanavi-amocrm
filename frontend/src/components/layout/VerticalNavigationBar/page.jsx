import { getMenuItems } from '@/helpers/Manu';
import SimplebarReactClient from '@/components/wrapper/SimplebarReactClient';
import LogoBox from '@/components/wrapper/LogoBox';
import AppMenu from './components/AppMenu';
import { useSidebarContext } from '@/context/useSidebarContext';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const page = () => {
  const menuItems = getMenuItems();

  // Split menu into sections (only icons, no text)
  const mainMenuItems = menuItems.filter(item =>
    !item.isTitle && ['dashboards', 'calls', 'operators', 'columns', 'documents', 'objections', 'training', 'rules', 'billing', 'chat'].includes(item.key)
  );

  const settingsMenuItems = menuItems.filter(item =>
    !item.isTitle && ['help', 'settings', 'logout'].includes(item.key)
  );

  return <div className="app-sidebar app-sidebar-icon-only">
      <SimplebarReactClient className="scrollbar" data-simplebar>
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '15px',
          height: '100%',
          padding: '0 12px 15px 12px'
        }}>
          {/* Logo Pill - Separate */}
          <div className="logo-pill-container">
            <img src="/images/logo-icon.svg" alt="Logo" style={{ width: '23px', height: '25px' }} />
          </div>

          {/* Main Menu Section - Separate Pill */}
          <div className="menu-pill-container">
            <AppMenu menuItems={mainMenuItems} />
          </div>

          {/* Spacer to push settings to bottom */}
          <div style={{ flex: 1 }} />

          {/* Settings Menu Section - Separate Pill */}
          <div className="menu-pill-container">
            <AppMenu menuItems={settingsMenuItems} />
          </div>
        </div>
      </SimplebarReactClient>
    </div>;
};
export default page;