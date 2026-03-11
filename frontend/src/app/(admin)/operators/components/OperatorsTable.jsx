import { useState, useEffect, useCallback, useMemo, useRef, memo } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { Grid, _ } from 'gridjs-react';
import { h } from 'gridjs';
import { Card, CardBody, CardHeader, Badge, Button, Row, Col } from 'react-bootstrap';
import { getOperatorsAnalytics, getColumns, getOperatorsList, deleteOperator } from '@/services/api';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Tooltip } from 'bootstrap';
import OperatorsColumnsDropdown from './OperatorsColumnsDropdown';
import OperatorCard from './OperatorCard';
import CreateOperatorModal from './CreateOperatorModal';
import EditOperatorModal from './EditOperatorModal';
import { formatNumber, formatNumberAbbreviated } from '@/utils/numberFormat';
import { getColumnTitle } from '@/utils/columnTranslation';
import useGlobalTimeFilter from '@/hooks/useGlobalTimeFilter';

// Memoized Grid component to prevent re-renders when parent state changes (e.g. dropdown toggle)
const MemoizedGrid = memo(({ gridKey, columns, data }) => (
  <Grid
    key={gridKey}
    columns={columns}
    data={data}
    pagination={false}
    search={false}
    sort={false}
    fixedHeader={false}
    className={{ table: 'table table-hover' }}
  />
), (prevProps, nextProps) => {
  return prevProps.gridKey === nextProps.gridKey &&
         prevProps.columns === nextProps.columns &&
         prevProps.data === nextProps.data;
});

