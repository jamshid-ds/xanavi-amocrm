import { useState, useEffect, useMemo } from 'react';
import { Card, Spinner, Table, ProgressBar } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getBillingByOperator } from '@/services/api';
import { useTranslation } from 'react-i18next';

const BillingByOperator = ({ year, month }) => {
  const { t } = useTranslation();
  const [operators, setOperators] = useState([]);
  const [loading, setLoading] = useState(true);

  // Fetch data with cleanup
  useEffect(() => {
    let cancelled = false;

    const fetchData = async () => {
      setLoading(true);
      try {
        const data = await getBillingByOperator(year, month);
        if (!cancelled) {
          setOperators(Array.isArray(data) ? data : []);
          setLoading(false);
        }
      } catch (error) {
        console.error('Failed to fetch operator data:', error);
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      cancelled = true;
    };
  }, [year, month]);

  if (loading) {
    return (
      <div className="text-center py-5">
        <Spinner animation="border" variant="primary" />
      </div>
    );
  }

  // Safe data handling
  const safeOperators = Array.isArray(operators) ? operators : [];
  const totalCost = safeOperators.reduce((sum, op) => sum + (op?.cost_usd || 0), 0);
  const maxCost = safeOperators.length > 0
    ? Math.max(...safeOperators.map(op => op?.cost_usd || 0), 1)
    : 1;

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
          <h6 className="mb-0">{t('billing.costByOperator', 'Cost by Operator')}</h6>
          <span className="text-muted small">{t('billing.totalOperators', 'Total')}: {safeOperators.length}</span>
        </div>
      </Card.Header>
      <Card.Body className="p-0">
        {safeOperators.length > 0 ? (
          <Table responsive className="mb-0" style={{ background: 'transparent' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                <th className="ps-4">{t('billing.operator', 'Operator')}</th>
                <th className="text-center">{t('billing.calls', 'Calls')}</th>
                <th className="text-center">{t('billing.minutes', 'Minutes')}</th>
                <th className="text-end">{t('billing.cost', 'Cost')}</th>
                <th style={{ width: '25%' }}></th>
              </tr>
            </thead>
            <tbody>
              {safeOperators.map((op, index) => (
                <tr key={op?.operator_id || index} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                  <td className="ps-4">
                    <div className="d-flex align-items-center">
                      <div style={{
                        width: 32,
                        height: 32,
                        borderRadius: '8px',
                        background: `hsl(${(index * 137) % 360}, 70%, 50%)`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginRight: '10px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'white'
                      }}>
                        {op?.operator_name?.charAt(0)?.toUpperCase() || '?'}
                      </div>
                      <span>{op?.operator_name || 'Unknown'}</span>
                    </div>
                  </td>
                  <td className="text-center">{(op?.calls_count || 0).toLocaleString()}</td>
                  <td className="text-center">{(op?.minutes || 0).toFixed(0)}</td>
                  <td className="text-end">
                    <span className="fw-semibold">${(op?.cost_usd || 0).toFixed(2)}</span>
                    <br />
                    <small className="text-muted">{(op?.cost_percent || 0).toFixed(1)}%</small>
                  </td>
                  <td className="pe-4">
                    <ProgressBar
                      now={((op?.cost_usd || 0) / maxCost) * 100}
                      style={{ height: '6px', background: 'rgba(255,255,255,0.1)' }}
                      variant="primary"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: 'rgba(99, 102, 241, 0.1)' }}>
                <td className="ps-4 fw-semibold">{t('billing.total', 'Total')}</td>
                <td className="text-center fw-semibold">
                  {safeOperators.reduce((sum, op) => sum + (op?.calls_count || 0), 0).toLocaleString()}
                </td>
                <td className="text-center fw-semibold">
                  {safeOperators.reduce((sum, op) => sum + (op?.minutes || 0), 0).toFixed(0)}
                </td>
                <td className="text-end fw-semibold">${totalCost.toFixed(2)}</td>
                <td></td>
              </tr>
            </tfoot>
          </Table>
        ) : (
          <div className="text-center py-5 text-muted">
            <IconifyIcon icon="solar:users-group-rounded-linear" height={48} className="mb-3" />
            <p>{t('billing.noOperatorData', 'No operator data for this period')}</p>
          </div>
        )}
      </Card.Body>
    </Card>
  );
};

export default BillingByOperator;
