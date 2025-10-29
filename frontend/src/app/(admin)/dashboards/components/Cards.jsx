import IconifyIcon from '@/components/wrapper/IconifyIcon';
import ReactApexChart from 'react-apexcharts';
import { Card, CardBody, Col, Row } from 'react-bootstrap';
import { useState, useEffect, useMemo } from 'react';
import { getStats, getQualityAssessments } from '@/services/api';
import { useTranslation } from 'react-i18next';

const StatCard = ({
  count,
  icon,
  series = [],
  title
}) => {
  // Ensure series is always a valid array
  const validSeries = useMemo(() =>
    Array.isArray(series) && series.length > 0 ? series : [0]
  , [series]);

  const chartSeries = useMemo(() => [{
    data: validSeries
  }], [validSeries]);

  const salesChart = useMemo(() => ({
    chart: {
      type: 'area',
      height: 50,
      sparkline: {
        enabled: true
      }
    },
    stroke: {
      width: 2,
      curve: 'smooth'
    },
    markers: {
      size: 0
    },
    colors: ['#7e67fe'],
    tooltip: {
      fixed: {
        enabled: false
      },
      x: {
        show: false
      },
      y: {
        title: {
          formatter: function () {
            return '';
          }
        }
      },
      marker: {
        show: false
      }
    },
    fill: {
      opacity: [1],
      type: ['gradient'],
      gradient: {
        type: 'vertical',
        inverseColors: false,
        opacityFrom: 0.5,
        opacityTo: 0,
        stops: [0, 100]
      }
    }
  }), []);

  return <Card>
      <CardBody>
        <Row>
          <Col xs={6}>
            <p className="text-muted mb-0 text-truncate">{title}</p>
            <h3 className="text-dark mt-2 mb-0">{count}</h3>
          </Col>
          <Col xs={6}>
            <div className="ms-auto avatar-md bg-soft-primary rounded">
              <IconifyIcon style={{
              padding: '12px'
            }} icon={icon} className="fs-32 avatar-title text-primary" />
            </div>
          </Col>
        </Row>
      </CardBody>
      {validSeries.length > 0 && (
        <ReactApexChart options={salesChart} series={chartSeries} height={50} type="area" />
      )}
    </Card>;
};

