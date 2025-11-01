import IconifyIcon from '@/components/wrapper/IconifyIcon';
import ReactApexChart from 'react-apexcharts';
import { Card, CardBody, Col, Row } from 'react-bootstrap';
import { useState, useEffect, useMemo } from 'react';
import { getStats } from '@/services/api';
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

  useEffect(() => {
    const fetchData = async () => {
      await fetchStats();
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

  return <>
      <Row>
        {cardsData.map((item, idx) => <Col md={6} xl={3} key={idx}>
            <StatCard {...item} />
          </Col>)}
      </Row>
    </>;
};

export default Cards;