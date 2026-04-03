const PRICES = {
  transcription: 0.012, // per minute
  quality: 0.018,       // per call
  objections: 0.030,    // per call
};

const AVG_CALL_MINUTES = 4; // average call duration

const StepCalculator = ({ data, updateData, goNext, goBack, t }) => {
  const calc = data.calculator;
  const features = data.rules.features;

  const setCallsPerDay = (v) => {
    updateData('calculator', { ...calc, callsPerDay: parseInt(v) });
  };
  const setSamplingRate = (v) => {
    updateData('calculator', { ...calc, samplingRate: parseInt(v) });
  };

  const analyzedPerDay = Math.round(calc.callsPerDay * (calc.samplingRate / 100));
  const analyzedPerMonth = analyzedPerDay * 30;
  const totalMinutesPerMonth = analyzedPerMonth * AVG_CALL_MINUTES;

  const transcriptionCost = features.transcription ? totalMinutesPerMonth * PRICES.transcription : 0;
  const qualityCost = features.quality ? analyzedPerMonth * PRICES.quality : 0;
  const objectionsCost = features.objections ? analyzedPerMonth * PRICES.objections : 0;
  const totalCost = transcriptionCost + qualityCost + objectionsCost;

  return (
    <>
      <h1 className="ob-title">{t('onboarding.calculator.title')}</h1>
      <p className="ob-subtitle">{t('onboarding.calculator.subtitle')}</p>

      {/* Calls per day slider */}
      <div className="ob-range-group">
        <div className="ob-range-header">
          <span className="ob-range-label">{t('onboarding.calculator.callsPerDay')}</span>
          <span className="ob-range-value">{calc.callsPerDay}</span>
        </div>
        <div className="ob-range">
          <input
            type="range"
            min={10}
            max={500}
            step={10}
            value={calc.callsPerDay}
            onChange={(e) => setCallsPerDay(e.target.value)}
          />
        </div>
      </div>

      {/* Sampling rate slider */}
      <div className="ob-range-group">
        <div className="ob-range-header">
          <span className="ob-range-label">{t('onboarding.calculator.samplingRate')}</span>
          <span className="ob-range-value">{calc.samplingRate}%</span>
        </div>
        <div className="ob-range">
          <input
            type="range"
            min={10}
            max={100}
            step={5}
            value={calc.samplingRate}
            onChange={(e) => setSamplingRate(e.target.value)}
          />
        </div>
      </div>

      {/* Summary */}
      <div className="ob-calc-summary">
        <div style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>
          {t('onboarding.calculator.monthlyEstimate', {
            analyzed: analyzedPerMonth.toLocaleString(),
            total: (calc.callsPerDay * 30).toLocaleString(),
          })}
        </div>

        {features.transcription && (
          <div className="ob-calc-row">
            <span>🎤 {t('onboarding.rules.transcription')}</span>
            <strong>${transcriptionCost.toFixed(2)}</strong>
          </div>
        )}
        {features.quality && (
          <div className="ob-calc-row">
            <span>📊 {t('onboarding.rules.quality')}</span>
            <strong>${qualityCost.toFixed(2)}</strong>
          </div>
        )}
        {features.objections && (
          <div className="ob-calc-row">
            <span>🔍 {t('onboarding.rules.objections')}</span>
            <strong>${objectionsCost.toFixed(2)}</strong>
          </div>
        )}

        <div className="ob-calc-total">
          <span>{t('onboarding.calculator.totalPerMonth')}</span>
          <span>${totalCost.toFixed(2)}</span>
        </div>
      </div>

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button className="ob-btn ob-btn--primary" onClick={goNext}>
          {t('onboarding.next')} →
        </button>
      </div>
    </>
  );
};

export default StepCalculator;
