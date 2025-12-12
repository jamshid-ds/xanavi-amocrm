import { useState, useEffect } from 'react';
import { Row, Col, Card, Spinner } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getRulesStats } from '@/services/api';
import { useTranslation } from 'react-i18next';

const StatCard = ({ icon, iconColor, title, value, subtext, trend }) => {
  return (
    <Card className="card-body" style={{
      background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: '12px'
    }}>
      <div className="d-flex align-items-center">
        <div className="flex-shrink-0 me-3">
          <div style={{
            width: 48,
            height: 48,
            borderRadius: '10px',
            background: iconColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <IconifyIcon icon={icon} className="text-white" height={24} width={24} />
          </div>
        </div>
        <div className="flex-grow-1">
          <p className="text-muted mb-1 fs-13">{title}</p>
          <h4 className="mb-0">{value}</h4>
          {subtext && (
            <small className="text-muted">{subtext}</small>
          )}
        </div>
        {trend !== undefined && (
          <div className={`ms-auto ${trend >= 0 ? 'text-success' : 'text-danger'}`}>
            <IconifyIcon
              icon={trend >= 0 ? 'solar:arrow-up-linear' : 'solar:arrow-down-linear'}
              height={16}
            />
            <span className="ms-1">{Math.abs(trend)}%</span>
          </div>
        )}
      </div>
    </Card>
  );
};

const RulesStatsCards = () => {
  const { t } = useTranslation();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const data = await getRulesStats();
        setStats(data);
      } catch (error) {
        console.error('Failed to fetch rules stats:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();
  }, []);

  if (loading) {
    return (
      <Row className="mb-4">
        <Col xs={12} className="text-center py-4">
          <Spinner animation="border" variant="primary" size="sm" />
        </Col>
      </Row>
    );
  }

  return (
    <Row className="mb-4">
      <Col xs={12} sm={6} lg={3} className="mb-3 mb-lg-0">
        <StatCard
          icon="solar:phone-calling-linear"
          iconColor="linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)"
          title={t('rules.totalCallsToday', 'Total Calls / Day')}
          value={stats?.total_calls_today?.toLocaleString() || 0}
        />
      </Col>
      <Col xs={12} sm={6} lg={3} className="mb-3 mb-lg-0">
        <StatCard
          icon="solar:chart-2-linear"
          iconColor="linear-gradient(135deg, #22c55e 0%, #16a34a 100%)"
          title={t('rules.analyzedToday', 'Analyzed Today')}
          value={stats?.analyzed_today?.toLocaleString() || 0}
          subtext={stats?.total_calls_today > 0
            ? `${Math.round((stats?.analyzed_today / stats?.total_calls_today) * 100)}%`
            : null
          }
        />
      </Col>
      <Col xs={12} sm={6} lg={3} className="mb-3 mb-lg-0">
        <StatCard
          icon="solar:dollar-minimalistic-linear"
          iconColor="linear-gradient(135deg, #f59e0b 0%, #d97706 100%)"
          title={t('rules.estDailyCost', 'Est. Daily Cost')}
          value={`$${stats?.estimated_daily_cost?.toFixed(2) || '0.00'}`}
        />
      </Col>
      <Col xs={12} sm={6} lg={3}>
        <StatCard
          icon="solar:filter-linear"
          iconColor="linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)"
          title={t('rules.activeRules', 'Active Rules')}
          value={stats?.active_rules_count || 0}
        />
      </Col>
    </Row>
  );
};

export default RulesStatsCards;
