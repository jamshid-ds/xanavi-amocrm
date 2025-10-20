import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import './FilterDropdown.css';

const ColumnsDropdown = ({ show, onClose, anchorEl, columns, onApplyFilter, initialColumnVisibility = null }) => {
  const { t } = useTranslation();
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
        zIndex: 1051
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header with Clear button */}
      <div className="columns-header">
        <span style={{ fontSize: '14px', fontWeight: '500', color: 'var(--bs-body-color)' }}>
          {t('filters.columns')}
        </span>
        <span className="columns-clear-btn" onClick={clearColumns}>
          Clear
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
  );
};

export default ColumnsDropdown;
