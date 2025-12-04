import { useState, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import './DataTable.css';

/**
 * Reusable DataTable component with Calls-like design
 * Features:
 * - Glassmorphic header with rounded corners
 * - Sorting functionality
 * - Column visibility control
 * - Collapsible rows (optional)
 * - Summary row (optional)
 */
const DataTable = ({
  columns = [],          // [{ key, label, sortable, render, width }]
  data = [],             // Array of row data
  hiddenColumns = [],    // Array of hidden column keys
  sortable = true,       // Enable/disable sorting
  defaultSortField = null,
  defaultSortOrder = 'desc',
  onSort,                // External sort handler (for URL-based sorting)
  sortField: externalSortField,
  sortOrder: externalSortOrder,
  renderRow,             // Custom row renderer (for collapsible rows)
  summary,               // Summary data for footer
  emptyMessage,          // Message when no data
  className = '',
  stickyHeader = true,
  rowKey = 'id',         // Key field for row identification
}) => {
  const { t } = useTranslation();

  // Internal sort state (used when no external sort handler)
  const [internalSortField, setInternalSortField] = useState(defaultSortField);
  const [internalSortOrder, setInternalSortOrder] = useState(defaultSortOrder);

  // Use external or internal sort state
  const sortField = externalSortField ?? internalSortField;
  const sortOrder = externalSortOrder ?? internalSortOrder;

  // Filter visible columns
  const visibleColumns = useMemo(() => {
    return columns.filter(col => !hiddenColumns.includes(col.key));
  }, [columns, hiddenColumns]);

  // Handle sort click
  const handleSort = useCallback((columnKey) => {
    if (!sortable) return;

    const column = columns.find(c => c.key === columnKey);
    if (!column?.sortable) return;

    let newSortField = columnKey;
    let newSortOrder = 'desc';

    if (sortField === columnKey) {
      if (sortOrder === 'desc') {
        newSortOrder = 'asc';
      } else {
        newSortField = null;
        newSortOrder = 'desc';
      }
    }

    if (onSort) {
      onSort(newSortField, newSortOrder);
    } else {
      setInternalSortField(newSortField);
      setInternalSortOrder(newSortOrder);
    }
  }, [sortable, columns, sortField, sortOrder, onSort]);

  // Sort data if using internal sorting
  const sortedData = useMemo(() => {
    if (!sortField || onSort) return data; // Skip if external sorting

    return [...data].sort((a, b) => {
      const aVal = a[sortField];
      const bVal = b[sortField];

      if (aVal === null || aVal === undefined) return 1;
      if (bVal === null || bVal === undefined) return -1;

      let comparison = 0;
      if (typeof aVal === 'number' && typeof bVal === 'number') {
        comparison = aVal - bVal;
      } else {
        comparison = String(aVal).localeCompare(String(bVal));
      }

      return sortOrder === 'asc' ? comparison : -comparison;
    });
  }, [data, sortField, sortOrder, onSort]);

  // Render sort indicator
  const renderSortIndicator = (columnKey) => {
    const column = columns.find(c => c.key === columnKey);
    if (!sortable || !column?.sortable) return null;

    const isActive = sortField === columnKey;

    return (
      <span className="sort-indicator">
        {isActive ? (
          <IconifyIcon
            icon={sortOrder === 'asc' ? 'solar:alt-arrow-up-bold' : 'solar:alt-arrow-down-bold'}
            width={14}
            style={{ color: '#BEFF1D' }}
          />
        ) : (
          <IconifyIcon
            icon="solar:sort-vertical-linear"
            width={14}
            style={{ opacity: 0.3 }}
          />
        )}
      </span>
    );
  };

  if (!data.length) {
    return (
      <div className="data-table-empty">
        {emptyMessage || t('common.noData', 'Ma\'lumot topilmadi')}
      </div>
    );
  }

  return (
    <div className={`data-table-wrapper ${className}`}>
      <div className="data-table-container">
        <table className="data-table">
          <thead className={stickyHeader ? 'sticky-header' : ''}>
            <tr>
              {visibleColumns.map((column, index) => (
                <th
                  key={column.key}
                  className={`
                    ${column.sortable && sortable ? 'sortable' : ''}
                    ${sortField === column.key ? 'sorted' : ''}
                    ${index === 0 ? 'first-col' : ''}
                    ${index === visibleColumns.length - 1 ? 'last-col' : ''}
                  `}
                  style={{ width: column.width }}
                  onClick={() => column.sortable && handleSort(column.key)}
                >
                  <div className="th-content">
                    <span>{column.label}</span>
                    {renderSortIndicator(column.key)}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {renderRow ? (
              // Custom row rendering (for collapsible rows)
              sortedData.map((row, rowIndex) => renderRow(row, rowIndex, visibleColumns))
            ) : (
              // Default row rendering
              sortedData.map((row, rowIndex) => (
                <tr
                  key={row[rowKey] || rowIndex}
                  className={`
                    ${rowIndex === 0 ? 'first-row' : ''}
                    ${rowIndex === sortedData.length - 1 ? 'last-row' : ''}
                  `}
                >
                  {visibleColumns.map((column, colIndex) => (
                    <td
                      key={column.key}
                      className={`
                        ${colIndex === 0 ? 'first-col' : ''}
                        ${colIndex === visibleColumns.length - 1 ? 'last-col' : ''}
                        ${rowIndex === 0 ? 'first-row' : ''}
                        ${rowIndex === sortedData.length - 1 ? 'last-row' : ''}
                      `}
                    >
                      {column.render ? column.render(row[column.key], row) : row[column.key]}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Summary Footer */}
      {summary && (
        <div className="data-table-summary">
          {summary}
        </div>
      )}
    </div>
  );
};

export default DataTable;
