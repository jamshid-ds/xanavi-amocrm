import { useState, useEffect, useRef } from 'react';
import { testCRMConnection } from '@/services/api';

const StepAPIKey = ({ data, updateData, goNext, goBack, goToStep, t }) => {
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState('');
  const autoTestedRef = useRef(false);

  const handleTest = async () => {
    if (!data.token) return;
    setTesting(true);
    setError('');
    try {
      const result = await testCRMConnection({
        crm: data.crm,
        subdomain: data.subdomain,
        token: data.token,
      });
      updateData('connectionResult', result);
      if (result.operators && result.operators.length > 0) {
        updateData('operators', result.operators.map(op => ({
          ...op,
          selected: true,
          role: 'operator',
        })));
      }
    } catch (err) {
      setError(err?.response?.data?.detail || t('onboarding.apikey.connectionFailed'));
      updateData('connectionResult', null);
    } finally {
      setTesting(false);
    }
  };

  // Auto-test if token came from registration
  useEffect(() => {
    if (data.token && data.subdomain && !data.connectionResult && !autoTestedRef.current) {
      autoTestedRef.current = true;
      handleTest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDemo = () => {
    updateData('connectionResult', {
      success: true,
      account_name: 'Demo Company',
      calls_count: 1250,
      operators_count: 8,
      demo: true,
    });
    updateData('operators', [
      { id: 1, name: 'Алишер Каримов', selected: true, role: 'operator' },
      { id: 2, name: 'Дилноза Рахимова', selected: true, role: 'operator' },
      { id: 3, name: 'Бобур Ташматов', selected: true, role: 'operator' },
      { id: 4, name: 'Нигора Усманова', selected: true, role: 'rop' },
      { id: 5, name: 'Жасур Мирзаев', selected: true, role: 'operator' },
    ]);
  };

  const isConnected = data.connectionResult?.success;

  const getSubdomainPlaceholder = () => {
    if (data.crm === 'amocrm') return 'yourcompany';
    if (data.crm === 'bitrix') return 'yourcompany.bitrix24.ru';
    return 'api.yourcrm.com';
  };

  const getSubdomainSuffix = () => {
    if (data.crm === 'amocrm') return '.amocrm.ru';
    return '';
  };

  return (
    <>
      <h1 className="ob-title">{t('onboarding.apikey.title')}</h1>
      <p className="ob-subtitle">{t('onboarding.apikey.subtitle')}</p>

      {/* Subdomain */}
      <div className="ob-input-group">
        <label className="ob-label">{t('onboarding.apikey.subdomain')}</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
          <input
            className="ob-input"
            style={{ borderRadius: getSubdomainSuffix() ? '10px 0 0 10px' : '10px' }}
            placeholder={getSubdomainPlaceholder()}
            value={data.subdomain}
            onChange={(e) => updateData('subdomain', e.target.value)}
          />
          {getSubdomainSuffix() && (
            <div style={{
              padding: '12px 14px',
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderLeft: 'none',
              borderRadius: '0 10px 10px 0',
              color: '#64748b',
              fontSize: '14px',
              whiteSpace: 'nowrap',
            }}>
              {getSubdomainSuffix()}
            </div>
          )}
        </div>
      </div>

      {/* Token */}
      <div className="ob-input-group">
        <label className="ob-label">{t('onboarding.apikey.token')}</label>
        <input
          className="ob-input"
          placeholder={t('onboarding.apikey.tokenPlaceholder')}
          value={data.token}
          onChange={(e) => updateData('token', e.target.value)}
          style={{ fontFamily: 'monospace', fontSize: '13px' }}
        />
        <div className="ob-input-hint">{t('onboarding.apikey.tokenHint')}</div>
      </div>

      {/* Actions row */}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 8 }}>
        <button
          className="ob-btn ob-btn--primary"
          onClick={handleTest}
          disabled={testing || !data.token}
          style={{ minWidth: 180 }}
        >
          {testing ? (
            <><div className="ob-spinner" /> {t('onboarding.apikey.testing')}</>
          ) : (
            t('onboarding.apikey.testConnection')
          )}
        </button>
        <button className="ob-demo-btn" onClick={handleDemo}>
          ▶ {t('onboarding.apikey.demo')}
        </button>
      </div>

      {/* Connection result */}
      {isConnected && (
        <div className="ob-result ob-result--success">
          <div className="ob-result-icon">✓</div>
          <div>
            <div style={{ fontWeight: 600, color: '#22c55e', marginBottom: 4 }}>
              {t('onboarding.apikey.connected')}
            </div>
            {data.connectionResult.account_name && (
              <div style={{ fontSize: 13, color: '#94a3b8', marginBottom: 6 }}>
                {data.connectionResult.account_name}
              </div>
            )}
            <div className="ob-result-stats">
              <span className="ob-result-stat">
                <strong>{data.connectionResult.calls_count?.toLocaleString()}</strong> {t('onboarding.apikey.callsFound')}
              </span>
              <span className="ob-result-stat">
                <strong>{data.connectionResult.operators_count}</strong> {t('onboarding.apikey.operatorsFound')}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="ob-result ob-result--error">
          <div className="ob-result-icon">✕</div>
          <div>
            <div style={{ fontWeight: 600, color: '#ef4444', marginBottom: 4 }}>
              {t('onboarding.apikey.failed')}
            </div>
            <div style={{ fontSize: 13, color: '#fca5a5' }}>{error}</div>
          </div>
        </div>
      )}

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button className="ob-btn ob-btn--primary" onClick={goNext} disabled={!isConnected}>
          {t('onboarding.next')} →
        </button>
      </div>
    </>
  );
};

export default StepAPIKey;
