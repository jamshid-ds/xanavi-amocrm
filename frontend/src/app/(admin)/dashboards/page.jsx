import { useState, useEffect, useRef } from 'react';
import { Row, Col, Card, CardBody, CardHeader, Button, OverlayTrigger, Tooltip } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { getDashboardStats, getColumns, getQualityAssessments } from '@/services/api';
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
  const [qualityStats, setQualityStats] = useState(null);

  // Number metrics state: which metric to show (min, max, avg, std)
  const [numberMetrics, setNumberMetrics] = useState({}); // {columnName: 'min'}
  const [showMetricDropdown, setShowMetricDropdown] = useState(null); // columnName or null
  const metricButtonRefs = useRef({}); // Store refs for each metric button

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const timeFilter = searchParams.get('time_filter') || 'all_time';
  const startDateParam = searchParams.get('start_date');
  const endDateParam = searchParams.get('end_date');
  const columnsParam = searchParams.get('columns');

  useEffect(() => {
    fetchColumns();
    fetchQualityStats();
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

  // Initialize numberMetrics when stats are loaded
  useEffect(() => {
    if (stats?.number_columns) {
      const initialMetrics = {};
      stats.number_columns.forEach(col => {
        if (!numberMetrics[col.column_name]) {
          initialMetrics[col.column_name] = 'min'; // Default to 'min'
        }
      });
      if (Object.keys(initialMetrics).length > 0) {
        setNumberMetrics(prev => ({ ...prev, ...initialMetrics }));
      }
    }
  }, [stats]);

  // Close metric dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (showMetricDropdown) {
        const clickedButton = metricButtonRefs.current[showMetricDropdown];
        const dropdown = document.getElementById(`metric-dropdown-${showMetricDropdown}`);

        if (
          clickedButton && !clickedButton.contains(event.target) &&
          dropdown && !dropdown.contains(event.target)
        ) {
          setShowMetricDropdown(null);
        }
      }
    };

    if (showMetricDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showMetricDropdown]);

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

  const fetchQualityStats = async () => {
    try {
      const data = await getQualityAssessments({ limit: 10000 });
      console.log('📊 Quality assessments fetched:', data);

      if (data && data.data && data.data.length > 0) {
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
      }
    } catch (error) {
      console.error('❌ Error fetching quality stats:', error);
      setQualityStats(null);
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

    // Number columns (export selected metric only)
    stats.number_columns?.forEach(col => {
      if (selectedColumns.includes(col.column_name)) {
        const currentMetric = numberMetrics[col.column_name] || 'min';
        const metricData = getMetricData(col, currentMetric);
        rows.push([col.title, 'Number', metricData.label, metricData.value, metricData.trend || '-'].join(','));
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
    // If no trend data (null or undefined), don't show badge
    if (value === null || value === undefined) {
      return null;
    }

    const trendValue = value;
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

  // Get metric data for a column
  const getMetricData = (col, metricType) => {
    const metricMap = {
      'min': { value: col.min, trend: col.trends?.min, label: t('dashboard.minimum') },
      'max': { value: col.max, trend: col.trends?.max, label: t('dashboard.maximum') },
      'avg': { value: col.avg, trend: col.trends?.avg, label: t('dashboard.average') },
      'std': { value: col.std, trend: col.trends?.std, label: t('dashboard.standart') }
    };
    return metricMap[metricType] || metricMap['min'];
  };

  // Handle metric change
  const handleMetricChange = (columnName, metricType) => {
    setNumberMetrics(prev => ({ ...prev, [columnName]: metricType }));
    setShowMetricDropdown(null);
  };

  // Get dropdown position
  const getMetricDropdownPosition = (columnName) => {
    const anchorEl = metricButtonRefs.current[columnName];
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left - 100 // Offset to align better
    };
  };

  const renderNumberColumn = (col) => {
    const currentMetric = numberMetrics[col.column_name] || 'min';
    const metricData = getMetricData(col, currentMetric);
    const isDropdownOpen = showMetricDropdown === col.column_name;

    return (
      <Col lg={3} md={6} key={col.column_name} style={{ marginBottom: '16px' }}>
        <Card>
          <CardBody>
            {/* Header with title and metric selector */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <OverlayTrigger
                placement="top"
                overlay={<Tooltip>{col.description || col.title}</Tooltip>}
              >
                <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0, cursor: 'help', borderBottom: '1px dotted #999' }}>{col.title}</h6>
              </OverlayTrigger>

              {/* Metric Selector Button */}
              <Button
                ref={(el) => metricButtonRefs.current[col.column_name] = el}
                variant="outline-secondary"
                size="sm"
                onClick={() => setShowMetricDropdown(isDropdownOpen ? null : col.column_name)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  padding: '4px 8px',
                  marginLeft: '8px'
                }}
              >
                <IconifyIcon
                  icon={isDropdownOpen ? "mdi:chevron-up" : "mdi:chevron-down"}
                  width={14}
                  height={14}
                />
              </Button>
            </div>

            {/* Metric label */}
            <div style={{ fontSize: '12px', fontWeight: '600', marginBottom: '8px', opacity: 0.6 }}>
              {metricData.label}
            </div>

            {/* Value and trend */}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <div style={{ fontSize: '48px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                {metricData.value}
              </div>
              <div style={{ marginBottom: '8px' }}>
                {renderTrendBadge(metricData.trend)}
              </div>
            </div>
          </CardBody>
        </Card>
      </Col>
    );
  };

  const renderBooleanColumn = (col) => {
    const yesVal = col.yes_percentage;
    const noVal = col.no_percentage;

    return (
      <Col lg={4} md={6} key={col.column_name} style={{ marginBottom: '16px' }}>
        <Card>
          <CardBody>
            <OverlayTrigger
              placement="top"
              overlay={<Tooltip>{col.description || col.title}</Tooltip>}
            >
              <h6 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '12px', cursor: 'help', borderBottom: '1px dotted #999', display: 'inline-block' }}>{col.title}</h6>
            </OverlayTrigger>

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
            <OverlayTrigger
              placement="top"
              overlay={<Tooltip>{col.description || col.title}</Tooltip>}
            >
              <h6 style={{ fontSize: '14px', fontWeight: '600', marginBottom: '12px', cursor: 'help', borderBottom: '1px dotted #999', display: 'inline-block' }}>{col.title}</h6>
            </OverlayTrigger>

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
          {/* All Columns in Grid Layout */}
          <Row>
            {filteredStats?.number_columns?.map(renderNumberColumn)}
            {filteredStats?.boolean_columns?.map(renderBooleanColumn)}
            {filteredStats?.list_columns?.map(renderListColumn)}
          </Row>
        </CardBody>
      </Card>

      {/* Quality Assessment Statistics */}
      {qualityStats && (
        <Card style={{ marginTop: '24px' }}>
          <CardHeader>
            <div className="d-flex align-items-center gap-2">
              <IconifyIcon icon="mdi:star" width={24} height={24} style={{ color: '#f59e0b' }} />
              <h5 className="mb-0" style={{ fontWeight: '600' }}>
                {t('quality.statistics', 'Quality Assessment Statistics')}
              </h5>
            </div>
          </CardHeader>
          <CardBody>
            <Row>
              {/* Total Assessed */}
              <Col lg={3} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.assessedCalls', 'Assessed Calls')}
                      </h6>
                      <IconifyIcon icon="mdi:clipboard-check" width={24} height={24} style={{ color: '#10b981' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: 'var(--bs-body-color)' }}>
                      {qualityStats.total_assessed}
                    </div>
                  </CardBody>
                </Card>
              </Col>

              {/* Average Total Score */}
              <Col lg={3} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.avgTotalScore', 'Avg Total Score')}
                      </h6>
                      <IconifyIcon icon="mdi:star" width={24} height={24} style={{ color: '#f59e0b' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: '#f59e0b' }}>
                      {qualityStats.avg_total_score}
                    </div>
                  </CardBody>
                </Card>
              </Col>

              {/* Average Opening */}
              <Col lg={3} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.avgOpening', 'Avg Opening')}
                      </h6>
                      <IconifyIcon icon="mdi:door-open" width={24} height={24} style={{ color: '#10b981' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: '#10b981' }}>
                      {qualityStats.avg_opening_score}
                    </div>
                  </CardBody>
                </Card>
              </Col>

              {/* Average Discovery */}
              <Col lg={3} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.avgDiscovery', 'Avg Discovery')}
                      </h6>
                      <IconifyIcon icon="mdi:lightbulb" width={24} height={24} style={{ color: '#3b82f6' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: '#3b82f6' }}>
                      {qualityStats.avg_discovery_score}
                    </div>
                  </CardBody>
                </Card>
              </Col>

              {/* Average Presentation */}
              <Col lg={4} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.avgPresentation', 'Avg Presentation')}
                      </h6>
                      <IconifyIcon icon="mdi:presentation" width={24} height={24} style={{ color: '#8b5cf6' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: '#8b5cf6' }}>
                      {qualityStats.avg_presentation_score}
                    </div>
                  </CardBody>
                </Card>
              </Col>

              {/* Average Objection */}
              <Col lg={4} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.avgObjection', 'Avg Objection')}
                      </h6>
                      <IconifyIcon icon="mdi:alert-circle" width={24} height={24} style={{ color: '#ef4444' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: '#ef4444' }}>
                      {qualityStats.avg_objection_score}
                    </div>
                  </CardBody>
                </Card>
              </Col>

              {/* Average Closing */}
              <Col lg={4} md={6} style={{ marginBottom: '16px' }}>
                <Card>
                  <CardBody>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <h6 style={{ fontSize: '14px', fontWeight: '600', margin: 0 }}>
                        {t('quality.avgClosing', 'Avg Closing')}
                      </h6>
                      <IconifyIcon icon="mdi:check-circle" width={24} height={24} style={{ color: '#06b6d4' }} />
                    </div>
                    <div style={{ fontSize: '48px', fontWeight: '700', color: '#06b6d4' }}>
                      {qualityStats.avg_closing_score}
                    </div>
                  </CardBody>
                </Card>
              </Col>
            </Row>
          </CardBody>
        </Card>
      )}

      {/* Columns Dropdown */}
      <DashboardColumnsDropdown
        show={showColumnsDropdown}
        onClose={() => setShowColumnsDropdown(false)}
        anchorEl={columnsButtonRef.current}
        columns={columns}
        onApplyFilter={handleApplyColumnsFilter}
        initialSelection={getInitialColumnSelection()}
      />

      {/* Metric Selector Dropdown */}
      {showMetricDropdown && (() => {
        const position = getMetricDropdownPosition(showMetricDropdown);
        const currentMetric = numberMetrics[showMetricDropdown] || 'min';
        const metrics = [
          { key: 'min', label: t('dashboard.minimum') },
          { key: 'max', label: t('dashboard.maximum') },
          { key: 'avg', label: t('dashboard.average') },
          { key: 'std', label: t('dashboard.standart') }
        ];

        return (
          <div
            id={`metric-dropdown-${showMetricDropdown}`}
            className="filter-submenu quick-filters-submenu"
            style={{
              position: 'fixed',
              top: `${position.top}px`,
              left: `${position.left}px`,
              zIndex: 1051,
              minWidth: '160px'
            }}
          >
            {metrics.map(metric => (
              <div
                key={metric.key}
                className={`filter-submenu-item ${currentMetric === metric.key ? 'active' : ''}`}
                onClick={() => handleMetricChange(showMetricDropdown, metric.key)}
                style={{
                  padding: '12px 16px',
                  cursor: 'pointer'
                }}
              >
                <span>{metric.label}</span>
              </div>
            ))}
          </div>
        );
      })()}
    </>
  );
};

export default DashboardPage;
