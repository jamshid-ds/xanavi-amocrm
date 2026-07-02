import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lock, Eye, EyeOff, User, Key } from 'lucide-react';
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

  const cls = (...classes) => classes.filter(Boolean).join(' ');

  return (
    <div className="red-ai-auth">
      {/* Left — Hero */}
      <div className="red-ai-hero">
        <div className="red-ai-hero__blur-1" />
        <div className="red-ai-hero__blur-2" />

        <div className="red-ai-hero__logo">
          <div className="red-ai-hero__logo-icon">R</div>
          <div className="red-ai-hero__logo-text">Red AI</div>
        </div>

        <div className="red-ai-hero__content">
          <div className="red-ai-hero__badge">
            <span className="red-ai-hero__badge-dot" />
            <span className="red-ai-hero__badge-text">{t('auth.registerTagline')}</span>
          </div>

          <h1 className="red-ai-hero__title">
            <span className="red-ai-hero__title-white">{t('auth.registerHeroTitle1')}</span>
            <br />
            <span className="red-ai-hero__title-green">{t('auth.registerHeroHighlight')} </span>
            <span className="red-ai-hero__title-white">{t('auth.registerHeroTitle2')}</span>
          </h1>

          <p className="red-ai-hero__desc">{t('auth.registerHeroDesc')}</p>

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

      {/* Right — Form */}
      <div className="red-ai-panel">
        {/* Language switcher */}
        <div className="red-ai-panel__lang">
          <div className="red-ai-lang">
            {['ru', 'uz', 'en'].map((lng) => (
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

            <div className="rai-fade-in">
              <h2 className="red-ai-title">{t('auth.registerTitle')}</h2>
              <p className="red-ai-subtitle">{t('auth.registerSubtitle')}</p>

              <form onSubmit={submitRegister} autoComplete="off" className="red-ai-fields red-ai-fields--compact">
                {/* Username */}
                <div>
                  <label className="red-ai-label">{t('auth.usernameLabel')}</label>
                  <div className="red-ai-field red-ai-field--compact">
                    <User size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                    <input
                      type="text"
                      placeholder={t('auth.usernamePlaceholder')}
                      {...control.register('username')}
                    />
                  </div>
                </div>

                {/* Password + Confirm */}
                <div className="red-ai-grid-2">
                  <div>
                    <label className="red-ai-label">{t('auth.passwordLabel')}</label>
                    <div className="red-ai-field red-ai-field--compact">
                      <Lock size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        {...control.register('password')}
                      />
                      <button type="button" className="red-ai-field__toggle" onClick={() => setShowPassword(v => !v)}>
                        {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="red-ai-label">{t('auth.confirmPasswordLabel')}</label>
                    <div className="red-ai-field red-ai-field--compact">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        placeholder="••••••••"
                        {...control.register('confirmPassword')}
                      />
                      <button type="button" className="red-ai-field__toggle" onClick={() => setShowConfirmPassword(v => !v)}>
                        {showConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                      </button>
                    </div>
                  </div>
                </div>

                {/* AmoCRM Token */}
                <div>
                  <label className="red-ai-label">{t('auth.amocrmTokenLabel')}</label>
                  <div className="red-ai-field red-ai-field--compact">
                    <Key size={15} className="red-ai-field__icon red-ai-field__icon--sm" />
                    <input
                      type="text"
                      placeholder={t('auth.amocrmTokenPlaceholder')}
                      {...control.register('amocrm_token')}
                    />
                  </div>
                  <p style={{ fontSize: 11, color: '#666', marginTop: 4 }}>{t('auth.amocrmTokenHint')}</p>
                </div>

                {/* Submit */}
                <button type="submit" disabled={loading} className="red-ai-submit">
                  {loading ? <div className="red-ai-spinner" /> : t('auth.registerButton')}
                </button>
              </form>

              {/* Switch to login */}
              <div className="red-ai-switch">
                {t('auth.haveAccount')}{' '}
                <button type="button" onClick={() => navigate('/auth/sign-in')}>
                  {t('auth.signIn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Tabs */}
      <div className="red-ai-tabs">
        <div className="red-ai-tabs__container">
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
    </div>
  );
};

export default SignUp;
