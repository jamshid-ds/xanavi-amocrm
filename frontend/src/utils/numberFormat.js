/**
 * Number formatting utility using accounting.js
 * Formats numbers based on column's number_format setting
 */

import accounting from 'accounting';

// Configure accounting.js defaults
accounting.settings = {
  currency: {
    symbol: "$",
    format: "%s%v",  // %s = symbol, %v = value
    decimal: ".",
    thousand: ",",
    precision: 2
  },
  number: {
    precision: 2,
    thousand: ",",
    decimal: "."
  }
};

/**
 * Format number value based on format type
 * @param {number|string} value - The numeric value to format
 * @param {string} format - Format type: plain, currency, percentage, decimal, integer
 * @returns {string} Formatted number string
 */
export function formatNumber(value, format = 'plain') {
  // Handle null, undefined, empty string
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  // Convert to number
  const numValue = typeof value === 'string' ? parseFloat(value) : value;

  // Check if valid number
  if (isNaN(numValue)) {
    return '—';
  }

  switch (format) {
    case 'currency':
      // Format as currency: $1,234.50
      return accounting.formatMoney(numValue, {
        symbol: "$",
        precision: 2,
        thousand: ",",
        decimal: ".",
        format: "%s%v"
      });

    case 'percentage':
      // Format as percentage: 85.5%
      return accounting.formatNumber(numValue, {
        precision: 1,
        thousand: ",",
        decimal: "."
      }) + '%';

    case 'decimal':
      // Format as decimal with thousand separator: 1,234.50
      return accounting.formatNumber(numValue, {
        precision: 2,
        thousand: ",",
        decimal: "."
      });

    case 'integer':
      // Format as integer with thousand separator: 1,234
      return accounting.formatNumber(numValue, {
        precision: 0,
        thousand: ",",
        decimal: "."
      });

    case 'abbreviated':
      // Format with K, M, B abbreviations
      return formatNumberAbbreviated(numValue);

    case 'plain':
    default:
      // Plain number: 1234.5 (no formatting)
      return String(numValue);
  }
}

/**
 * Format number for display in components
 * Gets format from column object
 * @param {number|string} value - The value to format
 * @param {object} column - Column object with number_format field
 * @returns {string} Formatted value
 */
export function formatColumnNumber(value, column) {
  if (!column || column.data_type !== 'number') {
    return value;
  }

  const format = column.number_format || 'plain';
  return formatNumber(value, format);
}

/**
 * Unformat a formatted number back to raw number
 * Useful for editing/calculations
 * @param {string} formattedValue - Formatted number string
 * @returns {number} Raw numeric value
 */
export function unformatNumber(formattedValue) {
  if (!formattedValue) return null;

  // Remove currency symbols, commas, percent signs
  return accounting.unformat(formattedValue);
}

/**
 * Format large numbers with abbreviations (K, M, B)
 * @param {number|string} value - The numeric value to format
 * @param {number} decimals - Number of decimal places (default: 1)
 * @returns {string} Abbreviated number string (e.g., "2.5M", "143K")
 */
export function formatNumberAbbreviated(value, decimals = 1) {
  // Handle null, undefined, empty string
  if (value === null || value === undefined || value === '') {
    return '—';
  }

  // Convert to number
  const numValue = typeof value === 'string' ? parseFloat(value) : value;

  // Check if valid number
  if (isNaN(numValue)) {
    return '—';
  }

  // Handle negative numbers
  const isNegative = numValue < 0;
  const absValue = Math.abs(numValue);

  let result;

  if (absValue >= 1000000000) {
    // Billions
    result = (absValue / 1000000000).toFixed(decimals) + 'B';
  } else if (absValue >= 1000000) {
    // Millions
    result = (absValue / 1000000).toFixed(decimals) + 'M';
  } else if (absValue >= 1000) {
    // Thousands
    result = '~' + (absValue / 1000).toFixed(decimals) + 'K';
  } else {
    // Less than 1000, show as-is
    return String(numValue);
  }

  return isNegative ? '-' + result : result;
}

export default {
  formatNumber,
  formatColumnNumber,
  unformatNumber,
  formatNumberAbbreviated
};
