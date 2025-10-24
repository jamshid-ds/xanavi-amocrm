import { useState, useEffect } from 'react';
import { Modal, Button, Form, Accordion } from 'react-bootstrap';
import { Calendar } from 'react-date-range';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import 'react-date-range/dist/styles.css';
import 'react-date-range/dist/theme/default.css';
import './FilterModal.css';

const FilterModal = ({ show, onHide, columns, onApplyFilter }) => {
  const { t } = useTranslation();

  // State for filters
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [dateMode, setDateMode] = useState('today'); // 'today', 'custom', 'quick_filter'
  const [dateRange, setDateRange] = useState({ start: new Date(), end: new Date() });
  const [columnVisibility, setColumnVisibility] = useState({});
  const [columnFilters, setColumnFilters] = useState({}); // For boolean/list value filtering
  const [activeAccordion, setActiveAccordion] = useState(null);

  // Initialize column visibility from columns prop
  useEffect(() => {
    if (columns && columns.length > 0) {
      const initialVisibility = {};
      columns.forEach(col => {
        initialVisibility[col.column_name] = true; // All visible by default
      });
      setColumnVisibility(initialVisibility);
    }
  }, [columns]);

  // Quick filter options
  const quickFilters = [
    { key: 'today', label: 'Today' },
    { key: 'yesterday', label: 'Yesterday' },
    { key: 'this_week', label: 'This week' },
    { key: 'last_week', label: 'Last week' },
    { key: 'this_month', label: 'This month' },
    { key: 'last_month', label: 'Last month' },
    { key: 'this_year', label: 'This year' }
  ];

  // Handle quick filter selection (INSTANTLY applies filter - no Apply button needed!)
  const handleQuickFilter = (filterKey) => {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    let start = today;
    let end = now;

    switch (filterKey) {
      case 'today':
        start = today;
        end = now;
        break;
      case 'yesterday':
        start = new Date(today);
        start.setDate(start.getDate() - 1);
        end = new Date(today);
        break;
      case 'this_week':
        start = new Date(now);
        start.setDate(start.getDate() - 7);
        end = now;
        break;
      case 'last_week':
        end = new Date(now);
        end.setDate(end.getDate() - 7);
        start = new Date(end);
        start.setDate(start.getDate() - 7);
        break;
      case 'this_month':
        start = new Date(now);
        start.setDate(start.getDate() - 30);
        end = now;
        break;
      case 'last_month':
        end = new Date(now);
        end.setDate(end.getDate() - 30);
        start = new Date(end);
        start.setDate(start.getDate() - 30);
        break;
      case 'this_year':
        start = new Date(now);
        start.setDate(start.getDate() - 365);
        end = now;
        break;
    }

    const newDateRange = { start, end };
    setDateRange(newDateRange);
    setDateMode(filterKey);

    // INSTANTLY apply date filter (no Apply button needed!)
    onApplyFilter({
      dateRange: filterKey === 'today' ? null : newDateRange,
      dateMode: filterKey,
      columnVisibility,
      columnFilters
    });
  };

  // Toggle column visibility
  const toggleColumnVisibility = (columnName) => {
    setColumnVisibility(prev => ({
      ...prev,
      [columnName]: !prev[columnName]
    }));
  };

  // Clear all filters
  const handleClear = () => {
    // Reset to all columns visible
    const resetVisibility = {};
    columns.forEach(col => {
      resetVisibility[col.column_name] = true;
    });
    setColumnVisibility(resetVisibility);

    // Reset column value filters
    setColumnFilters({});

    // Reset date to today
    setDateMode('today');
    setDateRange({ start: new Date(), end: new Date() });
  };

  // Apply filters
  const handleApply = () => {
    onApplyFilter({
      dateRange: dateMode === 'today' ? null : dateRange,
      columnVisibility,
      columnFilters
    });
    onHide();
  };

  // Cancel and reset
  const handleCancel = () => {
    handleClear();
    onHide();
  };

  return (
    <Modal
      show={show}
      onHide={handleCancel}
      size="lg"
      centered
      contentClassName="filter-modal-content"
    >
      <Modal.Header
        closeButton
        style={{
          borderBottom: 'none',
          paddingBottom: '10px'
        }}
      >
        <div style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px' }}>
          <IconifyIcon icon="mingcute:search-line" width={20} height={20} />
          <Form.Control
            type="text"
            placeholder="Search though all filters"
            style={{
              flex: 1,
              border: '1px solid var(--bs-border-color)',
              borderRadius: '6px',
              fontSize: '14px',
              padding: '8px 12px'
            }}
          />
        </div>
      </Modal.Header>

      <Modal.Body style={{ padding: '0' }}>
        <Accordion
          activeKey={activeAccordion}
          onSelect={(key) => setActiveAccordion(key)}
        >
          {/* Date Range Section */}
          <Accordion.Item eventKey="0">
            <Accordion.Header
              onClick={() => setActiveAccordion(activeAccordion === '0' ? null : '0')}
              style={{
                backgroundColor: '#28a745',
                color: 'white',
                borderRadius: '0',
                padding: '12px 20px',
                cursor: 'pointer'
              }}
            >
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                color: 'white'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <IconifyIcon icon="mingcute:calendar-line" width={18} height={18} />
                  <span style={{ fontWeight: '500' }}>Date Range</span>
                </div>
                <IconifyIcon
                  icon={activeAccordion === '0' ? 'mingcute:down-line' : 'mingcute:right-line'}
                  width={18}
                  height={18}
                />
              </div>
            </Accordion.Header>
            <Accordion.Body style={{ padding: '20px' }}>
              <div style={{ display: 'flex', gap: '20px' }}>
                {/* Calendar */}
                <div>
                  <div style={{ marginBottom: '12px', display: 'flex', gap: '8px' }}>
                    <Button
                      variant={dateMode === 'today' ? 'success' : 'outline-secondary'}
                      size="sm"
                      onClick={() => handleQuickFilter('today')}
                      style={{
                        flex: 1,
                        padding: '8px 16px',
                        fontSize: '13px',
                        fontWeight: '500'
                      }}
                    >
                      Today
                    </Button>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', marginBottom: '12px' }}>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: '12px', marginBottom: '4px', display: 'block', color: '#666' }}>
                        <IconifyIcon icon="mingcute:calendar-line" width={14} height={14} style={{ marginRight: '4px' }} />
                        From
                      </label>
                      <Form.Control
                        type="date"
                        size="sm"
                        value={dateRange.start.toISOString().split('T')[0]}
                        onChange={(e) => {
                          const newDateRange = { ...dateRange, start: new Date(e.target.value) };
                          setDateRange(newDateRange);
                          setDateMode('custom');

                          // INSTANTLY apply date filter
                          onApplyFilter({
                            dateRange: newDateRange,
                            dateMode: 'custom',
                            columnVisibility,
                            columnFilters
                          });
                        }}
                        style={{ fontSize: '13px' }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <label style={{ fontSize: '12px', marginBottom: '4px', display: 'block', color: '#666' }}>
                        <IconifyIcon icon="mingcute:calendar-line" width={14} height={14} style={{ marginRight: '4px' }} />
                        To
                      </label>
                      <Form.Control
                        type="date"
                        size="sm"
                        value={dateRange.end.toISOString().split('T')[0]}
                        onChange={(e) => {
                          const newDateRange = { ...dateRange, end: new Date(e.target.value) };
                          setDateRange(newDateRange);
                          setDateMode('custom');

                          // INSTANTLY apply date filter
                          onApplyFilter({
                            dateRange: newDateRange,
                            dateMode: 'custom',
                            columnVisibility,
                            columnFilters
                          });
                        }}
                        style={{ fontSize: '13px' }}
                      />
                    </div>
                  </div>
                  <Calendar
                    date={selectedDate}
                    onChange={(date) => {
                      setSelectedDate(date);
                      const newDateRange = { start: date, end: date };
                      setDateRange(newDateRange);
                      setDateMode('custom');

                      // INSTANTLY apply date filter
                      onApplyFilter({
                        dateRange: newDateRange,
                        dateMode: 'custom',
                        columnVisibility,
                        columnFilters
                      });
                    }}
                    maxDate={new Date()}
                    color="#28a745"
                  />
                </div>

                {/* Quick Filters */}
                <div style={{
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  paddingLeft: '20px',
                  borderLeft: '1px solid var(--bs-border-color)'
                }}>
                  {quickFilters.map(filter => (
                    <Button
                      key={filter.key}
                      variant={dateMode === filter.key ? 'success' : 'outline-secondary'}
                      size="sm"
                      onClick={() => handleQuickFilter(filter.key)}
                      style={{
                        textAlign: 'left',
                        padding: '10px 16px',
                        fontSize: '14px',
                        fontWeight: dateMode === filter.key ? '500' : '400',
                        justifyContent: 'flex-start'
                      }}
                    >
                      {filter.label}
                    </Button>
                  ))}
                </div>
              </div>
            </Accordion.Body>
          </Accordion.Item>

          {/* Columns Section */}
          <Accordion.Item eventKey="1">
            <Accordion.Header
              onClick={() => setActiveAccordion(activeAccordion === '1' ? null : '1')}
              style={{
                backgroundColor: '#28a745',
                color: 'white',
                borderRadius: '0',
                padding: '12px 20px',
                cursor: 'pointer'
              }}
            >
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                color: 'white'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <IconifyIcon icon="mingcute:columns-3-line" width={18} height={18} />
                  <span style={{ fontWeight: '500' }}>Columns</span>
                </div>
                <IconifyIcon
                  icon={activeAccordion === '1' ? 'mingcute:down-line' : 'mingcute:right-line'}
                  width={18}
                  height={18}
                />
              </div>
            </Accordion.Header>
            <Accordion.Body style={{ padding: '20px' }}>
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px'
              }}>
                <h6 style={{ margin: 0, fontSize: '14px', fontWeight: '500' }}>
                  Filter by columns
                </h6>
                <Button
                  variant="link"
                  size="sm"
                  onClick={handleClear}
                  style={{
                    color: '#dc3545',
                    fontSize: '13px',
                    textDecoration: 'none',
                    padding: '0'
                  }}
                >
                  Clear
                </Button>
              </div>

              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '12px',
                maxHeight: '400px',
                overflowY: 'auto',
                padding: '4px'
              }}>
                {/* Static columns */}
                <Form.Check
                  type="checkbox"
                  id="column-id"
                  label="ID"
                  checked={columnVisibility['id'] !== false}
                  onChange={() => toggleColumnVisibility('id')}
                  style={{ fontSize: '14px' }}
                />
                <Form.Check
                  type="checkbox"
                  id="column-phone"
                  label="Phone number"
                  checked={columnVisibility['phone_number'] !== false}
                  onChange={() => toggleColumnVisibility('phone_number')}
                  style={{ fontSize: '14px' }}
                />
                <Form.Check
                  type="checkbox"
                  id="column-creation-date"
                  label="Creation Date"
                  checked={columnVisibility['creation_date'] !== false}
                  onChange={() => toggleColumnVisibility('creation_date')}
                  style={{ fontSize: '14px' }}
                />

                {/* Dynamic columns from database */}
                {columns.map(column => (
                  <Form.Check
                    key={column.id}
                    type="checkbox"
                    id={`column-${column.id}`}
                    label={column.title}
                    checked={columnVisibility[column.column_name] !== false}
                    onChange={() => toggleColumnVisibility(column.column_name)}
                    style={{ fontSize: '14px' }}
                  />
                ))}

                <Form.Check
                  type="checkbox"
                  id="column-transcription"
                  label="Transcription"
                  checked={columnVisibility['transcription'] !== false}
                  onChange={() => toggleColumnVisibility('transcription')}
                  style={{ fontSize: '14px' }}
                />
              </div>
            </Accordion.Body>
          </Accordion.Item>

          {/* Value Filters Section - for boolean and list columns */}
          {columns.filter(col => col.data_type === 'boolean' || col.data_type === 'list').length > 0 && (
            <Accordion.Item eventKey="2">
              <Accordion.Header
                onClick={() => setActiveAccordion(activeAccordion === '2' ? null : '2')}
                style={{
                  backgroundColor: '#28a745',
                  color: 'white',
                  borderRadius: '0',
                  padding: '12px 20px',
                  cursor: 'pointer'
                }}
              >
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  color: 'white'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <IconifyIcon icon="mingcute:filter-line" width={18} height={18} />
                    <span style={{ fontWeight: '500' }}>Value Filters</span>
                  </div>
                  <IconifyIcon
                    icon={activeAccordion === '2' ? 'mingcute:down-line' : 'mingcute:right-line'}
                    width={18}
                    height={18}
                  />
                </div>
              </Accordion.Header>
              <Accordion.Body style={{ padding: '20px' }}>
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '16px'
                }}>
                  <h6 style={{ margin: 0, fontSize: '14px', fontWeight: '500' }}>
                    Filter by values
                  </h6>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={() => setColumnFilters({})}
                    style={{
                      color: '#dc3545',
                      fontSize: '13px',
                      textDecoration: 'none',
                      padding: '0'
                    }}
                  >
                    Clear Value Filters
                  </Button>
                </div>

                <div style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '20px',
                  maxHeight: '400px',
                  overflowY: 'auto',
                  padding: '4px'
                }}>
                  {/* Boolean columns - Radio buttons with actual DB values */}
                  {columns.filter(col => col.data_type === 'boolean').map(column => {
                    // Use actual_values from DB (real values stored in database)
                    console.log('Boolean column:', column.title, 'actual_values:', column.actual_values, 'list_options:', column.list_options);

                    let boolOptions = ['Yes', 'No'];  // Default fallback

                    if (column.actual_values && column.actual_values.length > 0) {
                      // Use actual values from database
                      boolOptions = column.actual_values;
                    } else if (column.list_options) {
                      // Fallback to list_options (parse if string)
                      boolOptions = Array.isArray(column.list_options)
                        ? column.list_options
                        : (typeof column.list_options === 'string' ? JSON.parse(column.list_options) : ['Yes', 'No']);
                    }

                    const yesLabel = boolOptions[0] || 'Yes';
                    const noLabel = boolOptions[1] || 'No';

                    console.log('Final options:', yesLabel, noLabel);

                    return (
                      <div key={column.id} style={{
                        padding: '12px',
                        backgroundColor: '#f8f9fa',
                        borderRadius: '6px',
                        border: '1px solid #dee2e6'
                      }}>
                        <h6 style={{ fontSize: '14px', marginBottom: '10px', fontWeight: '500' }}>
                          {column.title}
                        </h6>
                        <div style={{ display: 'flex', gap: '16px' }}>
                          <Form.Check
                            type="radio"
                            id={`filter-${column.column_name}-all`}
                            name={`filter-${column.column_name}`}
                            label={t('common.all') || 'All'}
                            checked={!columnFilters[column.column_name]}
                            onChange={() => {
                              const newFilters = { ...columnFilters };
                              delete newFilters[column.column_name];
                              setColumnFilters(newFilters);
                            }}
                            style={{ fontSize: '14px' }}
                          />
                          <Form.Check
                            type="radio"
                            id={`filter-${column.column_name}-true`}
                            name={`filter-${column.column_name}`}
                            label={yesLabel}
                            checked={columnFilters[column.column_name] === yesLabel}
                            onChange={() => setColumnFilters(prev => ({ ...prev, [column.column_name]: yesLabel }))}
                            style={{ fontSize: '14px' }}
                          />
                          <Form.Check
                            type="radio"
                            id={`filter-${column.column_name}-false`}
                            name={`filter-${column.column_name}`}
                            label={noLabel}
                            checked={columnFilters[column.column_name] === noLabel}
                            onChange={() => setColumnFilters(prev => ({ ...prev, [column.column_name]: noLabel }))}
                            style={{ fontSize: '14px' }}
                          />
                        </div>
                      </div>
                    );
                  })}

                  {/* List columns - Checkboxes for each option */}
                  {columns.filter(col => col.data_type === 'list').map(column => {
                    // Use actual_values from DB if available, fallback to list_options
                    const options = column.actual_values || column.list_options || [];
                    return (
                      <div key={column.id} style={{
                        padding: '12px',
                        backgroundColor: '#f8f9fa',
                        borderRadius: '6px',
                        border: '1px solid #dee2e6'
                      }}>
                        <h6 style={{ fontSize: '14px', marginBottom: '10px', fontWeight: '500' }}>
                          {column.title}
                        </h6>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                          <Form.Check
                            type="checkbox"
                            id={`filter-${column.column_name}-all`}
                            label={t('common.all') || 'All'}
                            checked={!columnFilters[column.column_name]}
                            onChange={() => {
                              const newFilters = { ...columnFilters };
                              delete newFilters[column.column_name];
                              setColumnFilters(newFilters);
                            }}
                            style={{ fontSize: '14px', fontWeight: '500' }}
                          />
                          {options.map((option, idx) => (
                            <Form.Check
                              key={idx}
                              type="checkbox"
                              id={`filter-${column.column_name}-${idx}`}
                              label={option}
                              checked={columnFilters[column.column_name]?.includes(option)}
                              onChange={(e) => {
                                setColumnFilters(prev => {
                                  const currentValues = prev[column.column_name] || [];
                                  if (e.target.checked) {
                                    return { ...prev, [column.column_name]: [...currentValues, option] };
                                  } else {
                                    const newValues = currentValues.filter(v => v !== option);
                                    if (newValues.length === 0) {
                                      const newFilters = { ...prev };
                                      delete newFilters[column.column_name];
                                      return newFilters;
                                    }
                                    return { ...prev, [column.column_name]: newValues };
                                  }
                                });
                              }}
                              style={{ fontSize: '14px', marginLeft: '16px' }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Accordion.Body>
            </Accordion.Item>
          )}
        </Accordion>
      </Modal.Body>

      <Modal.Footer style={{
        borderTop: '1px solid var(--bs-border-color)',
        padding: '16px 20px',
        display: 'flex',
        justifyContent: 'flex-end',
        gap: '12px'
      }}>
        <Button
          variant="outline-secondary"
          onClick={handleCancel}
          style={{
            padding: '8px 24px',
            fontSize: '14px',
            fontWeight: '500'
          }}
        >
          Cancel
        </Button>
        <Button
          variant="success"
          onClick={handleApply}
          style={{
            padding: '8px 24px',
            fontSize: '14px',
            fontWeight: '500',
            backgroundColor: '#28a745',
            borderColor: '#28a745'
          }}
        >
          Apply
        </Button>
      </Modal.Footer>

      <style jsx>{`
        .filter-modal-content .accordion-button {
          background-color: #28a745 !important;
          color: white !important;
          border: none !important;
          box-shadow: none !important;
          padding: 12px 20px !important;
        }

        .filter-modal-content .accordion-button:not(.collapsed) {
          background-color: #28a745 !important;
          color: white !important;
        }

        .filter-modal-content .accordion-button::after {
          display: none;
        }

        .filter-modal-content .accordion-item {
          border: none;
          border-bottom: 1px solid var(--bs-border-color);
        }

        .filter-modal-content .accordion-body {
          border: none;
        }

        .rdrCalendarWrapper {
          font-size: 13px;
        }

        .rdrDateDisplayWrapper {
          display: none;
        }
      `}</style>
    </Modal>
  );
};

export default FilterModal;
