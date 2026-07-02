import { useState } from 'react';

const COLORS = ['#C8E64A', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899', '#10b981'];

const getInitials = (name) => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
};

const getColor = (i) => COLORS[i % COLORS.length];

const StepOperators = ({ data, updateData, goNext, goBack, t }) => {
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');

  const toggleSelect = (idx) => {
    const ops = [...data.operators];
    ops[idx] = { ...ops[idx], selected: !ops[idx].selected };
    updateData('operators', ops);
  };

  const toggleRole = (idx) => {
    const ops = [...data.operators];
    ops[idx] = {
      ...ops[idx],
      role: ops[idx].role === 'operator' ? 'rop' : 'operator',
    };
    updateData('operators', ops);
  };

  const addOperator = () => {
    if (!newName.trim()) return;
    const ops = [...data.operators, {
      id: Date.now(),
      name: newName.trim(),
      selected: true,
      role: 'operator',
      manual: true,
    }];
    updateData('operators', ops);
    setNewName('');
    setShowAdd(false);
  };

  const removeOperator = (idx) => {
    const ops = data.operators.filter((_, i) => i !== idx);
    updateData('operators', ops);
  };

  const selectedCount = data.operators.filter(o => o.selected).length;

  return (
    <>
      <h1 className="ob-title">{t('onboarding.operators.title')}</h1>
      <p className="ob-subtitle">
        {t('onboarding.operators.subtitle', { count: data.operators.length })}
      </p>

      <div className="ob-operator-list">
        {data.operators.map((op, i) => (
          <div key={op.id} className="ob-operator-row" style={{ opacity: op.selected ? 1 : 0.5 }}>
            <label className="ob-switch">
              <input type="checkbox" checked={op.selected} onChange={() => toggleSelect(i)} />
              <span className="ob-switch-slider" />
            </label>

            <div
              className="ob-operator-avatar"
              style={{ background: `${getColor(i)}20`, color: getColor(i) }}
            >
              {getInitials(op.name)}
            </div>

            <div className="ob-operator-name">{op.name}</div>

            <button
              className={`ob-operator-role ${op.role === 'rop' ? 'ob-operator-role--rop' : ''}`}
              onClick={() => toggleRole(i)}
            >
              {op.role === 'rop' ? t('onboarding.operators.rop') : t('onboarding.operators.operator')}
            </button>

            {op.manual && (
              <button
                className="ob-btn ob-btn--ghost"
                style={{ padding: '4px 8px', fontSize: 16, color: '#ef4444' }}
                onClick={() => removeOperator(i)}
              >
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Add manually */}
      {showAdd ? (
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          <input
            className="ob-input"
            placeholder={t('onboarding.operators.namePlaceholder')}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addOperator()}
            autoFocus
          />
          <button className="ob-btn ob-btn--primary" style={{ padding: '10px 20px' }} onClick={addOperator}>
            +
          </button>
          <button className="ob-btn ob-btn--ghost" onClick={() => { setShowAdd(false); setNewName(''); }}>
            ×
          </button>
        </div>
      ) : (
        <button className="ob-btn ob-btn--secondary" onClick={() => setShowAdd(true)} style={{ marginBottom: 20 }}>
          + {t('onboarding.operators.addManually')}
        </button>
      )}

      <div style={{ fontSize: 13, color: '#64748b', marginBottom: 8 }}>
        {t('onboarding.operators.selected', { count: selectedCount })}
      </div>

      <div className="ob-actions">
        <button className="ob-btn ob-btn--ghost" onClick={goBack}>
          ← {t('onboarding.back')}
        </button>
        <button className="ob-btn ob-btn--primary" onClick={goNext} disabled={selectedCount === 0}>
          {t('onboarding.next')} →
        </button>
      </div>
    </>
  );
};

export default StepOperators;
