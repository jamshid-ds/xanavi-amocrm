import { getMenuItems } from '@/helpers/Manu';
import SimplebarReactClient from '@/components/wrapper/SimplebarReactClient';
import LogoBox from '@/components/wrapper/LogoBox';
import AppMenu from './components/AppMenu';
import { useSidebarContext } from '@/context/useSidebarContext';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const page = () => {
  const menuItems = getMenuItems();
  const { isPinned, togglePin } = useSidebarContext();

  return <div className="app-sidebar">
      <LogoBox />
      <div style={{
        padding: isPinned ? '0 20px 10px 20px' : '0 10px 10px 10px',
        display: 'flex',
        justifyContent: isPinned ? 'flex-end' : 'center'
      }}>
        <button
          onClick={togglePin}
          style={{
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            padding: '6px',
            borderRadius: '4px',
            transition: 'all 0.3s',
            color: isPinned ? 'var(--bs-primary)' : 'var(--bs-body-color)',
            opacity: isPinned ? 1 : 0.6
          }}
          title={isPinned ? 'Unpin sidebar' : 'Pin sidebar'}
        >
          <IconifyIcon
            icon={isPinned ? "solar:pin-bold" : "solar:pin-outline"}
            width={16}
            height={16}
          />
        </button>
      </div>
      <SimplebarReactClient className="scrollbar" data-simplebar>
        <AppMenu menuItems={menuItems} />
      </SimplebarReactClient>
    </div>;
};
export default page;