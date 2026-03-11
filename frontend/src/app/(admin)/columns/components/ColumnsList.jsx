import { useState, useEffect } from 'react';
import { Card, CardBody, CardHeader, Badge, OverlayTrigger, Tooltip, Spinner, Form } from 'react-bootstrap';
import { getColumns, deleteColumn, enableAmoCRMSync, disableAmoCRMSync } from '@/services/api';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';
import deleteIcon from '@/assets/images/delete.png';
import { getColumnTitle, getColumnDescription } from '@/utils/columnTranslation';

// Glassmorphic table styles matching calls/operators pages
const tableStyles = `
  .columns-page .table {
    border: none !important;
    border-collapse: collapse !important;
    border-spacing: 0 !important;
  }

  .columns-page .table thead {
    border: none !important;
  }

  .columns-page .table thead tr {
    border: none !important;
    box-shadow: -1px 1px 2px 0 #000 inset, 0 0 25px 0 rgba(0, 0, 0, 0.25) !important;
  }

  .columns-page .table thead th {
    background: linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%) !important;
    backdrop-filter: blur(2.5px) !important;
    padding: 12px 16px !important;
    border: 0 !important;
    border-width: 0 !important;
    border-style: none !important;
    outline: none !important;
    box-shadow: none !important;
    margin: 0 !important;
    color: rgba(255, 255, 255, 0.6) !important;
    font-size: 12px !important;
    font-weight: 500 !important;
    text-transform: uppercase !important;
    letter-spacing: 0.5px !important;
    white-space: nowrap;
  }

  /* Rounded corners on header */
  .columns-page .table thead th:first-child {
    border-top-left-radius: 32.5px !important;
    border-bottom-left-radius: 32.5px !important;
  }
  .columns-page .table thead th:last-child {
    border-top-right-radius: 32.5px !important;
    border-bottom-right-radius: 32.5px !important;
  }

  /* Gap below header */
  .columns-page .table thead tr th {
    border-bottom: 16px solid transparent !important;
  }

  /* Body cells */
  .columns-page .table td {
    background: rgba(26, 31, 44, 0.6) !important;
    border: 1px solid rgba(255, 255, 255, 0.05) !important;
    padding: 12px 16px !important;
    vertical-align: middle !important;
    color: rgba(255, 255, 255, 0.8) !important;
  }

  .columns-page .table tbody tr {
    background: transparent !important;
  }

  /* First row - top corners rounded */
  .columns-page .table tbody tr:first-child td:first-child {
    border-top-left-radius: 32.5px !important;
  }
  .columns-page .table tbody tr:first-child td:last-child {
    border-top-right-radius: 32.5px !important;
  }

  /* Last row - bottom corners rounded */
  .columns-page .table tbody tr:last-child td:first-child {
    border-bottom-left-radius: 32.5px !important;
  }
  .columns-page .table tbody tr:last-child td:last-child {
    border-bottom-right-radius: 32.5px !important;
  }

  /* Floating buttons hide on mobile */
  @media (max-width: 576px) {
    .columns-floating-btn {
      display: none !important;
    }
  }
`;

