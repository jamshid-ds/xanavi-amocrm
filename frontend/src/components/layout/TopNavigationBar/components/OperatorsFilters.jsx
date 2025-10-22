import { useState, useCallback, useEffect } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { Button, Form } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import TimeFilterDropdown from '@/app/(admin)/calls/components/TimeFilterDropdown';

const OperatorsFilters = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showTimeFilterDropdown, setShowTimeFilterDropdown] = useState(false);
  const [timeFilterButtonRef, setTimeFilterButtonRef] = useState(null);

  // Read filters from URL
  const searchQuery = searchParams.get('search') || '';
  const timeFilter = searchParams.get('time_filter') || 'all_time';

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
    updateURLParams({ search: query });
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
      } else {
        // For quick filters (today, yesterday, etc.), just use time_filter
        updates.time_filter = filters.dateMode;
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

  // Only show on /operators page
  if (location.pathname !== '/operators') {
    return null;
  }

  return (
    <div className="d-flex align-items-center gap-2">
      {/* Search */}
      <div style={{ width: '250px' }}>
        <Form.Control
          type="search"
          placeholder={t('operators.searchPlaceholder') || 'Search operators...'}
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

export default OperatorsFilters;
