import { useState, useEffect } from 'react';
import { InputGroup, FormControl, Dropdown, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';

const PageHeader = ({
  onSearch,
  onTimeFilterChange,
  onExport,
  onOperatorChange,
  onViewChange,
  onFilterClick,
  operators = [],
  selectedOperatorId = null,
  currentView = null,
  viewOptions = [],
  searchPlaceholder = 'Search...',
  showTimeFilter = true,
  showExport = true,
  showFilter = false,
  showOperatorFilter = false,
  showManagerFilter = false,
  showViewSwitcher = false,
  initialTimeFilter = 'all_time'
}) => {
  const { t } = useTranslation();
  const [searchInput, setSearchInput] = useState('');
  const [selectedTimeFilter, setSelectedTimeFilter] = useState(initialTimeFilter);

  // Sync with prop changes (for URL-based state management)
  useEffect(() => {
    setSelectedTimeFilter(initialTimeFilter);
  }, [initialTimeFilter]);

  const timeFilters = [
    { key: 'today', label: t('timeFilters.today') },
    { key: 'yesterday', label: t('timeFilters.yesterday') },
    { key: 'this_week', label: t('timeFilters.thisWeek') },
    { key: 'last_week', label: t('timeFilters.lastWeek') },
    { key: 'this_month', label: t('timeFilters.thisMonth') },
    { key: 'last_month', label: t('timeFilters.lastMonth') },
    { key: 'this_year', label: t('timeFilters.thisYear') },
    { key: 'all_time', label: t('timeFilters.allTime') }
  ];

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchInput(value);
    if (onSearch) {
      onSearch(value);
    }
  };

  const handleTimeFilterSelect = (filterKey) => {
    setSelectedTimeFilter(filterKey);
    if (onTimeFilterChange) {
      onTimeFilterChange(filterKey);
    }
  };

  const handleOperatorSelect = (operatorId) => {
    if (onOperatorChange) {
      onOperatorChange(operatorId);
    }
  };

  const handleViewSelect = (viewKey) => {
    if (onViewChange) {
      onViewChange(viewKey);
    }
  };

  const handleExport = () => {
    if (onExport) {
      onExport();
    }
  };

  const selectedFilter = timeFilters.find(f => f.key === selectedTimeFilter);
  const selectedOperator = operators.find(op => op.id === selectedOperatorId);
  const selectedView = viewOptions.find(v => v.key === currentView);

  return (
    <div className="page-header-controls" style={{
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      padding: '16px 0',
      flexWrap: 'wrap'
    }}>
      {/* Search Input */}
      <div style={{ flex: '1', minWidth: '280px', maxWidth: '500px' }}>
        <InputGroup>
          <InputGroup.Text style={{
            backgroundColor: 'var(--bs-body-bg)',
            border: '1px solid var(--bs-border-color)',
            borderRight: 'none'
          }}>
            <IconifyIcon icon="mingcute:search-line" width={18} height={18} />
          </InputGroup.Text>
          <FormControl
            type="text"
            placeholder={searchPlaceholder}
            value={searchInput}
            onChange={handleSearchChange}
            style={{
              borderLeft: 'none',
              fontSize: 'var(--font-size-base)'
            }}
          />
        </InputGroup>
      </div>

      {/* Filter Button */}
      {showFilter && (
        <Button
          variant="outline-secondary"
          size="sm"
          onClick={onFilterClick}
          style={{
            backgroundColor: 'var(--bs-body-bg)',
            border: '1px solid var(--bs-border-color)',
            color: 'var(--bs-body-color)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 16px',
            fontSize: 'var(--font-size-base)',
            fontWeight: '500'
          }}
        >
          <IconifyIcon icon="mingcute:filter-2-line" width={16} height={16} />
          {t('common.filter')}
        </Button>
      )}

      {/* Right side controls */}
      <div style={{ display: 'flex', gap: '8px', marginLeft: showFilter ? '0' : 'auto' }}>
        {/* View Switcher Dropdown */}
        {showViewSwitcher && (
          <Dropdown>
            <Dropdown.Toggle
              variant="outline-secondary"
              size="sm"
              style={{
                backgroundColor: 'var(--bs-body-bg)',
                border: '1px solid var(--bs-border-color)',
                color: 'var(--bs-body-color)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                minWidth: '140px'
              }}
            >
              <IconifyIcon icon={selectedView?.icon || 'solar:phone-calling-rounded-outline'} width={16} height={16} />
              {selectedView?.label || 'Calls'}
              <IconifyIcon icon="mingcute:down-line" width={14} height={14} />
            </Dropdown.Toggle>
            <Dropdown.Menu>
              {viewOptions.map(view => (
                <Dropdown.Item
                  key={view.key}
                  active={currentView === view.key}
                  onClick={() => handleViewSelect(view.key)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}
                >
                  <IconifyIcon icon={view.icon} width={16} height={16} />
                  {view.label}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown>
        )}

        {/* Operator Filter Dropdown */}
        {showOperatorFilter && (
          <Dropdown>
            <Dropdown.Toggle
              variant="outline-secondary"
              size="sm"
              style={{
                backgroundColor: 'var(--bs-body-bg)',
                border: '1px solid var(--bs-border-color)',
                color: 'var(--bs-body-color)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                minWidth: '160px'
              }}
            >
              <IconifyIcon icon="solar:user-id-outline" width={16} height={16} />
              {selectedOperator?.name || t('operators.allOperators')}
              <IconifyIcon icon="mingcute:down-line" width={14} height={14} />
            </Dropdown.Toggle>
            <Dropdown.Menu style={{ maxHeight: '300px', overflowY: 'auto' }}>
              <Dropdown.Item
                active={selectedOperatorId === null}
                onClick={() => handleOperatorSelect(null)}
              >
                {t('operators.allOperators')}
              </Dropdown.Item>
              <Dropdown.Divider />
              {operators.map(operator => (
                <Dropdown.Item
                  key={operator.id}
                  active={selectedOperatorId === operator.id}
                  onClick={() => handleOperatorSelect(operator.id)}
                >
                  {operator.name}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown>
        )}

        {/* All Managers Dropdown - Placeholder for later */}
        {showManagerFilter && (
          <Dropdown>
            <Dropdown.Toggle
              variant="outline-secondary"
              size="sm"
              style={{
                backgroundColor: 'var(--bs-body-bg)',
                border: '1px solid var(--bs-border-color)',
                color: 'var(--bs-body-color)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                minWidth: '140px'
              }}
            >
              {t('filters.allManagers')}
              <IconifyIcon icon="mingcute:down-line" width={14} height={14} />
            </Dropdown.Toggle>
            <Dropdown.Menu>
              <Dropdown.Item>{t('filters.allManagers')}</Dropdown.Item>
              <Dropdown.Item>Manager 1</Dropdown.Item>
              <Dropdown.Item>Manager 2</Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        )}

        {/* Time Filter Dropdown */}
        {showTimeFilter && (
          <Dropdown>
            <Dropdown.Toggle
              variant="outline-secondary"
              size="sm"
              style={{
                backgroundColor: 'var(--bs-body-bg)',
                border: '1px solid var(--bs-border-color)',
                color: 'var(--bs-body-color)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '6px 12px',
                minWidth: '140px'
              }}
            >
              <IconifyIcon icon="mingcute:calendar-line" width={16} height={16} />
              {selectedFilter?.label || 'This week'}
              <IconifyIcon icon="mingcute:down-line" width={14} height={14} />
            </Dropdown.Toggle>
            <Dropdown.Menu>
              {timeFilters.map(filter => (
                <Dropdown.Item
                  key={filter.key}
                  active={selectedTimeFilter === filter.key}
                  onClick={() => handleTimeFilterSelect(filter.key)}
                >
                  {filter.label}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown>
        )}

        {/* Export Button */}
        {showExport && (
          <Button
            variant="outline-secondary"
            size="sm"
            onClick={handleExport}
            style={{
              backgroundColor: 'var(--bs-body-bg)',
              border: '1px solid var(--bs-border-color)',
              color: 'var(--bs-body-color)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 12px'
            }}
          >
            <IconifyIcon icon="mingcute:download-line" width={16} height={16} />
            {t('common.export')}
          </Button>
        )}
      </div>
    </div>
  );
};

export default PageHeader;
