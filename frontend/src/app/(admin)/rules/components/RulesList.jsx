import { useState, useEffect } from 'react';
import { Card, Row, Col, Button, Badge, Spinner, Form } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { getRules, deleteRule, toggleRule } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { useNotificationContext } from '@/context/useNotificationContext';

const RuleCard = ({ rule, onEdit, onDelete, onToggle }) => {
  const { t, i18n } = useTranslation();
  const [toggling, setToggling] = useState(false);

  const getRuleName = () => {
    if (i18n.language === 'en' && rule.name_en) return rule.name_en;
    if (i18n.language === 'ru' && rule.name_ru) return rule.name_ru;
    if (i18n.language === 'uz' && rule.name_uz) return rule.name_uz;
    return rule.name;
  };

  const handleToggle = async () => {
    setToggling(true);
    try {
      await onToggle(rule.id);
    } finally {
      setToggling(false);
    }
  };

  const getAnalysisIcons = () => {
    const icons = [];
    if (rule.enable_transcription) {
      icons.push(
        <Badge key="trans" bg="primary" className="me-1" title={t('rules.transcription', 'Transcription')}>
          <IconifyIcon icon="solar:document-text-linear" height={14} />
        </Badge>
      );
    }
    if (rule.enable_quality_assessment) {
      icons.push(
        <Badge key="quality" bg="success" className="me-1" title={t('rules.qualityAssessment', 'Quality Assessment')}>
          <IconifyIcon icon="solar:star-linear" height={14} />
        </Badge>
      );
    }
    if (rule.enable_objection_analysis) {
      icons.push(
        <Badge key="objection" bg="warning" className="me-1" title={t('rules.objectionAnalysis', 'Objection Analysis')}>
          <IconifyIcon icon="solar:chat-round-warning-linear" height={14} />
        </Badge>
      );
    }
    return icons;
  };

  const getFiltersText = () => {
    const filters = [];
    if (rule.duration_min || rule.duration_max) {
      const min = rule.duration_min || 0;
      const max = rule.duration_max ? `${rule.duration_max}s` : '+';
      filters.push(`${min}s - ${max}`);
    }
    if (rule.operators && rule.operators.length > 0) {
      filters.push(`${rule.operators.length} ${t('rules.operators', 'operators')}`);
    }
    if (rule.call_direction) {
      filters.push(rule.call_direction);
    }
    if (rule.source_type) {
      filters.push(rule.source_type);
    }
    return filters.length > 0 ? filters.join(' | ') : t('rules.allCalls', 'All calls');
  };

  return (
    <Card className="mb-3" style={{
      background: rule.is_active
        ? 'linear-gradient(135deg, rgba(255,255,255,0.05) 0%, rgba(255,255,255,0.02) 100%)'
        : 'rgba(255,255,255,0.02)',
      border: rule.is_active ? '1px solid rgba(99, 102, 241, 0.3)' : '1px solid rgba(255,255,255,0.05)',
      borderRadius: '12px',
      opacity: rule.is_active ? 1 : 0.6
    }}>
      <Card.Body>
        <Row className="align-items-center">
          {/* Drag Handle */}
          <Col xs="auto" className="pe-0">
            <div className="text-muted" style={{ cursor: 'grab' }}>
              <IconifyIcon icon="solar:hamburger-menu-linear" height={20} />
            </div>
          </Col>

          {/* Rule Info */}
          <Col>
            <div className="d-flex align-items-center mb-2">
              <h5 className="mb-0 me-2">{getRuleName()}</h5>
              <Badge bg={rule.is_active ? 'success' : 'secondary'} className="me-2">
                {rule.is_active ? t('rules.active', 'Active') : t('rules.inactive', 'Inactive')}
              </Badge>
            </div>
            <div className="d-flex align-items-center flex-wrap gap-2">
              <Badge bg="dark" className="me-2">
                <IconifyIcon icon="solar:clock-circle-linear" height={12} className="me-1" />
                {getFiltersText()}
              </Badge>
              {getAnalysisIcons()}
              <Badge bg="info">
                {rule.sampling_rate}% {t('rules.sampling', 'sampling')}
              </Badge>
            </div>
          </Col>

          {/* Stats */}
          <Col xs="auto" className="text-end d-none d-md-block">
            <div className="text-muted small">
              {t('rules.matched', 'Matched')}: {rule.calls_matched?.toLocaleString() || 0}
            </div>
            <div className="text-muted small">
              {t('rules.analyzed', 'Analyzed')}: {rule.calls_analyzed?.toLocaleString() || 0}
            </div>
          </Col>

          {/* Actions */}
          <Col xs="auto">
            <div className="d-flex align-items-center gap-2">
              <Form.Check
                type="switch"
                checked={rule.is_active}
                onChange={handleToggle}
                disabled={toggling}
                className="me-2"
              />
              <Button
                variant="link"
                className="p-1 text-muted"
                onClick={() => onEdit(rule)}
                title={t('common.edit', 'Edit')}
              >
                <IconifyIcon icon="solar:pen-linear" height={18} />
              </Button>
              <Button
                variant="link"
                className="p-1 text-danger"
                onClick={() => onDelete(rule.id)}
                title={t('common.delete', 'Delete')}
              >
                <IconifyIcon icon="solar:trash-bin-trash-linear" height={18} />
              </Button>
            </div>
          </Col>
        </Row>
      </Card.Body>
    </Card>
  );
};

