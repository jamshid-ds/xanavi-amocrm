import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

const UserModal = ({ isOpen, user, onClose, onSave }) => {
  const { t } = useTranslation();
  const isEdit = !!user;

  const [form, setForm] = useState({
    name: '', last_name: '', email: '', phone: '',
    login: '', password: '', role: 'operator',
  });
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        last_name: user.last_name || '',
        email: user.email || '',
        phone: user.phone || '',
        login: user.login || '',
        password: '',
        role: user.role || 'operator',
      });
    } else {
      setForm({ name: '', last_name: '', email: '', phone: '', login: '', password: '', role: 'operator' });
    }
    setErrors({});
  }, [user, isOpen]);

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = t('users.required');
    if (!form.login.trim() || form.login.length < 3) e.login = t('users.validationLogin');
    if (!isEdit && (!form.password || form.password.length < 6)) e.password = t('users.validationPassword');
    if (isEdit && form.password && form.password.length < 6) e.password = t('users.validationPassword');
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validate()) return;

    const data = { ...form };
    if (isEdit && !data.password) delete data.password;
    if (!data.last_name) delete data.last_name;
    if (!data.email) delete data.email;
    if (!data.phone) delete data.phone;

    onSave(data);
  };

  if (!isOpen) return null;

  return (
    <div className="rau-modal-overlay" onClick={onClose}>
      <div className="rau-modal" onClick={(e) => e.stopPropagation()}>
        <div className="rau-modal__header">
          <h3 className="rau-modal__title">
            {t(isEdit ? 'users.editTitle' : 'users.addTitle')}
          </h3>
          <button className="rau-modal__close" onClick={onClose}>
            <X />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="rau-modal__body">
            {/* Name + Last Name */}
            <div className="rau-form-grid">
              <div className="rau-form-group">
                <label className="rau-form-label">{t('users.firstName')}</label>
                <input
                  className={`rau-form-input ${errors.name ? 'rau-form-input--error' : ''}`}
                  placeholder={t('users.firstNamePlaceholder')}
                  value={form.name}
                  onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                />
                {errors.name && <div className="rau-form-error">{errors.name}</div>}
              </div>
              <div className="rau-form-group">
                <label className="rau-form-label">{t('users.lastName')}</label>
                <input
                  className="rau-form-input"
                  placeholder={t('users.lastNamePlaceholder')}
                  value={form.last_name}
                  onChange={(e) => setForm(f => ({ ...f, last_name: e.target.value }))}
                />
              </div>
            </div>

            {/* Email */}
            <div className="rau-form-group">
              <label className="rau-form-label">{t('users.email')}</label>
              <input
                className="rau-form-input"
                placeholder={t('users.emailPlaceholder')}
                value={form.email}
                onChange={(e) => setForm(f => ({ ...f, email: e.target.value }))}
              />
            </div>

            {/* Phone */}
            <div className="rau-form-group">
              <label className="rau-form-label">{t('users.phone')}</label>
              <input
                className="rau-form-input"
                placeholder={t('users.phonePlaceholder')}
                value={form.phone}
                onChange={(e) => setForm(f => ({ ...f, phone: e.target.value }))}
              />
            </div>

            {/* Login */}
            <div className="rau-form-group">
              <label className="rau-form-label">{t('users.login')}</label>
              <input
                className={`rau-form-input ${errors.login ? 'rau-form-input--error' : ''}`}
                placeholder={t('users.loginPlaceholder')}
                value={form.login}
                onChange={(e) => setForm(f => ({ ...f, login: e.target.value }))}
              />
              {errors.login && <div className="rau-form-error">{errors.login}</div>}
            </div>

            {/* Password */}
            <div className="rau-form-group">
              <label className="rau-form-label">{t('users.password')}</label>
              <input
                type="password"
                className={`rau-form-input ${errors.password ? 'rau-form-input--error' : ''}`}
                placeholder={t('users.passwordPlaceholder')}
                value={form.password}
                onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))}
              />
              {errors.password && <div className="rau-form-error">{errors.password}</div>}
            </div>

            {/* Role & Status */}
            <div className="rau-form-grid">
              <div className="rau-form-group">
                <label className="rau-form-label">{t('users.role')}</label>
                <select
                  className="rau-form-select"
                  value={form.role}
                  onChange={(e) => setForm(f => ({ ...f, role: e.target.value }))}
                >
                  <option value="operator">{t('users.operator')}</option>
                  <option value="rop">{t('users.rop')}</option>
                  <option value="admin">{t('users.admin')}</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rau-modal__footer">
            <button type="button" className="rau-btn rau-btn--cancel" onClick={onClose}>
              {t('users.cancel')}
            </button>
            <button type="submit" className="rau-btn rau-btn--primary">
              {t(isEdit ? 'users.save' : 'users.add')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default UserModal;
