import { useState, useEffect } from 'react';
import QualityAssessmentsTable from './components/QualityAssessmentsTable';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { Col, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const QualityAssessment = () => {
  const { t } = useTranslation();

  return (
    <>
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <h4 className="mb-0">Оценка качества звонков</h4>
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
              <li className="breadcrumb-item active">Оценка качества</li>
            </ol>
          </div>
        </Col>
      </Row>

      <Row>
        <Col xs={12}>
          <QualityAssessmentsTable />
        </Col>
      </Row>
    </>
  );
};

export default QualityAssessment;
