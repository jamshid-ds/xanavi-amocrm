import { useTranslation } from 'react-i18next';
import { Users, CheckCircle, Crown, ShieldOff } from 'lucide-react';

const cards = [
  { key: 'total', label: 'totalUsers', icon: Users, iconClass: 'rau-stat__icon--gray', color: '#A0A0A0' },
  { key: 'active', label: 'activeUsers', icon: CheckCircle, iconClass: 'rau-stat__icon--green', color: '#66BB6A' },
  { key: 'managers', label: 'managers', icon: Crown, iconClass: 'rau-stat__icon--yellow', color: '#FDD835' },
  { key: 'blocked', label: 'blocked', icon: ShieldOff, iconClass: 'rau-stat__icon--purple', color: '#AB47BC' },
];

const StatsCards = ({ stats }) => {
  const { t } = useTranslation();

  return (
    <div className="rau-stats">
      {cards.map(({ key, label, icon: Icon, iconClass, color }) => (
        <div key={key} className="rau-stat">
          <div className={`rau-stat__icon ${iconClass}`}>
            <Icon size={22} color={color} />
          </div>
          <div className="rau-stat__content">
            <div className="rau-stat__value">{stats[key] || 0}</div>
            <div className="rau-stat__label">{t(`users.${label}`)}</div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default StatsCards;
