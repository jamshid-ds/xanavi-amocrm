import { useState } from 'react';
import { Col, Row, Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import ColumnsList from './components/ColumnsList';
import CreateColumnModal from './components/CreateColumnModal';
import EditColumnModal from './components/EditColumnModal';
import TestResultsModal from './components/TestResultsModal';
import AnalyzeModal from './components/AnalyzeModal';
import { useTranslation } from 'react-i18next';
import './responsive.css'; // Mobile responsive styles

const Columns = () => {
  const { t } = useTranslation();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showTestModal, setShowTestModal] = useState(false);
  const [showAnalyzeModal, setShowAnalyzeModal] = useState(false);
  const [selectedColumn, setSelectedColumn] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const handleRefresh = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  const handleEdit = (column) => {
    setSelectedColumn(column);
    setShowEditModal(true);
  };

  const handleTest = (column) => {
    setSelectedColumn(column);
    setShowTestModal(true);
  };

  const handleAnalyze = (column) => {
    setSelectedColumn(column);
    setShowAnalyzeModal(true);
  };

  return (
    <div className="columns-page">
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <div>
              <ol className="breadcrumb mb-0">
                <li className="breadcrumb-item">
                  <Link to="/dashboards">{t('breadcrumb.dashboard')}</Link>
                </li>
                <div
                  className="mx-1"
                  style={{
                    height: 24,
                  }}
                >
                  <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                </div>
                <li className="breadcrumb-item active">{t('breadcrumb.columns')}</li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      <ColumnsList
        key={refreshTrigger}
        onEdit={handleEdit}
        onTest={handleTest}
        onAnalyze={handleAnalyze}
        onRefresh={handleRefresh}
        onCreate={() => setShowCreateModal(true)}
        showCreateButton={true}
      />

      {/* Modals */}
      <CreateColumnModal
        show={showCreateModal}
        onHide={() => setShowCreateModal(false)}
        onSuccess={handleRefresh}
      />

      <EditColumnModal
        show={showEditModal}
        onHide={() => setShowEditModal(false)}
        column={selectedColumn}
        onSuccess={handleRefresh}
      />

      <TestResultsModal
        show={showTestModal}
        onHide={() => setShowTestModal(false)}
        column={selectedColumn}
      />

      <AnalyzeModal
        show={showAnalyzeModal}
        onHide={() => setShowAnalyzeModal(false)}
        column={selectedColumn}
        onSuccess={handleRefresh}
      />
    </div>
  );
};

export default Columns;
