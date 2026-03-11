import { useTranslation } from 'react-i18next';
import { X, Shield, Crown, Headphones, ArrowDown } from 'lucide-react';

const roles = [
  {
    key: 'admin',
    icon: Shield,
    color: '#FF5252',
    bg: 'rgba(229, 57, 53, 0.15)',
    perms: ['adminPerm1', 'adminPerm2', 'adminPerm3', 'adminPerm4', 'adminPerm5'],
  },
  {
    key: 'rop',
    icon: Crown,
    color: '#FDD835',
    bg: 'rgba(253, 216, 53, 0.15)',
    perms: ['ropPerm1', 'ropPerm2', 'ropPerm3', 'ropPerm4', 'ropPerm5'],
  },
  {
    key: 'operator',
    icon: Headphones,
    color: '#A0A0A0',
    bg: '#2A2A2A',
    perms: ['operatorPerm1', 'operatorPerm2', 'operatorPerm3'],
  },
];

const RoleHierarchyModal = ({ isOpen, onClose }) => {
  const { t } = useTranslation();

  if (!isOpen) return null;

  return (
    <div className="rau-modal-overlay" onClick={onClose}>
      <div className="rau-modal" onClick={(e) => e.stopPropagation()}>
        <div className="rau-modal__header">
          <h3 className="rau-modal__title">{t('users.hierarchyTitle')}</h3>
          <button className="rau-modal__close" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="rau-modal__body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {roles.map((role, idx) => (
            <div key={role.key}>
              <div className="rau-role-card">
                <div className="rau-role-card__header">
                  <div className="rau-role-card__icon" style={{ background: role.bg }}>
                    <role.icon size={20} color={role.color} />
                  </div>
                  <div>
                    <div className="rau-role-card__title">{t(`users.${role.key}`)}</div>
                    <div className="rau-role-card__desc">{t(`users.${role.key}Desc`)}</div>
                  </div>
                </div>
                <div className="rau-role-card__perms">
                  {role.perms.map(p => (
                    <span key={p} className="rau-role-card__perm">{t(`users.${p}`)}</span>
                  ))}
                </div>
              </div>
              {idx < roles.length - 1 && (
                <div className="rau-role-arrow">
                  <ArrowDown size={16} />
                </div>
              )}
            </div>
          ))}
        </div>
        <div className="rau-modal__footer">
          <button className="rau-btn rau-btn--cancel" onClick={onClose}>
            {t('users.close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RoleHierarchyModal;
