import { useState } from 'react';
import { Col, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import RulesStatsCards from './components/RulesStatsCards';
import RulesList from './components/RulesList';
import CreateRuleModal from './components/CreateRuleModal';
import EditRuleModal from './components/EditRuleModal';
import { useTranslation } from 'react-i18next';

const Rules = () => {
  const { t } = useTranslation();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedRule, setSelectedRule] = useState(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  const handleRefresh = () => {
    setRefreshTrigger((prev) => prev + 1);
  };

  const handleEdit = (rule) => {
    setSelectedRule(rule);
    setShowEditModal(true);
  };

  return (
    <div className="rules-page">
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
                <li className="breadcrumb-item active">{t('breadcrumb.rules', 'Analysis Rules')}</li>
              </ol>
            </div>
          </div>
        </Col>
      </Row>

      {/* Stats Cards */}
      <RulesStatsCards key={`stats-${refreshTrigger}`} />

      {/* Rules List */}
      <RulesList
        key={`list-${refreshTrigger}`}
        onEdit={handleEdit}
        onRefresh={handleRefresh}
        onCreate={() => setShowCreateModal(true)}
      />

      {/* Modals */}
      <CreateRuleModal
        show={showCreateModal}
        onHide={() => setShowCreateModal(false)}
        onSuccess={handleRefresh}
      />

      <EditRuleModal
        show={showEditModal}
        onHide={() => setShowEditModal(false)}
        rule={selectedRule}
        onSuccess={handleRefresh}
      />
    </div>
  );
};

export default Rules;
