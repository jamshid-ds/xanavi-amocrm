import { useState, useEffect } from 'react';
import { Row, Col, Card, CardBody, CardHeader, CardTitle, Badge } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { getDashboard } from '@/services/api';
import PageTitle from '@/components/PageTitle';
import Footer from '@/components/layout/Footer';

const Dashboard = () => {
  const { t } = useTranslation();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const result = await getDashboard();
        setData(result);
      } catch (error) {
        console.error('Error fetching dashboard:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (!data) {
    return <div className="text-center py-5">No data available</div>;
  }

  return (
    <>
      <PageTitle subName="XANAVI" title={t('dashboard.title')} />

      {/* Total Calls KPI */}
      <Row className="mb-4">
        <Col lg={12}>
          <Card>
            <CardBody>
              <div className="d-flex align-items-center">
                <div className="flex-grow-1">
                  <h4 className="mb-0">{data.total_calls}</h4>
                  <p className="text-muted mb-0">{t('dashboard.totalCalls')}</p>
                </div>
                <div className="avatar-sm">
                  <span className="avatar-title bg-primary-subtle text-primary rounded-3">
                    <i className="bx bx-phone fs-3"></i>
                  </span>
                </div>
              </div>
            </CardBody>
          </Card>
        </Col>
      </Row>

      {/* NUMBER FIELDS */}
      {data.columns.number && data.columns.number.length > 0 && (
        <Row className="mb-4">
          <Col lg={12}>
            <Card>
              <CardHeader>
                <CardTitle as="h5">
                  {t('dashboard.numberFields') || 'Number Fields'}
                  <Badge bg="secondary" className="ms-2">{data.columns.number.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardBody>
                <Row>
                  {data.columns.number.map((col) => (
                    <Col lg={6} key={col.id} className="mb-3">
                      <Card className="border">
                        <CardBody>
                          <h6 className="mb-3">{col.title}</h6>
                          <p className="text-muted small mb-3">
                            {col.analyzed_count} / {data.total_calls} calls analyzed
                          </p>
                          <div className="d-flex justify-content-between">
                            <div className="text-center">
                              <p className="text-muted mb-1">Min</p>
                              <h5 className="text-primary mb-0">{col.stats.min}</h5>
                            </div>
                            <div className="text-center">
                              <p className="text-muted mb-1">Max</p>
                              <h5 className="text-success mb-0">{col.stats.max}</h5>
                            </div>
                            <div className="text-center">
                              <p className="text-muted mb-1">Avg</p>
                              <h5 className="text-info mb-0">{col.stats.avg}</h5>
                            </div>
                          </div>
                        </CardBody>
                      </Card>
                    </Col>
                  ))}
                </Row>
              </CardBody>
            </Card>
          </Col>
        </Row>
      )}

      {/* BOOLEAN FIELDS */}
      {data.columns.boolean && data.columns.boolean.length > 0 && (
        <Row className="mb-4">
          <Col lg={12}>
            <Card>
              <CardHeader>
                <CardTitle as="h5">
                  {t('dashboard.booleanFields') || 'Boolean Fields'}
                  <Badge bg="secondary" className="ms-2">{data.columns.boolean.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardBody>
                <Row>
                  {data.columns.boolean.map((col) => (
                    <Col lg={6} key={col.id} className="mb-4">
                      <div>
                        <h6 className="mb-3">{col.title}</h6>
                        <p className="text-muted small mb-3">
                          {col.analyzed_count} / {data.total_calls} calls
                        </p>
                        <div
                          className="d-flex align-items-center"
                          style={{
                            height: '48px',
                            borderRadius: '8px',
                            overflow: 'hidden'
                          }}
                        >
                          {col.stats.distribution.map((item, idx) => (
                            <div
                              key={idx}
                              style={{
                                width: `${item.percent}%`,
                                backgroundColor: idx === 0 ? '#10b981' : idx === 1 ? '#f59e0b' : '#ef4444',
                                height: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'white',
                                fontWeight: '600',
                                fontSize: '16px'
                              }}
                            >
                              {item.count.toLocaleString()}
                            </div>
                          ))}
                        </div>
                      </div>
                    </Col>
                  ))}
                </Row>
              </CardBody>
            </Card>
          </Col>
        </Row>
      )}

      {/* LIST FIELDS */}
      {data.columns.list && data.columns.list.length > 0 && (
        <Row className="mb-4">
          <Col lg={12}>
            <Card>
              <CardHeader>
                <CardTitle as="h5">
                  {t('dashboard.listFields') || 'List Fields'}
                  <Badge bg="secondary" className="ms-2">{data.columns.list.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardBody>
                <Row>
                  {data.columns.list.map((col) => (
                    <Col lg={6} key={col.id} className="mb-4">
                      <Card className="border">
                        <CardBody>
                          <h6 className="mb-3">{col.title}</h6>
                          <p className="text-muted small mb-3">
                            {col.analyzed_count} / {data.total_calls} calls
                          </p>
                          <div>
                            {col.stats.distribution.map((item, idx) => (
                              <div key={idx} className="mb-3">
                                <div className="d-flex justify-content-between mb-1">
                                  <span className="text-muted">{item.value}</span>
                                  <span className="fw-semibold">{item.count} ({item.percent}%)</span>
                                </div>
                                <div className="progress" style={{ height: '24px' }}>
                                  <div
                                    className="progress-bar"
                                    style={{
                                      width: `${item.percent}%`,
                                      backgroundColor: idx === 0 ? '#0d6efd' : idx === 1 ? '#6610f2' : idx === 2 ? '#6f42c1' : '#d63384'
                                    }}
                                  >
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </CardBody>
                      </Card>
                    </Col>
                  ))}
                </Row>
              </CardBody>
            </Card>
          </Col>
        </Row>
      )}

      <Footer />
    </>
  );
};

export default Dashboard;