// Custom CSS for pagination buttons and glassmorphic table design
const paginationStyles = `
  .custom-pagination .btn-outline-primary {
    color: #BEFF1D !important;
    border-color: #BEFF1D !important;
    background-color: transparent !important;
  }
  .custom-pagination .btn-outline-primary:hover {
    background-color: rgba(190, 255, 29, 0.1) !important;
    border-color: #BEFF1D !important;
    color: #BEFF1D !important;
  }
  .custom-pagination .btn-outline-primary:disabled {
    color: rgba(190, 255, 29, 0.3) !important;
    border-color: rgba(190, 255, 29, 0.3) !important;
  }

  /* Grid.js container needs max-height and scroll */
  .gridjs-container {
    max-height: calc(100vh - 300px) !important;
    overflow-y: auto !important;
    overflow-x: auto !important;
  }

  /* Remove overflow from wrapper */
  .gridjs-wrapper {
    overflow: visible !important;
  }

  /* Remove all table borders */
  .gridjs-table {
    border: none !important;
    border-collapse: collapse !important;
    border-spacing: 0 !important;
  }

  .gridjs-table thead {
    border: none !important;
  }

  .gridjs-table thead tr {
    border: none !important;
  }

  .gridjs-table th {
    border: none !important;
    border-left: none !important;
    border-right: none !important;
  }

  /* Table body cells with glassmorphic design */
  .gridjs-table td {
    background: rgba(26, 31, 44, 0.6) !important;
    border: 1px solid rgba(255, 255, 255, 0.05) !important;
  }

  /* Header row - glassmorphic style with sticky, NO gaps between cells */
  .gridjs-table thead th {
    position: sticky !important;
    top: 0 !important;
    z-index: 20 !important;
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%) !important;
    backdrop-filter: blur(2.5px) !important;
    padding: 12px !important;
    border: 0 !important;
    border-width: 0 !important;
    border-style: none !important;
    outline: none !important;
    box-shadow: none !important;
    margin: 0 !important;
  }

  /* Single unified box-shadow for entire header row */
  .gridjs-table thead tr {
    box-shadow: -1px 1px 2px 0 #000 inset, 0 0 25px 0 rgba(0, 0, 0, 0.25) !important;
  }

  /* Gap below header */
  .gridjs-table thead tr th {
    border-bottom: 16px solid transparent !important;
  }

  /* First header cell - rounded left corners */
  .gridjs-table thead th:first-child {
    border-top-left-radius: 32.5px !important;
    border-bottom-left-radius: 32.5px !important;
  }

  /* Last header cell - rounded right corners */
  .gridjs-table thead th:last-child {
    border-top-right-radius: 32.5px !important;
    border-bottom-right-radius: 32.5px !important;
  }

  /* Table body rows */
  .gridjs-table tbody tr {
    background: transparent !important;
  }

  /* First row - top corners rounded */
  .gridjs-table tbody tr:first-child td:first-child {
    border-top-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:first-child td:last-child {
    border-top-right-radius: 32.5px !important;
  }

  /* Last row - bottom corners rounded */
  .gridjs-table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 32.5px !important;
  }

  .gridjs-table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 32.5px !important;
  }

  /* Mobile Responsive Styles */
  @media (max-width: 576px) {
    /* Hide floating buttons on mobile - they'll interfere with cards */
    .refresh-button-glassmorphism,
    .filter-button-glassmorphism,
    .clear-filter-button-glassmorphism,
    .export-button-glassmorphism,
    .add-operator-button-glassmorphism {
      display: none !important;
    }

    /* Hide Grid table on mobile */
    .gridjs-wrapper {
      display: none !important;
    }

    /* Adjust pagination for mobile */
    .custom-pagination {
      flex-direction: column !important;
      gap: 12px;
      font-size: 0.85rem;
    }

    /* Card header margin - needs to be lower than fixed header */
    .card-header {
      margin-top: 130px !important;
    }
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

  // Operator management (CRUD) state
  const [managedOperators, setManagedOperators] = useState([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedOperator, setSelectedOperator] = useState(null);

  // Mobile view detection
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 768 : false);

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
      setColumns(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching columns:', error);
      setColumns([]);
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

      // Add sort parameters
      const sortBy = searchParams.get('sort_by');
      const sortOrder = searchParams.get('sort_order');
      if (sortBy) {
        params.sort_by = sortBy;
        params.sort_order = sortOrder || 'desc';
        console.log('🔄 Sorting by:', sortBy, sortOrder);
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

  // Fetch managed operators (from operators table - for CRUD)
  const fetchManagedOperators = async () => {
    try {
      const data = await getOperatorsList();
      setManagedOperators(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching managed operators:', error);
      setManagedOperators([]);
    }
  };

  // CRUD handlers
  const handleEdit = (operator) => {
    setSelectedOperator(operator);
    setShowEditModal(true);
  };

  const handleDelete = async (id, name) => {
    if (!confirm(t('operatorManagement.deleteConfirm', `Delete operator "${name}"?`))) {
      return;
    }
    try {
      await deleteOperator(id);
      fetchManagedOperators();
      fetchOperatorsAnalytics();
    } catch (error) {
      console.error('Error deleting operator:', error);
    }
  };

  const handleCrudSuccess = () => {
    fetchManagedOperators();
    fetchOperatorsAnalytics();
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

  // Fetch columns and managed operators on mount
  useEffect(() => {
    fetchColumns();
    fetchManagedOperators();
  }, []);

  // Handle window resize for mobile view
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Fetch when URL params change
  useEffect(() => {
    fetchOperatorsAnalytics();
  }, [searchParams]);

  // Handle reset filters
  const handleResetFilters = useCallback(() => {
    // Clear all filters and reset to defaults
    setActiveFilters(null);

    // Clear global time filter from localStorage FIRST
    localStorage.removeItem('xanavi_global_time_filter');
    localStorage.removeItem('xanavi_global_date_range');

    // Clear all URL parameters
    setSearchParams({});
  }, [setSearchParams]);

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
            headers.push(getColumnTitle(metric, t, i18n.language));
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
            title: getColumnTitle(metric, t, i18n.language),
            summary: summary
          });

          columns.push({
            name: getColumnTitle(metric, t, i18n.language),
            width: '150px',
            formatter: (cell) => {
              // Format based on type
              let displayValue = cell;
              let style = {};

              // Find column metadata for formatting
              const columnMeta = columns.find(c => c.column_name === metric.column_name);

              if (cell === null || cell === undefined || cell === '' || cell === '—') {
                displayValue = '-';
              } else if (typeof cell === 'number') {
                if (isNaN(cell)) {
                  displayValue = '-';
                } else if (columnMeta && columnMeta.number_format) {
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
                if (displayValue !== '-') style = { fontWeight: '600', color: '#28a745' };
              } else if (typeof cell === 'string' && cell.includes('%')) {
                // Percentage
                const percentage = parseInt(cell);
                if (isNaN(percentage)) {
                  displayValue = '-';
                } else {
                  style = {
                    fontWeight: '600',
                    color: percentage >= 80 ? '#28a745' : percentage >= 50 ? '#ffc107' : '#dc3545'
                  };
                }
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

    // Actions column (for managed operators CRUD)
    if (managedOperators.length > 0) {
      columns.push({
        name: '',
        width: '80px',
        sort: { enabled: false },
        formatter: (cell) => {
          if (!cell) return h('div', {}, '');
          return _(cell);
        }
      });
    }

    return columns;
  }, [operatorsData, activeFilters, t, i18n.language, managedOperators]);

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
            if (value !== null && value !== undefined && value !== '-' && value !== '—') {
                const parsed = parseFloat(value);
                if (!isNaN(parsed)) {
                  const percentage = (parsed / maxScore) * 100;
                  value = `${percentage.toFixed(0)}% (${parsed.toFixed(0)}/${maxScore})`;
                } else {
                  value = '-';
                }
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

    // Actions cell — match by operator_name
    if (managedOperators.length > 0) {
      const managed = managedOperators.find(m => m.name === operator.operator_name);
      if (managed) {
        row.push(
          <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }} onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => handleEdit(managed)}
              title={t('operatorManagement.edit', 'Edit')}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'rgba(255,255,255,0.5)',
                cursor: 'pointer',
                padding: '4px',
                borderRadius: '6px',
                transition: 'color 0.2s',
              }}
              onMouseEnter={(e) => e.target.style.color = '#BEFF1D'}
              onMouseLeave={(e) => e.target.style.color = 'rgba(255,255,255,0.5)'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.39-.39-1.02-.39-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>
            </button>
            <button
              onClick={() => handleDelete(managed.id, managed.name)}
              title={t('operatorManagement.delete', 'Delete')}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'rgba(255,255,255,0.5)',
                cursor: 'pointer',
                padding: '4px',
                borderRadius: '6px',
                transition: 'color 0.2s',
              }}
              onMouseEnter={(e) => e.target.style.color = '#dc3545'}
              onMouseLeave={(e) => e.target.style.color = 'rgba(255,255,255,0.5)'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
            </button>
          </div>
        );
      } else {
        row.push(null);
      }
    }

    return row;
  }, [activeFilters, managedOperators]);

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

  // Get column name by index for sorting
  const getColumnName = useCallback((columnIndex) => {
    console.log(`📍 getColumnName(${columnIndex})`);

    // Static columns mapping
    if (columnIndex === 0) return 'operator_name';
    if (columnIndex === 1) return 'total_calls';

    // Calculate dynamic metric columns
    const visibleMetrics = operatorsData.length > 0 && operatorsData[0].metrics
      ? operatorsData[0].metrics.filter(metric =>
          activeFilters?.columnVisibility?.[metric.column_name] !== false
        )
      : [];

    console.log(`   Visible metrics:`, visibleMetrics.map(m => m.column_name));

    // Dynamic metric columns start from index 2
    if (columnIndex >= 2 && columnIndex < 2 + visibleMetrics.length) {
      const metricIndex = columnIndex - 2;
      const columnName = visibleMetrics[metricIndex]?.column_name || 'total_calls';
      console.log(`   → Metric column [${metricIndex}]: "${columnName}"`);
      return columnName;
    }

    // Fallback
    console.log(`   → Fallback: "total_calls"`);
    return 'total_calls';
  }, [operatorsData, activeFilters]);

  // Initialize tooltips and custom sorting icons for column headers
  // Use refs to store mutable values that don't trigger re-renders
  const tooltipListRef = useRef([]);
  const observerRef = useRef(null);
  const initTimeoutRef = useRef(null);

  // Function to initialize sorting icons and handlers
  const initSortingAndTooltips = useCallback(() => {
    // Find all th elements in Grid.js table
    const table = cardBodyRef.current?.querySelector('table');
    if (!table) return false;

    const thElements = table.querySelectorAll('thead th');
    if (thElements.length === 0) return false;

    // Check if table has data rows
    const rows = table.querySelectorAll('tbody tr');
    if (rows.length === 0) return false;

    // Check if sorting is already initialized (has sort icons)
    const existingSortIcons = table.querySelectorAll('thead th .sort-icon');
    if (existingSortIcons.length === thElements.length) {
      // Already initialized, just update sort state colors
      const currentSortBy = new URLSearchParams(window.location.search).get('sort_by');
      const currentSortOrder = new URLSearchParams(window.location.search).get('sort_order') || 'desc';

      thElements.forEach((th, index) => {
        const sortSvg = th.querySelector('.sort-icon');
        if (sortSvg) {
          const columnName = getColumnName(index);
          const pathUp = sortSvg.querySelector('path:first-child');
          const pathDown = sortSvg.querySelector('path:last-child');

          if (currentSortBy === columnName) {
            if (currentSortOrder === 'asc') {
              pathUp?.setAttribute('fill', '#BEFF1D');
              pathDown?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
            } else {
              pathUp?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
              pathDown?.setAttribute('fill', '#BEFF1D');
            }
          } else {
            pathUp?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
            pathDown?.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
          }
        }
      });
      return true;
    }

    console.log('🔧 Initializing sorting icons...');

    // Clear old tooltips
    tooltipListRef.current.forEach(tooltip => {
      try { tooltip.dispose(); } catch (e) {}
    });
    tooltipListRef.current = [];

    // Add click handlers for sorting to ALL column headers
    thElements.forEach((th, index) => {
      // Make all headers clickable and sortable
      th.style.cursor = 'pointer';
      th.style.userSelect = 'none';

      // Get current sort state
      const currentSortBy = new URLSearchParams(window.location.search).get('sort_by');
      const currentSortOrder = new URLSearchParams(window.location.search).get('sort_order') || 'desc';
      const columnName = getColumnName(index);

      // Remove old sort SVG if exists
      const oldSvg = th.querySelector('.sort-icon');
      if (oldSvg) oldSvg.remove();

      // Create sort icon SVG
      const sortSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      sortSvg.setAttribute('class', 'sort-icon');
      sortSvg.setAttribute('width', '9');
      sortSvg.setAttribute('height', '15');
      sortSvg.setAttribute('viewBox', '0 0 9 15');
      sortSvg.setAttribute('fill', 'none');
      sortSvg.style.marginLeft = '0px';
      sortSvg.style.display = 'inline-block';
      sortSvg.style.verticalAlign = 'middle';
      sortSvg.style.flexShrink = '0';

      // Create paths for up and down arrows
      const pathDown = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathDown.setAttribute('d', 'M0.756964 8.70573H8.24304C8.91615 8.70573 9.25271 9.68161 8.77776 10.2506L5.03472 14.7344C4.73905 15.0885 4.26095 15.0885 3.96843 14.7344L0.222245 10.2506C-0.252712 9.68161 0.0838466 8.70573 0.756964 8.70573Z');

      const pathUp = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      pathUp.setAttribute('d', 'M8.77776 4.74943L5.03472 0.265637C4.73905 -0.0885456 4.26095 -0.0885456 3.96843 0.265637L0.222245 4.74943C-0.252712 5.31839 0.0838466 6.29427 0.756964 6.29427H8.24304C8.91615 6.29427 9.25271 5.31839 8.77776 4.74943Z');

      // Set colors based on sort state
      if (currentSortBy === columnName) {
        if (currentSortOrder === 'asc') {
          pathUp.setAttribute('fill', '#BEFF1D');
          pathDown.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
        } else {
          pathUp.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
          pathDown.setAttribute('fill', '#BEFF1D');
        }
      } else {
        pathUp.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
        pathDown.setAttribute('fill', 'rgba(255, 255, 255, 0.3)');
      }

      sortSvg.appendChild(pathUp);
      sortSvg.appendChild(pathDown);
      th.appendChild(sortSvg);

      // Remove old click handler if exists
      const oldHandler = th._sortClickHandler;
      if (oldHandler) {
        th.removeEventListener('click', oldHandler);
      }

      // Add new click handler with 3 states: desc → asc → none
      const clickHandler = (e) => {
        console.log(`🖱️ CLICK detected on column ${index}`, e.target);
        const colName = getColumnName(index);
        console.log(`🔄 Sorting column ${index}: "${colName}"`);

        // Get fresh sort state from URL
        const currentParams = new URLSearchParams(window.location.search);
        const sortBy = currentParams.get('sort_by');
        const sortOrder = currentParams.get('sort_order') || 'desc';

        // Update URL parameters
        const params = new URLSearchParams(window.location.search);

        if (sortBy === colName) {
          // Clicking same column: cycle through desc → asc → none
          if (sortOrder === 'desc') {
            // desc → asc
            console.log(`  ↑ Switching to ASC`);
            params.set('sort_by', colName);
            params.set('sort_order', 'asc');
          } else {
            // asc → none (remove sorting)
            console.log(`  ✕ Removing sort`);
            params.delete('sort_by');
            params.delete('sort_order');
          }
        } else {
          // Clicking different column: start with desc
          console.log(`  ↓ Starting with DESC`);
          params.set('sort_by', colName);
          params.set('sort_order', 'desc');
        }

        // Trigger data reload
        setSearchParams(params);
      };

      th._sortClickHandler = clickHandler;
      th.addEventListener('click', clickHandler);
    });

    // Initialize tooltips for metric columns (with summaries)
    if (gridColumns.metricSummaries) {
      // Start from index 2 (skip Operator Name, Total Calls)
      const startIndex = 2;

      gridColumns.metricSummaries.forEach((metricInfo, index) => {
        const thElement = thElements[startIndex + index];
        if (thElement && metricInfo.summary) {
          thElement.setAttribute('data-bs-toggle', 'tooltip');
          thElement.setAttribute('data-bs-placement', 'top');
          thElement.setAttribute('title', metricInfo.summary);
          thElement.style.borderBottom = '1px dotted #999';

          const tooltip = new Tooltip(thElement, {
            trigger: 'hover focus',
            delay: { show: 200, hide: 100 }
          });
          tooltipListRef.current.push(tooltip);
        }
      });
    }

    console.log('✅ Sorting initialized with', thElements.length, 'columns');
    return true;
  }, [getColumnName, setSearchParams, gridColumns.metricSummaries]);

  // Effect to set up MutationObserver for detecting Grid.js table changes
  useEffect(() => {
    const cardBody = cardBodyRef.current;
    if (!cardBody) return;

    // Initial setup with retry
    let attempts = 0;
    const maxAttempts = 10;

    const tryInit = () => {
      attempts++;
      if (initSortingAndTooltips()) {
        return;
      }
      if (attempts < maxAttempts) {
        initTimeoutRef.current = setTimeout(tryInit, 200);
      }
    };

    initTimeoutRef.current = setTimeout(tryInit, 100);

    // Set up MutationObserver to detect when Grid.js recreates the table
    observerRef.current = new MutationObserver((mutations) => {
      // Check if any mutation affected the table structure
      const tableAffected = mutations.some(mutation => {
        // Check if table was added/removed
        if (mutation.type === 'childList') {
          const hasTableChange = Array.from(mutation.addedNodes).some(node =>
            node.nodeType === 1 && (node.tagName === 'TABLE' || node.querySelector?.('table'))
          ) || Array.from(mutation.removedNodes).some(node =>
            node.nodeType === 1 && (node.tagName === 'TABLE' || node.querySelector?.('table'))
          );
          if (hasTableChange) return true;
        }
        // Check if thead was modified
        if (mutation.target.tagName === 'THEAD' || mutation.target.closest?.('thead')) {
          return true;
        }
        return false;
      });

      if (tableAffected) {
        // Debounce re-initialization
        if (initTimeoutRef.current) {
          clearTimeout(initTimeoutRef.current);
        }
        initTimeoutRef.current = setTimeout(() => {
          console.log('🔄 Table structure changed, re-initializing sorting...');
          initSortingAndTooltips();
        }, 100);
      }
    });

    observerRef.current.observe(cardBody, {
      childList: true,
      subtree: true,
      attributes: false
    });

    return () => {
      if (initTimeoutRef.current) {
        clearTimeout(initTimeoutRef.current);
      }
      if (observerRef.current) {
        observerRef.current.disconnect();
      }
      tooltipListRef.current.forEach(tooltip => {
        try { tooltip.dispose(); } catch (e) {}
      });
      // Remove click handlers on cleanup
      const table = cardBodyRef.current?.querySelector('table');
      if (table) {
        const thElements = table.querySelectorAll('thead th');
        thElements.forEach(th => {
          const handler = th._sortClickHandler;
          if (handler) {
            th.removeEventListener('click', handler);
            delete th._sortClickHandler;
          }
        });
      }
    };
  }, [initSortingAndTooltips]);

  // Re-initialize sorting when gridData changes (new data loaded)
  useEffect(() => {
    if (gridData.length > 0) {
      // Small delay to let Grid.js render
      const timer = setTimeout(() => {
        initSortingAndTooltips();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [gridData, initSortingAndTooltips]);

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

      {/* Refresh Button - Floating */}
      <button
        className="refresh-button-glassmorphism"
        onClick={() => fetchOperatorsAnalytics()}
        title={t('common.refresh') || 'Refresh'}
        style={{
          position: 'fixed',
          top: '85px',
          left: '170px',
          zIndex: 1040,
          width: '65px',
          height: '65px',
          borderRadius: '50%',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: 'rgba(255, 255, 255, 0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)'
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="25" height="26" viewBox="0 0 25 26" fill="none">
          <path d="M23.4466 16.45C21.9815 21.1155 17.623 24.5 12.4733 24.5C7.3236 24.5 2.9651 21.1155 1.5 16.45V23.35M23.4466 2.65V9.55C21.9815 4.88445 17.623 1.5 12.4733 1.5C7.3236 1.5 2.9651 4.88445 1.5 9.55" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {/* Filter Button - Floating */}
      <button
        className="filter-button-glassmorphism"
        onClick={toggleColumnsDropdown}
        title={t('common.filter') || 'Filter'}
        style={{
          position: 'fixed',
          top: '85px',
          left: '250px',
          zIndex: 1040,
          height: '65px',
          minWidth: '160px',
          padding: '0 24px',
          borderRadius: '50px',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: '#787B84',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '12px',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)',
          fontSize: 'var(--font-size-lg)',
          fontWeight: '600'
        }}
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="31" height="16" viewBox="0 0 31 16" fill="none">
          <path fillRule="evenodd" clipRule="evenodd" d="M0 1.37778C0 1.01237 0.181448 0.661925 0.504427 0.403542C0.827406 0.145159 1.26546 0 1.72222 0H29.2778C29.7345 0 30.1726 0.145159 30.4956 0.403542C30.8186 0.661925 31 1.01237 31 1.37778C31 1.74319 30.8186 2.09363 30.4956 2.35201C30.1726 2.6104 29.7345 2.75556 29.2778 2.75556H1.72222C1.26546 2.75556 0.827406 2.6104 0.504427 2.35201C0.181448 2.09363 0 1.74319 0 1.37778ZM3.44444 7.57778C3.44444 7.21237 3.62589 6.86193 3.94887 6.60354C4.27185 6.34516 4.7099 6.2 5.16667 6.2H25.8333C26.2901 6.2 26.7281 6.34516 27.0511 6.60354C27.3741 6.86193 27.5556 7.21237 27.5556 7.57778C27.5556 7.94319 27.3741 8.29363 27.0511 8.55201C26.7281 8.8104 26.2901 8.95556 25.8333 8.95556H5.16667C4.7099 8.95556 4.27185 8.8104 3.94887 8.55201C3.62589 8.29363 3.44444 7.94319 3.44444 7.57778ZM8.61111 13.7778C8.61111 13.4124 8.79256 13.0619 9.11554 12.8035C9.43852 12.5452 9.87657 12.4 10.3333 12.4H20.6667C21.1234 12.4 21.5615 12.5452 21.8845 12.8035C22.2074 13.0619 22.3889 13.4124 22.3889 13.7778C22.3889 14.1432 22.2074 14.4936 21.8845 14.752C21.5615 15.0104 21.1234 15.1556 20.6667 15.1556H10.3333C9.87657 15.1556 9.43852 15.0104 9.11554 14.752C8.79256 14.4936 8.61111 14.1432 8.61111 13.7778Z" fill="#787B84"/>
        </svg>
        <span>{t('common.filter') || 'ФИЛЬТР'}</span>
        <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
          <path d="M1 1.5L6 6.5L11 1.5" stroke="#787B84" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      {/* Add Operator Button - Floating */}
      <button
        className="add-operator-button-glassmorphism"
        onClick={() => setShowCreateModal(true)}
        title={t('operatorManagement.addOperator', 'Add Operator')}
        style={{
          position: 'fixed',
          top: '85px',
          left: '460px',
          zIndex: 1040,
          width: '65px',
          height: '65px',
          borderRadius: '50%',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: '#BEFF1D',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)'
        }}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </button>

      {/* Clear Filter Button - Floating (show if filters active) */}
      {(() => {
        const params = Array.from(searchParams.keys());
        return params.length > 0 && !(params.length === 1 && params[0] === 'page' && searchParams.get('page') === '1');
      })() && (
        <button
          className="clear-filter-button-glassmorphism"
          onClick={handleResetFilters}
          title={t('filters.clearFilters') || 'Clear filters'}
          style={{
            position: 'fixed',
            top: '85px',
            right: '200px',
            zIndex: 1040,
            width: '65px',
            height: '65px',
            borderRadius: '50%',
            background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            color: 'rgba(255, 255, 255, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            backdropFilter: 'blur(7.5px)',
            WebkitBackdropFilter: 'blur(7.5px)',
            boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)'
          }}
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="22" height="24" viewBox="0 0 22 24" fill="none">
            <path d="M20.2618 3.57562C20.5779 3.57562 20.8811 3.70119 21.1046 3.92471C21.3281 4.14823 21.4537 4.45138 21.4537 4.76749C21.4537 5.08359 21.3281 5.38675 21.1046 5.61027C20.8811 5.83379 20.5779 5.95936 20.2618 5.95936H19.07L19.0664 6.04398L17.9544 21.6229C17.9116 22.2243 17.6424 22.7872 17.2012 23.1981C16.76 23.609 16.1795 23.8375 15.5766 23.8374H5.87593C5.27301 23.8375 4.69248 23.609 4.25127 23.1981C3.81006 22.7872 3.54095 22.2243 3.49814 21.6229L2.38613 6.04517L2.38374 5.95936H1.19187C0.875768 5.95936 0.57261 5.83379 0.349091 5.61027C0.125572 5.38675 0 5.08359 0 4.76749C0 4.45138 0.125572 4.14823 0.349091 3.92471C0.57261 3.70119 0.875768 3.57562 1.19187 3.57562H20.2618ZM13.1106 0C13.4267 0 13.7299 0.125572 13.9534 0.349091C14.1769 0.57261 14.3025 0.875768 14.3025 1.19187C14.3025 1.50798 14.1769 1.81113 13.9534 2.03465C13.7299 2.25817 13.4267 2.38374 13.1106 2.38374H8.3431C8.027 2.38374 7.72384 2.25817 7.50032 2.03465C7.2768 1.81113 7.15123 1.50798 7.15123 1.19187C7.15123 0.875768 7.2768 0.57261 7.50032 0.349091C7.72384 0.125572 8.027 0 8.3431 0H13.1106Z" fill="white"/>
          </svg>
        </button>
      )}

      {/* Export Button - Floating */}
      <button
        className="export-button-glassmorphism"
        onClick={handleExport}
        title={t('common.export')}
        style={{
          position: 'fixed',
          top: '85px',
          right: '120px',
          zIndex: 1040,
          width: '65px',
          height: '65px',
          borderRadius: '50%',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          color: 'rgba(255, 255, 255, 0.8)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          backdropFilter: 'blur(7.5px)',
          WebkitBackdropFilter: 'blur(7.5px)',
          boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)'
        }}
      >
        <svg width="24" height="24" viewBox="71 63 18 26" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M71 87.1914C71 86.8267 71.145 86.477 71.403 86.2191C71.661 85.9613 72.011 85.8164 72.3759 85.8164H87.969C88.3339 85.8164 88.6838 85.9613 88.9418 86.2191C89.1999 86.477 89.3448 86.8267 89.3448 87.1914C89.3448 87.5561 89.1999 87.9058 88.9418 88.1637C88.6838 88.4215 88.3339 88.5664 87.969 88.5664H72.3759C72.011 88.5664 71.661 88.4215 71.403 88.1637C71.145 87.9058 71 87.5561 71 87.1914Z" fill="white"/>
          <path d="M73.2729 77.3453C73.1377 77.2194 73.0293 77.0676 72.9541 76.8989C72.8789 76.7303 72.8384 76.5482 72.8352 76.3636C72.8319 76.1789 72.8659 75.9956 72.9351 75.8243C73.0043 75.6531 73.1073 75.4976 73.2379 75.367C73.3686 75.2365 73.5242 75.1335 73.6955 75.0644C73.8669 74.9952 74.0504 74.9613 74.2351 74.9645C74.4198 74.9678 74.602 75.0082 74.7708 75.0833C74.9396 75.1585 75.0915 75.2668 75.2174 75.4019L79.29 79.4719V65.3736C79.29 65.0089 79.4349 64.6592 79.6929 64.4013C79.951 64.1435 80.3009 63.9986 80.6658 63.9986C81.0307 63.9986 81.3807 64.1435 81.6387 64.4013C81.8967 64.6592 82.0417 65.0089 82.0417 65.3736V79.4719L86.1142 75.4019C86.2402 75.2668 86.3921 75.1585 86.5609 75.0833C86.7296 75.0082 86.9118 74.9678 87.0966 74.9645C87.2813 74.9613 87.4648 74.9952 87.6361 75.0644C87.8074 75.1335 87.9631 75.2365 88.0937 75.367C88.2244 75.4976 88.3274 75.6531 88.3966 75.8243C88.4658 75.9956 88.4997 76.1789 88.4965 76.3636C88.4932 76.5482 88.4528 76.7303 88.3776 76.8989C88.3024 77.0676 88.194 77.2194 88.0588 77.3453L81.6381 83.7619C81.3801 84.0194 81.0304 84.1641 80.6658 84.1641C80.3012 84.1641 79.9515 84.0194 79.6936 83.7619L73.2729 77.3453Z" fill="white"/>
        </svg>
      </button>

      <Card style={{ marginTop: '60px', marginBottom: '0', background: 'transparent', border: 'none', boxShadow: 'none' }}>
        <CardHeader style={{ background: 'transparent', border: 'none', padding: '0', marginBottom: '0', marginTop: isMobile ? '320px' : '80px' }}>
          <p className="text-muted mb-0">
            {t('operators.total')}: {operatorsData.length} {t('operators.operators')}
          </p>
        </CardHeader>
        <CardBody ref={cardBodyRef} style={{ background: 'transparent', padding: '0', marginBottom: '0' }}>
          {console.log('🎨 Operators render check:', { operatorsDataLength: operatorsData.length, gridDataLength: gridData.length, gridColumnsLength: gridColumns.length })}
          {operatorsData.length > 0 ? (
            <>
              {isMobile ? (
                /* Mobile Card View */
                <div className="operators-mobile-view" style={{ marginBottom: '0', paddingBottom: '0' }}>
                  {filteredOperators.map((operator) => (
                    <OperatorCard
                      key={operator.operator_name}
                      operator={operator}
                      activeFilters={activeFilters}
                      managedOperator={managedOperators.find(m => m.name === operator.operator_name)}
                      onEdit={handleEdit}
                      onDelete={handleDelete}
                    />
                  ))}
                </div>
              ) : (
                /* Desktop Table View */
                <div style={{ marginBottom: '0', paddingBottom: '0' }}>
                  <MemoizedGrid
                    gridKey={`${i18n.language}-${operatorsData.length}-${hiddenColumns}`}
                    columns={gridColumns}
                    data={gridData}
                  />
                </div>
              )}
            </>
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
          padding: 4px 10px !important;
          text-align: left !important;
          vertical-align: middle !important;
          height: 38px !important;
          max-height: 38px !important;
        }
        .gridjs-table th {
          padding: 6px 10px !important;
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
        .add-operator-button-glassmorphism {
          display: flex !important;
        }
        @media (max-width: 576px) {
          .add-operator-button-glassmorphism {
            display: none !important;
          }
        }
      `}</style>

      {/* Operator CRUD Modals */}
      <CreateOperatorModal
        show={showCreateModal}
        onHide={() => setShowCreateModal(false)}
        onSuccess={handleCrudSuccess}
      />
      <EditOperatorModal
        show={showEditModal}
        onHide={() => { setShowEditModal(false); setSelectedOperator(null); }}
        operator={selectedOperator}
        onSuccess={handleCrudSuccess}
      />
    </>
  );
};

export default OperatorsTable;
