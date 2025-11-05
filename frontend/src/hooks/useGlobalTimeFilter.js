import { useSearchParams } from 'react-router-dom';
import { useEffect, useMemo } from 'react';

const TIME_FILTER_KEY = 'xanavi_global_time_filter';
const DATE_RANGE_KEY = 'xanavi_global_date_range';

/**
 * Global time filter hook
 * Syncs time_filter, start_date, end_date between localStorage and URL params across all pages
 * Persists until user explicitly clears it
 */
export const useGlobalTimeFilter = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  // Get time_filter from URL or localStorage
  const timeFilter = (() => {
    const urlFilter = searchParams.get('time_filter');
    if (urlFilter) {
      // URL has priority - save to localStorage
      localStorage.setItem(TIME_FILTER_KEY, urlFilter);

      // If custom filter, also save date range
      if (urlFilter === 'custom') {
        const startDate = searchParams.get('start_date');
        const endDate = searchParams.get('end_date');
        if (startDate && endDate) {
          localStorage.setItem(DATE_RANGE_KEY, JSON.stringify({ startDate, endDate }));
        }
      }

      return urlFilter;
    }

    // Check localStorage
    const savedFilter = localStorage.getItem(TIME_FILTER_KEY);
    return savedFilter || 'all_time';
  })();

  // Get date range values from URL or localStorage
  const getDateRangeValues = () => {
    if (timeFilter !== 'custom') return { startDate: null, endDate: null };

    // Priority 1: URL params
    const urlStart = searchParams.get('start_date');
    const urlEnd = searchParams.get('end_date');
    if (urlStart && urlEnd) {
      return { startDate: urlStart, endDate: urlEnd };
    }

    // Priority 2: localStorage (for initial load before URL is synced)
    try {
      const saved = localStorage.getItem(DATE_RANGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return { startDate: parsed.startDate, endDate: parsed.endDate };
      }
    } catch {
      // Ignore parse errors
    }

    return { startDate: null, endDate: null };
  };

  const { startDate: startDateValue, endDate: endDateValue } = getDateRangeValues();

  // Memoize dateRange based on actual values to prevent unnecessary re-renders
  const dateRange = useMemo(() => {
    if (timeFilter !== 'custom' || !startDateValue || !endDateValue) return null;
    return { startDate: startDateValue, endDate: endDateValue };
  }, [timeFilter, startDateValue, endDateValue]);

  // Sync URL with localStorage on mount
  useEffect(() => {
    const urlFilter = searchParams.get('time_filter');
    const savedFilter = localStorage.getItem(TIME_FILTER_KEY);

    // If no URL filter but have saved filter, set it in URL
    if (!urlFilter && savedFilter && savedFilter !== 'all_time') {
      const params = new URLSearchParams(searchParams);
      params.set('time_filter', savedFilter);

      // If custom filter, also restore date range
      if (savedFilter === 'custom') {
        try {
          const savedRange = localStorage.getItem(DATE_RANGE_KEY);
          if (savedRange) {
            const { startDate, endDate } = JSON.parse(savedRange);
            params.set('start_date', startDate);
            params.set('end_date', endDate);
          }
        } catch (e) {
          // Invalid saved range, ignore
        }
      }

      setSearchParams(params, { replace: true });
    }
  }, []); // Only on mount

  // Set time filter (updates both localStorage and URL)
  const setTimeFilter = (newFilter, customDateRange = null) => {
    const params = new URLSearchParams(searchParams);

    if (newFilter === 'all_time') {
      // Remove filter and date range
      params.delete('time_filter');
      params.delete('start_date');
      params.delete('end_date');
      localStorage.removeItem(TIME_FILTER_KEY);
      localStorage.removeItem(DATE_RANGE_KEY);
    } else {
      params.set('time_filter', newFilter);
      localStorage.setItem(TIME_FILTER_KEY, newFilter);

      // If custom filter with date range
      if (newFilter === 'custom' && customDateRange) {
        params.set('start_date', customDateRange.startDate);
        params.set('end_date', customDateRange.endDate);
        localStorage.setItem(DATE_RANGE_KEY, JSON.stringify(customDateRange));
      } else {
        // Clear date range for non-custom filters
        params.delete('start_date');
        params.delete('end_date');
        localStorage.removeItem(DATE_RANGE_KEY);
      }
    }

    setSearchParams(params);
  };

  // Clear time filter
  const clearTimeFilter = () => {
    const params = new URLSearchParams(searchParams);
    params.delete('time_filter');
    params.delete('start_date');
    params.delete('end_date');
    localStorage.removeItem(TIME_FILTER_KEY);
    localStorage.removeItem(DATE_RANGE_KEY);
    setSearchParams(params);
  };

  return {
    timeFilter,
    dateRange,
    setTimeFilter,
    clearTimeFilter
  };
};

export default useGlobalTimeFilter;
