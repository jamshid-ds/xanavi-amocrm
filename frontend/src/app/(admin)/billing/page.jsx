import { useState, useRef } from 'react';
import { Col, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import BillingOverview from './components/BillingOverview';
import BillingByFeature from './components/BillingByFeature';
import BillingByOperator from './components/BillingByOperator';
import InvoicesList from './components/InvoicesList';
import BillingPeriodDropdown from './components/BillingPeriodDropdown';
import { useTranslation } from 'react-i18next';

// Custom styles matching system design
const styles = `
  .billing-tabs {
    display: flex;
    gap: 8px;
    padding: 8px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 50px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    width: fit-content;
  }

  .billing-tab {
    padding: 12px 24px;
    border-radius: 40px;
    border: none;
    background: transparent;
    color: #787B84;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .billing-tab:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.05);
  }

  .billing-tab.active {
    background: #BEFF1D;
    color: #1A1F2C;
  }

  .billing-period-selector {
    display: flex;
    gap: 8px;
    padding: 8px;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 50px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    height: fit-content;
  }

  .period-btn {
    padding: 12px 24px;
    border-radius: 40px;
    border: none;
    background: transparent;
    color: #787B84;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 100px;
    justify-content: center;
  }

  .period-btn:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.05);
  }

  .billing-content {
    margin-top: 24px;
  }

  @media (max-width: 768px) {
    .billing-tabs {
      width: 100%;
      justify-content: center;
      border-radius: 16px;
      padding: 6px;
      flex-wrap: wrap;
    }

    .billing-tab {
      padding: 10px 16px;
      font-size: 13px;
    }

    .billing-period-selector {
      width: 100%;
      justify-content: center;
    }

    .period-btn {
      flex: 1;
      min-width: auto;
      justify-content: center;
    }
  }
`;

const Billing = () => {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState('overview');

  // Current month/year for filtering
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  // Dropdown states
  const [showMonthDropdown, setShowMonthDropdown] = useState(false);
  const [showYearDropdown, setShowYearDropdown] = useState(false);
  const [monthAnchorEl, setMonthAnchorEl] = useState(null);
  const [yearAnchorEl, setYearAnchorEl] = useState(null);

  const months = Array.from({ length: 12 }, (_, i) => ({
    value: i + 1,
    label: new Date(2000, i, 1).toLocaleString(i18n.language || 'default', { month: 'long' })
  }));

  const years = [
    { value: 2024, label: '2024' },
    { value: 2025, label: '2025' }
  ];

  const getMonthLabel = () => {
    return months.find(m => m.value === month)?.label || '';
  };

  const handleMonthClick = (event) => {
    setMonthAnchorEl(event.currentTarget);
    setShowMonthDropdown(!showMonthDropdown);
    setShowYearDropdown(false);
  };

  const handleYearClick = (event) => {
    setYearAnchorEl(event.currentTarget);
    setShowYearDropdown(!showYearDropdown);
    setShowMonthDropdown(false);
  };

  const renderContent = () => {
    switch (activeTab) {
      case 'overview':
        return <BillingOverview year={year} month={month} />;
      case 'byFeature':
        return <BillingByFeature year={year} month={month} />;
      case 'byOperator':
        return <BillingByOperator year={year} month={month} />;
      case 'invoices':
        return <InvoicesList />;
      default:
        return <BillingOverview year={year} month={month} />;
    }
  };

  return (
    <div className="billing-page">
      <style>{styles}</style>

      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
              <ol className="breadcrumb mb-0">
                <li className="breadcrumb-item">
                  <Link to="/dashboards">{t('breadcrumb.dashboard')}</Link>
                </li>
                <div className="mx-1" style={{ height: 24 }}>
                  <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                </div>
                <li className="breadcrumb-item active">{t('breadcrumb.billing', 'Billing & Usage')}</li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      {/* Header with Tabs and Period Selector */}
      <div className="d-flex align-items-center flex-wrap gap-3 mb-4">
        {/* Tabs */}
        <div className="billing-tabs">
          <button
            className={`billing-tab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            <IconifyIcon icon="solar:chart-2-linear" height={16} />
            {t('billing.overview', 'Overview')}
          </button>
          <button
            className={`billing-tab ${activeTab === 'byFeature' ? 'active' : ''}`}
            onClick={() => setActiveTab('byFeature')}
          >
            <IconifyIcon icon="solar:widget-2-linear" height={16} />
            {t('billing.byFeature', 'By Feature')}
          </button>
          <button
            className={`billing-tab ${activeTab === 'byOperator' ? 'active' : ''}`}
            onClick={() => setActiveTab('byOperator')}
          >
            <IconifyIcon icon="solar:users-group-rounded-linear" height={16} />
            {t('billing.byOperator', 'By Operator')}
          </button>
          <button
            className={`billing-tab ${activeTab === 'invoices' ? 'active' : ''}`}
            onClick={() => setActiveTab('invoices')}
          >
            <IconifyIcon icon="solar:document-text-linear" height={16} />
            {t('billing.invoices', 'Invoices')}
          </button>
        </div>

        {/* Period Selector */}
        <div className="billing-period-selector">
          {/* Month Button */}
          <button
            className="period-btn"
            onClick={handleMonthClick}
          >
            <span>{getMonthLabel()}</span>
            <svg width="10" height="6" viewBox="0 0 10 6" fill="none">
              <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>

          {/* Year Button */}
          <button
            className="period-btn"
            onClick={handleYearClick}
          >
            <span>{year}</span>
            <svg width="10" height="6" viewBox="0 0 10 6" fill="none">
              <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      </div>

      {/* Month Dropdown */}
      <BillingPeriodDropdown
        show={showMonthDropdown}
        onClose={() => setShowMonthDropdown(false)}
        anchorEl={monthAnchorEl}
        type="month"
        options={months}
        selectedValue={month}
        onSelect={setMonth}
      />

      {/* Year Dropdown */}
      <BillingPeriodDropdown
        show={showYearDropdown}
        onClose={() => setShowYearDropdown(false)}
        anchorEl={yearAnchorEl}
        type="year"
        options={years}
        selectedValue={year}
        onSelect={setYear}
      />

      {/* Content */}
      <div className="billing-content">
        {renderContent()}
      </div>
    </div>
  );
};

export default Billing;
