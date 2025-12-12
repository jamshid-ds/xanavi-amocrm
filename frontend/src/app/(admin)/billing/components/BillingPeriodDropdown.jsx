import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '../../calls/components/FilterDropdown.css';

const BillingPeriodDropdown = ({
  show,
  onClose,
  anchorEl,
  type, // 'month' or 'year'
  options, // array of { value, label }
  selectedValue,
  onSelect
}) => {
  const { t } = useTranslation();
  const dropdownRef = useRef(null);

  // Position calculation
  const getDropdownPosition = () => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    const dropdownHeight = type === 'month' ? 400 : 150;
    const viewportHeight = window.innerHeight;

    let top = rect.bottom + 8;

    // Check if dropdown would overflow viewport
    if (top + dropdownHeight > viewportHeight) {
      top = rect.top - dropdownHeight - 8;
    }

    return {
      top: Math.max(10, top),
      left: rect.left
    };
  };

  // Handle selection
  const handleSelect = (value) => {
    onSelect(value);
    onClose();
  };

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedInDropdown = dropdownRef.current && dropdownRef.current.contains(event.target);
      const clickedInAnchor = anchorEl && anchorEl.contains(event.target);

      if (!clickedInDropdown && !clickedInAnchor) {
        onClose();
      }
    };

    if (show) {
      // Use setTimeout to avoid immediate close on the same click that opened it
      const timeoutId = setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 0);

      return () => {
        clearTimeout(timeoutId);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [show, anchorEl, onClose]);

  if (!show) return null;

  const position = getDropdownPosition();

  return (
    <div
      ref={dropdownRef}
      className="filter-submenu"
      style={{
        position: 'fixed',
        top: `${position.top}px`,
        left: `${position.left}px`,
        zIndex: 1051,
        minWidth: '160px',
        maxHeight: type === 'month' ? '400px' : '150px',
        overflowY: 'auto',
        padding: '8px'
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {options.map(option => (
        <div
          key={option.value}
          className={`filter-submenu-item ${selectedValue === option.value ? 'active' : ''}`}
          onClick={() => handleSelect(option.value)}
        >
          {option.label}
        </div>
      ))}
    </div>
  );
};

export default BillingPeriodDropdown;