const Cards = () => {
  const { t } = useTranslation();
  const [stats, setStats] = useState(null);
  const [qualityStats, setQualityStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchStats = async () => {
    try {
      const data = await getStats();
      console.log('Stats fetched successfully:', data);
      setStats(data);
    } catch (error) {
      console.error('Error fetching stats:', error);
      console.error('Error details:', error.response?.data, error.message);
      // Set default stats on error
      setStats({
        total_calls: 0,
        total_columns: 0,
        total_active_columns: 0,
        total_analyzed_values: 0,
        weekly_incoming: 0,
        weekly_calls: [0, 0, 0, 0, 0, 0, 0],
        weekly_incoming_daily: [0, 0, 0, 0, 0, 0, 0],
        monthly_calls: [0, 0, 0, 0],
        weekly_conversion: 0,
        monthly_conversion: 0,
        conversion_trend: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      });
    }
  };

  const fetchQualityStats = async () => {
    try {
      const data = await getQualityAssessments({ limit: 10000 });
      console.log('Quality assessments fetched:', data);

      if (data && data.data && data.data.length > 0) {
        // Calculate average scores
        const assessments = data.data;
        const avgTotalScore = assessments.reduce((sum, a) => sum + (a.total_score || 0), 0) / assessments.length;
        const avgOpeningScore = assessments.reduce((sum, a) => sum + (a.opening_score || 0), 0) / assessments.length;
        const avgDiscoveryScore = assessments.reduce((sum, a) => sum + (a.discovery_score || 0), 0) / assessments.length;
        const avgPresentationScore = assessments.reduce((sum, a) => sum + (a.presentation_score || 0), 0) / assessments.length;
        const avgObjectionScore = assessments.reduce((sum, a) => sum + (a.objection_score || 0), 0) / assessments.length;
        const avgClosingScore = assessments.reduce((sum, a) => sum + (a.closing_score || 0), 0) / assessments.length;

        setQualityStats({
          total_assessed: assessments.length,
          avg_total_score: Math.round(avgTotalScore * 10) / 10,
          avg_opening_score: Math.round(avgOpeningScore * 10) / 10,
          avg_discovery_score: Math.round(avgDiscoveryScore * 10) / 10,
          avg_presentation_score: Math.round(avgPresentationScore * 10) / 10,
          avg_objection_score: Math.round(avgObjectionScore * 10) / 10,
          avg_closing_score: Math.round(avgClosingScore * 10) / 10
        });
      } else {
        setQualityStats(null);
      }
    } catch (error) {
      console.error('Error fetching quality stats:', error);
      setQualityStats(null);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      await Promise.all([fetchStats(), fetchQualityStats()]);
      setLoading(false);
    };
    fetchData();
  }, []);

  if (loading) {
    return <Row>
      <Col className="text-center">
        <p>{t('dashboard.loading')}</p>
      </Col>
    </Row>;
  }

  const cardsData = [
    {
      title: t('dashboard.totalCalls'),
      count: stats?.total_calls || 0,
      icon: 'solar:phone-calling-rounded-outline',
      series: stats?.monthly_calls || [0, 0, 0, 0]
    },
    {
      title: t('dashboard.weeklyCalls'),
      count: stats?.weekly_calls?.reduce((a, b) => a + b, 0) || 0,
      icon: 'solar:calendar-outline',
      series: stats?.weekly_calls || [0, 0, 0, 0, 0, 0, 0]
    },
    {
      title: t('dashboard.weeklyIncoming'),
      count: stats?.weekly_incoming || 0,
      icon: 'solar:user-check-outline',
      series: stats?.weekly_incoming_daily || [0, 0, 0, 0, 0, 0, 0]
    },
    {
      title: t('dashboard.conversionRate'),
      count: `${stats?.weekly_conversion || 0}/${stats?.monthly_conversion || 0}%`,
      icon: 'solar:chart-outline',
      series: stats?.conversion_trend || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    }
  ];

  // Quality assessment cards
  const qualityCardsData = qualityStats ? [
    {
      title: t('quality.avgTotalScore', 'Avg Total Score'),
      count: qualityStats.avg_total_score,
      icon: 'mdi:star',
      series: []
    },
    {
      title: t('quality.assessedCalls', 'Assessed Calls'),
      count: qualityStats.total_assessed,
      icon: 'mdi:clipboard-check',
      series: []
    },
    {
      title: t('quality.avgOpening', 'Avg Opening'),
      count: qualityStats.avg_opening_score,
      icon: 'mdi:door-open',
      series: []
    },
    {
      title: t('quality.avgDiscovery', 'Avg Discovery'),
      count: qualityStats.avg_discovery_score,
      icon: 'mdi:lightbulb',
      series: []
    },
    {
      title: t('quality.avgPresentation', 'Avg Presentation'),
      count: qualityStats.avg_presentation_score,
      icon: 'mdi:presentation',
      series: []
    },
    {
      title: t('quality.avgClosing', 'Avg Closing'),
      count: qualityStats.avg_closing_score,
      icon: 'mdi:check-circle',
      series: []
    }
  ] : [];

  return <>
      <Row>
        {cardsData.map((item, idx) => <Col md={6} xl={3} key={idx}>
            <StatCard {...item} />
          </Col>)}
      </Row>
      {qualityStats && (
        <>
          <div style={{ marginTop: '24px', marginBottom: '12px' }}>
            <h5 style={{ color: 'var(--bs-body-color)', fontWeight: '600' }}>
              {t('quality.statistics', 'Quality Assessment Statistics')}
            </h5>
          </div>
          <Row>
            {qualityCardsData.map((item, idx) => <Col md={6} xl={4} xxl={2} key={idx}>
                <StatCard {...item} />
              </Col>)}
          </Row>
        </>
      )}
    </>;
};

export default Cards;