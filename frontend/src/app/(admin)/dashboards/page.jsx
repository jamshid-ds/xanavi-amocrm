import { useState, useEffect } from 'react';
import { Row, Col, Card, CardBody, Dropdown, Button } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { getDashboardStats, getColumns } from '@/services/api';
import PageTitle from '@/components/PageTitle';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const DashboardPage = () => {
  const { t } = useTranslation();
  const [stats, setStats] = useState(null);
  const [columns, setColumns] = useState([]);
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dateRange, setDateRange] = useState('week'); // week, month, all

  useEffect(() => {
    fetchColumns();
  }, []);

  useEffect(() => {
    if (columns.length > 0 && selectedColumns.length === 0) {
      // Select all by default
      setSelectedColumns(columns.map(c => c.column_name));
    }
  }, [columns]);

  useEffect(() => {
    if (selectedColumns.length > 0) {
      fetchStats();
    }
  }, [dateRange, selectedColumns]);

  const fetchColumns = async () => {
    try {
      const data = await getColumns();
      setColumns(data.filter(c => c.is_active));
    } catch (error) {
      console.error('Error fetching columns:', error);
    }
  };

  const fetchStats = async () => {
    setLoading(true);
    try {
      // Calculate date range
      const end = Math.floor(Date.now() / 1000);
      let start;
      if (dateRange === 'week') {
        start = end - (7 * 24 * 60 * 60);
      } else if (dateRange === 'month') {
        start = end - (30 * 24 * 60 * 60);
      } else {
        start = null;
      }

      const data = await getDashboardStats(start, end);
      setStats(data);
    } catch (error) {
      console.error('Error fetching dashboard stats:', error);
    } finally {
      setLoading(false);
    }
  };

  const toggleColumn = (columnName) => {
    setSelectedColumns(prev =>
      prev.includes(columnName)
        ? prev.filter(c => c !== columnName)
        : [...prev, columnName]
    );
  };

  const exportToCSV = () => {
    if (!stats) return;

    const rows = [];

    // Header
    rows.push(['Column', 'Type', 'Metric', 'Value', 'Trend'].join(','));

    // Number columns
    stats.number_columns?.forEach(col => {
      if (selectedColumns.includes(col.column_name)) {
        rows.push([col.title, 'Number', 'Minimum', col.min, col.trends.min || '-'].join(','));
        rows.push([col.title, 'Number', 'Maximum', col.max, col.trends.max || '-'].join(','));
        rows.push([col.title, 'Number', 'Average', col.avg, col.trends.avg || '-'].join(','));
        rows.push([col.title, 'Number', 'Std Dev', col.std, '-'].join(','));
      }
    });

    // Boolean columns
    stats.boolean_columns?.forEach(col => {
      if (selectedColumns.includes(col.column_name)) {
        rows.push([col.title, 'Boolean', 'Yes %', col.yes_percentage, col.yes_trend || '-'].join(','));
        rows.push([col.title, 'Boolean', 'No %', col.no_percentage, col.no_trend || '-'].join(','));
      }
    });

    // List columns
    stats.list_columns?.forEach(col => {
      if (selectedColumns.includes(col.column_name)) {
        col.options.forEach(opt => {
          rows.push([col.title, 'List', opt.label, `${opt.percentage}%`, opt.trend || '-'].join(','));
        });
      }
    });

    const csv = rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dashboard_stats_${Date.now()}.csv`;
    a.click();
  };

  const renderTrendBadge = (value) => {
    if (value === null || value === undefined) return null;

    const isPositive = value > 0;
    const isNegative = value < 0;
    const isNeutral = value === 0;

    let bgColor, icon;
    if (isPositive) {
      bgColor = '#00AA56'; // Green
      icon = 'mdi:trending-up';
    } else if (isNegative) {
      bgColor = '#FF4444'; // Red
      icon = 'mdi:trending-down';
    } else {
      bgColor = '#FFA500'; // Orange/Yellow
      icon = 'mdi:minus';
    }

    return (
      <span style={{
        borderRadius: '25px',
        opacity: 0.8,
        background: bgColor,
        padding: '4px 10px',
        fontSize: '11px',
        fontWeight: '600',
        color: 'white',
        display: 'flex',
        alignItems: 'center',
        gap: '4px'
      }}>
        <IconifyIcon icon={icon} width={12} /> {isNegative ? Math.abs(value) : value}%
      </span>
    );
  };

  const renderNumberColumn = (col) => (
    <Card key={col.column_name} style={{ marginBottom: '24px' }}>
      <CardBody>
        <h5 style={{ marginBottom: '20px', fontSize: '16px', fontWeight: '600' }}>{col.title}</h5>

        <Row>
          {/* Minimum */}
          <Col lg={3} md={6} style={{ marginBottom: '16px', borderRight: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>Minimum</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.min}
                </div>
                {col.trends?.min !== null && col.trends?.min !== undefined && (
                  <div>
                    {renderTrendBadge(col.trends.min)}
                  </div>
                )}
              </div>
            </div>
          </Col>

          {/* Maximum */}
          <Col lg={3} md={6} style={{ marginBottom: '16px', borderRight: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>Maximum</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.max}
                </div>
                {col.trends?.max !== null && col.trends?.max !== undefined && (
                  <div>
                    {renderTrendBadge(col.trends.max)}
                  </div>
                )}
              </div>
            </div>
          </Col>

          {/* Average */}
          <Col lg={3} md={6} style={{ marginBottom: '16px', borderRight: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>Average</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.avg}
                </div>
                {col.trends?.avg !== null && col.trends?.avg !== undefined && (
                  <div>
                    {renderTrendBadge(col.trends.avg)}
                  </div>
                )}
              </div>
            </div>
          </Col>

          {/* Standard Deviation */}
          <Col lg={3} md={6} style={{ marginBottom: '16px' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>Standart</div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.std}
                </div>
                {col.trends?.std !== null && col.trends?.std !== undefined && (
                  <div>
                    {renderTrendBadge(col.trends.std)}
                  </div>
                )}
              </div>
            </div>
          </Col>
        </Row>
      </CardBody>
    </Card>
  );

  const renderBooleanColumn = (col) => {
    const yesVal = col.yes_percentage;
    const noVal = col.no_percentage;

    return (
      <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: '16px' }}>
        <Card>
          <CardBody>
            <h6 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '12px' }}>{col.title}</h6>

            {/* Progress bar */}
            <div style={{
              display: 'flex',
              height: '40px',
              borderRadius: '8px',
              overflow: 'hidden',
              marginBottom: '12px'
            }}>
              <div style={{
                width: `${yesVal}%`,
                background: '#28a745',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                fontSize: '14px',
                fontWeight: '600'
              }}>
                {yesVal > 10 && `${yesVal}%`}
              </div>
              <div style={{
                width: `${noVal}%`,
                background: '#fd7e14',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                fontSize: '14px',
                fontWeight: '600'
              }}>
                {noVal > 10 && `${noVal}%`}
              </div>
            </div>

            {/* Legend */}
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <div style={{ width: '12px', height: '12px', background: '#28a745', borderRadius: '2px' }} />
                <span>{yesVal}%</span>
                {col.yes_trend !== null && renderTrendBadge(col.yes_trend)}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <div style={{ width: '12px', height: '12px', background: '#fd7e14', borderRadius: '2px' }} />
                <span>{noVal}%</span>
                {col.no_trend !== null && renderTrendBadge(col.no_trend)}
              </div>
            </div>
          </CardBody>
        </Card>
      </Col>
    );
  };

  const renderListColumn = (col) => {
    const colors = ['#84cc16', '#eab308', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

    return (
      <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: '16px' }}>
        <Card>
          <CardBody>
            <h6 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '12px' }}>{col.title}</h6>

            {col.options.map((opt, idx) => (
              <div key={idx} style={{ marginBottom: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
                  <span>{opt.label}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span>{opt.percentage}%</span>
                    {opt.trend !== null && renderTrendBadge(opt.trend)}
                  </div>
                </div>
                <div style={{
                  height: '8px',
                  background: '#e9ecef',
                  borderRadius: '4px',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    width: `${opt.percentage}%`,
                    height: '100%',
                    background: colors[idx % colors.length],
                    transition: 'width 0.3s ease'
                  }} />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </Col>
    );
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageTitle subName="Analytics" title="Dashboard" />

      {/* Header */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '24px'
      }}>
        <h4 style={{ margin: 0 }}>
          Total: {stats?.total_calls || 0} calls
        </h4>

        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          {/* Columns Dropdown */}
          <Dropdown>
            <Dropdown.Toggle variant="outline-secondary" size="sm">
              <IconifyIcon icon="mdi:view-column" width={16} style={{ marginRight: '6px' }} />
              Columns ({selectedColumns.length})
            </Dropdown.Toggle>
            <Dropdown.Menu style={{ maxHeight: '400px', overflowY: 'auto' }}>
              {columns.map(col => (
                <Dropdown.Item
                  key={col.column_name}
                  as="div"
                  onClick={() => toggleColumn(col.column_name)}
                  style={{ cursor: 'pointer' }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="checkbox"
                      checked={selectedColumns.includes(col.column_name)}
                      onChange={() => {}}
                      style={{ pointerEvents: 'none' }}
                    />
                    <span>{col.title}</span>
                  </div>
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown>

          {/* Date Range */}
          <Dropdown>
            <Dropdown.Toggle variant="outline-secondary" size="sm">
              <IconifyIcon icon="mdi:calendar" width={16} style={{ marginRight: '6px' }} />
              {dateRange === 'week' ? 'This week' : dateRange === 'month' ? 'This month' : 'All time'}
            </Dropdown.Toggle>
            <Dropdown.Menu>
              <Dropdown.Item onClick={() => setDateRange('week')}>This week</Dropdown.Item>
              <Dropdown.Item onClick={() => setDateRange('month')}>This month</Dropdown.Item>
              <Dropdown.Item onClick={() => setDateRange('all')}>All time</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>

          {/* Export */}
          <Button variant="primary" size="sm" onClick={exportToCSV}>
            <IconifyIcon icon="mdi:download" width={16} style={{ marginRight: '6px' }} />
            Export
          </Button>
        </div>
      </div>

      {/* Number Columns */}
      {stats?.number_columns?.filter(col => selectedColumns.includes(col.column_name)).map(renderNumberColumn)}

      {/* Boolean & List Columns */}
      <Row>
        {stats?.boolean_columns?.filter(col => selectedColumns.includes(col.column_name)).map(renderBooleanColumn)}
        {stats?.list_columns?.filter(col => selectedColumns.includes(col.column_name)).map(renderListColumn)}
      </Row>
    </>
  );
};

export default DashboardPage;
