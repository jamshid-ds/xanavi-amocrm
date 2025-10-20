import { useState, useCallback } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { Button, Form } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getColumns } from '@/services/api';
import { useEffect } from 'react';
import ColumnsDropdown from '@/app/(admin)/calls/components/ColumnsDropdown';
import TimeFilterDropdown from '@/app/(admin)/calls/components/TimeFilterDropdown';

const CallsFilters = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [columns, setColumns] = useState([]);
  const [showColumnsDropdown, setShowColumnsDropdown] = useState(false);
  const [showTimeFilterDropdown, setShowTimeFilterDropdown] = useState(false);
  const [columnsButtonRef, setColumnsButtonRef] = useState(null);
  const [timeFilterButtonRef, setTimeFilterButtonRef] = useState(null);
  const [activeFilters, setActiveFilters] = useState(null);

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const timeFilter = searchParams.get('time_filter') || 'all_time';
  const hiddenColumns = searchParams.get('hidden_columns') || '';

  // Fetch columns
  useEffect(() => {
    const fetchColumns = async () => {
      try {
        const columnsData = await getColumns();
        setColumns(columnsData.filter(col => col.is_active));
      } catch (error) {
        console.error('Error fetching columns:', error);
      }
    };
    fetchColumns();
  }, []);

  // Initialize activeFilters from URL when columns are loaded
  useEffect(() => {
    if (columns.length > 0 && hiddenColumns) {
      const hiddenList = hiddenColumns.split(',').filter(Boolean);
      const columnVisibility = {};

      // Set all columns to visible by default
      columns.forEach(col => {
        columnVisibility[col.column_name] = true;
      });

      // Set static columns to visible
      columnVisibility['id'] = true;
      columnVisibility['phone_number'] = true;
      columnVisibility['creation_date'] = true;
      columnVisibility['transcription'] = true;

      // Set hidden columns to false
      hiddenList.forEach(colName => {
        columnVisibility[colName] = false;
      });

      setActiveFilters({ columnVisibility });
    }
  }, [columns, hiddenColumns]);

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

  // Handle columns filter apply
  const handleApplyColumnsFilter = (filters) => {
    setActiveFilters(filters);

    const updates = {};

    // Update columns visibility to URL if provided
    if (filters.columnVisibility) {
      // Get list of hidden columns
      const hiddenList = Object.entries(filters.columnVisibility)
        .filter(([_, isVisible]) => isVisible === false)
        .map(([colName, _]) => colName);

      // If there are hidden columns, add to URL, otherwise remove param
      updates.hidden_columns = hiddenList.length > 0 ? hiddenList.join(',') : null;
    }

    updateURLParams(updates);
  };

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

  // Get quick filter label
  const getQuickFilterLabel = (key) => {
    const labels = {
      'today': t('timeFilters.today'),
      'yesterday': t('timeFilters.yesterday'),
      'this_week': t('timeFilters.thisWeek'),
      'last_week': t('timeFilters.lastWeek'),
      'this_month': t('timeFilters.thisMonth'),
      'last_month': t('timeFilters.lastMonth'),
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
    <div className="d-flex align-items-center gap-2">
      {/* Search */}
      <div style={{ width: '250px' }}>
        <Form.Control
          type="search"
          placeholder={t('common.search') || 'Search calls...'}
          value={searchQuery}
          onChange={(e) => handleSearch(e.target.value)}
          size="sm"
          style={{
            backgroundColor: 'var(--bs-body-bg)',
            border: '1px solid var(--bs-border-color)',
            color: 'var(--bs-body-color)'
          }}
        />
      </div>

      {/* Columns button */}
      <Button
        variant="outline-secondary"
        size="sm"
        onClick={(event) => {
          setColumnsButtonRef(event.currentTarget);
          setShowColumnsDropdown(true);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        <IconifyIcon icon="mingcute:inbox-line" width={16} height={16} />
        Columns
      </Button>

      {/* Time filter button */}
      <Button
        variant="outline-secondary"
        size="sm"
        onClick={(event) => {
          setTimeFilterButtonRef(event.currentTarget);
          setShowTimeFilterDropdown(true);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px'
        }}
      >
        <IconifyIcon icon="solar:calendar-outline" width={16} height={16} />
        {getQuickFilterLabel(timeFilter)}
      </Button>

      {/* Columns Dropdown */}
      <ColumnsDropdown
        show={showColumnsDropdown}
        onClose={() => setShowColumnsDropdown(false)}
        anchorEl={columnsButtonRef}
        columns={columns}
        onApplyFilter={handleApplyColumnsFilter}
        initialColumnVisibility={activeFilters?.columnVisibility}
      />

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
