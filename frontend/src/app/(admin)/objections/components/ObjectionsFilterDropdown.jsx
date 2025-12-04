import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import '../../calls/components/FilterDropdown.css';

const ObjectionsFilterDropdown = ({
  show,
  onClose,
  anchorEl,
  filterType, // 'operator' or 'category'
  options, // array of { value, label }
  selectedValues, // array of selected values (multiple selection)
  onApply,
  onClear
}) => {
  const { t } = useTranslation();
  const dropdownRef = useRef(null);

  // Multiple selection state
  const [tempSelected, setTempSelected] = useState(selectedValues || []);

  // Sync temp with actual value when dropdown opens
  useEffect(() => {
    if (show) {
      setTempSelected(selectedValues || []);
    }
  }, [show, selectedValues]);

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  };

  // Toggle selection (multiple)
  const toggleOption = (value) => {
    if (tempSelected.includes(value)) {
      setTempSelected(tempSelected.filter(v => v !== value));
    } else {
      setTempSelected([...tempSelected, value]);
    }
  };

  // Select all
  const selectAll = () => {
    setTempSelected(options.map(o => o.value));
  };

  // Clear selection
  const clearSelection = () => {
    setTempSelected([]);
  };

  // Apply changes
  const applySelection = () => {
    onApply(tempSelected);
    onClose();
  };

  // Cancel changes
  const cancelSelection = () => {
    setTempSelected(selectedValues || []);
    onClose();
  };

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedInDropdown = dropdownRef.current && dropdownRef.current.contains(event.target);
      const clickedInAnchor = anchorEl && anchorEl.contains(event.target);

      if (!clickedInDropdown && !clickedInAnchor) {
        cancelSelection();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [show, anchorEl, selectedValues]);

  // Get active filter count
  const activeFilterCount = tempSelected.length;

  // Render option row - same design as ColumnsDropdown
  const renderOptionRow = (option) => {
    const isSelected = tempSelected.includes(option.value);

    return (
      <div
        key={option.value}
        className="column-checkbox-item"
        onClick={() => toggleOption(option.value)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '8px 16px',
          backgroundColor: 'transparent',
          borderLeft: '3px solid transparent',
          transition: 'all 0.2s',
          cursor: 'pointer'
        }}
      >
        {/* Checkbox - same style as ColumnsDropdown */}
        <div
          className={`custom-checkbox ${isSelected ? 'checked' : ''}`}
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '8px',
            border: isSelected ? 'none' : '2px solid rgba(255,255,255,0.2)',
            background: isSelected ? '#BEFF1D' : 'transparent',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            transition: 'all 0.2s'
          }}
        >
          {isSelected && (
            <IconifyIcon icon="mdi:check" width={22} height={22} style={{ color: '#000', fontWeight: 'bold' }} />
          )}
        </div>

        {/* Option Label */}
        <label
          style={{
            minWidth: '150px',
            fontSize: 'var(--font-size-md)',
            color: 'var(--bs-body-color)',
            fontWeight: '500',
            cursor: 'pointer',
            margin: 0,
            flex: 1
          }}
        >
          {option.label}
        </label>
      </div>
    );
  };

  if (!show) return null;

  const position = getDropdownPosition();
  const filterTitle = filterType === 'operator'
    ? t('objections.filterByOperator', 'Operator bo\'yicha')
    : t('objections.filterByCategory', 'Kategoriya bo\'yicha');

  return (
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
      {/* Header - same as ColumnsDropdown */}
      <div className="columns-header">
        <span style={{ fontSize: 'var(--font-size-base)', fontWeight: '500', color: 'rgba(255,255,255,0.6)' }}>
          {filterTitle}
          {activeFilterCount > 0 && (
            <span style={{
              marginLeft: '8px',
              background: '#BEFF1D',
              color: '#000',
              padding: '2px 8px',
              borderRadius: '10px',
              fontSize: 'var(--font-size-sm)',
              fontWeight: '600'
            }}>
              {activeFilterCount}
            </span>
          )}
        </span>
        <span className="columns-clear-btn" onClick={clearSelection}>
          {t('filters.clear') || 'Tozalash'}
        </span>
      </div>

      {/* Select All row */}
      <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
        <div
          onClick={selectAll}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '8px 16px',
            backgroundColor: 'transparent',
            borderRadius: '8px',
            cursor: 'pointer',
            transition: 'all 0.2s'
          }}
        >
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '8px',
              border: tempSelected.length === options.length ? 'none' : '2px solid rgba(255,255,255,0.2)',
              background: tempSelected.length === options.length ? '#BEFF1D' : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            {tempSelected.length === options.length && (
              <IconifyIcon icon="mdi:check" width={22} height={22} style={{ color: '#000' }} />
            )}
          </div>
          <span style={{ fontSize: 'var(--font-size-md)', color: 'var(--bs-body-color)', fontWeight: '500' }}>
            {filterType === 'operator'
              ? t('objections.allOperators', 'Barcha operatorlar')
              : t('objections.allCategories', 'Barcha kategoriyalar')}
          </span>
        </div>
      </div>

      {/* Options List */}
      <div className="columns-list">
        {options.map(option => renderOptionRow(option))}
      </div>

      {/* Footer Actions - same as ColumnsDropdown */}
      <div className="columns-actions">
        <button className="cancel-btn" onClick={cancelSelection}>
          {t('common.cancel') || 'Bekor'}
        </button>
        <button className="apply-btn" onClick={applySelection}>
          {t('common.apply') || 'Qo\'llash'}
        </button>
      </div>
    </div>
  );
};

export default ObjectionsFilterDropdown;
