import LeftSideBarToggle from './components/LeftSideBarToggle';
import ProfileDropdown from './components/ProfileDropdown';
import ThemeModeToggle from './components/ThemeModeToggle';
import LanguageToggle from './components/LanguageToggle';
import CallsFilters from './components/CallsFilters';
import OperatorsFilters from './components/OperatorsFilters';
import DashboardFilters from './components/DashboardFilters';
import { Container } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import Notifications from './components/Notifications';
const page = () => {
  return <header className="app-topbar">
      <div>
        <Container fluid>
          <div className="navbar-header">
            <div className="d-flex align-items-center gap-2">
              <LeftSideBarToggle />
              <CallsFilters />
              <OperatorsFilters />
              <DashboardFilters />
            </div>
            <div className="d-flex align-items-center gap-2">
              <LanguageToggle />
              <ThemeModeToggle />
              {/* <Notifications /> */}
              {/* <ProfileDropdown /> */}
            </div>
          </div>
        </Container>
      </div>
    </header>;
};
export default page;