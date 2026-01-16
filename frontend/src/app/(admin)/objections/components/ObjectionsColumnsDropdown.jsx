import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import '../../calls/components/FilterDropdown.css';

/**
 * ObjectionsColumnsDropdown - Filter dropdown for Objections page
 * Follows the same pattern as Calls page ColumnsDropdown
 */
const ObjectionsColumnsDropdown = ({
  show,
  onClose,
  anchorEl,
  activeTab, // 'categories' or 'operators'
  operators = [], // [{value, label}] for filtering
  categories = [], // category objects with name, name_ru, name_uz, name_en
  onApplyFilter,
  // URL-based filters passed from parent
  selectedOperators = [],
  selectedCategories = [],
  selectedNumberFilters = {}, // { columnKey: { min, max } }
  hiddenColumns = [] // array of hidden column keys
}) => {
  const { t, i18n } = useTranslation();

  // Get localized category name based on current language
  const getCategoryLabel = (cat) => {
    if (typeof cat === 'string') return cat;
    const lang = i18n.language;
    if (lang === 'ru' && cat.name_ru) return cat.name_ru;
    if (lang === 'uz' && cat.name_uz) return cat.name_uz;
    if (lang === 'en' && cat.name_en) return cat.name_en;
    return cat.name_ru || cat.name_uz || cat.name_en || cat.name;
  };

  // Get category value (raw name for URL)
  const getCategoryValue = (cat) => {
    if (typeof cat === 'string') return cat;
    return cat.name;
  };
  const dropdownRef = useRef(null);
  const submenuRef = useRef(null);

  // Mobile detection
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth <= 576 : false);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth <= 576);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Define columns based on active tab - memoized to prevent infinite loops
  const columns = useMemo(() => {
    if (activeTab === 'categories') {
      return [
        { key: 'category_name', label: t('objections.category', 'Kategoriya'), type: 'text', filterable: false },
        { key: 'total_count', label: t('objections.count', 'Soni'), type: 'number', filterable: true },
        { key: 'percentage_of_all', label: t('objections.percentage', '%'), type: 'number', filterable: true },
        { key: 'avg_handling_score', label: t('objections.avgScore', "O'rt. ball"), type: 'number', filterable: true },
        { key: 'success_rate', label: t('objections.successRate', 'Hal qilish %'), type: 'number', filterable: true },
        { key: 'recommendation', label: t('objections.recommendation', 'Tavsiya'), type: 'text', filterable: false },
        { key: 'operator_filter', label: t('objections.operators', 'Operatorlar'), type: 'list', filterable: true, options: operators }
      ];
    } else {
      return [
        { key: 'operator_name', label: t('objections.operator', 'Operator'), type: 'text', filterable: false },
        { key: 'category_name', label: t('objections.category', 'Kategoriya'), type: 'list', filterable: true, options: categories.map(c => ({ value: getCategoryValue(c), label: getCategoryLabel(c) })) },
        { key: 'objection_count', label: t('objections.count', 'Soni'), type: 'number', filterable: true },
        { key: 'avg_handling_score', label: t('objections.avgScore', "O'rt. ball"), type: 'number', filterable: true },
        { key: 'success_rate', label: t('objections.successRate', 'Muvaffaqiyat %'), type: 'number', filterable: true },
        { key: 'avg_clarifying_questions', label: t('objections.clarifyingQuestions', "O'rt. savollar"), type: 'number', filterable: true }
      ];
    }
  }, [activeTab, operators, categories, t, i18n.language]);

  // Temp state for filters (before apply)
  const [tempFilters, setTempFilters] = useState({
    operators: [],
    categories: [],
    numberFilters: {} // { columnKey: { min, max } }
  });

  // Column visibility state
  const [tempColumnVisibility, setTempColumnVisibility] = useState({});

  // Submenu state
  const [activeSubmenu, setActiveSubmenu] = useState(null);
  const [submenuListSelection, setSubmenuListSelection] = useState([]);
  const [numberFilterMin, setNumberFilterMin] = useState('');
  const [numberFilterMax, setNumberFilterMax] = useState('');

  // Sync temp filters and visibility when dropdown opens
  useEffect(() => {
    if (show) {
      setTempFilters({
        operators: Array.isArray(selectedOperators) ? [...selectedOperators] : [],
        categories: Array.isArray(selectedCategories) ? [...selectedCategories] : [],
        numberFilters: { ...(selectedNumberFilters || {}) }
      });
      // Initialize column visibility based on hiddenColumns
      const initialVisibility = {};
      columns.forEach(col => {
        initialVisibility[col.key] = !hiddenColumns.includes(col.key);
      });
      setTempColumnVisibility(initialVisibility);
    }
  }, [show, selectedOperators, selectedCategories, selectedNumberFilters, columns, hiddenColumns]);

  // Toggle column visibility
  const toggleColumn = (columnKey) => {
    setTempColumnVisibility(prev => ({
      ...prev,
      [columnKey]: !prev[columnKey]
    }));
  };

  // Position calculation
  const getDropdownPosition = useCallback(() => {
    if (!anchorEl) return { top: 0, left: 0 };
    const rect = anchorEl.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  }, [anchorEl]);

  // Get submenu position
  const getSubmenuPosition = useCallback(() => {
    if (!activeSubmenu || !activeSubmenu.anchorEl) return { top: 0, left: 0 };

    // On mobile, center the submenu on screen
    if (isMobile) {
      return {
        top: 'auto',
        left: 16,
        right: 16,
        bottom: 100, // Above bottom nav
        isMobileOverlay: true
      };
    }

    const rect = activeSubmenu.anchorEl.getBoundingClientRect();
    const dropdownRect = dropdownRef.current?.getBoundingClientRect();

    return {
      top: rect.top,
      left: dropdownRect ? dropdownRect.right + 8 : rect.right + 8,
      isMobileOverlay: false
    };
  }, [activeSubmenu, isMobile]);

  // Open filter submenu
  const openFilterSubmenu = (columnKey, column, event) => {
    event.stopPropagation();
    const anchorEl = event.currentTarget.closest('.column-checkbox-item');

    setActiveSubmenu({ columnKey, column, anchorEl });

    // Load current filter values
    if (column.type === 'list') {
      if (columnKey === 'operator_filter') {
        setSubmenuListSelection(Array.isArray(tempFilters.operators) ? [...tempFilters.operators] : []);
      } else if (columnKey === 'category_name') {
        setSubmenuListSelection(Array.isArray(tempFilters.categories) ? [...tempFilters.categories] : []);
      }
    } else if (column.type === 'number') {
      const numFilter = tempFilters.numberFilters[columnKey];
      setNumberFilterMin(numFilter?.min || '');
      setNumberFilterMax(numFilter?.max || '');
    }
  };

  // Close filter submenu
  const closeFilterSubmenu = () => {
    setActiveSubmenu(null);
    setSubmenuListSelection([]);
    setNumberFilterMin('');
    setNumberFilterMax('');
  };

  // Toggle list option selection
  const toggleListOption = (optionValue) => {
    const { columnKey } = activeSubmenu;
    let newSelection;

    if (submenuListSelection.includes(optionValue)) {
      newSelection = submenuListSelection.filter(o => o !== optionValue);
    } else {
      newSelection = [...submenuListSelection, optionValue];
    }

    setSubmenuListSelection(newSelection);

    // Update temp filter based on column type
    if (columnKey === 'operator_filter') {
      setTempFilters(prev => ({ ...prev, operators: newSelection }));
    } else if (columnKey === 'category_name') {
      setTempFilters(prev => ({ ...prev, categories: newSelection }));
    }
  };

  // Update number filter
  const updateNumberFilter = (type, value) => {
    const { columnKey } = activeSubmenu;

    const min = type === 'min' ? value : numberFilterMin;
    const max = type === 'max' ? value : numberFilterMax;

    if (type === 'min') setNumberFilterMin(value);
    if (type === 'max') setNumberFilterMax(value);

    setTempFilters(prev => ({
      ...prev,
      numberFilters: {
        ...prev.numberFilters,
        [columnKey]: { min: min || null, max: max || null }
      }
    }));
  };

  // Clear all filters
  const clearAllFilters = () => {
    setTempFilters({
      operators: [],
      categories: [],
      numberFilters: {}
    });
    closeFilterSubmenu();
  };

  // Apply all changes
  const applyFilters = () => {
    onApplyFilter({
      operators: tempFilters.operators,
      categories: tempFilters.categories,
      numberFilters: tempFilters.numberFilters,
      columnVisibility: tempColumnVisibility
    });

    closeFilterSubmenu();
    onClose();
  };

  // Cancel changes
  const cancelFilters = () => {
    setTempFilters({
      operators: Array.isArray(selectedOperators) ? [...selectedOperators] : [],
      categories: Array.isArray(selectedCategories) ? [...selectedCategories] : [],
      numberFilters: { ...(selectedNumberFilters || {}) }
    });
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
        cancelFilters();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [show, anchorEl, selectedOperators, selectedCategories]);

  // Get filter display text
  const getFilterDisplayText = (columnKey, column) => {
    if (column.type === 'list') {
      // operator_filter is for categories tab, category_name is for operators tab
      const selection = columnKey === 'operator_filter' ? tempFilters.operators :
                       columnKey === 'category_name' ? tempFilters.categories : [];
      if (selection.length === 0) return null;
      if (selection.length === 1) {
        const opt = column.options?.find(o => (typeof o === 'object' ? o.value : o) === selection[0]);
        return typeof opt === 'object' ? opt.label : opt || selection[0];
      }
      return `${selection.length} ta tanlangan`;
    }

    if (column.type === 'number') {
      const numFilter = tempFilters.numberFilters[columnKey];
      if (!numFilter || (!numFilter.min && !numFilter.max)) return null;
      if (numFilter.min && numFilter.max) return `${numFilter.min} - ${numFilter.max}`;
      if (numFilter.min) return `≥ ${numFilter.min}`;
      return `≤ ${numFilter.max}`;
    }

    return null;
  };

  // Render column row
  const renderColumnRow = (column) => {
    const filterText = getFilterDisplayText(column.key, column);
    const hasFilter = !!filterText;
    const isVisible = tempColumnVisibility[column.key] !== false;

    return (
      <div
        key={column.key}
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
          onClick={() => toggleColumn(column.key)}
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
          onClick={() => toggleColumn(column.key)}
        >
          {column.label}
        </label>

        {/* Filter Input/Display */}
        {column.filterable && (
          <div
            onClick={(e) => openFilterSubmenu(column.key, column, e)}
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
            <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {filterText || (column.type === 'number' ? 'min - max' : 'Tanlash...')}
            </span>
            <IconifyIcon icon="mdi:chevron-right" width={18} height={18} style={{ flexShrink: 0, opacity: hasFilter ? 0.8 : 0.5 }} />
          </div>
        )}

        {/* Spacer for non-filterable columns */}
        {!column.filterable && <div style={{ flex: 1 }} />}
      </div>
    );
  };

  // Render filter submenu
  const renderFilterSubmenu = () => {
    if (!activeSubmenu) return null;

    // Get fresh column data from current columns (not stale from activeSubmenu)
    const { columnKey } = activeSubmenu;
    const column = columns.find(c => c.key === columnKey) || activeSubmenu.column;
    const position = getSubmenuPosition();

    // Calculate maxHeight properly for mobile vs desktop
    const submenuMaxHeight = isMobile
      ? `${window.innerHeight - 260 - 100}px`  // 260px from top, 100px from bottom
      : `${Math.min(600, window.innerHeight - position.top - 20)}px`;

    return (
      <div
        ref={submenuRef}
        className="filter-submenu"
        style={{
          position: 'fixed',
          top: isMobile ? '260px' : `${position.top}px`,
          left: isMobile ? '16px' : `${position.left}px`,
          right: isMobile ? '16px' : undefined,
          zIndex: 1052,
          minWidth: isMobile ? undefined : '320px',
          maxWidth: isMobile ? undefined : '380px',
          maxHeight: submenuMaxHeight,
          overflow: 'hidden',
          boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
          display: 'flex',
          flexDirection: 'column'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{ padding: '16px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 'var(--font-size-lg)', fontWeight: '600', color: 'var(--bs-body-color)', marginBottom: '4px' }}>
              {column.label}
            </div>
            <div style={{ fontSize: 'var(--font-size-sm)', color: 'rgba(255,255,255,0.5)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {column.type === 'number' && <><IconifyIcon icon="mdi:numeric" width={14} /> {t('filters.numberFilter', 'Raqam filtri')}</>}
              {column.type === 'list' && <><IconifyIcon icon="mdi:format-list-bulleted" width={14} /> {t('filters.selectOption', 'Tanlang')}</>}
            </div>
          </div>
          {/* Close button */}
          <button
            onClick={closeFilterSubmenu}
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: 'none',
              borderRadius: '50%',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: 'rgba(255,255,255,0.7)'
            }}
          >
            <IconifyIcon icon="mdi:close" width={18} height={18} />
          </button>
        </div>

        {/* Filter Content */}
        <div style={{ padding: '16px', flex: 1, minHeight: 0, overflowY: 'auto' }}>
          {/* Number Filter */}
          {column.type === 'number' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div>
                <label style={{
                  display: 'block',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: '500',
                  color: 'rgba(255,255,255,0.6)',
                  marginBottom: '8px'
                }}>
                  {t('filters.minimum', 'Minimum')}
                </label>
                <input
                  type="number"
                  placeholder={t('filters.minValue', 'Min qiymat')}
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
                    outline: 'none'
                  }}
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
                  {t('filters.maximum', 'Maximum')}
                </label>
                <input
                  type="number"
                  placeholder={t('filters.maxValue', 'Max qiymat')}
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
                    outline: 'none'
                  }}
                />
              </div>
            </div>
          )}

          {/* List Filter */}
          {column.type === 'list' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {(!column.options || column.options.length === 0) && (
                <div style={{ color: 'rgba(255,255,255,0.5)', padding: '12px', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                  <IconifyIcon icon="solar:refresh-outline" width={16} className="spin" />
                  {t('common.loading', 'Yuklanmoqda...')}
                </div>
              )}
              {column.options && column.options.length > 0 && column.options.map((option, index) => {
                const optionValue = typeof option === 'object' ? option.value : option;
                const optionLabel = typeof option === 'object' ? option.label : option;
                const isSelected = submenuListSelection.includes(optionValue);

                return (
                  <div
                    key={index}
                    onClick={() => toggleListOption(optionValue)}
                    style={{
                      padding: '12px 16px',
                      background: isSelected ? 'rgba(190, 255, 29, 0.15)' : '#1e2330',
                      border: isSelected ? '2px solid #BEFF1D' : '2px solid transparent',
                      borderRadius: '10px',
                      cursor: 'pointer',
                      transition: 'all 0.2s',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px'
                    }}
                  >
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
                        flexShrink: 0
                      }}
                    >
                      {isSelected && (
                        <IconifyIcon icon="mdi:check" width={16} height={16} style={{ color: '#000' }} />
                      )}
                    </div>
                    <span style={{
                      flex: 1,
                      color: 'var(--bs-body-color)',
                      fontWeight: isSelected ? '600' : '400',
                      fontSize: 'var(--font-size-base)'
                    }}>
                      {optionLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  };

  if (!show) return null;

  const position = getDropdownPosition();
  const activeFilterCount = tempFilters.operators.length + tempFilters.categories.length + Object.keys(tempFilters.numberFilters).filter(k => tempFilters.numberFilters[k]?.min || tempFilters.numberFilters[k]?.max).length;

  // Main dropdown styles - CSS handles mobile via FilterDropdown.css
  const mainDropdownStyle = {
    position: 'fixed',
    top: `${position.top}px`,
    left: `${position.left}px`,
    maxHeight: `${window.innerHeight - position.top - 60}px`,
    zIndex: 1051,
    minWidth: '420px'
  };

  return (
    <>
      <div
        ref={dropdownRef}
        className="filter-submenu columns-submenu"
        style={mainDropdownStyle}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="columns-header">
          <span style={{ fontSize: 'var(--font-size-base)', fontWeight: '500', color: 'rgba(255,255,255,0.6)' }}>
            {t('filters.filterByColumns', 'Ustunlar bo\'yicha filter')}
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
          <span className="columns-clear-btn" onClick={clearAllFilters}>
            {t('filters.clear', 'Tozalash')}
          </span>
        </div>

        {/* Columns List */}
        <div className="columns-list">
          {columns.map(column => renderColumnRow(column))}
        </div>

        {/* Footer Actions */}
        <div className="columns-actions">
          <button className="cancel-btn" onClick={cancelFilters}>
            {t('common.cancel', 'Bekor')}
          </button>
          <button className="apply-btn" onClick={applyFilters}>
            {t('common.apply', 'Qo\'llash')}
          </button>
        </div>
      </div>

      {/* Filter Submenu */}
      {renderFilterSubmenu()}
    </>
  );
};

export default ObjectionsColumnsDropdown;
