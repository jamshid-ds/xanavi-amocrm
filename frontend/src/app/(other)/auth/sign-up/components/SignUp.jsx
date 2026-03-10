import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useSignUp from '../useSignUp';

const SignUp = () => {
  const { t, i18n } = useTranslation();
  const { loading, register: submitRegister, control, apiError } = useSignUp();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    document.body.classList.add('authentication-bg');
    return () => document.body.classList.remove('authentication-bg');
  }, []);

  const switchLang = (lng) => {
    i18n.changeLanguage(lng);
  };

  const currentLang = i18n.language;

  const EyeIcon = () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

  const EyeOffIcon = () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );

  return (
    <div className="red-ai-auth">
      {/* Left — Hero */}
      <div className="red-ai-hero">
        <div className="red-ai-hero__glow" />
        <div className="red-ai-hero__logo">
          <div className="red-ai-hero__logo-icon">R</div>
          <div className="red-ai-hero__logo-text">Red AI</div>
        </div>
        <div className="red-ai-hero__badge">
          <div className="red-ai-hero__badge-dot" />
          {t('auth.tagline')}
        </div>
        <h1 className="red-ai-hero__title">
          {t('auth.heroTitle1')}<br />
          <span>{t('auth.heroHighlight')}</span> {t('auth.heroTitle2')}
        </h1>
        <p className="red-ai-hero__desc">{t('auth.heroDesc')}</p>
        <div className="red-ai-hero__stats">
          <div>
            <div className="red-ai-hero__stat-value">{t('auth.stat1Value')}</div>
            <div className="red-ai-hero__stat-label">{t('auth.stat1Label')}</div>
          </div>
          <div>
            <div className="red-ai-hero__stat-value">{t('auth.stat2Value')}</div>
            <div className="red-ai-hero__stat-label">{t('auth.stat2Label')}</div>
          </div>
          <div>
            <div className="red-ai-hero__stat-value">{t('auth.stat3Value')}</div>
            <div className="red-ai-hero__stat-label">{t('auth.stat3Label')}</div>
          </div>
        </div>
      </div>

      {/* Right — Form */}
      <div className="red-ai-form-panel">
        {/* Language switcher */}
        <div className="red-ai-lang">
          {['ru', 'uz', 'en'].map((lng) => (
            <button
              key={lng}
              className={`red-ai-lang__btn ${currentLang === lng ? 'red-ai-lang__btn--active' : ''}`}
              onClick={() => switchLang(lng)}
            >
              {lng.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="red-ai-form-panel__inner">
          <div className="red-ai-form-panel__content">
            {/* API Error */}
            {apiError && (
              <div className="red-ai-form__api-error">{apiError}</div>
            )}

            <div className="red-ai-fade-in">
              <h2 className="red-ai-form__title">{t('auth.registerTitle')}</h2>
              <p className="red-ai-form__subtitle">{t('auth.registerSubtitle')}</p>

              <form onSubmit={submitRegister} autoComplete="off">
                {/* Username */}
                <div className="red-ai-form__group">
                  <label className="red-ai-form__label">{t('auth.usernameLabel')}</label>
                  <div className="red-ai-form__field red-ai-form__field--compact">
                    <svg className="red-ai-form__field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                      <circle cx="12" cy="7" r="4" />
                    </svg>
                    <input
                      type="text"
                      placeholder={t('auth.usernamePlaceholder')}
                      {...control.register('username')}
                    />
                  </div>
                </div>

                {/* Password row */}
                <div className="red-ai-form__grid-2" style={{ marginBottom: 16 }}>
                  <div>
                    <label className="red-ai-form__label">{t('auth.passwordLabel')}</label>
                    <div className="red-ai-form__field red-ai-form__field--compact">
                      <svg className="red-ai-form__field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                        <path d="M7 11V7a5 5 0 0110 0v4" />
                      </svg>
                      <input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        {...control.register('password')}
                      />
                      <button type="button" className="red-ai-form__field-toggle" onClick={() => setShowPassword(!showPassword)}>
                        {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="red-ai-form__label">{t('auth.confirmPasswordLabel')}</label>
                    <div className="red-ai-form__field red-ai-form__field--compact">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        {...control.register('confirmPassword')}
                      />
                      <button type="button" className="red-ai-form__field-toggle" onClick={() => setShowConfirmPassword(!showConfirmPassword)}>
                        {showConfirmPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* AmoCRM Token */}
                <div className="red-ai-form__group">
                  <label className="red-ai-form__label">{t('auth.amocrmTokenLabel')}</label>
                  <div className="red-ai-form__field red-ai-form__field--compact">
                    <svg className="red-ai-form__field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 11-7.778 7.778 5.5 5.5 0 017.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
                    </svg>
                    <input
                      type="text"
                      placeholder={t('auth.amocrmTokenPlaceholder')}
                      {...control.register('amocrm_token')}
                    />
                  </div>
                  <p style={{ fontSize: 11, color: '#666', marginTop: 4 }}>{t('auth.amocrmTokenHint')}</p>
                </div>

                {/* Submit */}
                <button type="submit" disabled={loading} className="red-ai-form__submit">
                  {loading ? <div className="red-ai-form__spinner" /> : t('auth.registerButton')}
                </button>
              </form>

              {/* Switch to login */}
              <div className="red-ai-form__switch">
                {t('auth.haveAccount')}{' '}
                <button onClick={() => navigate('/auth/sign-in')}>
                  {t('auth.signIn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Tabs */}
      <div className="red-ai-tabs">
        <button
          className="red-ai-tabs__btn"
          onClick={() => navigate('/auth/sign-in')}
        >
          {t('auth.tabLogin')}
        </button>
        <button className="red-ai-tabs__btn red-ai-tabs__btn--active">
          {t('auth.tabRegister')}
        </button>
      </div>
    </div>
  );
};

export default SignUp;
