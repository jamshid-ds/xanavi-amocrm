import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { toast } from 'react-toastify';
import AuthLayout from '../layouts/AuthLayout';
import './Login.scss';

export default function Login() {
  const { login } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [form, setForm] = useState({ login: '', password: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const operator = await login(form.login, form.password);
      if (operator.role === 'rop' || operator.role === 'admin') {
        navigate('/team');
      } else {
        navigate('/dashboard');
      }
    } catch (err) {
      toast.error(t('login_error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="login-card">
        <div className="login-logo">
          <div className="login-logo-icon">
            <Icon icon="solar:graduation-cap-bold" width={28} />
          </div>
        </div>
        <h1 className="login-title">{t('login_title')}</h1>
        <p className="login-subtitle">{t('login_subtitle')}</p>

        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-field">
            <label>{t('login')}</label>
            <input
              type="text"
              value={form.login}
              onChange={(e) => setForm({ ...form, login: e.target.value })}
              placeholder={t('username')}
              required
              autoFocus
            />
          </div>
          <div className="login-field">
            <label>{t('password')}</label>
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="********"
              required
            />
          </div>
          <button type="submit" className="login-btn" disabled={loading}>
            {loading ? (
              <span className="login-spinner" />
            ) : (
              t('login')
            )}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}
