import { useState, useEffect, useMemo } from 'react';
import { Card, Spinner, Table, Badge, Button } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getInvoices } from '@/services/api';
import { useTranslation } from 'react-i18next';

const InvoicesList = () => {
  const { t } = useTranslation();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);

  // Fetch data with cleanup
  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      try {
        const data = await getInvoices();
        if (!cancelled) {
          setInvoices(Array.isArray(data) ? data : []);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to fetch invoices:', error);
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, []);

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  };

  const getStatusBadge = (status) => {
    const statusConfig = {
      paid: { bg: 'success', label: t('billing.paid', 'Paid') },
      pending: { bg: 'warning', label: t('billing.pending', 'Pending') },
      overdue: { bg: 'danger', label: t('billing.overdue', 'Overdue') }
    };
    const config = statusConfig[status] || statusConfig.pending;
    return <Badge bg={config.bg}>{config.label}</Badge>;
  };

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }

  // Safe data handling
  const safeInvoices = Array.isArray(invoices) ? invoices : [];

  return (
    <Card style={{
      background: 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: '12px'
    }}>
      <Card.Header style={{
        background: 'transparent',
        borderBottom: '1px solid rgba(255,255,255,0.1)'
      }}>
        <div className="d-flex justify-content-between align-items-center">
          <h6 className="mb-0">{t('billing.invoiceHistory', 'Invoice History')}</h6>
        </div>
      </Card.Header>
      <Card.Body className="p-0">
        {safeInvoices.length > 0 ? (
          <Table responsive className="mb-0" style={{ background: 'transparent' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                <th className="ps-4">{t('billing.invoiceNumber', 'Invoice')}</th>
                <th>{t('billing.period', 'Period')}</th>
                <th className="text-center">{t('billing.calls', 'Calls')}</th>
                <th className="text-end">{t('billing.amount', 'Amount')}</th>
                <th className="text-center">{t('billing.status', 'Status')}</th>
                <th className="text-end pe-4">{t('billing.actions', 'Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {safeInvoices.map((invoice, index) => (
                <tr key={invoice?.id || index} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td className="ps-4">
                    <div className="d-flex align-items-center">
                      <div style={{
                        width: 36,
                        height: 36,
                        borderRadius: '8px',
                        background: 'rgba(99, 102, 241, 0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: '10px'
                      }}>
                        <IconifyIcon icon="solar:document-text-linear" height={18} className="text-primary" />
                      </div>
                      <div>
                        <span className="fw-medium">{invoice?.invoice_number || '-'}</span>
                        <br />
                        <small className="text-muted">{formatDate(invoice?.created_at)}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    {formatDate(invoice?.period_start)} - {formatDate(invoice?.period_end)}
                  </td>
                  <td className="text-center">{(invoice?.total_calls || 0).toLocaleString()}</td>
                  <td className="text-end">
                    <span className="fw-semibold">${(invoice?.total_cost_usd || 0).toFixed(2)}</span>
                  </td>
                  <td className="text-center">
                    {getStatusBadge(invoice?.status)}
                  </td>
                  <td className="text-end pe-4">
                    <Button
                      variant="link"
                      size="sm"
                      className="text-muted p-1"
                      title={t('billing.download', 'Download')}
                    >
                      <IconifyIcon icon="solar:download-minimalistic-linear" height={18} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="text-center py-5 text-muted">
            <IconifyIcon icon="solar:document-text-linear" height={48} className="mb-3" />
            <p>{t('billing.noInvoices', 'No invoices yet')}</p>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default InvoicesList;
