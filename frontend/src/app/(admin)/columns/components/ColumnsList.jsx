import { useState, useEffect } from 'react';
import { Card, CardBody, CardHeader, CardTitle, Button, Badge, Dropdown } from 'react-bootstrap';
import { getColumns, deleteColumn } from '@/services/api';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';
import deleteIcon from '@/assets/images/delete.png';
import DataTypeFilterDropdown from './DataTypeFilterDropdown';

const ColumnsList = ({ onEdit, onTest, onAnalyze, onRefresh, onCreate, showCreateButton = false }) => {
  const { t } = useTranslation();
  const [columns, setColumns] = useState([]);
  const [loading, setLoading] = useState(true);

  // Data type filter state
  const [showDataTypeFilter, setShowDataTypeFilter] = useState(false);
  const [dataTypeFilterAnchorEl, setDataTypeFilterAnchorEl] = useState(null);
  const [selectedDataTypes, setSelectedDataTypes] = useState({
    text: true,
    number: true,
    boolean: true,
    list: true,
    date: true
  });

  const fetchColumns = async () => {
    try {
      setLoading(true);
      const data = await getColumns();
      console.log('Columns fetched:', data);
      setColumns(data);
    } catch (error) {
      console.error('Error fetching columns:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchColumns();
  }, []);

  const handleDelete = async (id) => {
    if (!confirm(t('columns.deleteConfirm'))) {
      return;
    }

    try {
      await deleteColumn(id);
      await fetchColumns();
    } catch (error) {
      console.error('Error deleting column:', error);
      alert('Failed to delete column');
    }
  };

  // Toggle data type filter dropdown
  const toggleDataTypeFilter = (event) => {
    setDataTypeFilterAnchorEl(event.currentTarget);
    setShowDataTypeFilter(!showDataTypeFilter);
  };

  // Handle data type filter apply
  const handleApplyDataTypeFilter = (filters) => {
    setSelectedDataTypes(filters.dataTypes);
  };

  // Filter columns by selected data types
  const filteredColumns = columns.filter(column => {
    return selectedDataTypes[column.data_type] === true;
  });

  const getDataTypeBadge = (dataType) => {
    const badgeMap = {
      text: 'primary',
      number: 'success',
      boolean: 'warning',
      list: 'info',
      date: 'secondary',
    };
    return badgeMap[dataType] || 'secondary';
  };

  if (loading) {
    return (
      <Card>
        <CardBody>
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="d-flex justify-content-between align-items-center">
          <div>
            <CardTitle as="h5">{t('columns.dynamicColumns')}</CardTitle>
            <p className="text-muted mb-0">
              {t('columns.total')}: {columns.length} ({columns.filter((c) => c.is_active).length} {t('columns.active')})
              {filteredColumns.length < columns.length && (
                <span className="ms-2">
                  • {t('columns.filtered')}: {filteredColumns.length}
                </span>
              )}
            </p>
          </div>
          <div className="d-flex gap-2 align-items-center">
            {/* Data Type Filter Button */}
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={toggleDataTypeFilter}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                whiteSpace: 'nowrap'
              }}
            >
              <IconifyIcon icon="mdi:filter-outline" width={16} height={16} />
              {t('filters.dataType')}
            </Button>

            {showCreateButton && (
              <Button variant="success" onClick={onCreate}>
                <IconifyIcon icon="solar:add-circle-outline" className="me-1" />
                {t('columns.create')}
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardBody>
        {columns.length === 0 ? (
          <div className="text-center py-4">
            <p className="text-muted">{t('columns.noColumns')}</p>
          </div>
        ) : filteredColumns.length === 0 ? (
          <div className="text-center py-4">
            <p className="text-muted">{t('columns.noFilteredColumns')}</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead>
                <tr>
                  <th>{t('columns.id')}</th>
                  <th>{t('columns.columnTitle')}</th>
                  <th>{t('columns.columnName')}</th>
                  <th>{t('columns.dataType')}</th>
                  <th>{t('columns.analyzedCalls')}</th>
                  <th>{t('columns.status')}</th>
                  <th>{t('columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredColumns.map((column) => (
                  <tr key={column.id}>
                    <td>{column.id}</td>
                    <td>
                      <strong>{column.title}</strong>
                      <br />
                      <small className="text-muted">
                        {column.description.substring(0, 60)}
                        {column.description.length > 60 ? '...' : ''}
                      </small>
                    </td>
                    <td>
                      <code>{column.column_name}</code>
                    </td>
                    <td>
                      <span style={{ fontSize: '130%', fontWeight: '600' }}>{column.data_type}</span>
                      {column.data_type === 'list' && column.list_options && (
                        <div className="mt-1">
                          <small className="text-muted">
                            Options: {column.list_options.slice(0, 2).join(', ')}
                            {column.list_options.length > 2 ? '...' : ''}
                          </small>
                        </div>
                      )}
                    </td>
                    <td>
                      <span style={{ fontSize: '130%', fontWeight: '600' }}>{column.analyzed_calls}</span>
                    </td>
                    <td>
                      <Badge bg={column.is_active ? 'success' : 'secondary'}>
                        {column.is_active ? t('common.active') : t('common.inactive')}
                      </Badge>
                    </td>
                    <td>
                      <div className="d-flex gap-1">
                        <Button
                          variant="soft-primary"
                          size="sm"
                          onClick={() => onTest(column)}
                          title={t('columns.test')}
                        >
                          <IconifyIcon icon="solar:test-tube-outline" />
                        </Button>
                        <Button
                          variant="soft-success"
                          size="sm"
                          onClick={() => onAnalyze(column)}
                          title={t('columns.analyze')}
                        >
                          <IconifyIcon icon="solar:play-outline" />
                        </Button>
                        <Button
                          variant="soft-warning"
                          size="sm"
                          onClick={() => onEdit(column)}
                          title={t('columns.edit')}
                        >
                          <IconifyIcon icon="solar:pen-outline" />
                        </Button>
                        <Button
                          variant="soft-danger"
                          size="sm"
                          onClick={() => handleDelete(column.id)}
                          title={t('columns.delete')}
                        >
                          <img
                            src={deleteIcon}
                            alt="Delete"
                            style={{ width: '16px', height: '16px' }}
                          />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>

      {/* Data Type Filter Dropdown */}
      <DataTypeFilterDropdown
        show={showDataTypeFilter}
        onClose={() => setShowDataTypeFilter(false)}
        anchorEl={dataTypeFilterAnchorEl}
        onApplyFilter={handleApplyDataTypeFilter}
        initialDataTypes={selectedDataTypes}
      />
    </Card>
  );
};

export default ColumnsList;
