import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { Grid, _ } from 'gridjs-react';
import { h } from 'gridjs';
import { Card, CardBody, CardHeader, Badge, Button, Row, Col } from 'react-bootstrap';
import { getOperatorsAnalytics, getColumns } from '@/services/api';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Tooltip } from 'bootstrap';
import OperatorsColumnsDropdown from './OperatorsColumnsDropdown';
import { formatNumber, formatNumberAbbreviated } from '@/utils/numberFormat';
import { getColumnTitle } from '@/utils/columnTranslation';
import useGlobalTimeFilter from '@/hooks/useGlobalTimeFilter';

// Custom CSS for pagination buttons - green color
const paginationStyles = `
  .gridjs-pagination .gridjs-pages button.gridjs-currentPage {
    background-color: #10b981 !important;
    color: white !important;
    border-color: #10b981 !important;
  }
  .gridjs-pagination .gridjs-pages button:hover {
    color: #10b981 !important;
  }
`;

const OperatorsTable = () => {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const cardBodyRef = useRef(null);
  const { timeFilter, dateRange, clearTimeFilter } = useGlobalTimeFilter();

  const [operatorsData, setOperatorsData] = useState([]);
  const [columns, setColumns] = useState([]); // Store columns metadata for formatting
  const [loading, setLoading] = useState(true);
  const [activeFilters, setActiveFilters] = useState(null);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
  const [columnsAnchorEl, setColumnsAnchorEl] = useState(null);

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  // timeFilter now comes from useGlobalTimeFilter hook above
  const hiddenColumns = searchParams.get('hidden_columns') || '';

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
        // Last 7 days
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        return { start: weekStart, end: now };
      case 'last_week':
        // 7-14 days ago
        const lastWeekEnd = new Date(now);
        lastWeekEnd.setDate(lastWeekEnd.getDate() - 7);
        const lastWeekStart = new Date(lastWeekEnd);
        lastWeekStart.setDate(lastWeekStart.getDate() - 7);
        return { start: lastWeekStart, end: lastWeekEnd };
      case 'this_month':
        // Last 30 days
        const monthStart = new Date(now);
        monthStart.setDate(monthStart.getDate() - 30);
        return { start: monthStart, end: now };
      case 'last_month':
        // 30-60 days ago
        const lastMonthEnd = new Date(now);
        lastMonthEnd.setDate(lastMonthEnd.getDate() - 30);
        const lastMonthStart = new Date(lastMonthEnd);
        lastMonthStart.setDate(lastMonthStart.getDate() - 30);
        return { start: lastMonthStart, end: lastMonthEnd };
      case 'this_year':
        // Last 365 days
        const yearStart = new Date(now);
        yearStart.setDate(yearStart.getDate() - 365);
        return { start: yearStart, end: now };
      case 'all_time':
      default:
        return null;
    }
  };

  // Fetch columns metadata for formatting
  const fetchColumns = async () => {
    try {
      const data = await getColumns();
      setColumns(data);
    } catch (error) {
      console.error('Error fetching columns:', error);
    }
  };

  // Fetch operators analytics
  const fetchOperatorsAnalytics = async () => {
    try {
      setLoading(true);
      const params = {};

      // Add date range filter
      if (timeFilter && timeFilter !== 'all_time') {
        if (timeFilter === 'custom' && dateRange) {
          // For custom filter, use dateRange from hook (contains start_date and end_date)
          params.start_date = dateRange.startDate;
          params.end_date = dateRange.endDate;
          console.log('🔍 Fetching with custom dates:', params.start_date, '-', params.end_date);
        } else {
          // For quick filters (today, yesterday, etc.), calculate from filter key
          const calculatedRange = getDateRangeFromFilter(timeFilter);
          if (calculatedRange) {
            params.start_date = Math.floor(calculatedRange.start.getTime() / 1000);
            params.end_date = Math.floor(calculatedRange.end.getTime() / 1000);
            console.log('🔍 Fetching with quick filter dates:', params.start_date, '-', params.end_date);
          }
        }
      }

      console.log('📊 Fetching operators analytics with params:', params);
      const data = await getOperatorsAnalytics(params);
      console.log('📊 Received operators data:', data);
      console.log('   data.operators:', data.operators);
      console.log('   data.operators.length:', data.operators?.length);
      setOperatorsData(data.operators || []);
    } catch (error) {
      console.error('Error fetching operators analytics:', error);
    } finally {
      setLoading(false);
    }
  };

  // Initialize activeFilters from URL when operators data is loaded
  useEffect(() => {
    if (operatorsData.length > 0 && hiddenColumns) {
      const hiddenList = hiddenColumns.split(',').filter(Boolean);
      const columnVisibility = {};

      // Set static columns to visible by default
      columnVisibility['operator_name'] = true;
      columnVisibility['total_calls'] = true;

      // Set all metric columns to visible by default
      if (operatorsData[0].metrics) {
        operatorsData[0].metrics.forEach(metric => {
          columnVisibility[metric.column_name] = true;
        });
      }

      // Set hidden columns to false
      hiddenList.forEach(colName => {
        columnVisibility[colName] = false;
      });

      setActiveFilters({ columnVisibility });
    }
  }, [operatorsData, hiddenColumns]);

  // Fetch columns on mount
  useEffect(() => {
    fetchColumns();
  }, []);

  // Fetch when URL params change
  useEffect(() => {
    fetchOperatorsAnalytics();
  }, [searchParams]);

  // Handle reset filters
  const handleResetFilters = useCallback(() => {
    // Clear all filters and reset to defaults
    setActiveFilters(null);

    // Clear global time filter (localStorage + URL)
    clearTimeFilter();

    // Reset URL params
    setSearchParams({});
  }, [setSearchParams, clearTimeFilter]);

  // Toggle columns dropdown
  const toggleColumnsDropdown = (event) => {
    setColumnsAnchorEl(event.currentTarget);
    setShowColumnsDropdown(!showColumnsDropdown);
  };

  // Handle columns filter apply
  const handleApplyColumnsFilter = (filters) => {
    setActiveFilters((prev) => ({ ...prev, ...filters }));

    // Save to URL
    const hiddenCols = Object.entries(filters.columnVisibility || {})
      .filter(([_, visible]) => !visible)
      .map(([name, _]) => name)
      .join(',');

    const params = new URLSearchParams(searchParams);
    if (hiddenCols) {
      params.set('hidden_columns', hiddenCols);
    } else {
      params.delete('hidden_columns');
    }
    setSearchParams(params);
  };

  // Handle export to Excel
  const handleExport = async () => {
    try {
      // Dynamically import xlsx
      const XLSX = await import('xlsx');

      // Prepare data for Excel
      const headers = [];

      // Add operator name header if visible
      const isOperatorNameVisible = activeFilters?.columnVisibility?.['operator_name'] !== false;
      if (isOperatorNameVisible) {
        headers.push('Operator');
      }

      // Add total calls header if visible
      const isTotalCallsVisible = activeFilters?.columnVisibility?.['total_calls'] !== false;
      if (isTotalCallsVisible) {
        headers.push('Total Calls');
      }

      // Add dynamic metric columns (only visible ones)
      if (operatorsData.length > 0 && operatorsData[0].metrics) {
        operatorsData[0].metrics.forEach(metric => {
          const isVisible = activeFilters?.columnVisibility?.[metric.column_name] !== false;
          if (isVisible) {
            headers.push(getColumnTitle(metric, t));
          }
        });
      }

      const excelData = [headers];

      operatorsData.forEach(operator => {
        const row = [];

        // Add operator name if visible
        if (isOperatorNameVisible) {
          row.push(operator.operator_name);
        }

        // Add total calls if visible
        if (isTotalCallsVisible) {
          row.push(operator.total_calls);
        }

        // Add metric values (only visible ones)
        operator.metrics.forEach(metric => {
          const isVisible = activeFilters?.columnVisibility?.[metric.column_name] !== false;
          if (isVisible) {
            row.push(metric.value);
          }
        });

        excelData.push(row);
      });

      // Create workbook and worksheet
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(excelData);

      // Set column widths
      const colWidths = headers.map((header, idx) => {
        if (idx === 0) return { wch: 25 }; // Operator name
        if (idx === 1) return { wch: 12 }; // Total Calls
        return { wch: 20 }; // Dynamic columns
      });
      ws['!cols'] = colWidths;

      // Add worksheet to workbook
      XLSX.utils.book_append_sheet(wb, ws, 'Operators');

      // Generate Excel file and download
      XLSX.writeFile(wb, `operators_export_${new Date().toISOString().split('T')[0]}.xlsx`);

    } catch (error) {
      console.error('Error exporting operators:', error);
      alert('Failed to export operators. Please try again.');
    }
  };

  // Filter operators by search query (must be before handleRowClick)
  const filteredOperators = useMemo(() => {
    if (!searchQuery.trim()) return operatorsData;

    const query = searchQuery.toLowerCase();
    return operatorsData.filter(op =>
      op.operator_name.toLowerCase().includes(query)
    );
  }, [operatorsData, searchQuery]);

  // Handle row click to navigate to Calls view filtered by operator
  const handleRowClick = useCallback((operator) => {
    // Build URL with view=calls, operator filter, and current time filter
    const params = new URLSearchParams();
    params.set('view', 'calls');
    params.set('operator_id', operator.operator_id);
    if (timeFilter && timeFilter !== 'all_time') {
      params.set('time_filter', timeFilter);
    }
    navigate(`/calls?${params.toString()}`);
  }, [navigate, timeFilter]);

  // Add row click listener to Grid.js table
  useEffect(() => {
    const cardBody = cardBodyRef.current;
    if (!cardBody || operatorsData.length === 0) return;

    const handleTableClick = (e) => {
      const row = e.target.closest('tr');
      if (!row) return;

      // Skip header row
      if (row.querySelector('th')) return;

      const tbody = row.parentElement;
      if (!tbody || tbody.tagName !== 'TBODY') return;

      // Get operator name from first visible cell (safer than using row index with sorting)
      const cells = row.querySelectorAll('td');
      if (cells.length === 0) return;

      // Find operator name cell - it's the first cell if operator_name is visible
      const isOperatorNameVisible = activeFilters?.columnVisibility?.['operator_name'] !== false;
      if (!isOperatorNameVisible) {
        console.warn('Cannot navigate to calls: operator name column is hidden');
        return;
      }

      const operatorNameCell = cells[0];
      const operatorName = operatorNameCell.textContent.trim();

      // Find operator by name in the data
      const operator = filteredOperators.find(op => op.operator_name === operatorName);
      if (operator) {
        handleRowClick(operator);
      } else {
        console.error('Could not find operator:', operatorName);
      }
    };

    cardBody.addEventListener('click', handleTableClick);

    return () => {
      cardBody.removeEventListener('click', handleTableClick);
    };
  }, [operatorsData, filteredOperators, handleRowClick, activeFilters]);

  // Build column definitions for Grid.js
  const getGridColumns = useCallback(() => {
    if (operatorsData.length === 0) return [];

    const columns = [];

    // Add operator name if visible
    const isOperatorNameVisible = activeFilters?.columnVisibility?.['operator_name'] !== false;
    if (isOperatorNameVisible) {
      columns.push({
        name: t('operators.name') || 'Operator',
        width: '180px',
        formatter: (cell) => {
          return h('div', {
            className: 'cell-truncate',
            title: cell,
            style: 'font-weight: 600; color: #495057;'
          }, cell);
        }
      });
    }

    // Add total calls if visible
    const isTotalCallsVisible = activeFilters?.columnVisibility?.['total_calls'] !== false;
    if (isTotalCallsVisible) {
      columns.push({
        name: t('operators.totalCalls') || 'Total Calls',
        width: '120px',
        formatter: (cell) => {
          const displayValue = cell >= 1000 ? formatNumberAbbreviated(cell) : cell;
          return h('div', {
            className: 'text-center',
            style: 'font-weight: 500;'
          }, displayValue);
        }
      });
    }

    // Add dynamic metric columns (only visible ones)
    const metricSummaries = [];

    if (operatorsData.length > 0 && operatorsData[0].metrics) {
      operatorsData[0].metrics.forEach(metric => {
        const isVisible = activeFilters?.columnVisibility?.[metric.column_name] !== false;
        if (isVisible) {
          // Select summary based on current language
          const currentLang = i18n.language || 'en';
          let summary = metric.summary_en; // default to English
          if (currentLang.startsWith('ru')) {
            summary = metric.summary_ru || metric.summary_en;
          } else if (currentLang.startsWith('uz')) {
            summary = metric.summary_uz || metric.summary_en;
          }

          metricSummaries.push({
            title: getColumnTitle(metric, t),
            summary: summary
          });

          columns.push({
            name: getColumnTitle(metric, t),
            width: '150px',
            formatter: (cell) => {
              // Format based on type
              let displayValue = cell;
              let style = {};

              // Find column metadata for formatting
              const columnMeta = columns.find(c => c.column_name === metric.column_name);

              if (typeof cell === 'number') {
                // Number (average) - apply number_format if available
                if (columnMeta && columnMeta.number_format) {
                  const numberFormat = columnMeta.number_format;
                  if (numberFormat === 'plain' && Math.abs(cell) >= 1000) {
                    displayValue = formatNumberAbbreviated(cell);
                  } else {
                    displayValue = formatNumber(cell, numberFormat);
                  }
                } else if (Math.abs(cell) >= 1000) {
                  displayValue = formatNumberAbbreviated(cell);
                } else {
                  displayValue = cell.toFixed(1);
                }
                style = { fontWeight: '600', color: '#28a745' };
              } else if (typeof cell === 'string' && cell.includes('%')) {
                // Percentage
                const percentage = parseInt(cell);
                style = {
                  fontWeight: '600',
                  color: percentage >= 80 ? '#28a745' : percentage >= 50 ? '#ffc107' : '#dc3545'
                };
              }

              return h('div', {
                className: 'cell-truncate',
                title: displayValue,
                style: Object.entries(style).map(([k, v]) => `${k}: ${v}`).join('; ')
              }, displayValue);
            }
          });
        }
      });
    }

    // Store summaries for useEffect
    columns.metricSummaries = metricSummaries;

    return columns;
  }, [operatorsData, activeFilters, t, columns]);

  // Format operator data for Grid.js
  const formatOperatorData = useCallback((operator) => {
    const row = [];
    const qualityColumnsMaxScores = {
      'opening_score': 10,
      'discovery_score': 25,
      'presentation_score': 30,
      'objection_score': 20,
      'closing_score': 15,
      'total_score': 100,
    };

    // Add operator name if visible
    const isOperatorNameVisible = activeFilters?.columnVisibility?.['operator_name'] !== false;
    if (isOperatorNameVisible) {
      row.push(operator.operator_name);
    }

    // Add total calls if visible
    const isTotalCallsVisible = activeFilters?.columnVisibility?.['total_calls'] !== false;
    if (isTotalCallsVisible) {
      row.push(operator.total_calls);
    }

    // Add metric values (only visible ones)
    operator.metrics.forEach(metric => {
      const isVisible = activeFilters?.columnVisibility?.[metric.column_name] !== false;
      if (isVisible) {
        let value = metric.value;
        const maxScore = qualityColumnsMaxScores[metric.column_name];

        if (maxScore) {
            if (value !== null && value !== undefined && value !== '-') {
                const percentage = (parseFloat(value) / maxScore) * 100;
                value = `${percentage.toFixed(0)}% (${parseFloat(value).toFixed(0)}/${maxScore})`;
            }
        } else if (metric.column_name === 'total_score') {
          const qualityColumns = ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'];
          let totalScore = 0;
          operator.metrics.forEach(m => {
            if (qualityColumns.includes(m.column_name)) {
              totalScore += parseFloat(m.value) || 0;
            }
          });
          value = totalScore;
          const maxTotalScore = 100;
          const percentage = (totalScore / maxTotalScore) * 100;
          value = `${percentage.toFixed(0)}% (${totalScore.toFixed(0)}/${maxTotalScore})`;
        }

        row.push(value);
      }
    });

    return row;
  }, [activeFilters]);

  // Format operators data for Grid.js
  const gridData = useMemo(() => {
    console.log('🔄 Computing gridData from operators:', filteredOperators);
    console.log('   operatorsData.length:', operatorsData.length);
    console.log('   filteredOperators.length:', filteredOperators.length);
    const result = filteredOperators.map(formatOperatorData);
    console.log('   gridData result:', result);
    return result;
  }, [filteredOperators, formatOperatorData, operatorsData]);

  // Memoize grid columns to prevent re-renders
  const gridColumns = useMemo(() => getGridColumns(), [getGridColumns]);

  // Initialize tooltips for column headers
  useEffect(() => {
    let tooltipList = [];
    let attempts = 0;
    const maxAttempts = 5;

    const initTooltips = () => {
      attempts++;

      if (!gridColumns.metricSummaries) {
        return;
      }

      // Find all th elements in Grid.js table
      const table = cardBodyRef.current?.querySelector('table');
      if (!table) {
        if (attempts < maxAttempts) {
          setTimeout(initTooltips, 200);
        }
        return;
      }

      const thElements = table.querySelectorAll('thead th');

      // Check if table is fully rendered (has data rows)
      const rows = table.querySelectorAll('tbody tr');
      if (rows.length === 0 && attempts < maxAttempts) {
        setTimeout(initTooltips, 200);
        return;
      }

      // DON'T dispose tooltips - just update them if needed

      // Start from index 2 (skip Operator Name, Total Calls)
      const startIndex = 2;

      gridColumns.metricSummaries.forEach((metricInfo, index) => {
        const thElement = thElements[startIndex + index];
        if (thElement && metricInfo.summary) {
          // Check if tooltip already initialized on this element
          const existingTooltip = tooltipList.find(t => t._element === thElement);

          if (existingTooltip) {
            // Update existing tooltip title
            thElement.setAttribute('title', metricInfo.summary);
          } else {
            // Create new tooltip
            thElement.setAttribute('data-bs-toggle', 'tooltip');
            thElement.setAttribute('data-bs-placement', 'top');
            thElement.setAttribute('title', metricInfo.summary);
            thElement.style.borderBottom = '1px dotted #999';
            thElement.style.cursor = 'help';

            const tooltip = new Tooltip(thElement, {
              trigger: 'hover focus',
              delay: { show: 200, hide: 100 }
            });
            tooltipList.push(tooltip);
          }
        }
      });

      console.log('✅ Initialized', tooltipList.length, 'tooltips');
    };

    // Start initialization after a short delay
    const timer = setTimeout(initTooltips, 300);

    return () => {
      clearTimeout(timer);
      tooltipList.forEach(tooltip => tooltip.dispose());
    };
  }, [gridData, gridColumns]);

  if (loading) {
    return (
      <Card>
        <CardBody>
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('common.loading') || 'Loading...'}</span>
            </div>
            <p className="mt-2 text-muted">{t('operators.loading') || 'Loading operators...'}</p>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <>
      {/* Custom CSS for pagination */}
      <style>{paginationStyles}</style>

      {/* Page Title */}
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
              <h4 className="mb-0">{t('menu.operators')}</h4>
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
                <li className="breadcrumb-item active">{t('menu.operators')}</li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      <Card>
        <CardHeader>
          <div className="d-flex justify-content-between align-items-center">
            {/* Stats and Columns Filter - Left side */}
            <div className="d-flex align-items-center gap-2">
              <p className="text-muted mb-0">
                {t('operators.total')}: {operatorsData.length} {t('operators.operators')}
                {(searchQuery || timeFilter !== 'all_time' || hiddenColumns) && (
                  <span
                    className="ms-2"
                    style={{
                      cursor: 'pointer',
                      backgroundColor: '#10b981',
                      color: 'white',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      fontSize: '11px',
                      fontWeight: '500',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '2px'
                    }}
                    onClick={handleResetFilters}
                    title={t('calls.resetFilters') || 'Reset all filters'}
                  >
                    <i className="bx bx-filter-alt" style={{ fontSize: '14px' }}></i>
                    {t('filters.clearFilters')}
                    <i className="bx bx-x" style={{ fontSize: '14px' }}></i>
                  </span>
                )}
              </p>

              {/* Columns Filter Button */}
              <Button
                variant="outline-secondary"
                size="sm"
                onClick={toggleColumnsDropdown}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  whiteSpace: 'nowrap',
                  position: 'relative'
                }}
              >
                <IconifyIcon icon="mdi:table-column" width={16} height={16} />
                {t('filters.columns')}
                {(() => {
                  const hiddenCount = Object.values(activeFilters?.columnVisibility || {}).filter(v => !v).length;
                  return hiddenCount > 0 && (
                    <Badge
                      bg="primary"
                      pill
                      style={{
                        fontSize: 'var(--font-size-xs)',
                        padding: '2px 6px',
                        minWidth: '18px',
                        height: '18px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                    >
                      {hiddenCount}
                    </Badge>
                  );
                })()}
              </Button>
            </div>

            {/* Export button - Right side */}
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={handleExport}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <IconifyIcon icon="solar:download-outline" width={18} height={18} />
              {t('common.export')}
            </Button>
          </div>
        </CardHeader>
        <CardBody ref={cardBodyRef}>
          {console.log('🎨 Operators render check:', { operatorsDataLength: operatorsData.length, gridDataLength: gridData.length, gridColumnsLength: gridColumns.length })}
          {operatorsData.length > 0 ? (
            <Grid
              key={`${i18n.language}-${operatorsData.length}-${hiddenColumns}`}
              columns={gridColumns}
              data={gridData}
              pagination={false}
              search={false}
              sort={true}
              fixedHeader={false}
              className={{
                table: 'table table-bordered table-hover'
              }}
            />
          ) : (
            <div className="text-center py-4">
              <p className="text-muted">{t('operators.noData') || 'No operators data available'}</p>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Columns Dropdown */}
      <OperatorsColumnsDropdown
        show={showColumnsDropdown}
        onClose={() => setShowColumnsDropdown(false)}
        anchorEl={columnsAnchorEl}
        columns={operatorsData.length > 0 && operatorsData[0].metrics ? operatorsData[0].metrics : []}
        onApplyFilter={handleApplyColumnsFilter}
        initialColumnVisibility={activeFilters?.columnVisibility}
      />

      {/* CSS for table styling */}
      <style>{`
        .gridjs-table tbody tr {
          cursor: pointer;
          transition: background-color 0.2s ease;
        }
        .gridjs-table tbody tr:hover {
          background-color: rgba(0, 123, 255, 0.05);
        }
        .gridjs-table td {
          padding: 6px 8px !important;
          text-align: left !important;
          vertical-align: middle !important;
          max-height: 48px !important;
        }
        .gridjs-table th {
          padding: 8px 8px !important;
          text-align: left !important;
        }
        .gridjs-table .text-center {
          text-align: center !important;
        }
        .cell-truncate {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          text-overflow: ellipsis;
          line-height: 1.4em;
          max-height: 2.8em;
          word-break: break-word;
        }
      `}</style>
    </>
  );
};

export default OperatorsTable;
