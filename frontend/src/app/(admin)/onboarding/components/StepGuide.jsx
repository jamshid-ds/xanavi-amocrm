import { useState } from 'react';

const GUIDE_STEPS = {
  amocrm: [
    { titleKey: 'onboarding.guide.amocrm.step1Title', descKey: 'onboarding.guide.amocrm.step1Desc' },
    { titleKey: 'onboarding.guide.amocrm.step2Title', descKey: 'onboarding.guide.amocrm.step2Desc' },
    { titleKey: 'onboarding.guide.amocrm.step3Title', descKey: 'onboarding.guide.amocrm.step3Desc' },
    { titleKey: 'onboarding.guide.amocrm.step4Title', descKey: 'onboarding.guide.amocrm.step4Desc' },
    { titleKey: 'onboarding.guide.amocrm.step5Title', descKey: 'onboarding.guide.amocrm.step5Desc' },
  ],
  bitrix: [
    { titleKey: 'onboarding.guide.bitrix.step1Title', descKey: 'onboarding.guide.bitrix.step1Desc' },
    { titleKey: 'onboarding.guide.bitrix.step2Title', descKey: 'onboarding.guide.bitrix.step2Desc' },
    { titleKey: 'onboarding.guide.bitrix.step3Title', descKey: 'onboarding.guide.bitrix.step3Desc' },
    { titleKey: 'onboarding.guide.bitrix.step4Title', descKey: 'onboarding.guide.bitrix.step4Desc' },
  ],
  other: [
    { titleKey: 'onboarding.guide.other.step1Title', descKey: 'onboarding.guide.other.step1Desc' },
    { titleKey: 'onboarding.guide.other.step2Title', descKey: 'onboarding.guide.other.step2Desc' },
  ],
};

const StepGuide = ({ data, goNext, goBack, t }) => {
  const [expanded, setExpanded] = useState(0);
  const steps = GUIDE_STEPS[data.crm] || GUIDE_STEPS.amocrm;

  return (
    <>
      <h1 className="ob-title">{t('onboarding.guide.title')}</h1>
      <p className="ob-subtitle">{t(`onboarding.guide.subtitle_${data.crm || 'amocrm'}`)}</p>

      <div className="ob-guide-steps">
        {steps.map((s, i) => (
          <div key={i} className={`ob-guide-step ${expanded === i ? 'ob-guide-step--open' : ''}`}>
            <div className="ob-guide-step-header" onClick={() => setExpanded(expanded === i ? -1 : i)}>
              <div className="ob-guide-step-num">{i + 1}</div>
              <div className="ob-guide-step-title">{t(s.titleKey)}</div>
              <div className="ob-guide-step-arrow">▼</div>
            </div>
            {expanded === i && (
              <div className="ob-guide-step-body">
                {t(s.descKey)}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button className="ob-btn ob-btn--primary" onClick={goNext}>
          {t('onboarding.guide.understood')} →
        </button>
      </div>
    </>
  );
};

export default StepGuide;
