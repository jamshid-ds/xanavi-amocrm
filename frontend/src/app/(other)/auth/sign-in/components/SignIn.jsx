import { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Mail, Lock, Eye, EyeOff, User, Phone, ArrowLeft, CheckCircle } from 'lucide-react';
import { useAuthContext } from '@/context/useAuthContext';
import { useNotificationContext } from '@/context/useNotificationContext';
import httpClient from '@/helpers/httpClient';

const SignIn = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { saveSession } = useAuthContext();
  const { showNotification } = useNotificationContext();

  // Tab state
  const [activeTab, setActiveTab] = useState('login'); // login | register | password

  // UI state
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Login form
  const [loginForm, setLoginForm] = useState({ username: '', password: '', rememberMe: false });
  const [loginErrors, setLoginErrors] = useState({});

  // Register form
  const [registerForm, setRegisterForm] = useState({
    firstName: '', lastName: '', email: '', phone: '', password: '', confirmPassword: ''
  });
  const [registerErrors, setRegisterErrors] = useState({});

  // Password reset
  const [resetForm, setResetForm] = useState({ email: '' });
  const [resetErrors, setResetErrors] = useState({});
  const [resetSent, setResetSent] = useState(false);

  // Tab indicator
  const tabContainerRef = useRef(null);
  const [indicatorStyle, setIndicatorStyle] = useState({ left: 0, width: 0 });

  useEffect(() => {
    document.body.classList.add('authentication-bg');
    return () => document.body.classList.remove('authentication-bg');
  }, []);

  useEffect(() => {
    const container = tabContainerRef.current;
    if (!container) return;
    const activeEl = container.querySelector(`[data-tab="${activeTab}"]`);
    if (!activeEl) return;
    setIndicatorStyle({ left: activeEl.offsetLeft, width: activeEl.offsetWidth });
  }, [activeTab, i18n.language]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setApiError(null);
    if (tab !== 'password') setResetSent(false);
  };

  // ===== VALIDATION =====
  const validateLogin = () => {
    const errs = {};
    if (!loginForm.username.trim()) errs.username = t('auth.validationRequired');
    if (!loginForm.password.trim()) errs.password = t('auth.validationRequired');
    else if (loginForm.password.length < 6) errs.password = t('auth.validationPassword');
    setLoginErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateRegister = () => {
    const errs = {};
    if (!registerForm.firstName.trim()) errs.firstName = t('auth.validationRequired');
    if (!registerForm.lastName.trim()) errs.lastName = t('auth.validationRequired');
    if (!registerForm.email.trim()) errs.email = t('auth.validationRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registerForm.email)) errs.email = t('auth.validationEmail');
    if (!registerForm.phone.trim()) errs.phone = t('auth.validationRequired');
    if (!registerForm.password.trim()) errs.password = t('auth.validationRequired');
    else if (registerForm.password.length < 8) errs.password = t('auth.validationPassword');
    if (!registerForm.confirmPassword.trim()) errs.confirmPassword = t('auth.validationRequired');
    else if (registerForm.password !== registerForm.confirmPassword) errs.confirmPassword = t('auth.validationPasswordMatch');
    setRegisterErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const validateReset = () => {
    const errs = {};
    if (!resetForm.email.trim()) errs.email = t('auth.validationRequired');
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetForm.email)) errs.email = t('auth.validationEmail');
    setResetErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ===== HANDLERS =====
  const handleLogin = useCallback(async (e) => {
    e?.preventDefault();
    if (!validateLogin()) return;
    setLoading(true);
    setApiError(null);
    try {
      const res = await httpClient.post('/auth/login', {
        username: loginForm.username,
        password: loginForm.password,
      });
      if (res.token) {
        saveSession({ token: res.token, user_id: res.user_id, username: res.username });
        const redirect = searchParams.get('redirectTo');
        navigate(redirect || '/');
        showNotification({ message: t('auth.loginTitle') + ' ✓', variant: 'success' });
      }
    } catch (e) {
      const msg = e.response?.data?.detail || t('auth.serverError');
      setApiError(msg);
    } finally {
      setLoading(false);
    }
  }, [loginForm, saveSession, navigate, searchParams, showNotification, t]);

  const handleRegister = useCallback(async (e) => {
    e?.preventDefault();
    if (!validateRegister()) return;
    setLoading(true);
    setApiError(null);
    try {
      const res = await httpClient.post('/auth/register', {
        username: registerForm.email,
        password: registerForm.password,
        amocrm_token: registerForm.phone, // placeholder — will be replaced with real flow
      });
      if (res.token) {
        saveSession({ token: res.token, user_id: res.user_id, username: res.username });
        navigate('/dashboards');
        showNotification({ message: t('auth.registerTitle') + ' ✓', variant: 'success' });
      }
    } catch (e) {
      const msg = e.response?.data?.detail || t('auth.serverError');
      setApiError(msg);
    } finally {
      setLoading(false);
    }
  }, [registerForm, saveSession, navigate, showNotification, t]);

  const handleReset = useCallback(async (e) => {
    e?.preventDefault();
    if (!validateReset()) return;
    setLoading(true);
    setApiError(null);
    try {
      await new Promise(r => setTimeout(r, 1000));
      setResetSent(true);
    } catch {
      setApiError(t('auth.serverError'));
    } finally {
      setLoading(false);
    }
  }, [resetForm, t]);

  const cls = (...classes) => classes.filter(Boolean).join(' ');

  // ===== RENDER =====
  return (
    <div className="red-ai-auth">
      {/* ====== LEFT: HERO ====== */}
      <div className="red-ai-hero">
        <div className="red-ai-hero__blur-1" />
        <div className="red-ai-hero__blur-2" />

        {/* Logo */}
        <div className="red-ai-hero__logo">
          <div className="red-ai-hero__logo-icon">R</div>
          <div className="red-ai-hero__logo-text">Red AI</div>
        </div>

        {/* Content — changes per active tab */}
        <div className="red-ai-hero__content" key={activeTab}>
          <div className="red-ai-hero__badge">
            <span className="red-ai-hero__badge-dot" />
            <span className="red-ai-hero__badge-text">{t(`auth.${activeTab}Tagline`)}</span>
          </div>

          <h1 className="red-ai-hero__title">
            <span className="red-ai-hero__title-white">{t(`auth.${activeTab}HeroTitle1`)}</span>
            <br />
            <span className="red-ai-hero__title-green">{t(`auth.${activeTab}HeroHighlight`)} </span>
            <span className="red-ai-hero__title-white">{t(`auth.${activeTab}HeroTitle2`)}</span>
          </h1>

          <p className="red-ai-hero__desc">{t(`auth.${activeTab}HeroDesc`)}</p>

          <div className="red-ai-hero__stats">
            {[
              { value: t('auth.stat1Value'), label: t('auth.stat1Label') },
              { value: t('auth.stat2Value'), label: t('auth.stat2Label') },
              { value: t('auth.stat3Value'), label: t('auth.stat3Label') },
            ].map((s, i) => (
              <div key={i} className="red-ai-hero__stat">
                <div className="red-ai-hero__stat-value">{s.value}</div>
                <div className="red-ai-hero__stat-label">{s.label}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="red-ai-hero__spacer" />
      </div>

      {/* ====== RIGHT: FORM PANEL ====== */}
      <div className="red-ai-panel">
        {/* Language switcher */}
        <div className="red-ai-panel__lang">
          <div className="red-ai-lang">
            {['ru', 'uz', 'en'].map(lng => (
              <button
                key={lng}
                className={cls('red-ai-lang__btn', i18n.language === lng && 'red-ai-lang__btn--active')}
                onClick={() => i18n.changeLanguage(lng)}
              >
                {lng.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="red-ai-panel__body">
          <div className="red-ai-panel__inner">
            {/* API Error */}
            {apiError && <div className="red-ai-error">{apiError}</div>}

            {/* ===== LOGIN TAB ===== */}
            {activeTab === 'login' && (
              <div className="rai-fade-in">
                <h2 className="red-ai-title">{t('auth.loginTitle')}</h2>
                <p className="red-ai-subtitle">{t('auth.loginSubtitle')}</p>

                <form onSubmit={handleLogin} className="red-ai-fields">
                  {/* Username */}
                  <div>
                    <label className="red-ai-label">{t('auth.usernameLabel')}</label>
                    <div className={cls('red-ai-field', loginErrors.username && 'red-ai-field--error')}>
                      <Mail size={16} className="red-ai-field__icon" />
                      <input
                        type="text"
                        value={loginForm.username}
                        onChange={e => setLoginForm(p => ({ ...p, username: e.target.value }))}
                        placeholder={t('auth.usernamePlaceholder')}
                      />
                    </div>
                    {loginErrors.username && <p className="red-ai-field-error">{loginErrors.username}</p>}
                  </div>

                  {/* Password */}
                  <div>
                    <label className="red-ai-label">{t('auth.passwordLabel')}</label>
                    <div className={cls('red-ai-field', loginErrors.password && 'red-ai-field--error')}>
                      <Lock size={16} className="red-ai-field__icon" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={loginForm.password}
                        onChange={e => setLoginForm(p => ({ ...p, password: e.target.value }))}
                        placeholder={t('auth.passwordPlaceholder')}
                      />
                      <button type="button" className="red-ai-field__toggle" onClick={() => setShowPassword(v => !v)}>
                        {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                    {loginErrors.password && <p className="red-ai-field-error">{loginErrors.password}</p>}
                  </div>

                  {/* Remember + Forgot */}
                  <div className="red-ai-row">
                    <label className="red-ai-checkbox" onClick={() => setLoginForm(p => ({ ...p, rememberMe: !p.rememberMe }))}>
                      <div className={cls('red-ai-checkbox__box', loginForm.rememberMe && 'red-ai-checkbox__box--checked')}>
                        {loginForm.rememberMe && (
                          <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                            <path d="M1 4L3.5 6.5L9 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </div>
                      <span className="red-ai-checkbox__label">{t('auth.rememberMe')}</span>
                    </label>
                    <button type="button" className="red-ai-link" onClick={() => switchTab('password')}>
                      {t('auth.forgotPassword')}
                    </button>
                  </div>

                  {/* Submit */}
                  <button type="submit" disabled={loading} className="red-ai-submit">
                    {loading ? <div className="red-ai-spinner" /> : t('auth.loginButton')}
                  </button>

                  {/* Divider */}
                  <div className="red-ai-divider">{t('auth.or')}</div>

                  {/* Social */}
                  <div className="red-ai-social">
                    <button type="button" className="red-ai-social-btn">
                      <svg width="16" height="16" viewBox="0 0 18 18">
                        <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
                        <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853"/>
                        <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
                        <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
                      </svg>
                      {t('auth.google')}
                    </button>
                    <button type="button" className="red-ai-social-btn">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                        <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
                      </svg>
                      {t('auth.github')}
                    </button>
                  </div>

                  {/* Switch to register */}
                  <div className="red-ai-switch">
                    {t('auth.inviteText')}{' '}
                    <button type="button" onClick={() => switchTab('register')}>
                      {t('auth.createAccount')}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ===== REGISTER TAB ===== */}
            {activeTab === 'register' && (
              <div className="rai-fade-in">
                <h2 className="red-ai-title">{t('auth.registerTitle')}</h2>
                <p className="red-ai-subtitle">{t('auth.registerSubtitle')}</p>

                <form onSubmit={handleRegister} className="red-ai-fields red-ai-fields--compact">
                  {/* First + Last name */}
                  <div className="red-ai-grid-2">
                    <div>
                      <label className="red-ai-label">{t('auth.firstNameLabel')}</label>
                      <div className={cls('red-ai-field red-ai-field--compact', registerErrors.firstName && 'red-ai-field--error')}>
                        <User size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                        <input
                          type="text"
                          value={registerForm.firstName}
                          onChange={e => setRegisterForm(p => ({ ...p, firstName: e.target.value }))}
                          placeholder={t('auth.firstNamePlaceholder')}
                        />
                      </div>
                      {registerErrors.firstName && <p className="red-ai-field-error">{registerErrors.firstName}</p>}
                    </div>
                    <div>
                      <label className="red-ai-label">{t('auth.lastNameLabel')}</label>
                      <div className={cls('red-ai-field red-ai-field--compact', registerErrors.lastName && 'red-ai-field--error')}>
                        <input
                          type="text"
                          value={registerForm.lastName}
                          onChange={e => setRegisterForm(p => ({ ...p, lastName: e.target.value }))}
                          placeholder={t('auth.lastNamePlaceholder')}
                        />
                      </div>
                      {registerErrors.lastName && <p className="red-ai-field-error">{registerErrors.lastName}</p>}
                    </div>
                  </div>

                  {/* Email */}
                  <div>
                    <label className="red-ai-label">{t('auth.emailLabel')}</label>
                    <div className={cls('red-ai-field red-ai-field--compact', registerErrors.email && 'red-ai-field--error')}>
                      <Mail size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                      <input
                        type="email"
                        value={registerForm.email}
                        onChange={e => setRegisterForm(p => ({ ...p, email: e.target.value }))}
                        placeholder={t('auth.emailPlaceholder')}
                      />
                    </div>
                    {registerErrors.email && <p className="red-ai-field-error">{registerErrors.email}</p>}
                  </div>

                  {/* Phone */}
                  <div>
                    <label className="red-ai-label">{t('auth.phoneLabel')}</label>
                    <div className={cls('red-ai-field red-ai-field--compact', registerErrors.phone && 'red-ai-field--error')}>
                      <Phone size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                      <input
                        type="tel"
                        value={registerForm.phone}
                        onChange={e => setRegisterForm(p => ({ ...p, phone: e.target.value }))}
                        placeholder={t('auth.phonePlaceholder')}
                      />
                    </div>
                    {registerErrors.phone && <p className="red-ai-field-error">{registerErrors.phone}</p>}
                  </div>

                  {/* Password + Confirm */}
                  <div className="red-ai-grid-2">
                    <div>
                      <label className="red-ai-label">{t('auth.passwordLabel')}</label>
                      <div className={cls('red-ai-field red-ai-field--compact', registerErrors.password && 'red-ai-field--error')}>
                        <Lock size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={registerForm.password}
                          onChange={e => setRegisterForm(p => ({ ...p, password: e.target.value }))}
                          placeholder="••••••••"
                        />
                        <button type="button" className="red-ai-field__toggle" onClick={() => setShowPassword(v => !v)}>
                          {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      {registerErrors.password && <p className="red-ai-field-error">{registerErrors.password}</p>}
                    </div>
                    <div>
                      <label className="red-ai-label">{t('auth.confirmPasswordLabel')}</label>
                      <div className={cls('red-ai-field red-ai-field--compact', registerErrors.confirmPassword && 'red-ai-field--error')}>
                        <input
                          type={showConfirmPassword ? 'text' : 'password'}
                          value={registerForm.confirmPassword}
                          onChange={e => setRegisterForm(p => ({ ...p, confirmPassword: e.target.value }))}
                          placeholder="••••••••"
                        />
                        <button type="button" className="red-ai-field__toggle" onClick={() => setShowConfirmPassword(v => !v)}>
                          {showConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      {registerErrors.confirmPassword && <p className="red-ai-field-error">{registerErrors.confirmPassword}</p>}
                    </div>
                  </div>

                  {/* Submit */}
                  <button type="submit" disabled={loading} className="red-ai-submit" style={{ marginTop: 8 }}>
                    {loading ? <div className="red-ai-spinner" /> : t('auth.registerButton')}
                  </button>

                  {/* Switch to login */}
                  <div className="red-ai-switch">
                    {t('auth.haveAccount')}{' '}
                    <button type="button" onClick={() => switchTab('login')}>
                      {t('auth.signIn')}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* ===== PASSWORD RESET ===== */}
            {activeTab === 'password' && !resetSent && (
              <div className="rai-fade-in">
                <h2 className="red-ai-title">{t('auth.resetTitle')}</h2>
                <p className="red-ai-subtitle">{t('auth.resetSubtitle')}</p>

                <form onSubmit={handleReset} className="red-ai-fields">
                  <div>
                    <label className="red-ai-label">{t('auth.emailLabel')}</label>
                    <div className={cls('red-ai-field', resetErrors.email && 'red-ai-field--error')}>
                      <Mail size={16} className="red-ai-field__icon" />
                      <input
                        type="email"
                        value={resetForm.email}
                        onChange={e => setResetForm(p => ({ ...p, email: e.target.value }))}
                        placeholder={t('auth.emailPlaceholder')}
                      />
                    </div>
                    {resetErrors.email && <p className="red-ai-field-error">{resetErrors.email}</p>}
                  </div>

                  <button type="submit" disabled={loading} className="red-ai-submit">
                    {loading ? <div className="red-ai-spinner" /> : t('auth.resetButton')}
                  </button>

                  <button
                    type="button"
                    onClick={() => switchTab('login')}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, background: 'none', border: 'none', color: '#A0A0A0', fontSize: 14, fontWeight: 500, cursor: 'pointer', fontFamily: 'inherit' }}
                  >
                    <ArrowLeft size={16} />
                    {t('auth.backToLogin')}
                  </button>
                </form>
              </div>
            )}

            {/* ===== RESET SUCCESS ===== */}
            {activeTab === 'password' && resetSent && (
              <div className="red-ai-reset-ok">
                <div className="red-ai-reset-ok__icon">
                  <CheckCircle size={32} />
                </div>
                <div className="red-ai-reset-ok__title">{t('auth.resetSentTitle')}</div>
                <p className="red-ai-reset-ok__desc">
                  {t('auth.resetSentDesc1')}{' '}
                  <span>{resetForm.email}</span>.{' '}
                  {t('auth.resetSentDesc2')}
                </p>
                <button className="red-ai-reset-ok__back" onClick={() => switchTab('login')}>
                  <ArrowLeft size={16} />
                  {t('auth.backToLogin')}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ====== BOTTOM TABS ====== */}
      <div className="red-ai-tabs">
        <div className="red-ai-tabs__container" ref={tabContainerRef}>
          <div
            className="red-ai-tabs__indicator"
            style={{ left: indicatorStyle.left, width: indicatorStyle.width }}
          />
          {['login', 'register', 'password'].map(tab => (
            <button
              key={tab}
              data-tab={tab}
              className={cls('red-ai-tabs__btn', activeTab === tab && 'red-ai-tabs__btn--active')}
              onClick={() => switchTab(tab)}
            >
              {tab === 'login' ? t('auth.tabLogin') : tab === 'register' ? t('auth.tabRegister') : t('auth.tabPassword')}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SignIn;
