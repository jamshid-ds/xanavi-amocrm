import { useState, useCallback, useEffect } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { Button, Form } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import TimeFilterDropdown from '@/app/(admin)/calls/components/TimeFilterDropdown';
import ColumnsDropdown from '@/app/(admin)/calls/components/ColumnsDropdown';
import { getColumns, getOperators } from '@/services/api';
import SearchIcon from '@/components/icons/SearchIcon';
import CalendarIcon from '@/components/icons/CalendarIcon';
import './TimeFilterButton.css';

const CallsFilters = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showTimeFilterDropdown, setShowTimeFilterDropdown] = useState(false);
  const [timeFilterButtonRef, setTimeFilterButtonRef] = useState(null);

  // Columns dropdown state
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
  const [columnsAnchorEl, setColumnsAnchorEl] = useState(null);
  const [columns, setColumns] = useState([]);
  const [operators, setOperators] = useState([]);
  const [windowWidth, setWindowWidth] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const timeFilter = searchParams.get('time_filter') || 'all_time';

  // Window resize handler
  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isMobile = windowWidth <= 576;

  // Fetch columns and operators for filter dropdown (only on mobile)
  useEffect(() => {
    const fetchColumnsAndOperators = async () => {
      try {
        const [columnsData, operatorsData] = await Promise.all([
          getColumns(),
          getOperators()
        ]);
        setColumns(columnsData.filter(col => col.is_active));
        setOperators(operatorsData);
      } catch (error) {
        console.error('Error fetching columns/operators:', error);
      }
    };

    if (location.pathname === '/calls' && isMobile) {
      fetchColumnsAndOperators();
    }
  }, [location.pathname, isMobile]);

  // Toggle columns dropdown
  const toggleColumnsDropdown = (event) => {
    setColumnsAnchorEl(event.currentTarget);
    setShowColumnsDropdown(!showColumnsDropdown);
  };

  // Handle columns filter apply (same as desktop CallsTable)
  const handleApplyColumnsFilter = (filters) => {
    // Save hidden columns to URL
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

    // Save column filters to URL
    if (filters.columnFilters && Object.keys(filters.columnFilters).length > 0) {
      params.set('column_filters', JSON.stringify(filters.columnFilters));
    } else {
      params.delete('column_filters');
    }

    // Save source types
    if (filters.sourceTypes) {
      const selectedSources = Object.entries(filters.sourceTypes)
        .filter(([_, selected]) => selected)
        .map(([type, _]) => type)
        .join(',');
      if (selectedSources) {
        params.set('source_types', selectedSources);
      } else {
        params.delete('source_types');
      }
    }

    setSearchParams(params);
  };

  // Get initial filter values from URL
  const getInitialFilters = () => {
    const columnVisibility = {};
    const hiddenColumns = searchParams.get('hidden_columns')?.split(',') || [];

    // Column filters
    let columnFilters = {};
    try {
      const columnFiltersParam = searchParams.get('column_filters');
      if (columnFiltersParam) {
        columnFilters = JSON.parse(columnFiltersParam);
      }
    } catch (e) {
      console.error('Error parsing column_filters:', e);
    }

    // Source types
    const sourceTypes = {};
    const sourceTypesParam = searchParams.get('source_types');
    if (sourceTypesParam) {
      sourceTypesParam.split(',').forEach(type => {
        sourceTypes[type] = true;
      });
    }

    return { columnVisibility, columnFilters, sourceTypes };
  };

  // Update URL parameters
  const updateURLParams = useCallback((updates) => {
    setSearchParams(prev => {
      const newParams = new URLSearchParams(prev);

      Object.entries(updates).forEach(([key, value]) => {
        if (value === null || value === undefined || value === '') {
          newParams.delete(key);
        } else {
          newParams.set(key, String(value));
        }
      });

      return newParams;
    });
  }, [setSearchParams]);

  // Handle search
  const handleSearch = useCallback((query) => {
    updateURLParams({ search: query, page: 1 });
  }, [updateURLParams]);

  // Handle time filter apply
  const handleApplyTimeFilter = (filters) => {
    const updates = {};

    // Update time_filter URL param if dateMode is provided
    if (filters.dateMode) {
      if (filters.dateMode === 'custom' && filters.dateRange) {
        // For custom date range, use start_date and end_date params
        updates.time_filter = 'custom';
        updates.start_date = Math.floor(filters.dateRange.start.getTime() / 1000);
        updates.end_date = Math.floor(filters.dateRange.end.getTime() / 1000);
        updates.page = 1;
      } else {
        // For quick filters (today, yesterday, etc.), just use time_filter
        updates.time_filter = filters.dateMode;
        updates.page = 1;
      }
    }

    updateURLParams(updates);
  };

  // Helper function to get date range from time filter
  const getDateRangeFromFilter = (filterKey) => {
    const now = new Date();

    switch (filterKey) {
      case 'today':
        // Last 24 hours from current time
        const last24Hours = new Date(now);
        last24Hours.setHours(last24Hours.getHours() - 24);
        return { start: last24Hours, end: now };
      case 'this_week':
        // Last 7 days from current time
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        return { start: weekStart, end: now };
      case 'this_month':
        // Last 30 days from current time
        const monthStart = new Date(now);
        monthStart.setDate(monthStart.getDate() - 30);
        return { start: monthStart, end: now };
      case 'this_year':
        // Last 365 days from current time
        const yearStart = new Date(now);
        yearStart.setDate(yearStart.getDate() - 365);
        return { start: yearStart, end: now };
      case 'all_time':
      default:
        return null;
    }
  };

  // Get quick filter label
  const getQuickFilterLabel = (key) => {
    const labels = {
      'today': t('timeFilters.today'),
      'this_week': t('timeFilters.thisWeek'),
      'this_month': t('timeFilters.thisMonth'),
      'this_year': t('timeFilters.thisYear'),
      'all_time': t('timeFilters.allTime'),
      'custom': t('timeFilters.custom')
    };
    return labels[key] || t('timeFilters.allTime');
  };

  // Only show on /calls page
  if (location.pathname !== '/calls') {
    return null;
  }

  return (
    <div className="d-flex align-items-center gap-2 calls-filters-wrapper">
      {/* Search */}
      <div className="search-container">
        <SearchIcon />
        <Form.Control
          type="search"
          placeholder={t('common.search')}
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          size="sm"
          style={{ fontSize: '15px' }}
        />
      </div>

      {/* Filter Button - Only on mobile, same as desktop */}
      {isMobile && (
        <button
          ref={columnsAnchorEl}
          className="filter-button-mobile"
          onClick={toggleColumnsDropdown}
          title={t("common.filter") || "Filter"}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="14"
            viewBox="0 0 31 16"
            fill="none"
            style={{
              width: '24px',
              height: '14px',
              minWidth: '24px',
              minHeight: '14px',
              position: 'static',
              transform: 'none',
              flexShrink: 0
            }}
          >
            <path
              fillRule="evenodd"
              clipRule="evenodd"
              d="M0 1.37778C0 1.01237 0.181448 0.661925 0.504427 0.403542C0.827406 0.145159 1.26546 0 1.72222 0H29.2778C29.7345 0 30.1726 0.145159 30.4956 0.403542C30.8186 0.661925 31 1.37778C31 1.74319 30.8186 2.09363 30.4956 2.35201C30.1726 2.6104 29.7345 2.75556 29.2778 2.75556H1.72222C1.26546 2.75556 0.827406 2.6104 0.504427 2.35201C0.181448 2.09363 0 1.74319 0 1.37778ZM3.44444 7.57778C3.44444 7.21237 3.62589 6.86193 3.94887 6.60354C4.27185 6.34516 4.7099 6.2 5.16667 6.2H25.8333C26.2901 6.2 26.7281 6.34516 27.0511 6.60354C27.3741 6.86193 27.5556 7.21237 27.5556 7.57778C27.5556 7.94319 27.3741 8.29363 27.0511 8.55201C26.7281 8.8104 26.2901 8.95556 25.8333 8.95556H5.16667C4.7099 8.95556 4.27185 8.8104 3.94887 8.55201C3.62589 8.29363 3.44444 7.94319 3.44444 7.57778ZM8.61111 13.7778C8.61111 13.4124 8.79256 13.0619 9.11554 12.8035C9.43852 12.5452 9.87657 12.4 10.3333 12.4H20.6667C21.1234 12.4 21.5615 12.5452 21.8845 12.8035C22.2074 13.0619 22.3889 13.4124 22.3889 13.7778C22.3889 14.1432 22.2074 14.4936 21.8845 14.752C21.5615 15.0104 21.1234 15.1556 20.6667 15.1556H10.3333C9.87657 15.1556 9.43852 15.0104 9.11554 14.752C8.79256 14.4936 8.61111 14.1432 8.61111 13.7778Z"
              fill="#787B84"
            />
          </svg>
          <span style={{ fontSize: '15px' }}>{t("common.filter") || "ФИЛЬТР"}</span>
          <svg
            width="12"
            height="8"
            viewBox="0 0 12 8"
            fill="none"
            style={{
              width: '12px',
              height: '8px',
              minWidth: '12px',
              minHeight: '8px',
              position: 'static',
              transform: 'none',
              flexShrink: 0
            }}
          >
            <path
              d="M1 1.5L6 6.5L11 1.5"
              stroke="#787B84"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      )}

      {/* Time filter button */}
      <button
        className="btn btn-outline-secondary time-filter-button-large"
        onClick={(event) => {
          setTimeFilterButtonRef(event.currentTarget);
          setShowTimeFilterDropdown(true);
        }}
      >
        <CalendarIcon />
        <span>{getQuickFilterLabel(timeFilter)}</span>
      </button>

      {/* Columns Dropdown - only on mobile */}
      {isMobile && (
        <ColumnsDropdown
          show={showColumnsDropdown}
          onClose={() => setShowColumnsDropdown(false)}
          anchorEl={columnsAnchorEl}
          columns={columns}
          operators={operators}
          onApplyFilter={handleApplyColumnsFilter}
          initialColumnVisibility={getInitialFilters().columnVisibility}
          initialColumnFilters={getInitialFilters().columnFilters}
          initialSourceTypes={getInitialFilters().sourceTypes}
        />
      )}

      {/* Time Filter Dropdown */}
      <TimeFilterDropdown
        show={showTimeFilterDropdown}
        onClose={() => setShowTimeFilterDropdown(false)}
        anchorEl={timeFilterButtonRef}
        onApplyFilter={handleApplyTimeFilter}
        currentTimeFilter={timeFilter}
        currentDateRange={(() => {
          if (timeFilter === 'custom' && searchParams.get('start_date') && searchParams.get('end_date')) {
            const startDate = new Date(parseInt(searchParams.get('start_date')) * 1000);
            const endDate = new Date(parseInt(searchParams.get('end_date')) * 1000);
            // Validate dates
            if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime())) {
              return { start: startDate, end: endDate };
            }
          }
          return getDateRangeFromFilter(timeFilter);
        })()}
      />
    </div>
  );
};

export default CallsFilters;
