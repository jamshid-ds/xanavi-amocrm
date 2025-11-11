import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import './FilterDropdown.css';
import { getColumnTitle } from '@/utils/columnTranslation';

const ColumnsDropdown = ({ show, onClose, anchorEl, columns, operators = [], onApplyFilter, initialColumnVisibility = null, initialColumnFilters = null, initialSourceTypes = null }) => {
  const { t } = useTranslation();
  const dropdownRef = useRef(null);
  const submenuRef = useRef(null);

  // Column visibility state
  const [columnVisibility, setColumnVisibility] = useState({});
  const [tempColumnVisibility, setTempColumnVisibility] = useState({});

  // Column filter values state
  const [columnFilters, setColumnFilters] = useState({});
  const [tempColumnFilters, setTempColumnFilters] = useState({});

  // Submenu state
  const [activeSubmenu, setActiveSubmenu] = useState(null); // { columnName, column, type, anchorEl }
  const [submenuFilter, setSubmenuFilter] = useState('');
  const [submenuListSelection, setSubmenuListSelection] = useState([]); // For multiple list selection
  const [numberFilterMin, setNumberFilterMin] = useState('');
  const [numberFilterMax, setNumberFilterMax] = useState('');

  // Initialize column visibility and filters
  useEffect(() => {
    if (columns && columns.length > 0) {
      let initialVisibility = {};
      let initialFilters = {};

      if (initialColumnVisibility) {
        initialVisibility = { ...initialColumnVisibility };
      } else {
        columns.forEach(col => {
          initialVisibility[col.column_name] = true;
        });
        initialVisibility['id'] = true;
        initialVisibility['phone_number'] = true;
        initialVisibility['call_direction'] = true;
        initialVisibility['creation_date'] = true;
        initialVisibility['response_time'] = true;
        initialVisibility['transcription'] = true;
      }

      if (initialColumnFilters) {
        initialFilters = { ...initialColumnFilters };
      }

      // Convert sourceTypes to source_type filter
      if (initialSourceTypes) {
        const selectedSources = Object.entries(initialSourceTypes)
          .filter(([_, selected]) => selected)
          .map(([type, _]) => type)
          .join(',');
        if (selectedSources) {
          initialFilters['source_type'] = selectedSources;
        }
      }

      setColumnVisibility(initialVisibility);
      setTempColumnVisibility(initialVisibility);
      setColumnFilters(initialFilters);
      setTempColumnFilters(initialFilters);
    }
  }, [columns, initialColumnVisibility, initialColumnFilters, initialSourceTypes]);

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  };

  // Get submenu position
  const getSubmenuPosition = () => {
    if (!activeSubmenu || !activeSubmenu.anchorEl) return { top: 0, left: 0 };
    const rect = activeSubmenu.anchorEl.getBoundingClientRect();

    // Estimate submenu height based on type
    const { type, column } = activeSubmenu;
    let estimatedHeight = 200; // Default height

    if (type === 'list' && column && (column.actual_values || column.list_options)) {
      // List type: header (80px) + items (60px each) + actions (70px) + padding
      const options = column.actual_values || column.list_options;
      estimatedHeight = Math.min(600, 80 + (options.length * 60) + 70 + 40);
    } else if (type === 'boolean') {
      // Boolean type: header (80px) + 2 options (70px each) + actions (70px) + padding
      estimatedHeight = 320;
    } else if (type === 'date') {
      // Date type
      estimatedHeight = 250;
    } else {
      // Text, number: header (80px) + input (80px) + actions (70px)
      estimatedHeight = 230;
    }

    const windowHeight = window.innerHeight;
    const topSpace = rect.top;
    const bottomSpace = windowHeight - rect.top;

    let topPosition = rect.top;

    // If submenu would overflow below, center it or move up
    if (estimatedHeight > bottomSpace) {
      if (estimatedHeight > topSpace) {
        // Not enough space on either side - center with margin
        topPosition = Math.max(20, (windowHeight - estimatedHeight) / 2);
      } else {
        // Move submenu up to align bottom with row bottom
        topPosition = rect.bottom - estimatedHeight;
        // But ensure minimum top margin
        topPosition = Math.max(20, topPosition);
      }
    }

    return {
      top: topPosition,
      left: rect.right + 8
    };
  };

  // Toggle column visibility
  const toggleColumn = (columnName) => {
    const newVisibility = {
      ...tempColumnVisibility,
      [columnName]: !tempColumnVisibility[columnName]
    };
    setTempColumnVisibility(newVisibility);

    // Clear filter if column is hidden
    if (!newVisibility[columnName]) {
      const newFilters = { ...tempColumnFilters };
      delete newFilters[columnName];
      setTempColumnFilters(newFilters);
    }
  };

  // Open filter submenu
  const openFilterSubmenu = (columnName, column, type, event) => {
    event.stopPropagation();
    const anchorEl = event.currentTarget.closest('.column-checkbox-item');

    // Special handling for source_type - provide custom options
    let submenuColumn = column;
    if (columnName === 'source_type') {
      submenuColumn = {
        ...column,
        data_type: 'list',
        actual_values: ['call-incoming', 'call-outgoing', 'instagram-incoming', 'instagram-outgoing', 'telegram']
      };
    }

    setActiveSubmenu({ columnName, column: submenuColumn, type: columnName === 'source_type' ? 'list' : type, anchorEl });

    const currentFilter = tempColumnFilters[columnName] || '';

    // For list type with multiple selection
    if ((type === 'list' || columnName === 'source_type') && currentFilter) {
      // Parse comma-separated values
      setSubmenuListSelection(currentFilter.split(',').map(v => v.trim()));
    } else if (type === 'number' && currentFilter) {
      // Parse min-max format: "10-100"
      const parts = currentFilter.split('-');
      if (parts.length === 2) {
        setNumberFilterMin(parts[0].trim());
        setNumberFilterMax(parts[1].trim());
      } else {
        setNumberFilterMin('');
        setNumberFilterMax('');
      }
    } else {
      setSubmenuListSelection([]);
      setSubmenuFilter(currentFilter);
      setNumberFilterMin('');
      setNumberFilterMax('');
    }
  };

  // Close filter submenu
  const closeFilterSubmenu = () => {
    setActiveSubmenu(null);
    setSubmenuFilter('');
    setSubmenuListSelection([]);
    setNumberFilterMin('');
    setNumberFilterMax('');
  };

  // Toggle list option selection
  const toggleListOption = (option) => {
    const { columnName } = activeSubmenu;
    let newSelection;

    if (submenuListSelection.includes(option)) {
      newSelection = submenuListSelection.filter(o => o !== option);
    } else {
      newSelection = [...submenuListSelection, option];
    }

    setSubmenuListSelection(newSelection);

    // Update filter immediately
    if (newSelection.length > 0) {
      setTempColumnFilters({
        ...tempColumnFilters,
        [columnName]: newSelection.join(', ')
      });
    } else {
      // Remove filter if empty
      const newFilters = { ...tempColumnFilters };
      delete newFilters[columnName];
      setTempColumnFilters(newFilters);
    }
  };

  // Update text/date filter
  const updateTextFilter = (value) => {
    const { columnName } = activeSubmenu;
    setSubmenuFilter(value);

    if (value) {
      setTempColumnFilters({
        ...tempColumnFilters,
        [columnName]: value
      });
    } else {
      const newFilters = { ...tempColumnFilters };
      delete newFilters[columnName];
      setTempColumnFilters(newFilters);
    }
  };

  // Update number filter (min/max)
  const updateNumberFilter = (type, value) => {
    const { columnName } = activeSubmenu;

    if (type === 'min') {
      setNumberFilterMin(value);
    } else {
      setNumberFilterMax(value);
    }

    // Update temp filter with min-max format
    const min = type === 'min' ? value : numberFilterMin;
    const max = type === 'max' ? value : numberFilterMax;

    if (min || max) {
      const filterValue = `${min || ''}-${max || ''}`;
      setTempColumnFilters({
        ...tempColumnFilters,
        [columnName]: filterValue
      });
    } else {
      const newFilters = { ...tempColumnFilters };
      delete newFilters[columnName];
      setTempColumnFilters(newFilters);
    }
  };

  // Update boolean filter
  const updateBooleanFilter = (value) => {
    const { columnName } = activeSubmenu;
    setSubmenuFilter(value);

    if (value) {
      setTempColumnFilters({
        ...tempColumnFilters,
        [columnName]: value
      });
    } else {
      const newFilters = { ...tempColumnFilters };
      delete newFilters[columnName];
      setTempColumnFilters(newFilters);
    }
  };

  // Clear all filters
  const clearColumns = () => {
    const allVisible = {};
    columns.forEach(col => {
      allVisible[col.column_name] = true;
    });
    allVisible['id'] = true;
    allVisible['phone_number'] = true;
    allVisible['call_direction'] = true;
    allVisible['creation_date'] = true;
    allVisible['response_time'] = true;
    allVisible['transcription'] = true;

    setTempColumnVisibility(allVisible);
    setTempColumnFilters({});
    closeFilterSubmenu();
  };

  // Apply all changes
  const applyColumns = () => {
    setColumnVisibility(tempColumnVisibility);
    setColumnFilters(tempColumnFilters);

    // Separate source_type filter from other column filters
    const { source_type, ...otherFilters } = tempColumnFilters;
    const result = {
      columnVisibility: tempColumnVisibility,
      columnFilters: otherFilters
    };

    // Convert source_type filter to sourceTypes format
    if (source_type) {
      const sourceList = source_type.split(',').map(s => s.trim());
      const sourceTypes = {};
      sourceList.forEach(type => {
        sourceTypes[type] = true;
      });
      result.sourceTypes = sourceTypes;
    }

    onApplyFilter(result);
    closeFilterSubmenu();
    onClose();
  };

  // Cancel changes
  const cancelColumns = () => {
    setTempColumnVisibility(columnVisibility);
    setTempColumnFilters(columnFilters);
    closeFilterSubmenu();
    onClose();
  };

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedInDropdown = dropdownRef.current && dropdownRef.current.contains(event.target);
      const clickedInSubmenu = submenuRef.current && submenuRef.current.contains(event.target);
      const clickedInAnchor = anchorEl && anchorEl.contains(event.target);

      if (!clickedInDropdown && !clickedInSubmenu && !clickedInAnchor) {
        cancelColumns();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [show, anchorEl, columnVisibility, columnFilters]);

  // Render column row
  const renderColumnRow = (columnName, label, column = null) => {
    const isVisible = tempColumnVisibility[columnName] !== false;
    const hasFilter = tempColumnFilters[columnName];
    const dataType = column ? column.data_type : (columnName === 'creation_date' ? 'date' : 'text');

    return (
      <div
        key={columnName}
        className="column-checkbox-item"
        onClick={(e) => e.stopPropagation()}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '8px 16px',
          backgroundColor: 'transparent',
          borderLeft: '3px solid transparent',
          transition: 'all 0.2s'
        }}
      >
        {/* Visibility Checkbox */}
        <div
          className={`custom-checkbox ${isVisible ? 'checked' : ''}`}
          onClick={() => toggleColumn(columnName)}
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            border: isVisible ? 'none' : '2px solid rgba(255,255,255,0.2)',
            background: isVisible ? '#BEFF1D' : 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          {isVisible && (
            <IconifyIcon icon="mdi:check" width={22} height={22} style={{ color: '#000', fontWeight: 'bold' }} />
          )}
        </div>

        {/* Column Label */}
        <label
          style={{
            minWidth: '150px',
            fontSize: 'var(--font-size-md)',
            color: 'var(--bs-body-color)',
            fontWeight: '500',
            cursor: 'pointer',
            margin: 0
          }}
          onClick={() => toggleColumn(columnName)}
        >
          {label}
        </label>

        {/* Filter Input/Display - Always show for filterable columns */}
        {isVisible && columnName !== 'id' && columnName !== 'transcription' && (
          <div
            onClick={(e) => openFilterSubmenu(columnName, column, dataType, e)}
            style={{
              flex: 1,
              padding: '10px 14px',
              background: hasFilter ? '#BEFF1D' : 'rgba(255,255,255,0.05)',
              borderRadius: '8px',
              fontSize: 'var(--font-size-base)',
              color: hasFilter ? '#000' : 'rgba(255,255,255,0.3)',
              fontWeight: hasFilter ? '700' : 'normal',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              cursor: 'pointer',
              border: hasFilter ? 'none' : '1px solid rgba(255,255,255,0.08)',
              transition: 'all 0.2s'
            }}
          >
            {hasFilter ? (
              <>
                {dataType === 'date' && (
                  <IconifyIcon icon="mdi:calendar" width={16} height={16} style={{ flexShrink: 0 }} />
                )}
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {(() => {
                    const filterValue = tempColumnFilters[columnName];
                    if (columnName === 'source_type' && filterValue) {
                      // Translate each source type value
                      const values = filterValue.split(',').map(v => v.trim());
                      const translated = values.map(v => {
                        if (v === 'call-incoming') return t('filters.incomingCall');
                        if (v === 'call-outgoing') return t('filters.outgoingCall');
                        if (v === 'call') return t('filters.call');  // For raw "call" value from DB
                        if (v === 'telegram') return t('filters.telegram');
                        if (v === 'instagram') return t('filters.instagram');
                        return v;
                      });
                      return translated.join(', ');
                    }
                    return filterValue;
                  })()}
                </span>
                {(dataType === 'date' || dataType === 'list') && (
                  <IconifyIcon icon="mdi:chevron-down" width={18} height={18} style={{ flexShrink: 0, opacity: 0.8 }} />
                )}
              </>
            ) : (
              <>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {dataType === 'boolean' && column && column.actual_values ?
                    column.actual_values.join(' / ') :
                   dataType === 'list' && column && column.actual_values ?
                    column.actual_values.slice(0, 3).join(' / ') + (column.actual_values.length > 3 ? '...' : '') :
                   dataType === 'boolean' ? 'boolean' :
                   dataType === 'date' ? 'dd/mm/yyyy' :
                   dataType === 'list' ? 'list' :
                   dataType === 'number' ? 'min - max' :
                   'text'}
                </span>
                {(dataType === 'list' || dataType === 'boolean') && (
                  <IconifyIcon icon="mdi:chevron-down" width={18} height={18} style={{ flexShrink: 0, opacity: 0.5 }} />
                )}
              </>
            )}
          </div>
        )}

        {/* Spacer for ID and Transcription */}
        {isVisible && (columnName === 'id' || columnName === 'transcription') && <div style={{ flex: 1 }} />}
      </div>
    );
  };

  // Render filter submenu
  const renderFilterSubmenu = () => {
    if (!activeSubmenu) return null;

    const { columnName, column, type } = activeSubmenu;
    const position = getSubmenuPosition();

    return (
      <div
        ref={submenuRef}
        className="filter-submenu"
        style={{
          position: 'fixed',
          top: `${position.top}px`,
          left: `${position.left}px`,
          zIndex: 1052,
          minWidth: '320px',
          maxWidth: '380px',
          maxHeight: `${Math.min(600, window.innerHeight - position.top - 20)}px`,
          overflowY: 'auto',
          boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          display: 'flex',
          flexDirection: 'column'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: '20px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ fontSize: 'var(--font-size-lg)', fontWeight: '600', color: 'var(--bs-body-color)', marginBottom: '6px' }}>
            {column ? getColumnTitle(column, t) : t(`filters.${columnName}`) || columnName}
          </div>
          <div style={{ fontSize: 'var(--font-size-sm)', color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: '6px' }}>
            {type === 'text' && <><IconifyIcon icon="mdi:text" width={14} /> {t('filters.textFilter')}</>}
            {type === 'number' && <><IconifyIcon icon="mdi:numeric" width={14} /> {t('filters.numberFilter')}</>}
            {type === 'boolean' && <><IconifyIcon icon="mdi:checkbox-marked-circle-outline" width={14} /> {t('filters.booleanFilter')}</>}
            {type === 'list' && <><IconifyIcon icon="mdi:format-list-bulleted" width={14} /> {t('filters.selectOption')}</>}
            {type === 'date' && <><IconifyIcon icon="mdi:calendar" width={14} /> {t('filters.dateFilter')}</>}          </div>
        </div>

        {/* Filter Input */}
        <div style={{ padding: '20px', flex: 1, overflowY: 'auto' }}>
          {type === 'text' && (
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                className="form-control"
                placeholder={t('filters.enterText')}
                value={submenuFilter}
                onChange={(e) => updateTextFilter(e.target.value)}
                autoFocus
                style={{
                  background: '#1e2330',
                  border: '2px solid rgba(255,255,255,0.1)',
                  color: 'var(--bs-body-color)',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  fontSize: 'var(--font-size-base)',
                  width: '100%',
                  outline: 'none',
                  transition: 'border-color 0.2s'
                }}
                onFocus={(e) => e.target.style.borderColor = '#BEFF1D'}
                onBlur={(e) => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
              />
            </div>
          )}

          {type === 'number' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{
                  display: 'block',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: '500',
                  color: 'rgba(255,255,255,0.6)',
                  marginBottom: '8px'
                }}>
                  {t('filters.minimum')}
                </label>
                <input
                  type="number"
                  className="form-control"
                  placeholder={t('filters.minValue')}
                  value={numberFilterMin}
                  onChange={(e) => updateNumberFilter('min', e.target.value)}
                  autoFocus
                  style={{
                    background: '#1e2330',
                    border: '2px solid rgba(255,255,255,0.1)',
                    color: 'var(--bs-body-color)',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    fontSize: 'var(--font-size-base)',
                    width: '100%',
                    outline: 'none',
                    transition: 'border-color 0.2s'
                  }}
                  onFocus={(e) => e.target.style.borderColor = '#BEFF1D'}
                  onBlur={(e) => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
                />
              </div>
              <div>
                <label style={{
                  display: 'block',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: '500',
                  color: 'rgba(255,255,255,0.6)',
                  marginBottom: '8px'
                }}>
                  {t('filters.maximum')}
                </label>
                <input
                  type="number"
                  className="form-control"
                  placeholder={t('filters.maxValue')}
                  value={numberFilterMax}
                  onChange={(e) => updateNumberFilter('max', e.target.value)}
                  style={{
                    background: '#1e2330',
                    border: '2px solid rgba(255,255,255,0.1)',
                    color: 'var(--bs-body-color)',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    fontSize: 'var(--font-size-base)',
                    width: '100%',
                    outline: 'none',
                    transition: 'border-color 0.2s'
                  }}
                  onFocus={(e) => e.target.style.borderColor = '#BEFF1D'}
                  onBlur={(e) => e.target.style.borderColor = 'rgba(255,255,255,0.1)'}
                />
              </div>
            </div>
          )}

          {type === 'boolean' && column && column.actual_values && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Display boolean options from dynamic_column_values unique values */}
              {column.actual_values.map((option, index) => {
                const isSelected = submenuFilter === option;
                return (
                  <div
                    key={index}
                    onClick={() => updateBooleanFilter(option)}
                    style={{
                      padding: '14px 16px',
                      background: isSelected ? 'rgba(16, 185, 129, 0.15)' : '#1e2330',
                      border: isSelected ? '2px solid #BEFF1D' : '2px solid transparent',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px'
                    }}
                  >
                    <div style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      border: isSelected ? 'none' : '2px solid rgba(255,255,255,0.3)',
                      background: isSelected ? '#BEFF1D' : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      {isSelected && (
                        <div style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#000' }} />
                      )}
                    </div>
                    <span style={{ fontSize: 'var(--font-size-base)', fontWeight: isSelected ? '600' : '400' }}>
                      {option}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {type === 'list' && column && (column.actual_values || column.list_options) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {(column.actual_values || column.list_options).map((option, index) => {
                const isSelected = submenuListSelection.includes(option);
                return (
                  <div
                    key={index}
                    onClick={() => toggleListOption(option)}
                    style={{
                      padding: '14px 16px',
                      background: isSelected ? 'rgba(16, 185, 129, 0.15)' : '#1e2330',
                      border: isSelected ? '2px solid #BEFF1D' : '2px solid transparent',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px'
                    }}
                  >
                    {/* Checkbox */}
                    <div
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '6px',
                        border: isSelected ? 'none' : '2px solid rgba(255,255,255,0.3)',
                        background: isSelected ? '#BEFF1D' : 'transparent',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        transition: 'all 0.2s'
                      }}
                    >
                      {isSelected && (
                        <IconifyIcon icon="mdi:check" width={16} height={16} style={{ color: '#000', fontWeight: 'bold' }} />
                      )}
                    </div>
                    {/* Option Label */}
                    <span style={{
                      flex: 1,
                      color: 'var(--bs-body-color)',
                      fontWeight: isSelected ? '600' : '400',
                      fontSize: 'var(--font-size-base)'
                    }}>
                      {columnName === 'source_type' && option === 'call-incoming' ? t('filters.incomingCall') :
                       columnName === 'source_type' && option === 'call-outgoing' ? t('filters.outgoingCall') :
                       columnName === 'source_type' && option === 'telegram' ? t('filters.telegram') :
                       columnName === 'source_type' && option === 'instagram' ? t('filters.instagram') :
                       option.charAt(0).toUpperCase() + option.slice(1)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {type === 'date' && (
            <div style={{ background: '#14191f', borderRadius: '8px', overflow: 'hidden' }}>
              <input
                type="date"
                className="form-control"
                value={submenuFilter}
                onChange={(e) => updateTextFilter(e.target.value)}
                style={{
                  background: '#1e2330',
                  border: '1px solid rgba(255,255,255,0.1)',
                  color: 'var(--bs-body-color)',
                  borderRadius: '8px',
                  padding: '10px 12px',
                  width: '100%'
                }}
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  if (!show) return null;

  const position = getDropdownPosition();

  return (
    <>
      <div
        ref={dropdownRef}
        className="filter-submenu columns-submenu"
        style={{
          position: 'fixed',
          top: `${position.top}px`,
          left: `${position.left}px`,
          maxHeight: `${window.innerHeight - position.top - 60}px`,
          zIndex: 1051,
          minWidth: '420px'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="columns-header">
          <span style={{ fontSize: 'var(--font-size-base)', fontWeight: '500', color: 'rgba(255,255,255,0.6)' }}>
            {t('filters.filterByColumns')}
          </span>
          <span className="columns-clear-btn" onClick={clearColumns}>
            {t('filters.clear')}
          </span>
        </div>

        {/* Columns List */}
        <div className="columns-list">
          {/* Static Columns */}
          {renderColumnRow('id', 'ID')}
          {renderColumnRow('phone_number', t('filters.phoneNumber'))}
          {renderColumnRow('operator_name', t('calls.operator'), {
            data_type: 'list',
            list_options: operators.map(op => op.name)
          })}
          {renderColumnRow('creation_date', t('filters.creationDate'))}
          {renderColumnRow('response_time', t('calls.responseTime'), {
            data_type: 'number'
          })}

          {/* Dynamic Columns */}
          {columns.map(column => renderColumnRow(column.column_name, getColumnTitle(column, t), column))}

          {/* Transcription */}
          {renderColumnRow('transcription', t('filters.transcription'))}
        </div>

        {/* Footer Actions */}
        <div className="columns-actions">
          <button className="cancel-btn" onClick={cancelColumns}>
            {t('common.cancel')}
          </button>
          <button className="apply-btn" onClick={applyColumns}>
            {t('common.apply')}
          </button>
        </div>
      </div>

      {/* Filter Submenu */}
      {renderFilterSubmenu()}
    </>
  );
};

export default ColumnsDropdown;
