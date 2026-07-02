import { useState } from 'react';
import { completeOnboarding } from '@/services/api';

const AMOUNTS = [
  { value: 25, labelKey: 'onboarding.payment.starter' },
  { value: 50, labelKey: 'onboarding.payment.standard' },
  { value: 100, labelKey: 'onboarding.payment.professional' },
  { value: 200, labelKey: 'onboarding.payment.enterprise' },
];

const METHODS = [
  { id: 'payme', label: 'Payme', icon: '💳' },
  { id: 'click', label: 'Click', icon: '📱' },
];

const StepPayment = ({ data, updateData, goBack, onComplete, t }) => {
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState('');

  const payment = data.payment;

  const setAmount = (val) => {
    updateData('payment', { ...payment, amount: val });
  };
  const setMethod = (m) => {
    updateData('payment', { ...payment, method: m });
  };

  const handleLaunch = async () => {
    setLaunching(true);
    setError('');
    try {
      await completeOnboarding({
        crm: data.crm,
        subdomain: data.subdomain,
        token: data.token,
        operators: data.operators.filter(o => o.selected).map(o => ({
          name: o.name,
          role: o.role,
        })),
        rules: data.rules,
        payment: {
          amount: payment.amount,
          method: payment.method,
        },
      });
      onComplete();
    } catch (err) {
      setError(err?.response?.data?.detail || t('onboarding.payment.error'));
    } finally {
      setLaunching(false);
    }
  };

  const canLaunch = payment.amount && payment.method;

  return (
    <>
      <h1 className="ob-title">{t('onboarding.payment.title')}</h1>
      <p className="ob-subtitle">{t('onboarding.payment.subtitle')}</p>

      {/* Amount selection */}
      <div className="ob-label" style={{ marginBottom: 12 }}>{t('onboarding.payment.selectAmount')}</div>
      <div className="ob-amount-grid">
        {AMOUNTS.map((a) => (
          <div
            key={a.value}
            className={`ob-amount-card ${payment.amount === a.value ? 'ob-amount-card--selected' : ''}`}
            onClick={() => setAmount(a.value)}
          >
            <div className="ob-amount-value">${a.value}</div>
            <div className="ob-amount-label">{t(a.labelKey)}</div>
          </div>
        ))}
      </div>

      {/* Payment method */}
      <div className="ob-label" style={{ marginBottom: 12 }}>{t('onboarding.payment.selectMethod')}</div>
      <div className="ob-payment-methods">
        {METHODS.map((m) => (
          <div
            key={m.id}
            className={`ob-payment-method ${payment.method === m.id ? 'ob-payment-method--selected' : ''}`}
            onClick={() => setMethod(m.id)}
          >
            {m.icon} {m.label}
          </div>
        ))}
      </div>

      {/* Summary */}
      {payment.amount && (
        <div className="ob-calc-summary" style={{ marginBottom: 0 }}>
          <div className="ob-calc-row">
            <span>{t('onboarding.payment.balance')}</span>
            <strong>${payment.amount}</strong>
          </div>
          <div className="ob-calc-row">
            <span>{t('onboarding.payment.estimatedCalls')}</span>
            <strong>~{Math.round(payment.amount / 0.06).toLocaleString()}</strong>
          </div>
          <div className="ob-calc-row">
            <span>{t('onboarding.payment.method')}</span>
            <strong>{payment.method === 'payme' ? 'Payme' : payment.method === 'click' ? 'Click' : '—'}</strong>
          </div>
        </div>
      )}

      {error && (
        <div className="ob-result ob-result--error" style={{ marginTop: 16 }}>
          <div className="ob-result-icon">✕</div>
          <div style={{ fontSize: 13, color: '#fca5a5' }}>{error}</div>
        </div>
      )}

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button
          className="ob-btn ob-btn--primary"
          onClick={handleLaunch}
          disabled={!canLaunch || launching}
          style={{ minWidth: 200 }}
        >
          {launching ? (
            <><div className="ob-spinner" /> {t('onboarding.payment.launching')}</>
          ) : (
            <>🚀 {t('onboarding.payment.launch')}</>
          )}
        </button>
      </div>
    </>
  );
};

export default StepPayment;
