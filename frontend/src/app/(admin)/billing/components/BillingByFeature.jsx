import { useState, useEffect, useMemo, useCallback } from 'react';
import { Row, Col, Card, Spinner, ProgressBar } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getBillingByFeature } from '@/services/api';
import { useTranslation } from 'react-i18next';
import ReactApexChart from 'react-apexcharts';

const FeatureCard = ({ feature, featureName, callsCount, minutes, costUsd, costPercent, icon, color }) => {
  return (
    <Card className="mb-3" style={{
      background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: '12px'
    }}>
      <Card.Body>
        <div className="d-flex align-items-center mb-3">
          <div style={{
            width: 40,
            height: 40,
            borderRadius: '8px',
            background: color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginRight: '12px'
          }}>
            <IconifyIcon icon={icon} className="text-white" height={20} />
          </div>
          <div>
            <h6 className="mb-0">{featureName}</h6>
            <small className="text-muted">{callsCount.toLocaleString()} calls</small>
          </div>
          <div className="ms-auto text-end">
            <h5 className="mb-0">${costUsd.toFixed(2)}</h5>
            <small className="text-muted">{costPercent.toFixed(1)}%</small>
          </div>
        </div>
        <ProgressBar
          now={costPercent}
          style={{ height: '6px', background: 'rgba(255,255,255,0.1)' }}
          variant={feature === 'transcription' ? 'primary' : feature === 'quality_assessment' ? 'success' : 'warning'}
        />
      </Card.Body>
    </Card>
  );
};

const BillingByFeature = ({ year, month }) => {
  const { t } = useTranslation();
  const [features, setFeatures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isMounted, setIsMounted] = useState(true);

  // Fetch data with cleanup
  useEffect(() => {
    let cancelled = false;
    setIsMounted(true);

    const fetchData = async () => {
      setLoading(true);
      try {
        const data = await getBillingByFeature(year, month);
        if (!cancelled) {
          setFeatures(Array.isArray(data) ? data : []);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to fetch feature data:', error);
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      cancelled = true;
      setIsMounted(false);
    };
  }, [year, month]);

  const featureConfig = {
    transcription: {
      icon: 'solar:document-text-linear',
      color: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)'
    },
    quality_assessment: {
      icon: 'solar:star-linear',
      color: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)'
    },
    objection_analysis: {
      icon: 'solar:chat-round-warning-linear',
      color: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
    }
  };

  // Safe data for chart - memoized
  const safeFeatures = useMemo(() => {
    return Array.isArray(features) ? features : [];
  }, [features]);

  // Memoize chart options
  const chartOptions = useMemo(() => ({
    chart: {
      type: 'donut',
      background: 'transparent',
      animations: {
        enabled: false // Disable animations to prevent issues during unmount
      }
    },
    labels: safeFeatures.length > 0 ? safeFeatures.map(f => f?.feature_name || '') : [],
    colors: ['#6366f1', '#22c55e', '#f59e0b'],
    legend: {
      position: 'bottom',
      labels: { colors: '#94a3b8' }
    },
    plotOptions: {
      pie: {
        donut: {
          size: '70%',
          labels: {
            show: true,
            name: { color: '#94a3b8' },
            value: {
              color: '#fff',
              formatter: (val) => `$${parseFloat(val || 0).toFixed(2)}`
            },
            total: {
              show: true,
              label: t('billing.total', 'Total'),
              color: '#94a3b8',
              formatter: (w) => {
                const totals = w?.globals?.seriesTotals || [];
                const total = totals.reduce((a, b) => a + b, 0);
                return `$${total.toFixed(2)}`;
              }
            }
          }
        }
      }
    },
    dataLabels: { enabled: false },
    stroke: { show: false },
    noData: {
      text: t('billing.noData', 'No data available'),
      style: { color: '#94a3b8' }
    }
  }), [safeFeatures, t]);

  // Memoize chart series
  const chartSeries = useMemo(() => {
    return safeFeatures.map(f => f?.cost_usd || 0);
  }, [safeFeatures]);

  // Check if chart should render
  const shouldRenderChart = useMemo(() => {
    return isMounted &&
           !loading &&
           safeFeatures.length > 0 &&
           chartSeries.length > 0 &&
           chartSeries.some(val => val > 0);
  }, [isMounted, loading, safeFeatures, chartSeries]);

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }

  return (
    <Row>
      <Col lg={7}>
        <h6 className="mb-3">{t('billing.costByFeature', 'Cost by Feature')}</h6>
        {safeFeatures.map(feature => (
          <FeatureCard
            key={feature.feature}
            feature={feature.feature}
            featureName={feature.feature_name}
            callsCount={feature.calls_count || 0}
            minutes={feature.minutes || 0}
            costUsd={feature.cost_usd || 0}
            costPercent={feature.cost_percent || 0}
            icon={featureConfig[feature.feature]?.icon || 'solar:widget-linear'}
            color={featureConfig[feature.feature]?.color || 'linear-gradient(135deg, #64748b 0%, #475569 100%)'}
          />
        ))}

        {safeFeatures.length === 0 && (
          <div className="text-center py-5 text-muted">
            <IconifyIcon icon="solar:chart-2-linear" height={48} className="mb-3" />
            <p>{t('billing.noFeatureData', 'No feature data for this period')}</p>
          </div>
        )}
      </Col>

      <Col lg={5}>
        <Card style={{
          background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '12px'
        }}>
          <Card.Header style={{
            background: 'transparent',
            borderBottom: '1px solid rgba(255,255,255,0.1)'
          }}>
            <h6 className="mb-0">{t('billing.costDistribution', 'Cost Distribution')}</h6>
          </Card.Header>
          <Card.Body>
            {shouldRenderChart ? (
              <ReactApexChart
                key={`donut-chart-${year}-${month}`}
                options={chartOptions}
                series={chartSeries}
                type="donut"
                height={300}
              />
            ) : (
              <div className="text-center py-5 text-muted">
                <IconifyIcon icon="solar:chart-2-linear" height={48} className="mb-3" />
                <p>{t('common.noData', 'No data')}</p>
              </div>
            )}
          </Card.Body>
        </Card>
      </Col>
    </Row>
  );
};

export default BillingByFeature;
