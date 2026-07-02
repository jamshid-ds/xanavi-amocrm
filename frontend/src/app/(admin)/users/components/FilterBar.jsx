import { useTranslation } from 'react-i18next';
import { RefreshCw, Search, ArrowDownWideNarrow } from 'lucide-react';

const FilterBar = ({ filters, roleCounts, onFilterChange, onReset, onSort }) => {
  const { t } = useTranslation();

  const roleChips = [
    { value: null, label: `${t('users.all')} (${roleCounts.all || 0})` },
    { value: 'admin', label: `${t('users.admin')} (${roleCounts.admin || 0})` },
    { value: 'rop', label: `${t('users.rop')} (${roleCounts.rop || 0})` },
    { value: 'operator', label: `${t('users.operator')} (${roleCounts.operator || 0})` },
  ];

  return (
    <div className="rau-filters">
      {/* Reset */}
      <button className="rau-reset-btn" onClick={onReset} title={t('users.sort')}>
        <RefreshCw size={14} />
      </button>

      {/* Role label */}
      <span className="rau-filter-label">{t('users.roleLabel')}</span>

      {/* Role chips */}
      {roleChips.map(chip => (
        <button
          key={chip.label}
          className={`rau-chip ${filters.role === chip.value ? 'rau-chip--active' : ''}`}
          onClick={() => onFilterChange('role', chip.value)}
        >
          {chip.label}
        </button>
      ))}

      <div className="rau-separator" />

      {/* Status label */}
      <span className="rau-filter-label">{t('users.statusLabel')}</span>

      {/* Status chips */}
      <button
        className={`rau-chip ${filters.status === 'active' ? 'rau-chip--active' : ''}`}
        onClick={() => onFilterChange('status', filters.status === 'active' ? null : 'active')}
      >
        {t('users.active')}
      </button>
      <button
        className={`rau-chip rau-chip--blocked ${filters.status === 'blocked' ? 'rau-chip--active' : ''}`}
        onClick={() => onFilterChange('status', filters.status === 'blocked' ? null : 'blocked')}
      >
        {t('users.blockedStatus')}
      </button>

      {/* Spacer */}
      <div className="rau-filter-spacer" />

      {/* Search */}
      <div className="rau-search-wrap">
        <span className="rau-search-icon">
          <Search size={14} />
        </span>
        <input
          type="text"
          className="rau-search"
          placeholder={t('users.searchPlaceholder')}
          value={filters.search}
          onChange={(e) => onFilterChange('search', e.target.value)}
        />
      </div>

      {/* Sort */}
      <button className="rau-sort-btn" onClick={onSort}>
        <ArrowDownWideNarrow size={14} />
        {t('users.sort')}
      </button>
    </div>
  );
};

export default FilterBar;
