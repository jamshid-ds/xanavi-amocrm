import LeftSideBarToggle from './components/LeftSideBarToggle';
import ProfileDropdown from './components/ProfileDropdown';
import LanguageToggle from './components/LanguageToggle';
import CallsFilters from './components/CallsFilters';
import OperatorsFilters from './components/OperatorsFilters';
import DashboardFilters from './components/DashboardFilters';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import Notifications from './components/Notifications';

const page = () => {
  return (
    <header className="app-topbar">
      <div className="navbar-header">
        <div className="d-flex align-items-center gap-2">
          <LeftSideBarToggle />
          <CallsFilters />
          <OperatorsFilters />
          <DashboardFilters />
        </div>
        <div className="d-flex align-items-center gap-2">
          <LanguageToggle />
          <Notifications />
          <div className="topbar-item">
            <img src="/ava.png" alt="Profile" style={{ cursor: 'default' }} />
          </div>
        </div>
      </div>
    </header>
  );
};

export default page;