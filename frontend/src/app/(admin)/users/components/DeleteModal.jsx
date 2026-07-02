import { useTranslation } from 'react-i18next';
import { AlertTriangle, X } from 'lucide-react';

const DeleteModal = ({ isOpen, user, onClose, onConfirm }) => {
  const { t } = useTranslation();

  if (!isOpen || !user) return null;

  return (
    <div className="rau-modal-overlay" onClick={onClose}>
      <div className="rau-modal rau-modal--sm" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="rau-modal__header">
          <h3 className="rau-modal__title">{t('users.deleteTitle')}</h3>
          <button className="rau-modal__close" onClick={onClose}>
            <X />
          </button>
        </div>

        {/* Body — side-by-side layout */}
        <div className="rau-modal__body">
          <div className="rau-delete-content">
            <div className="rau-delete-icon">
              <AlertTriangle />
            </div>
            <div className="rau-delete-text">
              <p className="rau-delete-text__message">
                {t('users.deleteConfirm')}{' '}
                <strong>{user.name} {user.last_name || ''}</strong>?
              </p>
              <p className="rau-delete-text__warning">
                {t('users.deleteWarning')}
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="rau-modal__footer">
          <button className="rau-btn rau-btn--cancel" onClick={onClose}>
            {t('users.cancel')}
          </button>
          <button className="rau-btn rau-btn--danger" onClick={() => { onConfirm(); onClose(); }}>
            {t('users.delete')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default DeleteModal;
