import { useState, useEffect } from 'react';
import { Card, CardBody, CardHeader, CardTitle, Button, Badge, Dropdown, OverlayTrigger, Tooltip } from 'react-bootstrap';
import { getColumns, deleteColumn } from '@/services/api';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';
import deleteIcon from '@/assets/images/delete.png';
import { getColumnTitle, getColumnDescription } from '@/utils/columnTranslation';
import { format } from 'date-fns';
import { enUS, ru, uz } from 'date-fns/locale';

const ColumnsList = ({ onEdit, onTest, onAnalyze, onRefresh, onCreate, showCreateButton = false }) => {
  const { t, i18n } = useTranslation();
  const [columns, setColumns] = useState([]);
  const [loading, setLoading] = useState(true);

  // Format date based on current language
  const formatDate = (dateString) => {
    if (!dateString) return '-';

    const localeMap = {
      'en': enUS,
      'ru': ru,
      'uz': uz
    };

    const currentLocale = localeMap[i18n.language] || enUS;
    const date = new Date(dateString);

    return format(date, 'PPp', { locale: currentLocale });
  };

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
            </p>
          </div>
          <div className="d-flex gap-2 align-items-center">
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
        ) : (
          <div className="table-responsive">
            <table className="table table-hover mb-0">
              <thead>
                <tr>
                  <th>{t('columns.id')}</th>
                  <th style={{ width: '60px' }}>{t('columns.icon')}</th>
                  <th>{t('columns.columnTitle')}</th>
                  <th>{t('columns.columnName')}</th>
                  <th>{t('columns.dataType')}</th>
                  <th>{t('columns.analyzedCalls')}</th>
                  <th>{t('columns.createdAt')}</th>
                  <th>{t('columns.status')}</th>
                  <th>{t('columns.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {columns.map((column) => (
                  <tr key={column.id}>
                    <td>{column.id}</td>
                    <td>
                      {column.icon && (
                        <div
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '8px',
                            backgroundColor: column.color || '#3b82f6',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: 'white'
                          }}
                        >
                          <IconifyIcon icon={column.icon} width={20} height={20} />
                        </div>
                      )}
                    </td>
                    <td>
                      <strong>{getColumnTitle(column, t)}</strong>
                      <br />
                      <small className="text-muted">
                        {getColumnDescription(column, t).substring(0, 60)}
                        {getColumnDescription(column, t).length > 60 ? '...' : ''}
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
                      <small className="text-muted">{formatDate(column.created_at)}</small>
                    </td>
                    <td>
                      <Badge bg={column.is_active ? 'success' : 'secondary'}>
                        {column.is_active ? t('common.active') : t('common.inactive')}
                      </Badge>
                      {column.is_system && (
                        <Badge bg="info" className="ms-1">System</Badge>
                      )}
                    </td>
                    <td>
                      <div className="d-flex gap-1">
                        {!column.is_system && (
                          <>
                            <OverlayTrigger
                              placement="top"
                              overlay={<Tooltip>{t('columns.test')}</Tooltip>}
                            >
                              <Button
                                variant="soft-primary"
                                size="sm"
                                onClick={() => onTest(column)}
                              >
                                <IconifyIcon icon="solar:test-tube-outline" />
                              </Button>
                            </OverlayTrigger>
                            <OverlayTrigger
                              placement="top"
                              overlay={<Tooltip>{t('columns.analyze')}</Tooltip>}
                            >
                              <Button
                                variant="soft-success"
                                size="sm"
                                onClick={() => onAnalyze(column)}
                              >
                                <IconifyIcon icon="solar:play-outline" />
                              </Button>
                            </OverlayTrigger>
                            <OverlayTrigger
                              placement="top"
                              overlay={<Tooltip>{t('columns.edit')}</Tooltip>}
                            >
                              <Button
                                variant="soft-warning"
                                size="sm"
                                onClick={() => onEdit(column)}
                              >
                                <IconifyIcon icon="solar:pen-outline" />
                              </Button>
                            </OverlayTrigger>
                            <OverlayTrigger
                              placement="top"
                              overlay={<Tooltip>{t('columns.delete')}</Tooltip>}
                            >
                              <Button
                                variant="soft-danger"
                                size="sm"
                                onClick={() => handleDelete(column.id)}
                              >
                                <img
                                  src={deleteIcon}
                                  alt="Delete"
                                  style={{ width: '16px', height: '16px' }}
                                />
                              </Button>
                            </OverlayTrigger>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
};

export default ColumnsList;
