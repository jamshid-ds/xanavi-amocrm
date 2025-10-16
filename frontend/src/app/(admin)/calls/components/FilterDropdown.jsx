import { useState, useRef, useEffect } from 'react';
import { DateRange } from 'react-date-range';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';
import './FilterDropdown.css';

const FilterDropdown = ({ show, onClose, anchorEl, columns, onApplyFilter, currentTimeFilter = 'today' }) => {
  const { t } = useTranslation();
  const dropdownRef = useRef(null);
  const dateRangeSubmenuRef = useRef(null);
  const quickFiltersSubmenuRef = useRef(null);

  // Hover states
  const [hoveredItem, setHoveredItem] = useState(null); // 'date_range' | 'columns'
  const [showQuickFilters, setShowQuickFilters] = useState(false);

  // Date range state
  const [dateRange, setDateRange] = useState([
    {
      startDate: new Date(),
      endDate: new Date(),
      key: 'selection'
    }
  ]);

  // Column visibility state
  const [columnVisibility, setColumnVisibility] = useState({});
  const [tempColumnVisibility, setTempColumnVisibility] = useState({});

  // Initialize column visibility
  useEffect(() => {
    if (columns && columns.length > 0) {
      const initialVisibility = {};
      columns.forEach(col => {
        initialVisibility[col.column_name] = true;
      });
      setColumnVisibility(initialVisibility);
      setTempColumnVisibility(initialVisibility);
    }
  }, [columns]);

  // Quick filter labels
  const getQuickFilterLabel = (key) => {
    const labels = {
      'today': 'Today',
      'yesterday': 'Yesterday',
      'this_week': 'This week',
      'last_week': 'Last week',
      'this_month': 'This month',
      'last_month': 'Last month',
      'this_year': 'This year',
      'all_time': 'All time',
      'custom': 'Custom'
    };
    return labels[key] || 'Today';
  };

  // Quick filters list
  const quickFilters = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'this_week', label: 'This week' },
    { key: 'last_week', label: 'Last week' },
    { key: 'this_month', label: 'This month' },
    { key: 'last_month', label: 'Last month' },
    { key: 'this_year', label: 'This year' }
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
          (!quickFiltersSubmenuRef.current || !quickFiltersSubmenuRef.current.contains(event.target))) {
        onClose();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [show, onClose, anchorEl]);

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
          onMouseEnter={() => setHoveredItem('date_range')}
          onMouseLeave={() => {
            // Keep open if hovering submenu
            setTimeout(() => {
              if (!dateRangeSubmenuRef.current?.matches(':hover') &&
                  !quickFiltersSubmenuRef.current?.matches(':hover')) {
                setHoveredItem(null);
                setShowQuickFilters(false);
              }
            }, 100);
          }}
        >
          <IconifyIcon icon="solar:calendar-outline" width={18} height={18} />
          <span>Date Range</span>
          <IconifyIcon icon="solar:alt-arrow-right-outline" width={16} height={16} className="arrow" />
        </div>

        {/* Columns Item */}
        <div
          className="filter-dropdown-item"
          onMouseEnter={() => {
            setHoveredItem('columns');
            setShowQuickFilters(false);
          }}
          onMouseLeave={() => {
            setTimeout(() => {
              if (!document.querySelector('.columns-submenu:hover')) {
                setHoveredItem(null);
              }
            }, 100);
          }}
        >
          <IconifyIcon icon="solar:layers-outline" width={18} height={18} />
          <span>Columns</span>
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
          onMouseEnter={() => setHoveredItem('date_range')}
          onMouseLeave={() => {
            setTimeout(() => {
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
            onMouseEnter={() => setShowQuickFilters(true)}
            onMouseLeave={() => {
              setTimeout(() => {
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
              <IconifyIcon icon="solar:calendar-outline" width={16} height={16} />
              <span>From</span>
              <IconifyIcon icon="solar:alt-arrow-down-outline" width={14} height={14} />
            </div>
            <div className="date-picker-item disabled">
              <IconifyIcon icon="solar:calendar-outline" width={16} height={16} />
              <span>To</span>
              <IconifyIcon icon="solar:alt-arrow-up-outline" width={14} height={14} />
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
          onMouseEnter={() => setShowQuickFilters(true)}
          onMouseLeave={() => setShowQuickFilters(false)}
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
          className="filter-submenu columns-submenu"
          style={{
            position: 'fixed',
            top: `${position.top + 40}px`,
            left: `${position.left + 200}px`,
            zIndex: 1051
          }}
          onMouseEnter={() => setHoveredItem('columns')}
          onMouseLeave={() => {
            // Don't close immediately - keep open while user is using it
            setTimeout(() => {
              if (!document.querySelector('.columns-submenu:hover')) {
                setHoveredItem(null);
              }
            }, 100);
          }}
        >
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
              <label htmlFor="col-phone">Phone Number</label>
            </div>

            <div className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                id="col-date"
                checked={tempColumnVisibility['creation_date'] !== false}
                onChange={() => toggleColumn('creation_date')}
              />
              <label htmlFor="col-date">Creation Date</label>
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
                <label htmlFor={`col-${column.id}`}>{column.title}</label>
              </div>
            ))}

            <div className="column-checkbox-item" onClick={(e) => e.stopPropagation()}>
              <input
                type="checkbox"
                id="col-transcription"
                checked={tempColumnVisibility['transcription'] !== false}
                onChange={() => toggleColumn('transcription')}
              />
              <label htmlFor="col-transcription">Transcription</label>
            </div>
          </div>

          {/* Apply/Cancel Buttons */}
          <div className="columns-actions">
            <button className="cancel-btn" onClick={cancelColumns}>
              Cancel
            </button>
            <button className="apply-btn" onClick={applyColumns}>
              Apply
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default FilterDropdown;