const ColumnsList = ({ onEdit, onTest, onAnalyze, onRefresh, onCreate, showCreateButton = false }) => {
  const { t, i18n } = useTranslation();
  const [columns, setColumns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncingColumnIds, setSyncingColumnIds] = useState(new Set());

  const fetchColumns = async () => {
    try {
      setLoading(true);
      const data = await getColumns();
      console.log('Columns fetched:', data);
      setColumns(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error fetching columns:', error);
      setColumns([]);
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

  const handleSyncToggle = async (column) => {
    const isCurrentlyEnabled = column.amocrm_field_id !== null;

    setSyncingColumnIds(prev => new Set(prev).add(column.id));

    try {
      if (isCurrentlyEnabled) {
        await disableAmoCRMSync(column.id);
      } else {
        await enableAmoCRMSync(column.id);
      }
      await fetchColumns();
    } catch (error) {
      console.error('Error toggling AmoCRM sync:', error);
      alert(error.response?.data?.detail || 'Failed to toggle AmoCRM sync');
    } finally {
      setSyncingColumnIds(prev => {
        const newSet = new Set(prev);
        newSet.delete(column.id);
        return newSet;
      });
    }
  };

  if (loading) {
    return (
      <div className="text-center py-4" style={{ marginTop: '140px' }}>
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{tableStyles}</style>

      {/* Create button - fixed in topbar area, left of lang/avatar buttons */}
      {showCreateButton && (
        <button
          className="columns-floating-btn"
          onClick={onCreate}
          title={t('columns.create')}
          style={{
            position: 'fixed',
            top: '15px',
            right: '280px',
            zIndex: 1045,
            width: '65px',
            height: '65px',
            borderRadius: '50%',
            background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.65) 3.33%, rgba(26, 31, 44, 0.53) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            color: '#BEFF1D',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
            backdropFilter: 'blur(7.5px)',
            boxShadow: '-1px 1px 2px 0 #283044 inset, 0 4px 40px 0 rgba(0, 0, 0, 0.25)',
          }}
        >
          <IconifyIcon icon="solar:add-circle-outline" width={22} height={22} />
        </button>
      )}

      {/* Card - transparent, matching other pages */}
      <Card style={{ marginTop: '60px', marginBottom: '0', background: 'transparent', border: 'none', boxShadow: 'none' }}>
        <CardHeader style={{ background: 'transparent', border: 'none', padding: '0', marginBottom: '0', marginTop: '1px' }}>
          <p className="text-muted mb-0">
            {t('columns.total')}: {columns.length} ({columns.filter((c) => c.is_active).length} {t('columns.active')})
          </p>
        </CardHeader>
        <CardBody style={{ background: 'transparent', padding: '0', marginBottom: '0' }}>
          {columns.length === 0 ? (
            <div className="text-center py-4">
              <p className="text-muted">{t('columns.noColumns')}</p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table mb-0">
                <thead>
                  <tr>
                    <th style={{ width: '60px' }}>{t('columns.icon')}</th>
                    <th>{t('columns.columnTitle')}</th>
                    <th>{t('columns.columnName')}</th>
                    <th>{t('columns.dataType')}</th>
                    <th>{t('columns.analyzedCalls')}</th>
                    <th>{t('columns.createdAt')}</th>
                    <th>{t('columns.status')}</th>
                    <th style={{ width: '100px' }}>AmoCRM Sync</th>
                    <th>{t('columns.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {columns.map((column) => (
                    <tr key={column.id || column.column_name}>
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
                        <strong style={{ color: '#f1f1f1' }}>{getColumnTitle(column, t)}</strong>
                        <br />
                        <small style={{ color: 'rgba(255,255,255,0.4)' }}>
                          {getColumnDescription(column, t).substring(0, 60)}
                          {getColumnDescription(column, t).length > 60 ? '...' : ''}
                        </small>
                      </td>
                      <td>
                        <code style={{ color: '#a78bfa', background: 'rgba(167, 139, 250, 0.1)', padding: '2px 6px', borderRadius: '4px', fontSize: '12px' }}>
                          {column.column_name}
                        </code>
                      </td>
                      <td>
                        <span style={{ fontWeight: 500 }}>{column.data_type}</span>
                        {column.data_type === 'list' && column.list_options && (
                          <div className="mt-1">
                            <small style={{ color: 'rgba(255,255,255,0.4)' }}>
                              Options: {column.list_options.slice(0, 2).join(', ')}
                              {column.list_options.length > 2 ? '...' : ''}
                            </small>
                          </div>
                        )}
                      </td>
                      <td>
                        <span style={{ fontWeight: 500 }}>{column.analyzed_calls}</span>
                      </td>
                      <td>
                        <small style={{ color: 'rgba(255,255,255,0.4)' }}>
                          {column.created_at ? new Date(column.created_at).toLocaleString() : ''}
                        </small>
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
                        {!column.is_system && (
                          <div className="d-flex align-items-center gap-2">
                            {syncingColumnIds.has(column.id) ? (
                              <Spinner animation="border" size="sm" />
                            ) : (
                              <Form.Check
                                type="switch"
                                id={`amocrm-sync-${column.id}`}
                                checked={column.amocrm_field_id !== null}
                                onChange={() => handleSyncToggle(column)}
                                label=""
                              />
                            )}
                            {column.amocrm_field_id && (
                              <OverlayTrigger
                                placement="top"
                                overlay={<Tooltip>Field ID: {column.amocrm_field_id}</Tooltip>}
                              >
                                <Badge bg="success" style={{ cursor: 'help' }}>
                                  <IconifyIcon icon="solar:check-circle-bold" width={12} />
                                </Badge>
                              </OverlayTrigger>
                            )}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="d-flex gap-1">
                          {column.is_system && ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'].includes(column.column_name) && (
                            <OverlayTrigger
                              placement="top"
                              overlay={<Tooltip>{t('columns.edit')}</Tooltip>}
                            >
                              <button
                                className="columns-action-btn columns-action-btn--warning"
                                onClick={() => onEdit(column)}
                              >
                                <IconifyIcon icon="solar:pen-outline" width={16} height={16} />
                              </button>
                            </OverlayTrigger>
                          )}
                          {!column.is_system && (
                            <>
                              <OverlayTrigger
                                placement="top"
                                overlay={<Tooltip>{t('columns.test')}</Tooltip>}
                              >
                                <button
                                  className="columns-action-btn columns-action-btn--primary"
                                  onClick={() => onTest(column)}
                                >
                                  <IconifyIcon icon="solar:test-tube-outline" width={16} height={16} />
                                </button>
                              </OverlayTrigger>
                              <OverlayTrigger
                                placement="top"
                                overlay={<Tooltip>{t('columns.analyze')}</Tooltip>}
                              >
                                <button
                                  className="columns-action-btn columns-action-btn--success"
                                  onClick={() => onAnalyze(column)}
                                >
                                  <IconifyIcon icon="solar:play-outline" width={16} height={16} />
                                </button>
                              </OverlayTrigger>
                              <OverlayTrigger
                                placement="top"
                                overlay={<Tooltip>{t('columns.edit')}</Tooltip>}
                              >
                                <button
                                  className="columns-action-btn columns-action-btn--warning"
                                  onClick={() => onEdit(column)}
                                >
                                  <IconifyIcon icon="solar:pen-outline" width={16} height={16} />
                                </button>
                              </OverlayTrigger>
                              <OverlayTrigger
                                placement="top"
                                overlay={<Tooltip>{t('columns.delete')}</Tooltip>}
                              >
                                <button
                                  className="columns-action-btn columns-action-btn--danger"
                                  onClick={() => handleDelete(column.id)}
                                >
                                  <img
                                    src={deleteIcon}
                                    alt="Delete"
                                    style={{ width: '16px', height: '16px' }}
                                  />
                                </button>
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
    </>
  );
};

export default ColumnsList;
