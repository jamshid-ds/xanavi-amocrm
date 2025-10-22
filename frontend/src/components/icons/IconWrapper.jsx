import IconifyIcon from '@/components/wrapper/IconifyIcon';

const IconWrapper = ({ icon, ...props }) => {
  // Handle custom icons - just use IconifyIcon for all
  // If icon starts with 'custom:', use a fallback icon
  if (icon && icon.startsWith('custom:')) {
    // Map custom icons to standard iconify icons
    const customIconMap = {
      'custom:transactions': 'solar:phone-outline',
      'custom:operators': 'solar:users-group-rounded-outline',
      'custom:smart-fields': 'solar:list-bold',
      'custom:analytics': 'solar:chart-outline',
      'custom:help': 'solar:question-circle-outline',
      'custom:settings': 'solar:settings-outline',
      'custom:logout': 'solar:logout-outline'
    };

    const mappedIcon = customIconMap[icon] || 'solar:widget-outline';
    return <IconifyIcon icon={mappedIcon} {...props} />;
  }

  // Standard iconify icons
  return <IconifyIcon icon={icon} {...props} />;
};

export default IconWrapper;
