const CRM_OPTIONS = [
  {
    id: 'amocrm',
    icon: '💼',
    bg: 'rgba(33,150,243,0.12)',
    titleKey: 'onboarding.crm.amocrm',
    descKey: 'onboarding.crm.amocrmDesc',
  },
  {
    id: 'bitrix',
    icon: '🔷',
    bg: 'rgba(0,188,212,0.12)',
    titleKey: 'onboarding.crm.bitrix',
    descKey: 'onboarding.crm.bitrixDesc',
  },
  {
    id: 'other',
    icon: '⚙️',
    bg: 'rgba(158,158,158,0.12)',
    titleKey: 'onboarding.crm.other',
    descKey: 'onboarding.crm.otherDesc',
  },
];

const StepCRM = ({ data, updateData, goNext, goBack, t }) => {
  const select = (id) => {
    updateData('crm', id);
  };

  return (
    <>
      <h1 className="ob-title">{t('onboarding.crm.title')}</h1>
      <p className="ob-subtitle">{t('onboarding.crm.subtitle')}</p>

      <div className="ob-cards" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        {CRM_OPTIONS.map((crm) => (
          <div
            key={crm.id}
            className={`ob-card ob-card--selectable ${data.crm === crm.id ? 'ob-card--selected' : ''}`}
            onClick={() => select(crm.id)}
          >
            <div className="ob-card-icon" style={{ background: crm.bg }}>
              {crm.icon}
            </div>
            <div className="ob-card-title">{t(crm.titleKey)}</div>
            <div className="ob-card-desc">{t(crm.descKey)}</div>
          </div>
        ))}
      </div>

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button className="ob-btn ob-btn--primary" onClick={goNext} disabled={!data.crm}>
          {t('onboarding.next')} →
        </button>
      </div>
    </>
  );
};

export default StepCRM;
