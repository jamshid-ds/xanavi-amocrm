import { Icon } from '@iconify/react';
import { useTranslation } from 'react-i18next';

export default function EmptyState({ icon = 'solar:inbox-line-bold', message }) {
  const { t } = useTranslation();

  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '60px 20px', color: 'rgba(255,255,255,0.3)'
    }}>
      <Icon icon={icon} width={48} style={{ marginBottom: 12, opacity: 0.3 }} />
      <div style={{ fontSize: 14 }}>{message || t('no_data')}</div>
    </div>
  );
}
