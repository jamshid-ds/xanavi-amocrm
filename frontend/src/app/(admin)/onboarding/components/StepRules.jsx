const DIRECTIONS = [
  { id: 'inbound', icon: '📥', labelKey: 'onboarding.rules.inbound' },
  { id: 'outbound', icon: '📤', labelKey: 'onboarding.rules.outbound' },
  { id: 'all', icon: '📞', labelKey: 'onboarding.rules.all' },
];

const FEATURES = [
  {
    key: 'transcription',
    icon: '🎤',
    nameKey: 'onboarding.rules.transcription',
    price: '$0.012/мин',
  },
  {
    key: 'quality',
    icon: '📊',
    nameKey: 'onboarding.rules.quality',
    price: '$0.018/звонок',
  },
  {
    key: 'objections',
    icon: '🔍',
    nameKey: 'onboarding.rules.objections',
    price: '$0.030/звонок',
  },
];

const StepRules = ({ data, updateData, goNext, goBack, t }) => {
  const rules = data.rules;

  const setDirection = (dir) => {
    updateData('rules', { ...rules, direction: dir });
  };

  const setMinDuration = (val) => {
    updateData('rules', { ...rules, minDuration: parseInt(val) || 0 });
  };

  const toggleFeature = (key) => {
    updateData('rules', {
      ...rules,
      features: { ...rules.features, [key]: !rules.features[key] },
    });
  };

  const anyFeatureOn = Object.values(rules.features).some(Boolean);

  return (
    <>
      <h1 className="ob-title">{t('onboarding.rules.title')}</h1>
      <p className="ob-subtitle">{t('onboarding.rules.subtitle')}</p>

      {/* Direction */}
      <div className="ob-label" style={{ marginBottom: 12 }}>{t('onboarding.rules.directionLabel')}</div>
      <div className="ob-direction-grid">
        {DIRECTIONS.map((d) => (
          <div
            key={d.id}
            className={`ob-direction-card ${rules.direction === d.id ? 'ob-direction-card--selected' : ''}`}
            onClick={() => setDirection(d.id)}
          >
            <span style={{ marginRight: 6 }}>{d.icon}</span>
            {t(d.labelKey)}
          </div>
        ))}
      </div>

      {/* Min duration */}
      <div className="ob-label" style={{ marginBottom: 8 }}>{t('onboarding.rules.minDuration')}</div>
      <div className="ob-duration-input">
        <input
          className="ob-input"
          type="number"
          min={0}
          max={600}
          value={rules.minDuration}
          onChange={(e) => setMinDuration(e.target.value)}
        />
        <span className="ob-duration-label">{t('onboarding.rules.seconds')}</span>
      </div>

      {/* Features */}
      <div className="ob-label" style={{ marginBottom: 12 }}>{t('onboarding.rules.features')}</div>
      {FEATURES.map((f) => (
        <div key={f.key} className="ob-feature-row">
          <span style={{ fontSize: 22 }}>{f.icon}</span>
          <div className="ob-feature-info">
            <div className="ob-feature-name">{t(f.nameKey)}</div>
            <div className="ob-feature-price">{f.price}</div>
          </div>
          <label className="ob-switch">
            <input type="checkbox" checked={rules.features[f.key]} onChange={() => toggleFeature(f.key)} />
            <span className="ob-switch-slider" />
          </label>
        </div>
      ))}

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button className="ob-btn ob-btn--primary" onClick={goNext} disabled={!anyFeatureOn}>
          {t('onboarding.next')} →
        </button>
      </div>
    </>
  );
};

export default StepRules;
