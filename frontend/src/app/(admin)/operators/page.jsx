import OperatorsTable from './components/OperatorsTable';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Col, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const OperatorsPage = () => {
  const { t } = useTranslation();

  return (
    <>
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <h4 className="mb-0">{t('operators.title')}</h4>
            <ol className="breadcrumb mb-0">
              <li className="breadcrumb-item">
                <Link to="/dashboards">{t('menu.dashboard')}</Link>
              </li>
              <div
                className="mx-1"
                style={{
                  height: 24,
                }}
              >
                <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
              </div>
              <li className="breadcrumb-item active">{t('menu.operators')}</li>
            </ol>
          </div>
        </Col>
      </Row>
      <OperatorsTable />
    </>
  );
};

export default OperatorsPage;
