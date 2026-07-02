import { Icon } from '@iconify/react';
import { useTranslation } from 'react-i18next';

export default function EmptyState({ icon = 'solar:inbox-line-bold', message }) {
  const { t } = useTranslation();

  return (
    <div className="empty-state">
      <div className="empty-icon">
        <Icon icon={icon} width={28} />
      </div>
      <p>{message || t('no_data')}</p>
    </div>
  );
}
