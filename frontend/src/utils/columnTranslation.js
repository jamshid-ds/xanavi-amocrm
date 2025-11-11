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
 * @param {object} column - Column object with column_name, title, title_en, title_ru, title_uz
 * @param {function|object} t - i18n translation function or i18n object
 * @param {string} locale - Optional: current locale (en, ru, uz). If not provided, will try to detect from t
 * @returns {string} - Localized title
 */
export function getColumnTitle(column, t, locale = null) {
  if (!column) {
    return '';
  }

  // Determine current language
  let currentLang = locale || 'en'; // default

  // If t is an i18n object with language property, use it
  if (t && typeof t === 'object' && t.language) {
    currentLang = t.language;
  }
  // If no locale provided and t is a function, try to detect from translation
  else if (!locale && typeof t === 'function') {
    const dashboardText = t('menu.dashboard');
    if (dashboardText === 'Панель управления' || dashboardText === 'Статистика') {
      currentLang = 'ru';
    } else if (dashboardText === 'Boshqaruv paneli' || dashboardText === 'Statistika') {
      currentLang = 'uz';
    }
  }

  // Normalize language code - extract base language (e.g., "ru-RU" -> "ru", "en-US" -> "en")
  const baseLang = currentLang.split('-')[0].toLowerCase();

  // Use language-specific title from backend if available
  const titleKey = `title_${baseLang}`;
  if (column[titleKey]) {
    return column[titleKey];
  }

  // Fallback to default title
  return column.title || column.column_title || '';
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
