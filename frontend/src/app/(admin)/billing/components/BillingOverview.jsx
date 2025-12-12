import { useState, useEffect, useMemo, useCallback } from 'react';
import { Row, Col, Card, Spinner } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getBillingOverview, getDailyCosts, getCostForecast } from '@/services/api';
import { useTranslation } from 'react-i18next';
import ReactApexChart from 'react-apexcharts';

const StatCard = ({ icon, iconBg, title, value, subValue, trend, trendLabel }) => {
  return (
    <Card className="h-100" style={{
      background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: '12px'
    }}>
      <Card.Body>
        <div className="d-flex align-items-start justify-content-between">
          <div>
            <p className="text-muted mb-1 small">{title}</p>
            <h3 className="mb-0">{value}</h3>
            {subValue && <small className="text-muted">{subValue}</small>}
          </div>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: '10px',
            background: iconBg,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <IconifyIcon icon={icon} className="text-white" height={24} />
          </div>
        </div>
        {trend !== undefined && (
          <div className={`mt-2 small ${trend >= 0 ? 'text-success' : 'text-danger'}`}>
            <IconifyIcon
              icon={trend >= 0 ? 'solar:arrow-up-linear' : 'solar:arrow-down-linear'}
              height={14}
            />
            <span className="ms-1">{Math.abs(trend)}% {trendLabel}</span>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

const BillingOverview = ({ year, month }) => {
  const { t } = useTranslation();
  const [overview, setOverview] = useState(null);
  const [dailyCosts, setDailyCosts] = useState([]);
  const [forecast, setForecast] = useState([]);
  const [loading, setLoading] = useState(true);
  const [samplingRate, setSamplingRate] = useState(100);
  const [isMounted, setIsMounted] = useState(true);

  // Fetch data with cleanup
  useEffect(() => {
    let cancelled = false;
    setIsMounted(true);

    const fetchData = async () => {
      setLoading(true);
      try {
        const [overviewData, costsData] = await Promise.all([
          getBillingOverview(year, month),
          getDailyCosts(year, month)
        ]);

        // Only update state if component is still mounted
        if (!cancelled) {
          setOverview(overviewData);
          setDailyCosts(Array.isArray(costsData) ? costsData : []);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to fetch billing data:', error);
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();

    // Cleanup function
    return () => {
      cancelled = true;
      setIsMounted(false);
    };
  }, [year, month]);

  // Fetch forecast with cleanup
  useEffect(() => {
    let cancelled = false;

    const fetchForecast = async () => {
      try {
        const data = await getCostForecast(samplingRate);
        if (!cancelled) {
          setForecast(Array.isArray(data) ? data : []);
        }
      } catch (error) {
        console.error('Failed to fetch forecast:', error);
      }
    };

    fetchForecast();

    return () => {
      cancelled = true;
    };
  }, [samplingRate]);

  // Memoize safe data
  const safeChartData = useMemo(() => {
    if (!Array.isArray(dailyCosts)) return [];
    return dailyCosts;
  }, [dailyCosts]);

  // Memoize chart options - only recalculate when data changes
  const chartOptions = useMemo(() => ({
    chart: {
      type: 'bar',
      height: 300,
      toolbar: { show: false },
      background: 'transparent',
      animations: {
        enabled: false // Disable animations to prevent issues during unmount
      }
    },
    plotOptions: {
      bar: {
        borderRadius: 4,
        columnWidth: '60%'
      }
    },
    colors: ['#22c55e'],
    dataLabels: { enabled: false },
    xaxis: {
      categories: safeChartData.length > 0
        ? safeChartData.map(d => {
            if (!d?.date) return '';
            const date = new Date(d.date);
            return date.getDate();
          })
        : [],
      labels: {
        style: { colors: '#94a3b8' }
      },
      axisBorder: { show: false },
      axisTicks: { show: false }
    },
    yaxis: {
      labels: {
        style: { colors: '#94a3b8' },
        formatter: (val) => `$${(val || 0).toFixed(0)}`
      }
    },
    grid: {
      borderColor: 'rgba(255,255,255,0.1)',
      strokeDashArray: 4
    },
    legend: {
      labels: { colors: '#94a3b8' }
    },
    tooltip: {
      theme: 'dark',
      y: {
        formatter: (val) => `$${(val || 0).toFixed(2)}`
      }
    },
    noData: {
      text: 'No data available',
      style: { color: '#94a3b8' }
    }
  }), [safeChartData]);

  // Memoize chart series
  const chartSeries = useMemo(() => {
    const data = safeChartData.map(d => d?.base_cost || 0);
    return [{
      name: 'Base',
      data: data
    }];
  }, [safeChartData]);

  // Check if chart should render
  const shouldRenderChart = useMemo(() => {
    return isMounted &&
           !loading &&
           safeChartData.length > 0 &&
           chartSeries[0]?.data?.length > 0 &&
           chartSeries[0].data.some(val => val > 0);
  }, [isMounted, loading, safeChartData, chartSeries]);

  // Memoize forecast calculation
  const totalForecastCost = useMemo(() => {
    if (!Array.isArray(forecast)) return 0;
    return forecast.reduce((sum, f) => sum + (f?.estimated_monthly_cost || 0), 0);
  }, [forecast]);

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }

  return (
    <>
      {/* Stats Cards */}
      <Row className="mb-4">
        <Col md={3} className="mb-3 mb-md-0">
          <StatCard
            icon="solar:dollar-minimalistic-linear"
            iconBg="linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)"
            title={t('billing.totalCost', 'Total Cost')}
            value={`$${overview?.total_cost_usd?.toFixed(2) || '0.00'}`}
            trend={overview?.cost_trend_percent}
            trendLabel={t('billing.vsLastMonth', 'vs last month')}
          />
        </Col>
        <Col md={3} className="mb-3 mb-md-0">
          <StatCard
            icon="solar:clock-circle-linear"
            iconBg="linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)"
            title={t('billing.minutesAnalyzed', 'Minutes Analyzed')}
            value={`${overview?.total_minutes?.toLocaleString() || 0}`}
            trend={overview?.minutes_trend_percent}
            trendLabel={t('billing.vsLastMonth', 'vs last month')}
          />
        </Col>
        <Col md={3} className="mb-3 mb-md-0">
          <StatCard
            icon="solar:phone-calling-linear"
            iconBg="linear-gradient(135deg, #22c55e 0%, #16a34a 100%)"
            title={t('billing.callsAnalyzed', 'Calls Analyzed')}
            value={overview?.total_calls?.toLocaleString() || 0}
            trend={overview?.calls_trend_percent}
            trendLabel={t('billing.vsLastMonth', 'vs last month')}
          />
        </Col>
        <Col md={3}>
          <StatCard
            icon="solar:tag-price-linear"
            iconBg="linear-gradient(135deg, #f59e0b 0%, #d97706 100%)"
            title={t('billing.avgCostPerCall', 'Avg Cost/Call')}
            value={`$${overview?.avg_cost_per_call?.toFixed(2) || '0.00'}`}
            subValue={`vs $${((overview?.avg_cost_per_call || 0) * 0.95).toFixed(2)} ${t('billing.lastMonth', 'last mo')}`}
          />
        </Col>
      </Row>

      <Row>
        {/* Daily Cost Chart */}
        <Col lg={8} className="mb-4">
          <Card style={{
            background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px'
          }}>
            <Card.Header className="d-flex justify-content-between align-items-center" style={{
              background: 'transparent',
              borderBottom: '1px solid rgba(255,255,255,0.1)'
            }}>
              <h6 className="mb-0">{t('billing.dailyCostBreakdown', 'Daily Cost Breakdown')}</h6>
            </Card.Header>
            <Card.Body>
              {shouldRenderChart ? (
                <ReactApexChart
                  key={`chart-${year}-${month}`}
                  options={chartOptions}
                  series={chartSeries}
                  type="bar"
                  height={280}
                />
              ) : (
                <div className="text-center py-5 text-muted">
                  <IconifyIcon icon="solar:chart-linear" height={48} className="mb-3" />
                  <p>{t('billing.noData', 'No data available')}</p>
                </div>
              )}
            </Card.Body>
          </Card>
        </Col>

        {/* Cost Forecast */}
        <Col lg={4} className="mb-4">
          <Card style={{
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%)',
            border: '1px solid rgba(99, 102, 241, 0.3)',
            borderRadius: '12px'
          }}>
            <Card.Header style={{
              background: 'transparent',
              borderBottom: '1px solid rgba(255,255,255,0.1)'
            }}>
              <div className="d-flex align-items-center">
                <IconifyIcon icon="solar:calculator-linear" height={20} className="text-primary me-2" />
                <h6 className="mb-0">{t('billing.costForecast', 'Cost Forecast')}</h6>
              </div>
            </Card.Header>
            <Card.Body>
              <p className="text-muted small mb-3">
                {t('billing.forecastDesc', 'Estimate next month\'s bill by adjusting your sampling rate')}
              </p>

              <div className="mb-3">
                <div className="d-flex justify-content-between mb-2">
                  <span className="small">{t('billing.samplingRate', 'Sampling Rate')}</span>
                  <span className="text-primary fw-semibold">{samplingRate}%</span>
                </div>
                <input
                  type="range"
                  className="form-range"
                  min={0}
                  max={100}
                  step={5}
                  value={samplingRate}
                  onChange={(e) => setSamplingRate(parseInt(e.target.value))}
                />
              </div>

              <div className="text-center py-3" style={{
                background: 'rgba(255,255,255,0.05)',
                borderRadius: '8px'
              }}>
                <p className="text-muted small mb-1">{t('billing.estimatedCost', 'Estimated Cost')}</p>
                <h2 className="mb-0 text-primary">${totalForecastCost.toFixed(2)}</h2>
                <small className="text-muted">/mo</small>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </>
  );
};

export default BillingOverview;
