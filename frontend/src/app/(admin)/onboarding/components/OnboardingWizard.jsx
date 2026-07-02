import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import StepWelcome from './StepWelcome';
import StepCRM from './StepCRM';
import StepGuide from './StepGuide';
import StepAPIKey from './StepAPIKey';
import StepOperators from './StepOperators';
import StepRules from './StepRules';
import StepCalculator from './StepCalculator';
import StepPayment from './StepPayment';
import './OnboardingWizard.css';

const TOTAL_STEPS = 8;

const OnboardingWizard = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const fromReg = location.state?.fromRegistration;
  const initialSubdomain = location.state?.subdomain || '';
  const initialToken = location.state?.token || '';
  // If coming from registration, pre-select amoCRM and start at step 2 (skip Welcome)
  const [step, setStep] = useState(fromReg ? 2 : 1);
  const [data, setData] = useState({
    crm: fromReg ? 'amocrm' : null,
    subdomain: initialSubdomain,
    token: initialToken,
    connectionResult: null,
    operators: [],
    rules: {
      direction: 'all',   // 'inbound' | 'outbound' | 'all'
      minDuration: 30,
      features: {
        transcription: true,
        quality: true,
        objections: true,
      },
    },
    calculator: {
      callsPerDay: 50,
      samplingRate: 100,
    },
    payment: {
      amount: null,
      method: null,       // 'payme' | 'click'
    },
  });

  const updateData = useCallback((key, value) => {
    setData(prev => ({ ...prev, [key]: value }));
  }, []);

  const goNext = useCallback(() => {
    setStep(prev => Math.min(prev + 1, TOTAL_STEPS));
  }, []);

  const goBack = useCallback(() => {
    setStep(prev => Math.max(prev - 1, 1));
  }, []);

  const goToStep = useCallback((s) => {
    if (s >= 1 && s <= TOTAL_STEPS) setStep(s);
  }, []);

  const onComplete = useCallback(() => {
    navigate('/dashboards');
  }, [navigate]);

  const stepProps = { data, updateData, goNext, goBack, goToStep, onComplete, t };

  const STEPS = [
    { key: 'welcome', component: StepWelcome },
    { key: 'crm', component: StepCRM },
    { key: 'guide', component: StepGuide },
    { key: 'apikey', component: StepAPIKey },
    { key: 'operators', component: StepOperators },
    { key: 'rules', component: StepRules },
    { key: 'calculator', component: StepCalculator },
    { key: 'payment', component: StepPayment },
  ];

  const CurrentStep = STEPS[step - 1].component;

  return (
    <div className="onboarding">
      {/* Header */}
      <div className="onboarding-header">
        <div className="onboarding-logo">
          <div className="onboarding-logo-icon">R</div>
          <span className="onboarding-logo-text">Red AI</span>
        </div>
        <div className="onboarding-step-label">
          {t('onboarding.step')} {step} / {TOTAL_STEPS}
        </div>
      </div>

      {/* Progress dots */}
      <div className="onboarding-progress">
        {STEPS.map((s, i) => (
          <div
            key={s.key}
            className={`onboarding-dot ${i + 1 === step ? 'active' : ''} ${i + 1 < step ? 'done' : ''}`}
            onClick={() => i + 1 < step && goToStep(i + 1)}
          />
        ))}
      </div>

      {/* Step content */}
      <div className="onboarding-body">
        <CurrentStep {...stepProps} />
      </div>
    </div>
  );
};

export default OnboardingWizard;
