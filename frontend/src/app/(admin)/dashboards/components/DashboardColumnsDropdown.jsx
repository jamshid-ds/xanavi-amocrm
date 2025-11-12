import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import '../../calls/components/FilterDropdown.css';
import { getColumnTitle } from '@/utils/columnTranslation';

const DashboardColumnsDropdown = ({ show, onClose, anchorEl, columns, onApplyFilter, initialSelection = null }) => {
  const { t, i18n } = useTranslation();
  const dropdownRef = useRef(null);

  // Column selection state (which columns to show in dashboard)
  const [selectedColumns, setSelectedColumns] = useState({});
  const [tempSelectedColumns, setTempSelectedColumns] = useState({});

  // Initialize column selection
  useEffect(() => {
    if (columns && columns.length > 0) {
      let initialColumns = {};

      if (initialSelection) {
        initialColumns = { ...initialSelection };
      } else {
        // By default, select all columns
        columns.forEach(col => {
          initialColumns[col.column_name] = true;
        });
      }

      setSelectedColumns(initialColumns);
      setTempSelectedColumns(initialColumns);
    }
  }, [columns, initialSelection]);

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  };

  // Toggle column selection
  const toggleColumn = (columnName) => {
    setTempSelectedColumns({
      ...tempSelectedColumns,
      [columnName]: !tempSelectedColumns[columnName]
    });
  };

  // Select all columns
  const selectAll = () => {
    const allSelected = {};
    columns.forEach(col => {
      allSelected[col.column_name] = true;
    });
    setTempSelectedColumns(allSelected);
  };

  // Clear all selections
  const clearAll = () => {
    setTempSelectedColumns({});
  };

  // Apply changes
  const applySelection = () => {
    setSelectedColumns(tempSelectedColumns);
    onApplyFilter(tempSelectedColumns);
    onClose();
  };

  // Cancel changes
  const cancelSelection = () => {
    setTempSelectedColumns(selectedColumns);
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
  }, [show, anchorEl, selectedColumns]);

  // Count selected columns
  const selectedCount = Object.values(tempSelectedColumns).filter(v => v).length;

  // Render column row
  const renderColumnRow = (column) => {
    const isSelected = tempSelectedColumns[column.column_name] !== false;

    return (
      <div
        key={column.column_name}
        className="column-checkbox-item"
        onClick={() => toggleColumn(column.column_name)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '12px 16px',
          backgroundColor: 'transparent',
          borderLeft: '3px solid transparent',
          transition: 'all 0.2s',
          cursor: 'pointer'
        }}
      >
        {/* Checkbox */}
        <div
          className={`custom-checkbox ${isSelected ? 'checked' : ''}`}
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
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

        {/* Column Title */}
        <div style={{ flex: 1 }}>
          <div style={{
            fontSize: 'var(--font-size-md)',
            color: 'var(--bs-body-color)',
            fontWeight: '500',
            marginBottom: '2px'
          }}>
            {getColumnTitle(column, t, i18n.language)}
          </div>
          <div style={{
            fontSize: 'var(--font-size-xs)',
            color: 'rgba(255,255,255,0.4)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}>
            {column.data_type === 'text' && <><IconifyIcon icon="mdi:text" width={12} /> Text</>}
            {column.data_type === 'number' && <><IconifyIcon icon="mdi:numeric" width={12} /> Number</>}
            {column.data_type === 'boolean' && <><IconifyIcon icon="mdi:checkbox-marked-circle-outline" width={12} /> Boolean</>}
            {column.data_type === 'list' && <><IconifyIcon icon="mdi:format-list-bulleted" width={12} /> List</>}
            {column.data_type === 'date' && <><IconifyIcon icon="mdi:calendar" width={12} /> Date</>}
          </div>
        </div>
      </div>
    );
  };

  if (!show) return null;

  const position = getDropdownPosition();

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
      {/* Header */}
      <div className="columns-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IconifyIcon icon="mdi:menu" width={20} height={20} style={{ color: 'rgba(255,255,255,0.6)' }} />
          <span style={{ fontSize: 'var(--font-size-md)', fontWeight: '500', color: 'var(--bs-body-color)' }}>
            {t('filters.filter') || 'Фильтр'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <IconifyIcon icon="mdi:delete-outline" width={16} height={16} style={{ color: '#ef4444' }} />
          <span className="columns-clear-btn" onClick={clearAll}>
            {t('filters.clear') || 'Очистить'}
          </span>
        </div>
      </div>

      {/* Select All Option */}
      <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', justifyContent: 'flex-end' }}>
        <span
          className="columns-clear-btn"
          onClick={selectAll}
          style={{ color: 'rgba(255,255,255,0.7)', fontSize: 'var(--font-size-sm)', cursor: 'pointer' }}
        >
          {t('filters.selectAll') || 'Выбрать все'}
        </span>
      </div>

      {/* Columns List */}
      <div className="columns-list">
        {columns.map(column => renderColumnRow(column))}
      </div>

      {/* Footer Actions */}
      <div className="columns-actions">
        <button className="cancel-btn" onClick={cancelSelection}>
          {t('common.cancel')}
        </button>
        <button className="apply-btn" onClick={applySelection}>
          {t('common.apply')}
        </button>
      </div>
    </div>
  );
};

export default DashboardColumnsDropdown;
