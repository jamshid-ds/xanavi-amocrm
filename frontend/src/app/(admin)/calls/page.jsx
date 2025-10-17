import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import CallsTable from './components/CallsTable';
import OperatorsTable from '../operators/components/OperatorsTable';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Col, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const Calls = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Get view from URL, default to 'calls'
  const currentView = searchParams.get('view') || 'calls';

  // Handle view change
  const handleViewChange = (view) => {
    // Clear all params when switching views
    setSearchParams({ view: view });
  };

  const viewOptions = [
    { key: 'calls', label: t('menu.calls') || 'Calls', icon: 'solar:phone-calling-rounded-outline' },
    { key: 'operators', label: t('menu.operators') || 'Operators', icon: 'solar:user-id-outline' }
  ];

  const selectedView = viewOptions.find(v => v.key === currentView) || viewOptions[0];

  return (
    <>
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <h4 className="mb-0">{selectedView.label}</h4>
            <ol className="breadcrumb mb-0">
              <li className="breadcrumb-item">
                <Link to="/dashboards">{t('menu.dashboard')}</Link>
              </li>
              <div
                className="mx-1"
                style={{
                  height: 24,
                }}
              >
                <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
              </div>
              <li className="breadcrumb-item active">{selectedView.label}</li>
            </ol>
          </div>
        </Col>
      </Row>

      {/* Tab Navigation */}
      <Row className="mb-3">
        <Col xs={12}>
          <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
            {viewOptions.map(view => (
              <button
                key={view.key}
                onClick={() => handleViewChange(view.key)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 20px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: currentView === view.key ? '#10b981' : 'var(--bs-body-bg)',
                  color: '#ffffff',
                  fontSize: '14px',
                  fontWeight: '500',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  opacity: currentView === view.key ? 1 : 0.7,
                  boxShadow: currentView === view.key ? '0 2px 4px rgba(16, 185, 129, 0.3)' : 'none'
                }}
                onMouseEnter={(e) => {
                  if (currentView !== view.key) {
                    e.currentTarget.style.opacity = '0.9';
                  }
                }}
                onMouseLeave={(e) => {
                  if (currentView !== view.key) {
                    e.currentTarget.style.opacity = '0.7';
                  }
                }}
              >
                <IconifyIcon icon={view.icon} width={18} height={18} />
                {view.label}
              </button>
            ))}
          </div>
        </Col>
      </Row>

      {/* Conditionally render table based on view */}
      {currentView === 'operators' ? (
        <OperatorsTable
          onViewChange={handleViewChange}
          currentView={currentView}
          viewOptions={viewOptions}
        />
      ) : (
        <CallsTable
          onViewChange={handleViewChange}
          currentView={currentView}
          viewOptions={viewOptions}
        />
      )}
    </>
  );
};

export default Calls;
