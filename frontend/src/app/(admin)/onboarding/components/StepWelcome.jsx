const FEATURES = [
  {
    icon: '🎤',
    bg: 'rgba(139,195,74,0.12)',
    titleKey: 'onboarding.welcome.feature1Title',
    descKey: 'onboarding.welcome.feature1Desc',
  },
  {
    icon: '📊',
    bg: 'rgba(33,150,243,0.12)',
    titleKey: 'onboarding.welcome.feature2Title',
    descKey: 'onboarding.welcome.feature2Desc',
  },
  {
    icon: '🔍',
    bg: 'rgba(255,152,0,0.12)',
    titleKey: 'onboarding.welcome.feature3Title',
    descKey: 'onboarding.welcome.feature3Desc',
  },
  {
    icon: '🎓',
    bg: 'rgba(156,39,176,0.12)',
    titleKey: 'onboarding.welcome.feature4Title',
    descKey: 'onboarding.welcome.feature4Desc',
  },
];

const StepWelcome = ({ goNext, t }) => {
  return (
    <>
      <h1 className="ob-title">{t('onboarding.welcome.title')}</h1>
      <p className="ob-subtitle">{t('onboarding.welcome.subtitle')}</p>

      <div className="ob-cards">
        {FEATURES.map((f, i) => (
          <div key={i} className="ob-card">
            <div className="ob-card-icon" style={{ background: f.bg }}>
              {f.icon}
            </div>
            <div className="ob-card-title">{t(f.titleKey)}</div>
            <div className="ob-card-desc">{t(f.descKey)}</div>
          </div>
        ))}
      </div>

      <div className="ob-actions">
        <div />
        <button className="ob-btn ob-btn--primary" onClick={goNext}>
          {t('onboarding.start')} →
        </button>
      </div>
    </>
  );
};

export default StepWelcome;
