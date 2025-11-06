import { useState, useRef, useEffect } from 'react';
import { DateRange } from 'react-date-range';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';
import './FilterDropdown.css';
import { getColumnTitle } from '@/utils/columnTranslation';

// Import date-fns locales for calendar
import { enUS, ru } from 'date-fns/locale';

const FilterDropdown = ({ show, onClose, anchorEl, columns, onApplyFilter, currentTimeFilter = 'today', initialColumnVisibility = null, currentDateRange = null }) => {
  const { t, i18n } = useTranslation();
  const dropdownRef = useRef(null);
  const dateRangeSubmenuRef = useRef(null);
  const quickFiltersSubmenuRef = useRef(null);
  const columnsSubmenuRef = useRef(null);

  // Timeout refs for cleanup
  const hoverTimeoutRef = useRef(null);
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

  // Hover states
  const [hoveredItem, setHoveredItem] = useState(null); // 'date_range' | 'columns'
  const [showQuickFilters, setShowQuickFilters] = useState(false);

  // Clear any pending hover timeouts
  const clearHoverTimeout = () => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
  };

  const clearQuickFiltersTimeout = () => {
    if (quickFiltersTimeoutRef.current) {
      clearTimeout(quickFiltersTimeoutRef.current);
      quickFiltersTimeoutRef.current = null;
    }
  };

  // Date range state - initialize with current range if provided
  const [dateRange, setDateRange] = useState([
    {
      startDate: currentDateRange?.start || new Date(),
      endDate: currentDateRange?.end || new Date(),
      key: 'selection'
    }
  ]);

  // Update dateRange when currentDateRange prop changes
  useEffect(() => {
    if (currentDateRange) {
      setDateRange([{
        startDate: currentDateRange.start,
        endDate: currentDateRange.end,
        key: 'selection'
      }]);
    }
  }, [currentDateRange]);

  // Column visibility state
  const [columnVisibility, setColumnVisibility] = useState({});
  const [tempColumnVisibility, setTempColumnVisibility] = useState({});

  // Initialize column visibility
  useEffect(() => {
    if (columns && columns.length > 0) {
      let initialVisibility = {};

      // If initialColumnVisibility is provided from URL, use it
      if (initialColumnVisibility) {
        initialVisibility = { ...initialColumnVisibility };
      } else {
        // Otherwise, set all columns to visible by default
        columns.forEach(col => {
          initialVisibility[col.column_name] = true;
        });
        // Set static columns to visible
        initialVisibility['id'] = true;
        initialVisibility['phone_number'] = true;
        initialVisibility['creation_date'] = true;
        initialVisibility['transcription'] = true;
      }

      setColumnVisibility(initialVisibility);
      setTempColumnVisibility(initialVisibility);
    }
  }, [columns, initialColumnVisibility]);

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
    return labels[key] || t('timeFilters.today');
  };

  // Quick filters list
  const quickFilters = [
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
    }

    // Apply filter immediately
    onApplyFilter({
      dateRange: { start, end },
      dateMode: filterKey,
      columnVisibility
    });

    onClose();
  };

  // Handle date range change (calendar)
  const handleDateRangeChange = (ranges) => {
    setDateRange([ranges.selection]);

    // Apply filter immediately
    onApplyFilter({
      dateRange: {
        start: ranges.selection.startDate,
        end: ranges.selection.endDate
      },
      dateMode: 'custom',
      columnVisibility
    });
  };

  // Toggle column visibility (temporary - not applied yet)
  const toggleColumn = (columnName) => {
    setTempColumnVisibility({
      ...tempColumnVisibility,
      [columnName]: !tempColumnVisibility[columnName]
    });
  };

  // Clear all column filters (set all to visible)
  const clearColumns = () => {
    const allVisible = {};
    columns.forEach(col => {
      allVisible[col.column_name] = true;
    });
    // Also set static columns to visible
    allVisible['id'] = true;
    allVisible['phone_number'] = true;
    allVisible['creation_date'] = true;
    allVisible['transcription'] = true;

    setTempColumnVisibility(allVisible);
  };

  // Apply column changes
  const applyColumns = () => {
    setColumnVisibility(tempColumnVisibility);
    onApplyFilter({
      columnVisibility: tempColumnVisibility
    });
    setHoveredItem(null);
  };

  // Cancel column changes
  const cancelColumns = () => {
    setTempColumnVisibility(columnVisibility);
    setHoveredItem(null);
  };

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target) &&
          anchorEl && !anchorEl.contains(event.target) &&
          (!dateRangeSubmenuRef.current || !dateRangeSubmenuRef.current.contains(event.target)) &&
          (!quickFiltersSubmenuRef.current || !quickFiltersSubmenuRef.current.contains(event.target)) &&
          (!columnsSubmenuRef.current || !columnsSubmenuRef.current.contains(event.target))) {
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
      clearHoverTimeout();
      clearQuickFiltersTimeout();
    }
    return () => {
      clearHoverTimeout();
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
        className="filter-dropdown"
        style={{
          position: 'fixed',
          top: `${position.top}px`,
          left: `${position.left}px`,
          zIndex: 1050
        }}
      >
        {/* Date Range Item */}
        <div
          className="filter-dropdown-item"
          onMouseEnter={() => {
            clearHoverTimeout(); // Cancel any pending close
            setHoveredItem('date_range');
          }}
          onMouseLeave={() => {
            // Keep open if hovering submenu
            clearHoverTimeout();
            hoverTimeoutRef.current = setTimeout(() => {
              if (!dateRangeSubmenuRef.current?.matches(':hover') &&
                  !quickFiltersSubmenuRef.current?.matches(':hover')) {
                setHoveredItem(null);
                setShowQuickFilters(false);
              }
            }, 100);
          }}
        >
          <IconifyIcon icon="solar:calendar-outline" width={18} height={18} />
          <span>{t('filters.dateRange')}</span>
          <IconifyIcon icon="solar:alt-arrow-right-outline" width={16} height={16} className="arrow" />
        </div>

        {/* Columns Item */}
        <div
          className="filter-dropdown-item"
          onMouseEnter={() => {
            clearHoverTimeout(); // Cancel any pending close
            setHoveredItem('columns');
            setShowQuickFilters(false);
          }}
          onMouseLeave={() => {
            clearHoverTimeout();
            hoverTimeoutRef.current = setTimeout(() => {
              if (!document.querySelector('.columns-submenu:hover')) {
                setHoveredItem(null);
              }
            }, 100);
          }}
        >
          <IconifyIcon icon="solar:layers-outline" width={18} height={18} />
          <span>{t('filters.columns')}</span>
          <IconifyIcon icon="solar:alt-arrow-right-outline" width={16} height={16} className="arrow" />
        </div>
      </div>

      {/* Date Range Submenu */}
      {hoveredItem === 'date_range' && (
        <div
          ref={dateRangeSubmenuRef}
          className="filter-submenu date-range-submenu"
          style={{
            position: 'fixed',
            top: `${position.top}px`,
            left: `${position.left + 200}px`,
            zIndex: 1051
          }}
          onMouseEnter={() => {
            clearHoverTimeout();
            setHoveredItem('date_range');
          }}
          onMouseLeave={() => {
            clearHoverTimeout();
            hoverTimeoutRef.current = setTimeout(() => {
              if (!quickFiltersSubmenuRef.current?.matches(':hover')) {
                setHoveredItem(null);
                setShowQuickFilters(false);
              }
            }, 100);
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
      )}

      {/* Quick Filters Submenu (shown when hovering current filter) */}
      {hoveredItem === 'date_range' && showQuickFilters && (
        <div
          ref={quickFiltersSubmenuRef}
          className="filter-submenu quick-filters-submenu"
          style={{
            position: 'fixed',
            top: `${position.top}px`,
            left: `${position.left + 600}px`,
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

      {/* Columns Submenu */}
      {hoveredItem === 'columns' && (
        <div
          ref={columnsSubmenuRef}
          className="filter-submenu columns-submenu"
          style={{
            position: 'fixed',
            top: `${position.top}px`,
            left: `${position.left + 200}px`,
            maxHeight: `${window.innerHeight - position.top - 60}px`, // 60px padding from bottom
            zIndex: 1051
          }}
          onMouseEnter={() => {
            clearHoverTimeout();
            setHoveredItem('columns');
          }}
          onClick={(e) => e.stopPropagation()} // Prevent closing on click inside
        >
          {/* Header with Clear button */}
          <div className="columns-header">
            <span style={{ fontSize: 'var(--font-size-base)', fontWeight: 'var(--font-weight-medium)', color: 'var(--bs-body-color)' }}>
              {t('filters.columns')}
            </span>
            <span className="columns-clear-btn" onClick={clearColumns}>
              {t('filters.clear')}
            </span>
          </div>

          <div className="columns-list">
            {/* Static columns */}
            <div className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                id="col-id"
                checked={tempColumnVisibility['id'] !== false}
                onChange={() => toggleColumn('id')}
              />
              <label htmlFor="col-id">ID</label>
            </div>

            <div className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                id="col-phone"
                checked={tempColumnVisibility['phone_number'] !== false}
                onChange={() => toggleColumn('phone_number')}
              />
              <label htmlFor="col-phone">{t('filters.phoneNumber')}</label>
            </div>

            <div className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                id="col-date"
                checked={tempColumnVisibility['creation_date'] !== false}
                onChange={() => toggleColumn('creation_date')}
              />
              <label htmlFor="col-date">{t('filters.creationDate')}</label>
            </div>

            {/* Dynamic columns */}
            {columns.map(column => (
              <div key={column.id} className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  id={`col-${column.id}`}
                  checked={tempColumnVisibility[column.column_name] !== false}
                  onChange={() => toggleColumn(column.column_name)}
                />
                <label htmlFor={`col-${column.id}`}>{getColumnTitle(column, t)}</label>
              </div>
            ))}

            <div className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                id="col-transcription"
                checked={tempColumnVisibility['transcription'] !== false}
                onChange={() => toggleColumn('transcription')}
              />
              <label htmlFor="col-transcription">{t('filters.transcription')}</label>
            </div>
          </div>

          {/* Apply/Cancel Buttons */}
          <div className="columns-actions">
            <button className="cancel-btn" onClick={cancelColumns}>
              {t('common.cancel')}
            </button>
            <button className="apply-btn" onClick={applyColumns}>
              {t('common.apply')}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default FilterDropdown;
