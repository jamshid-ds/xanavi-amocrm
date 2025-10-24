import { useState, useRef, useEffect } from 'react';
import { DateRange } from 'react-date-range';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';
import './FilterDropdown.css';

// Import date-fns locales for calendar
import { enUS, ru } from 'date-fns/locale';

const TimeFilterDropdown = ({ show, onClose, anchorEl, onApplyFilter, currentTimeFilter = 'all_time', currentDateRange = null }) => {
  const { t, i18n } = useTranslation();
  const dropdownRef = useRef(null);
  const quickFiltersSubmenuRef = useRef(null);

  // Timeout refs for cleanup
  const quickFiltersTimeoutRef = useRef(null);

  // Map i18n language to date-fns locale
  const getDateLocale = () => {
    const localeMap = {
      'en': enUS,
      'ru': ru,
      'uz': ru  // Use Russian locale for Uzbek as date-fns doesn't have Uzbek locale
    };
    return localeMap[i18n.language] || enUS;
  };

  const [showQuickFilters, setShowQuickFilters] = useState(false);

  const clearQuickFiltersTimeout = () => {
    if (quickFiltersTimeoutRef.current) {
      clearTimeout(quickFiltersTimeoutRef.current);
      quickFiltersTimeoutRef.current = null;
    }
  };

  // Date range state - initialize with current range if provided
  const getInitialDateRange = () => {
    if (currentDateRange?.start && currentDateRange?.end) {
      const startDate = currentDateRange.start;
      const endDate = currentDateRange.end;
      // Validate dates
      if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime())) {
        return [{
          startDate: startDate,
          endDate: endDate,
          key: 'selection'
        }];
      }
    }
    // Default to current date if invalid or not provided
    return [{
      startDate: new Date(),
      endDate: new Date(),
      key: 'selection'
    }];
  };

  const [dateRange, setDateRange] = useState(getInitialDateRange());

  // Update dateRange when currentDateRange prop changes
  useEffect(() => {
    if (currentDateRange && currentDateRange.start && currentDateRange.end) {
      // Validate dates before setting
      const startDate = currentDateRange.start;
      const endDate = currentDateRange.end;

      if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime())) {
        setDateRange([{
          startDate: startDate,
          endDate: endDate,
          key: 'selection'
        }]);
      }
    }
  }, [currentDateRange]);

  // Quick filter labels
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

  // Quick filters list
  const quickFilters = [
    { key: 'all_time', label: t('timeFilters.allTime') },
    { key: 'today', label: t('timeFilters.today') },
    { key: 'yesterday', label: t('timeFilters.yesterday') },
    { key: 'this_week', label: t('timeFilters.thisWeek') },
    { key: 'last_week', label: t('timeFilters.lastWeek') },
    { key: 'this_month', label: t('timeFilters.thisMonth') },
    { key: 'last_month', label: t('timeFilters.lastMonth') },
    { key: 'this_year', label: t('timeFilters.thisYear') }
  ];

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  };

  // Handle quick filter click
  const handleQuickFilterClick = (filterKey) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let start = today;
    let end = now;

    switch (filterKey) {
      case 'today':
        start = today;
        end = now;
        break;
      case 'yesterday':
        start = new Date(today);
        start.setDate(start.getDate() - 1);
        end = new Date(today);
        break;
      case 'this_week':
        start = new Date(now);
        start.setDate(start.getDate() - 7);
        end = now;
        break;
      case 'last_week':
        end = new Date(now);
        end.setDate(end.getDate() - 7);
        start = new Date(end);
        start.setDate(start.getDate() - 7);
        break;
      case 'this_month':
        start = new Date(now);
        start.setDate(start.getDate() - 30);
        end = now;
        break;
      case 'last_month':
        end = new Date(now);
        end.setDate(end.getDate() - 30);
        start = new Date(end);
        start.setDate(start.getDate() - 30);
        break;
      case 'this_year':
        start = new Date(now);
        start.setDate(start.getDate() - 365);
        end = now;
        break;
      case 'all_time':
        // For all_time, don't pass date range
        onApplyFilter({
          dateMode: 'all_time'
        });
        onClose();
        return;
    }

    // Apply filter immediately
    onApplyFilter({
      dateRange: { start, end },
      dateMode: filterKey
    });

    onClose();
  };

  // Handle date range change (calendar)
  const handleDateRangeChange = (ranges) => {
    setDateRange([ranges.selection]);

    // Set start date to beginning of day (00:00:00)
    const startDate = new Date(ranges.selection.startDate);
    startDate.setHours(0, 0, 0, 0);

    // Set end date to end of day (23:59:59)
    const endDate = new Date(ranges.selection.endDate);
    endDate.setHours(23, 59, 59, 999);

    // Apply filter immediately
    onApplyFilter({
      dateRange: {
        start: startDate,
        end: endDate
      },
      dateMode: 'custom'
    });
  };

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target) &&
          anchorEl && !anchorEl.contains(event.target) &&
          (!quickFiltersSubmenuRef.current || !quickFiltersSubmenuRef.current.contains(event.target))) {
        onClose();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [show, onClose, anchorEl]);

  // Cleanup timeouts on unmount or when hiding
  useEffect(() => {
    if (!show) {
      clearQuickFiltersTimeout();
    }
    return () => {
      clearQuickFiltersTimeout();
    };
  }, [show]);

  if (!show) return null;

  const position = getDropdownPosition();

  return (
    <>
      {/* Main Dropdown */}
      <div
        ref={dropdownRef}
        className="filter-submenu date-range-submenu"
        style={{
          position: 'fixed',
          top: `${position.top}px`,
          left: `${position.left}px`,
          zIndex: 1051
        }}
      >
        {/* Current Filter Display */}
        <div
          className="current-filter-display"
          onMouseEnter={() => {
            clearQuickFiltersTimeout();
            setShowQuickFilters(true);
          }}
          onMouseLeave={() => {
            clearQuickFiltersTimeout();
            quickFiltersTimeoutRef.current = setTimeout(() => {
              if (!quickFiltersSubmenuRef.current?.matches(':hover')) {
                setShowQuickFilters(false);
              }
            }, 100);
          }}
        >
          <span>{getQuickFilterLabel(currentTimeFilter)}</span>
          <IconifyIcon icon="solar:alt-arrow-right-outline" width={16} height={16} className="arrow" />
        </div>

        {/* From/To Date Pickers */}
        <div className="date-pickers-row">
          <div className="date-picker-item">
            <span className="date-label">{t('common.from')}</span>
            <span className="date-value">
              {dateRange[0].startDate.toLocaleDateString(i18n.language, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
              })}
            </span>
          </div>
          <div className="date-picker-item">
            <span className="date-label">{t('common.to')}</span>
            <span className="date-value">
              {dateRange[0].endDate.toLocaleDateString(i18n.language, {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric'
              })}
            </span>
          </div>
        </div>

        {/* Calendar */}
        <div className="calendar-section">
          <DateRange
            ranges={dateRange}
            onChange={handleDateRangeChange}
            maxDate={new Date()}
            rangeColors={['#10b981']}
            showDateDisplay={false}
            showPreview={true}
            moveRangeOnFirstSelection={false}
            months={1}
            direction="horizontal"
            showMonthAndYearPickers={true}
            showSelectionPreview={true}
            locale={getDateLocale()}
          />
        </div>
      </div>

      {/* Quick Filters Submenu (shown when hovering current filter) */}
      {showQuickFilters && (
        <div
          ref={quickFiltersSubmenuRef}
          className="filter-submenu quick-filters-submenu"
          style={{
            position: 'fixed',
            top: `${position.top}px`,
            left: `${position.left + 400}px`,
            zIndex: 1052
          }}
          onMouseEnter={() => {
            clearQuickFiltersTimeout();
            setShowQuickFilters(true);
          }}
          onMouseLeave={() => {
            clearQuickFiltersTimeout();
            setShowQuickFilters(false);
          }}
        >
          {quickFilters.map(filter => (
            <div
              key={filter.key}
              className={`filter-submenu-item ${currentTimeFilter === filter.key ? 'active' : ''}`}
              onClick={() => handleQuickFilterClick(filter.key)}
            >
              <span>{filter.label}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
};

export default TimeFilterDropdown;
