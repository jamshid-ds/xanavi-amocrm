import { useState, useEffect, useRef } from 'react';
import { Row, Col, Card, CardBody, CardHeader, Button } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { getDashboardStats, getColumns } from '@/services/api';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import DashboardColumnsDropdown from './components/DashboardColumnsDropdown';

const DashboardPage = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const columnsButtonRef = useRef(null);
  const [stats, setStats] = useState(null);
  const [columns, setColumns] = useState([]);
  const [selectedColumns, setSelectedColumns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const timeFilter = searchParams.get('time_filter') || 'all_time';
  const startDateParam = searchParams.get('start_date');
  const endDateParam = searchParams.get('end_date');
  const columnsParam = searchParams.get('columns');

  useEffect(() => {
    fetchColumns();
  }, []);

  useEffect(() => {
    if (columns.length > 0) {
      // Read selected columns from URL or default to all
      if (columnsParam) {
        const selectedNames = columnsParam.split(',');
        setSelectedColumns(selectedNames);
      } else {
        // Select all by default
        setSelectedColumns(columns.map(c => c.column_name));
      }
    }
  }, [columns, columnsParam]);

  useEffect(() => {
    if (selectedColumns.length > 0) {
      fetchStats();
    }
  }, [selectedColumns, timeFilter, startDateParam, endDateParam]);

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
      let start, end;

      // Use date range from URL params if custom
      if (timeFilter === 'custom' && startDateParam && endDateParam) {
        start = parseInt(startDateParam);
        end = parseInt(endDateParam);
      } else if (timeFilter !== 'all_time') {
        // For quick filters, calculate date range
        const dateRange = getDateRangeFromFilter(timeFilter);
        if (dateRange) {
          start = Math.floor(dateRange.start.getTime() / 1000);
          end = Math.floor(dateRange.end.getTime() / 1000);
        }
      }

      console.log('📊 Fetching dashboard stats with:', { start, end, timeFilter });
      const data = await getDashboardStats(start, end);
      console.log('📊 Dashboard stats received:', data);
      setStats(data);
    } catch (error) {
      console.error('❌ Error fetching dashboard stats:', error);
    } finally {
      setLoading(false);
    }
  };

  // Helper function to get date range from time filter
  const getDateRangeFromFilter = (filterKey) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    switch (filterKey) {
      case 'today':
        return { start: today, end: now };
      case 'yesterday':
        const yesterday = new Date(today);
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayEnd = new Date(today);
        return { start: yesterday, end: yesterdayEnd };
      case 'this_week':
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        return { start: weekStart, end: now };
      case 'last_week':
        const lastWeekEnd = new Date(now);
        lastWeekEnd.setDate(lastWeekEnd.getDate() - 7);
        const lastWeekStart = new Date(lastWeekEnd);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);
        return { start: lastWeekStart, end: lastWeekEnd };
      case 'this_month':
        const monthStart = new Date(now);
        monthStart.setDate(monthStart.getDate() - 30);
        return { start: monthStart, end: now };
      case 'last_month':
        const lastMonthEnd = new Date(now);
        lastMonthEnd.setDate(lastMonthEnd.getDate() - 30);
        const lastMonthStart = new Date(lastMonthEnd);
        lastMonthStart.setDate(lastMonthStart.getDate() - 30);
        return { start: lastMonthStart, end: lastMonthEnd };
      case 'this_year':
        const yearStart = new Date(now);
        yearStart.setDate(yearStart.getDate() - 365);
        return { start: yearStart, end: now };
      case 'all_time':
      default:
        return null;
    }
  };

  const toggleColumn = (columnName) => {
    setSelectedColumns(prev =>
      prev.includes(columnName)
        ? prev.filter(c => c !== columnName)
        : [...prev, columnName]
    );
  };

  // Handle columns filter apply
  const handleApplyColumnsFilter = (selectedColumnsObj) => {
    // Convert selected columns object to comma-separated string
    const selectedColumnNames = Object.keys(selectedColumnsObj).filter(key => selectedColumnsObj[key]);

    // Update URL params
    const newParams = new URLSearchParams(searchParams);
    if (selectedColumnNames.length === 0) {
      newParams.delete('columns');
    } else {
      newParams.set('columns', selectedColumnNames.join(','));
    }
    setSearchParams(newParams);
  };

  // Get initial column selection from URL for dropdown
  const getInitialColumnSelection = () => {
    const columnsParam = searchParams.get('columns');
    if (!columnsParam) {
      // Default: all columns selected
      const allSelected = {};
      columns.forEach(col => {
        allSelected[col.column_name] = true;
      });
      return allSelected;
    }

    // Parse from URL
    const selectedNames = columnsParam.split(',');
    const selection = {};
    columns.forEach(col => {
      selection[col.column_name] = selectedNames.includes(col.column_name);
    });
    return selection;
  };

  // Count selected columns for button label
  const selectedColumnsCount = columnsParam
    ? columnsParam.split(',').length
    : columns.length;

  // Filter columns based on search query
  const filteredColumns = columns.filter(col =>
    col.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    col.column_name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Filter stats based on search
  const filteredStats = stats ? {
    ...stats,
    number_columns: stats.number_columns?.filter(col =>
      col.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
      selectedColumns.includes(col.column_name)
    ),
    boolean_columns: stats.boolean_columns?.filter(col =>
      col.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
      selectedColumns.includes(col.column_name)
    ),
    list_columns: stats.list_columns?.filter(col =>
      col.title.toLowerCase().includes(searchQuery.toLowerCase()) &&
      selectedColumns.includes(col.column_name)
    )
  } : null;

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
    // If no trend data, show 0% as neutral
    const trendValue = value === null || value === undefined ? 0 : value;

    const isPositive = trendValue > 0;
    const isNegative = trendValue < 0;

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
        <IconifyIcon icon={icon} width={12} /> {isNegative ? Math.abs(trendValue) : trendValue}%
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
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>{t('dashboard.minimum')}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.min}
                </div>
                <div style={{ marginBottom: '8px' }}>
                  {renderTrendBadge(col.trends?.min)}
                </div>
              </div>
            </div>
          </Col>

          {/* Maximum */}
          <Col lg={3} md={6} style={{ marginBottom: '16px', borderRight: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>{t('dashboard.maximum')}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.max}
                </div>
                <div style={{ marginBottom: '8px' }}>
                  {renderTrendBadge(col.trends?.max)}
                </div>
              </div>
            </div>
          </Col>

          {/* Average */}
          <Col lg={3} md={6} style={{ marginBottom: '16px', borderRight: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>{t('dashboard.average')}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.avg}
                </div>
                <div style={{ marginBottom: '8px' }}>
                  {renderTrendBadge(col.trends?.avg)}
                </div>
              </div>
            </div>
          </Col>

          {/* Standard Deviation */}
          <Col lg={3} md={6} style={{ marginBottom: '16px' }}>
            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '12px', opacity: 0.6 }}>{t('dashboard.standart')}</div>
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', width: '100%' }}>
                <div style={{ fontSize: '64px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                  {col.std}
                </div>
                <div style={{ marginBottom: '8px' }}>
                  {renderTrendBadge(col.trends?.std)}
                </div>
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
              <div key={idx} style={{ marginBottom: '12px' }}>
                {/* Progress bar */}
                <div style={{
                  height: '22px',
                  background: '#e9ecef',
                  borderRadius: '8px',
                  overflow: 'hidden',
                  marginBottom: '8px'
                }}>
                  <div style={{
                    width: `${opt.percentage}%`,
                    height: '100%',
                    background: colors[idx % colors.length],
                    transition: 'width 0.3s ease'
                  }} />
                </div>

                {/* Labels below */}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px' }}>
                  <span>{opt.label}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span>{opt.percentage}%</span>
                    {opt.trend !== null && renderTrendBadge(opt.trend)}
                  </div>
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
      {/* Page Title */}
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
              <h4 className="mb-0">{t('menu.dashboard') || 'Dashboard'}</h4>
              <ol className="breadcrumb mb-0">
                <li className="breadcrumb-item">
                  <Link to="/dashboards">{t('menu.dashboard') || 'Dashboard'}</Link>
                </li>
                <div className="mx-1" style={{ height: 24 }}>
                  <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                </div>
                <li className="breadcrumb-item active">{t('menu.dashboard') || 'Dashboard'}</li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      <Card>
        <CardHeader>
          <div className="d-flex justify-content-between align-items-center">
            {/* Left side - Stats and Filters */}
            <div className="d-flex align-items-center gap-2">
              <p className="text-muted mb-0">
                {t('dashboard.total')}: {stats?.total_calls || 0} {t('dashboard.calls')}
              </p>

              {/* Columns Button */}
              <Button
                ref={columnsButtonRef}
                variant="outline-secondary"
                size="sm"
                onClick={() => setShowColumnsDropdown(!showColumnsDropdown)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  position: 'relative'
                }}
              >
                <IconifyIcon icon="solar:slider-vertical-outline" width={16} height={16} />
                {t('filters.columns')} ({selectedColumnsCount})
              </Button>
            </div>

            {/* Right side - Export */}
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={exportToCSV}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <IconifyIcon icon="solar:download-outline" width={18} height={18} />
              {t('common.export') || 'Export'}
            </Button>
          </div>
        </CardHeader>

        <CardBody>
          {/* Number Columns */}
          {filteredStats?.number_columns?.map(renderNumberColumn)}

          {/* Boolean & List Columns */}
          <Row>
            {filteredStats?.boolean_columns?.map(renderBooleanColumn)}
            {filteredStats?.list_columns?.map(renderListColumn)}
          </Row>
        </CardBody>
      </Card>

      {/* Columns Dropdown */}
      <DashboardColumnsDropdown
        show={showColumnsDropdown}
        onClose={() => setShowColumnsDropdown(false)}
        anchorEl={columnsButtonRef.current}
        columns={columns}
        onApplyFilter={handleApplyColumnsFilter}
        initialSelection={getInitialColumnSelection()}
      />
    </>
  );
};

export default DashboardPage;
