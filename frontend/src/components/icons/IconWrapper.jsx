import IconifyIcon from '@/components/wrapper/IconifyIcon';
import DashboardIcon from './DashboardIcon';
import DealsIcon from './DealsIcon';
import OperatorsIcon from './OperatorsIcon';
import ColumnsIcon from './ColumnsIcon';
import HelpIcon from './HelpIcon';
import SettingsIcon from './SettingsIcon';
import LogoutIcon from './LogoutIcon';
import ObjectionsIcon from './ObjectionsIcon';

const IconWrapper = ({ icon, ...props }) => {
  // Handle custom icons - just use IconifyIcon for all
  // If icon starts with 'custom:', use a fallback icon
  if (icon && icon.startsWith('custom:')) {
    // Map custom icons to standard iconify icons
    const customIconMap = {
      'custom:analytics': 'solar:chart-outline'
    };

    if (icon === 'custom:dashboard') {
      return <DashboardIcon {...props} />;
    }

    if (icon === 'custom:transactions') {
      return <DealsIcon {...props} />;
    }

    if (icon === 'custom:operators') {
      return <OperatorsIcon {...props} />;
    }

    if (icon === 'custom:smart-fields') {
      return <ColumnsIcon {...props} />;
    }

    if (icon === 'custom:help') {
      return <HelpIcon {...props} />;
    }

    if (icon === 'custom:settings') {
      return <SettingsIcon {...props} />;
    }

    if (icon === 'custom:logout') {
      return <LogoutIcon {...props} />;
    }

    if (icon === 'custom:documents') {
      return <IconifyIcon icon="solar:documents-outline" {...props} />;
    }

    if (icon === 'custom:objections') {
      return <ObjectionsIcon {...props} />;
    }

    const mappedIcon = customIconMap[icon] || 'solar:widget-outline';
    return <IconifyIcon icon={mappedIcon} {...props} />;
  }

  // Standard iconify icons
  return <IconifyIcon icon={icon} {...props} />;
};

export default IconWrapper;
