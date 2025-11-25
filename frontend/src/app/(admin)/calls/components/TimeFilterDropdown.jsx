import { useState, useRef, useEffect } from 'react';
import { DateRange } from 'react-date-range';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon'; // Оставляем импорт, если нужен, но используем SVG для UI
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
      'uz': ru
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
      'this_week': t('timeFilters.thisWeek'),
      'this_month': t('timeFilters.thisMonth'),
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
    { key: 'this_week', label: t('timeFilters.thisWeek') },
    { key: 'this_month', label: t('timeFilters.thisMonth') },
    { key: 'this_year', label: t('timeFilters.thisYear') }
  ];

  // Position calculation with viewport boundary checks
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0, right: 'auto' };

    const rect = anchorEl.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const isMobile = viewportWidth <= 576;

    // Mobile: use responsive sizing (height: auto, max-height: 100vh - 100px)
    // Desktop: fixed height 461px
    const dropdownHeight = isMobile ? Math.min(400, viewportHeight - 100) : 461;
    const dropdownWidth = isMobile ? viewportWidth - 32 : 376;

    // Calculate top position
    let top = rect.bottom + 12;

    // On mobile, ensure dropdown doesn't go off-screen
    if (isMobile) {
      // Always position with enough space from top
      top = Math.min(top, viewportHeight - dropdownHeight - 20);
      top = Math.max(20, top); // Minimum 20px from top
    } else {
      // Desktop: Check if dropdown would overflow viewport height
      if (top + dropdownHeight > viewportHeight) {
        // Position above the button if overflow
        top = Math.max(10, rect.top - dropdownHeight - 12);
      }
    }

    // Mobile: always center horizontally
    if (isMobile) {
      return {
        top,
        left: 16, // 16px margin from left
        right: 16 // 16px margin from right
      };
    }

    // Desktop: Check if dropdown would overflow viewport width on the right
    if (rect.left + dropdownWidth > viewportWidth) {
      // Position from right edge
      return {
        top,
        right: Math.max(10, viewportWidth - rect.right),
        left: 'auto'
      };
    }

    // Default: position from left
    return {
      top,
      left: Math.max(10, rect.left),
      right: 'auto'
    };
  };

  // Handle quick filter click
  const handleQuickFilterClick = (filterKey) => {
    const now = new Date();
    let start = now;
    let end = now;

    switch (filterKey) {
      case 'today':
        start = new Date(now);
        start.setHours(start.getHours() - 24);
        end = now;
        break;
      case 'this_week':
        start = new Date(now);
        start.setDate(start.getDate() - 7);
        end = now;
        break;
      case 'this_month':
        start = new Date(now);
        start.setDate(start.getDate() - 30);
        end = now;
        break;
      case 'this_year':
        start = new Date(now);
        start.setDate(start.getDate() - 365);
        end = now;
        break;
      case 'all_time':
        onApplyFilter({
          dateMode: 'all_time'
        });
        onClose();
        return;
    }

    onApplyFilter({
      dateRange: { start, end },
      dateMode: filterKey
    });

    onClose();
  };

  // Handle date range change (calendar)
  const handleDateRangeChange = (ranges) => {
    setDateRange([ranges.selection]);

    const startDate = new Date(ranges.selection.startDate);
    startDate.setHours(0, 0, 0, 0);

    const endDate = new Date(ranges.selection.endDate);
    endDate.setHours(23, 59, 59, 999);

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
  const isAllTime = currentTimeFilter === 'all_time';

  // Форматирование даты для кнопок (как на скрине DD-MM-YYYY)
  const formatDateDisplay = (date) => {
    if (!date) return '';
    return date.toLocaleDateString(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).replace(/\./g, '-').replace(/\//g, '-'); 
  };

  return (
    <>
      {/* Main Dropdown (Glass Card) */}
      <div
        ref={dropdownRef}
        className="glass-filter-card"
        style={{
          position: 'fixed',
          top: `${position.top}px`,
          left: typeof position.left === 'number' ? `${position.left}px` : position.left,
          right: typeof position.right === 'number' ? `${position.right}px` : position.right,
          zIndex: 1051
        }}
      >
        {/* Header: Period */}
        <div className="card-header">
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="17" viewBox="0 0 14 17" fill="none">
             <path d="M0.75 5.75H12.75M0.75 5.75V13.0833C0.75 14.0167 0.75 14.4833 0.9135 14.84C1.05731 15.1536 1.28677 15.4085 1.569 15.5683C1.88925 15.75 2.30925 15.75 3.14775 15.75H10.3522C11.1907 15.75 11.61 15.75 11.9302 15.5683C12.213 15.4083 12.4425 15.1533 12.5865 14.84C12.75 14.4833 12.75 14.0183 12.75 13.0867V5.75M0.75 5.75V5.08333C0.75 4.15 0.75 3.68333 0.9135 3.32667C1.0575 3.0125 1.28625 2.75833 1.569 2.59833C1.89 2.41667 2.31 2.41667 3.15 2.41667H3.75M12.75 5.75V5.08083C12.75 4.14917 12.75 3.6825 12.5865 3.32667C12.4425 3.01295 12.2128 2.75798 11.9302 2.59833C11.61 2.41667 11.19 2.41667 10.35 2.41667H9.75M3.75 2.41667H9.75M3.75 2.41667V0.75M9.75 2.41667V0.75M9.75 9.08333H3.75" stroke="#787B84" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
          <span>{t('common.period', 'Период')}</span>
        </div>

        {/* Top Button (Acts as Quick Filter Trigger) */}
        <div
          className={`capsule-btn all-time-btn ${isAllTime ? 'active' : ''}`}
          onClick={() => {
            // On mobile, clicking cycles through quick filters instead of showing submenu
            const isMobile = window.innerWidth <= 576;
            if (isMobile) {
              const currentIndex = quickFilters.findIndex(f => f.key === currentTimeFilter);
              const nextIndex = (currentIndex + 1) % quickFilters.length;
              handleQuickFilterClick(quickFilters[nextIndex].key);
            }
          }}
          onMouseEnter={() => {
            const isMobile = window.innerWidth <= 576;
            if (!isMobile) {
              clearQuickFiltersTimeout();
              setShowQuickFilters(true);
            }
          }}
          onMouseLeave={() => {
            const isMobile = window.innerWidth <= 576;
            if (!isMobile) {
              clearQuickFiltersTimeout();
              quickFiltersTimeoutRef.current = setTimeout(() => {
                if (!quickFiltersSubmenuRef.current?.matches(':hover')) {
                  setShowQuickFilters(false);
                }
              }, 100);
            }
          }}
        >
          <span>{getQuickFilterLabel(currentTimeFilter)}</span>
          <svg className="arrow-icon" xmlns="http://www.w3.org/2000/svg" width="6" height="9" viewBox="0 0 6 9" fill="none">
            <path d="M5.27178 3.9188L1.34687 0.217693C1.27368 0.148676 1.18679 0.0939286 1.09116 0.0565768C0.995534 0.019225 0.89304 0 0.789533 0C0.580491 0 0.380011 0.0783065 0.232196 0.217693C0.159006 0.28671 0.100948 0.368645 0.0613372 0.458821C0.0217267 0.548996 0.00134002 0.645645 0.00134002 0.74325C0.00134002 0.940372 0.0843813 1.12942 0.232196 1.26881L3.60762 4.44436L0.232196 7.6199C0.158621 7.68872 0.100223 7.77059 0.0603707 7.86079C0.0205182 7.95099 0 8.04774 0 8.14546C0 8.24318 0.0205182 8.33993 0.0603707 8.43013C0.100223 8.52034 0.158621 8.60221 0.232196 8.67102C0.30517 8.7404 0.39199 8.79547 0.487647 8.83305C0.583305 8.87063 0.685906 8.88998 0.789533 8.88998C0.89316 8.88998 0.995762 8.87063 1.09142 8.83305C1.18708 8.79547 1.2739 8.7404 1.34687 8.67102L5.27178 4.96991C5.34535 4.9011 5.40375 4.81923 5.4436 4.72903C5.48346 4.63882 5.50397 4.54207 5.50397 4.44436C5.50397 4.34664 5.48346 4.24989 5.4436 4.15968C5.40375 4.06948 5.34535 3.98761 5.27178 3.9188Z" />
          </svg>
        </div>

        {/* From/To Date Pickers Row */}
        <div className="date-inputs-row">
            {/* From Button */}
            <div className={`capsule-btn date-btn ${!isAllTime ? 'active' : ''}`}>
                <div className="date-btn-content">
                    <svg className="calendar-icon" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="16" y1="2" x2="16" y2="6"></line>
                        <line x1="8" y1="2" x2="8" y2="6"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                    <span>
                        {formatDateDisplay(dateRange[0].startDate)}
                    </span>
                </div>
                <svg className="arrow-icon" xmlns="http://www.w3.org/2000/svg" width="6" height="9" viewBox="0 0 6 9" fill="none">
                    <path d="M5.27178 3.9188L1.34687 0.217693C1.27368 0.148676 1.18679 0.0939286 1.09116 0.0565768C0.995534 0.019225 0.89304 0 0.789533 0C0.580491 0 0.380011 0.0783065 0.232196 0.217693C0.159006 0.28671 0.100948 0.368645 0.0613372 0.458821C0.0217267 0.548996 0.00134002 0.645645 0.00134002 0.74325C0.00134002 0.940372 0.0843813 1.12942 0.232196 1.26881L3.60762 4.44436L0.232196 7.6199C0.158621 7.68872 0.100223 7.77059 0.0603707 7.86079C0.0205182 7.95099 0 8.04774 0 8.14546C0 8.24318 0.0205182 8.33993 0.0603707 8.43013C0.100223 8.52034 0.158621 8.60221 0.232196 8.67102C0.30517 8.7404 0.39199 8.79547 0.487647 8.83305C0.583305 8.87063 0.685906 8.88998 0.789533 8.88998C0.89316 8.88998 0.995762 8.87063 1.09142 8.83305C1.18708 8.79547 1.2739 8.7404 1.34687 8.67102L5.27178 4.96991C5.34535 4.9011 5.40375 4.81923 5.4436 4.72903C5.48346 4.63882 5.50397 4.54207 5.50397 4.44436C5.50397 4.34664 5.48346 4.24989 5.4436 4.15968C5.40375 4.06948 5.34535 3.98761 5.27178 3.9188Z" />
                </svg>
            </div>
            
            {/* To Button */}
            <div className={`capsule-btn date-btn ${!isAllTime ? 'active' : ''}`}>
                <div className="date-btn-content">
                    <svg className="calendar-icon" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                         <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="16" y1="2" x2="16" y2="6"></line>
                        <line x1="8" y1="2" x2="8" y2="6"></line>
                        <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                    <span>
                        {dateRange[0].endDate ? formatDateDisplay(dateRange[0].endDate) : t('common.to')}
                    </span>
                </div>
                <svg className="arrow-icon" xmlns="http://www.w3.org/2000/svg" width="6" height="9" viewBox="0 0 6 9" fill="none">
                    <path d="M5.27178 3.9188L1.34687 0.217693C1.27368 0.148676 1.18679 0.0939286 1.09116 0.0565768C0.995534 0.019225 0.89304 0 0.789533 0C0.580491 0 0.380011 0.0783065 0.232196 0.217693C0.159006 0.28671 0.100948 0.368645 0.0613372 0.458821C0.0217267 0.548996 0.00134002 0.645645 0.00134002 0.74325C0.00134002 0.940372 0.0843813 1.12942 0.232196 1.26881L3.60762 4.44436L0.232196 7.6199C0.158621 7.68872 0.100223 7.77059 0.0603707 7.86079C0.0205182 7.95099 0 8.04774 0 8.14546C0 8.24318 0.0205182 8.33993 0.0603707 8.43013C0.100223 8.52034 0.158621 8.60221 0.232196 8.67102C0.30517 8.7404 0.39199 8.79547 0.487647 8.83305C0.583305 8.87063 0.685906 8.88998 0.789533 8.88998C0.89316 8.88998 0.995762 8.87063 1.09142 8.83305C1.18708 8.79547 1.2739 8.7404 1.34687 8.67102L5.27178 4.96991C5.34535 4.9011 5.40375 4.81923 5.4436 4.72903C5.48346 4.63882 5.50397 4.54207 5.50397 4.44436C5.50397 4.34664 5.48346 4.24989 5.4436 4.15968C5.40375 4.06948 5.34535 3.98761 5.27178 3.9188Z" />
                </svg>
            </div>
        </div>

        {/* Calendar */}
        <div className="calendar-container date-range-submenu">
          <DateRange
            ranges={dateRange}
            onChange={handleDateRangeChange}
            maxDate={new Date()}
            weekStartsOn={1}
            rangeColors={['#BEFF1D']}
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

      {/* Quick Filters Submenu - with intelligent positioning */}
      {showQuickFilters && (
        <div
          ref={quickFiltersSubmenuRef}
          className="quick-filters-submenu-glass"
          style={{
            position: 'fixed',
            top: `${position.top}px`,
            // If main dropdown is on right, show submenu on left side
            ...(position.right !== 'auto'
              ? { right: `${position.right + 380}px`, left: 'auto' }
              : { left: `${position.left + 380}px`, right: 'auto' }
            ),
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