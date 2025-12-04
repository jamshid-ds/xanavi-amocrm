import { useState, useCallback, useEffect, useRef } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { Form } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import TimeFilterDropdown from '@/app/(admin)/calls/components/TimeFilterDropdown';
import SearchIcon from '@/components/icons/SearchIcon';
import CalendarIcon from '@/components/icons/CalendarIcon';
import './TimeFilterButton.css';

const ObjectionsFilters = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [showTimeFilterDropdown, setShowTimeFilterDropdown] = useState(false);
  const [timeFilterButtonRef, setTimeFilterButtonRef] = useState(null);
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

    if (filters.dateMode) {
      if (filters.dateMode === 'custom' && filters.dateRange) {
        updates.time_filter = 'custom';
        updates.start_date = Math.floor(filters.dateRange.start.getTime() / 1000);
        updates.end_date = Math.floor(filters.dateRange.end.getTime() / 1000);
      } else {
        updates.time_filter = filters.dateMode;
        // Remove custom date params if not custom
        updates.start_date = null;
        updates.end_date = null;
      }
    }

    updateURLParams(updates);
  };

  // Helper function to get date range from time filter
  const getDateRangeFromFilter = (filterKey) => {
    const now = new Date();

    switch (filterKey) {
      case 'today':
        const last24Hours = new Date(now);
        last24Hours.setHours(last24Hours.getHours() - 24);
        return { start: last24Hours, end: now };
      case 'this_week':
        const weekStart = new Date(now);
        weekStart.setDate(weekStart.getDate() - 7);
        return { start: weekStart, end: now };
      case 'this_month':
        const monthStart = new Date(now);
        monthStart.setDate(monthStart.getDate() - 30);
        return { start: monthStart, end: now };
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
      'this_week': t('timeFilters.thisWeek'),
      'this_month': t('timeFilters.thisMonth'),
      'this_year': t('timeFilters.thisYear'),
      'all_time': t('timeFilters.allTime'),
      'custom': t('timeFilters.custom')
    };
    return labels[key] || t('timeFilters.allTime');
  };

  // Only show on /objections page
  if (location.pathname !== '/objections') {
    return null;
  }

  return (
    <div className="d-flex align-items-center gap-2 objections-filters-wrapper">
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

export default ObjectionsFilters;