const RulesList = ({ onEdit, onRefresh, onCreate }) => {
  const { t } = useTranslation();
  const { showNotification } = useNotificationContext();
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchRules = async () => {
    try {
      const data = await getRules();
      setRules(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch rules:', error);
      setRules([]);
      showNotification({
        title: t('common.error', 'Error'),
        message: t('rules.fetchError', 'Failed to load rules'),
        variant: 'danger'
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRules();
  }, []);

  const handleDelete = async (id) => {
    if (!window.confirm(t('rules.deleteConfirm', 'Are you sure you want to delete this rule?'))) {
      return;
    }

    try {
      await deleteRule(id);
      showNotification({
        title: t('common.success', 'Success'),
        message: t('rules.deleteSuccess', 'Rule deleted successfully'),
        variant: 'success'
      });
      fetchRules();
      onRefresh();
    } catch (error) {
      console.error('Failed to delete rule:', error);
      showNotification({
        title: t('common.error', 'Error'),
        message: t('rules.deleteError', 'Failed to delete rule'),
        variant: 'danger'
      });
    }
  };

  const handleToggle = async (id) => {
    try {
      await toggleRule(id);
      fetchRules();
      onRefresh();
    } catch (error) {
      console.error('Failed to toggle rule:', error);
      showNotification({
        title: t('common.error', 'Error'),
        message: t('rules.toggleError', 'Failed to toggle rule'),
        variant: 'danger'
      });
    }
  };

  if (loading) {
    return (
      <Card className="card-body text-center py-5">
        <Spinner animation="border" variant="primary" />
        <p className="mt-3 text-muted">{t('common.loading', 'Loading...')}</p>
      </Card>
    );
  }

  return (
    <Card style={{
      background: 'linear-gradient(135deg, rgba(255,255,255,0.03) 0%, rgba(255,255,255,0.01) 100%)',
      border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: '16px'
    }}>
      <Card.Header className="d-flex justify-content-between align-items-center py-3" style={{
        background: 'transparent',
        borderBottom: '1px solid rgba(255,255,255,0.1)'
      }}>
        <div className="d-flex align-items-center">
          <h5 className="mb-0 me-2">{t('rules.activeRules', 'Active Rules')}</h5>
          <Badge bg="secondary">{rules.length}</Badge>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={onCreate}
          className="d-flex align-items-center"
        >
          <IconifyIcon icon="solar:add-circle-linear" height={18} className="me-1" />
          {t('rules.createRule', 'Create Rule')}
        </Button>
      </Card.Header>
      <Card.Body>
        {rules.length === 0 ? (
          <div className="text-center py-5">
            <IconifyIcon icon="solar:filter-linear" height={48} className="text-muted mb-3" />
            <h5 className="text-muted">{t('rules.noRules', 'No rules yet')}</h5>
            <p className="text-muted mb-3">
              {t('rules.noRulesDesc', 'Create your first rule to control which calls are analyzed')}
            </p>
            <Button variant="primary" onClick={onCreate}>
              <IconifyIcon icon="solar:add-circle-linear" height={18} className="me-1" />
              {t('rules.createFirstRule', 'Create First Rule')}
            </Button>
          </div>
        ) : (
          rules.map((rule) => (
            <RuleCard
              key={rule.id}
              rule={rule}
              onEdit={onEdit}
              onDelete={handleDelete}
              onToggle={handleToggle}
            />
          ))
        )}
      </Card.Body>
    </Card>
  );
};

export default RulesList;
