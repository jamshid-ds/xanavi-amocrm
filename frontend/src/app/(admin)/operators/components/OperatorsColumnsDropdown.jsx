import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '../../calls/components/FilterDropdown.css';
import { getColumnTitle } from '@/utils/columnTranslation';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const OperatorsColumnsDropdown = ({ show, onClose, anchorEl, columns, onApplyFilter, initialColumnVisibility = null }) => {
  const { t, i18n } = useTranslation();
  const dropdownRef = useRef(null);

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
        initialVisibility['operator_name'] = true;
        initialVisibility['total_calls'] = true;

        columns.forEach(col => {
          initialVisibility[col.column_name] = true;
        });
      }

      setColumnVisibility(initialVisibility);
      setTempColumnVisibility(initialVisibility);
    }
  }, [columns, initialColumnVisibility]);

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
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
    const allVisible = {
      operator_name: true,
      total_calls: true
    };
    columns.forEach(col => {
      allVisible[col.column_name] = true;
    });

    setTempColumnVisibility(allVisible);
  };

  // Apply column changes
  const applyColumns = () => {
    setColumnVisibility(tempColumnVisibility);
    onApplyFilter({
      columnVisibility: tempColumnVisibility
    });
    onClose();
  };

  // Cancel column changes
  const cancelColumns = () => {
    setTempColumnVisibility(columnVisibility);
    onClose();
  };

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target) &&
          anchorEl && !anchorEl.contains(event.target)) {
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
      {/* Header with Clear button */}
      <div className="columns-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IconifyIcon icon="mdi:menu" width={20} height={20} style={{ color: 'rgba(255,255,255,0.6)' }} />
          <span style={{ fontSize: 'var(--font-size-md)', fontWeight: '500', color: 'var(--bs-body-color)' }}>
            {t('filters.filter') || 'Фильтр'}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <IconifyIcon icon="mdi:delete-outline" width={16} height={16} style={{ color: '#ef4444' }} />
          <span className="columns-clear-btn" onClick={clearColumns}>
            {t('filters.clear') || 'Очистить'}
          </span>
        </div>
      </div>

      {/* Select All Option */}
      <div style={{ padding: '8px 16px', borderBottom: '1px solid rgba(255, 255, 255, 0.05)', display: 'flex', justifyContent: 'flex-end' }}>
        <span
          className="columns-clear-btn"
          onClick={() => {
            const allVisible = {
              operator_name: true,
              total_calls: true
            };
            columns.forEach(col => {
              allVisible[col.column_name] = true;
            });
            setTempColumnVisibility(allVisible);
          }}
          style={{ color: 'rgba(255,255,255,0.7)', fontSize: 'var(--font-size-sm)', cursor: 'pointer' }}
        >
          {t('filters.selectAll') || 'Выбрать все'}
        </span>
      </div>

      <div className="columns-list">
        {/* Static columns */}
        <div
          className="column-checkbox-item"
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '8px 16px',
            backgroundColor: 'transparent',
            transition: 'all 0.2s'
          }}
        >
          <div
            className={`custom-checkbox ${tempColumnVisibility['operator_name'] !== false ? 'checked' : ''}`}
            onClick={() => toggleColumn('operator_name')}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: tempColumnVisibility['operator_name'] !== false ? 'none' : '2px solid rgba(255,255,255,0.2)',
              background: tempColumnVisibility['operator_name'] !== false ? '#BEFF1D' : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            {tempColumnVisibility['operator_name'] !== false && (
              <IconifyIcon icon="mdi:check" width={22} height={22} style={{ color: '#000', fontWeight: 'bold' }} />
            )}
          </div>
          <label style={{ fontSize: 'var(--font-size-md)', color: 'var(--bs-body-color)', fontWeight: '500', cursor: 'pointer', flex: 1 }}>
            {t('operators.name')}
          </label>
        </div>

        <div
          className="column-checkbox-item"
          onClick={(e) => e.stopPropagation()}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            padding: '8px 16px',
            backgroundColor: 'transparent',
            transition: 'all 0.2s'
          }}
        >
          <div
            className={`custom-checkbox ${tempColumnVisibility['total_calls'] !== false ? 'checked' : ''}`}
            onClick={() => toggleColumn('total_calls')}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '50%',
              border: tempColumnVisibility['total_calls'] !== false ? 'none' : '2px solid rgba(255,255,255,0.2)',
              background: tempColumnVisibility['total_calls'] !== false ? '#BEFF1D' : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >
            {tempColumnVisibility['total_calls'] !== false && (
              <IconifyIcon icon="mdi:check" width={22} height={22} style={{ color: '#000', fontWeight: 'bold' }} />
            )}
          </div>
          <label style={{ fontSize: 'var(--font-size-md)', color: 'var(--bs-body-color)', fontWeight: '500', cursor: 'pointer', flex: 1 }}>
            {t('operators.totalCalls')}
          </label>
        </div>

        {/* Dynamic metric columns */}
        {columns.map(column => {
          const isVisible = tempColumnVisibility[column.column_name] !== false;
          return (
            <div
              key={column.id}
              className="column-checkbox-item"
              onClick={(e) => e.stopPropagation()}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                padding: '8px 16px',
                backgroundColor: 'transparent',
                transition: 'all 0.2s'
              }}
            >
              <div
                className={`custom-checkbox ${isVisible ? 'checked' : ''}`}
                onClick={() => toggleColumn(column.column_name)}
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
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
              <label style={{ fontSize: 'var(--font-size-md)', color: 'var(--bs-body-color)', fontWeight: '500', cursor: 'pointer', flex: 1 }}>
                {getColumnTitle(column, t, i18n.language)}
              </label>
            </div>
          );
        })}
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
  );
};

export default OperatorsColumnsDropdown;
