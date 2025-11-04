/**
 * Column translation utility
 * Provides localized titles and descriptions for system/quality columns
 */

// Quality column names (system columns with is_system=1)
const QUALITY_COLUMNS = [
  'OPENING',
  'DISCOVERY',
  'PRESENTATION',
  'OBJECTION_HANDLING',
  'CLOSING',
  'source_type'
];

/**
 * Check if a column is a quality/system column
 * @param {string} columnName - Column name to check
 * @returns {boolean} - True if quality column
 */
export function isQualityColumn(columnName) {
  return QUALITY_COLUMNS.includes(columnName);
}

/**
 * Get localized column title
 * @param {object} column - Column object with column_name, title
 * @param {function} t - i18n translation function
 * @returns {string} - Localized title
 */
export function getColumnTitle(column, t) {
  if (!column) {
    return '';
  }

  // Support both 'title' and 'column_title' field names
  const columnTitle = column.title || column.column_title || '';

  // Check if it's a quality column (is_system can be 1 or true)
  const isSystem = column.is_system === 1 || column.is_system === true;
  const isQuality = isQualityColumn(column.column_name);

  console.log('🔍 getColumnTitle:', {
    column_name: column.column_name,
    title: columnTitle,
    is_system: column.is_system,
    isSystem,
    isQuality,
    willTranslate: isSystem && isQuality
  });

  if (isSystem && isQuality) {
    const key = `quality.columns.${column.column_name}.title`;
    const translated = t(key, { defaultValue: columnTitle });

    console.log('✅ Translated:', { key, translated, currentLang: t('menu.dashboard') });

    // If translation returns the key itself, use original title
    return translated === key ? columnTitle : translated;
  }

  // Return original title for non-quality columns
  console.log('⏭️ Non-quality column, returning original title:', columnTitle);
  return columnTitle;
}

/**
 * Get localized column description
 * @param {object} column - Column object with column_name, description
 * @param {function} t - i18n translation function
 * @returns {string} - Localized description
 */
export function getColumnDescription(column, t) {
  if (!column) return '';

  // Check if it's a quality column (is_system can be 1 or true)
  if ((column.is_system === 1 || column.is_system === true) && isQualityColumn(column.column_name)) {
    const key = `quality.columns.${column.column_name}.description`;
    const translated = t(key, { defaultValue: column.description });
    // If translation returns the key itself, use original description
    return translated === key ? column.description : translated;
  }

  // Return original description for non-quality columns
  return column.description;
}

export default {
  isQualityColumn,
  getColumnTitle,
  getColumnDescription,
  QUALITY_COLUMNS
};
