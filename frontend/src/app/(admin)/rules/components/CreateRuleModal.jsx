import { useState, useEffect } from 'react';
import { Modal, Form, Button, Row, Col, Badge, Spinner } from 'react-bootstrap';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { createRule, getRuleOperators, getPricing } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { useNotificationContext } from '@/context/useNotificationContext';
import Select from 'react-select';

const CreateRuleModal = ({ show, onHide, onSuccess }) => {
  const { t } = useTranslation();
  const { showNotification } = useNotificationContext();
  const [loading, setLoading] = useState(false);
  const [operators, setOperators] = useState([]);
  const [pricing, setPricing] = useState(null);

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    duration_min: 30,
    duration_max: 600,
    operators: [],
    call_direction: null,
    source_type: null,
    enable_transcription: true,
    enable_quality_assessment: false,
    enable_objection_analysis: false,
    sampling_rate: 100,
    is_active: true
  });

  useEffect(() => {
    if (show) {
      fetchOperators();
      fetchPricing();
      // Reset form
      setFormData({
        name: '',
        description: '',
        duration_min: 30,
        duration_max: 600,
        operators: [],
        call_direction: null,
        source_type: null,
        enable_transcription: true,
        enable_quality_assessment: false,
        enable_objection_analysis: false,
        sampling_rate: 100,
        is_active: true
      });
    }
  }, [show]);

  const fetchOperators = async () => {
    try {
      const data = await getRuleOperators();
      const arr = Array.isArray(data) ? data : [];
      setOperators(arr.map(op => ({ value: op.id, label: op.name })));
    } catch (error) {
      console.error('Failed to fetch operators:', error);
      setOperators([]);
    }
  };

  const fetchPricing = async () => {
    try {
      const data = await getPricing();
      setPricing(data);
    } catch (error) {
      console.error('Failed to fetch pricing:', error);
    }
  };

  const handleChange = (field, value) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const estimateCost = () => {
    if (!pricing) return 0;

    // Rough estimate: assume 100 calls/day, 4 min avg
    const dailyCalls = 100 * (formData.sampling_rate / 100);
    const avgMinutes = 4;

    let cost = 0;
    if (formData.enable_transcription) {
      cost += dailyCalls * avgMinutes * pricing.transcription.price_usd;
    }
    if (formData.enable_quality_assessment) {
      cost += dailyCalls * pricing.quality_assessment.price_usd;
    }
    if (formData.enable_objection_analysis) {
      cost += dailyCalls * pricing.objection_analysis.price_usd;
    }

    return cost.toFixed(2);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      showNotification({
        title: t('common.error', 'Error'),
        message: t('rules.nameRequired', 'Rule name is required'),
        variant: 'danger'
      });
      return;
    }

    setLoading(true);
    try {
      const payload = {
        ...formData,
        operators: formData.operators.length > 0 ? formData.operators : null,
        duration_max: formData.duration_max || null
      };

      await createRule(payload);
      showNotification({
        title: t('common.success', 'Success'),
        message: t('rules.createSuccess', 'Rule created successfully'),
        variant: 'success'
      });
      onSuccess();
      onHide();
    } catch (error) {
      console.error('Failed to create rule:', error);
      showNotification({
        title: t('common.error', 'Error'),
        message: error.response?.data?.detail || t('rules.createError', 'Failed to create rule'),
        variant: 'danger'
      });
    } finally {
      setLoading(false);
    }
  };

  const directionOptions = [
    { value: null, label: t('rules.allDirections', 'All Directions') },
    { value: 'incoming', label: t('rules.incoming', 'Incoming') },
    { value: 'outgoing', label: t('rules.outgoing', 'Outgoing') }
  ];

  const sourceOptions = [
    { value: null, label: t('rules.allSources', 'All Sources') },
    { value: 'call', label: t('rules.phoneCalls', 'Phone Calls') },
    { value: 'instagram', label: t('rules.instagram', 'Instagram') }
  ];

  return (
    <Modal show={show} onHide={onHide} size="lg" centered className="dark-modal">
      <Form onSubmit={handleSubmit}>
        <Modal.Header closeButton style={{
          background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%)',
          borderBottom: '1px solid rgba(255,255,255,0.1)'
        }}>
          <Modal.Title className="d-flex align-items-center">
            <IconifyIcon icon="solar:filter-linear" height={24} className="me-2 text-primary" />
            {t('rules.createRule', 'Create Rule')}
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="py-4">
          {/* Step 1: Basic Info */}
          <div className="mb-4">
            <div className="d-flex align-items-center mb-3">
              <Badge bg="primary" className="me-2">1</Badge>
              <h6 className="mb-0">{t('rules.basicInfo', 'Basic Information')}</h6>
            </div>
            <Row>
              <Col md={8}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('rules.ruleName', 'Rule Name')} *</Form.Label>
                  <Form.Control
                    type="text"
                    value={formData.name}
                    onChange={(e) => handleChange('name', e.target.value)}
                    placeholder={t('rules.ruleNamePlaceholder', 'e.g., High Value Sales Calls')}
                  />
                </Form.Group>
              </Col>
            </Row>
          </div>

          {/* Step 2: Filters */}
          <div className="mb-4">
            <div className="d-flex align-items-center mb-3">
              <Badge bg="primary" className="me-2">2</Badge>
              <h6 className="mb-0">{t('rules.whichCalls', 'Which calls to include?')}</h6>
            </div>

            {/* Duration */}
            <Form.Group className="mb-3">
              <Form.Label>{t('rules.callDuration', 'Call Duration (seconds)')}</Form.Label>
              <Row>
                <Col xs={6}>
                  <Form.Control
                    type="number"
                    min={0}
                    value={formData.duration_min}
                    onChange={(e) => handleChange('duration_min', parseInt(e.target.value) || 0)}
                    placeholder="Min"
                  />
                  <Form.Text className="text-muted">{t('rules.min', 'Min')}</Form.Text>
                </Col>
                <Col xs={6}>
                  <Form.Control
                    type="number"
                    min={0}
                    value={formData.duration_max || ''}
                    onChange={(e) => handleChange('duration_max', parseInt(e.target.value) || null)}
                    placeholder="Max (optional)"
                  />
                  <Form.Text className="text-muted">{t('rules.max', 'Max')}</Form.Text>
                </Col>
              </Row>
            </Form.Group>

            {/* Operators */}
            <Form.Group className="mb-3">
              <Form.Label>{t('rules.operators', 'Operators')}</Form.Label>
              <Select
                isMulti
                options={operators}
                value={operators.filter(op => formData.operators.includes(op.value))}
                onChange={(selected) => handleChange('operators', selected ? selected.map(s => s.value) : [])}
                placeholder={t('rules.selectOperators', 'Select operators (leave empty for all)')}
                className="react-select-dark"
                classNamePrefix="react-select"
                styles={{
                  control: (base) => ({
                    ...base,
                    backgroundColor: 'var(--bs-body-bg)',
                    borderColor: 'var(--bs-border-color)',
                    '&:hover': { borderColor: 'var(--bs-primary)' }
                  }),
                  menu: (base) => ({
                    ...base,
                    backgroundColor: 'var(--bs-body-bg)',
                    border: '1px solid var(--bs-border-color)'
                  }),
                  option: (base, state) => ({
                    ...base,
                    backgroundColor: state.isFocused ? 'var(--bs-primary)' : 'transparent',
                    color: state.isFocused ? 'white' : 'var(--bs-body-color)'
                  }),
                  multiValue: (base) => ({
                    ...base,
                    backgroundColor: 'var(--bs-primary)'
                  }),
                  multiValueLabel: (base) => ({
                    ...base,
                    color: 'white'
                  })
                }}
              />
            </Form.Group>

            {/* Direction & Source */}
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('rules.direction', 'Direction')}</Form.Label>
                  <Form.Select
                    value={formData.call_direction || ''}
                    onChange={(e) => handleChange('call_direction', e.target.value || null)}
                  >
                    {directionOptions.map(opt => (
                      <option key={opt.value || 'all'} value={opt.value || ''}>{opt.label}</option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('rules.source', 'Source')}</Form.Label>
                  <Form.Select
                    value={formData.source_type || ''}
                    onChange={(e) => handleChange('source_type', e.target.value || null)}
                  >
                    {sourceOptions.map(opt => (
                      <option key={opt.value || 'all'} value={opt.value || ''}>{opt.label}</option>
                    ))}
                  </Form.Select>
                </Form.Group>
              </Col>
            </Row>
          </div>

          {/* Step 3: Analysis Types */}
          <div className="mb-4">
            <div className="d-flex align-items-center mb-3">
              <Badge bg="primary" className="me-2">3</Badge>
              <h6 className="mb-0">{t('rules.whatAnalysis', 'What analysis to run?')}</h6>
            </div>

            <Row>
              <Col md={4}>
                <div
                  className={`p-3 rounded-3 cursor-pointer ${formData.enable_transcription ? 'border-primary' : ''}`}
                  style={{
                    background: formData.enable_transcription
                      ? 'rgba(99, 102, 241, 0.1)'
                      : 'rgba(255,255,255,0.03)',
                    border: formData.enable_transcription
                      ? '2px solid var(--bs-primary)'
                      : '1px solid rgba(255,255,255,0.1)',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleChange('enable_transcription', !formData.enable_transcription)}
                >
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <IconifyIcon icon="solar:document-text-linear" height={24} className="text-primary" />
                    <Form.Check
                      type="checkbox"
                      checked={formData.enable_transcription}
                      onChange={() => {}}
                    />
                  </div>
                  <h6 className="mb-1">{t('rules.transcription', 'Transcription')}</h6>
                  <small className="text-muted">${pricing?.transcription?.price_usd || '0.02'}/min</small>
                </div>
              </Col>
              <Col md={4}>
                <div
                  className={`p-3 rounded-3 cursor-pointer ${formData.enable_quality_assessment ? 'border-success' : ''}`}
                  style={{
                    background: formData.enable_quality_assessment
                      ? 'rgba(34, 197, 94, 0.1)'
                      : 'rgba(255,255,255,0.03)',
                    border: formData.enable_quality_assessment
                      ? '2px solid var(--bs-success)'
                      : '1px solid rgba(255,255,255,0.1)',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleChange('enable_quality_assessment', !formData.enable_quality_assessment)}
                >
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <IconifyIcon icon="solar:star-linear" height={24} className="text-success" />
                    <Form.Check
                      type="checkbox"
                      checked={formData.enable_quality_assessment}
                      onChange={() => {}}
                    />
                  </div>
                  <h6 className="mb-1">{t('rules.qualityAssessment', 'Quality Assessment')}</h6>
                  <small className="text-muted">${pricing?.quality_assessment?.price_usd || '0.03'}/call</small>
                </div>
              </Col>
              <Col md={4}>
                <div
                  className={`p-3 rounded-3 cursor-pointer ${formData.enable_objection_analysis ? 'border-warning' : ''}`}
                  style={{
                    background: formData.enable_objection_analysis
                      ? 'rgba(245, 158, 11, 0.1)'
                      : 'rgba(255,255,255,0.03)',
                    border: formData.enable_objection_analysis
                      ? '2px solid var(--bs-warning)'
                      : '1px solid rgba(255,255,255,0.1)',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleChange('enable_objection_analysis', !formData.enable_objection_analysis)}
                >
                  <div className="d-flex align-items-center justify-content-between mb-2">
                    <IconifyIcon icon="solar:chat-round-warning-linear" height={24} className="text-warning" />
                    <Form.Check
                      type="checkbox"
                      checked={formData.enable_objection_analysis}
                      onChange={() => {}}
                    />
                  </div>
                  <h6 className="mb-1">{t('rules.objectionAnalysis', 'Objection Analysis')}</h6>
                  <small className="text-muted">${pricing?.objection_analysis?.price_usd || '0.05'}/call</small>
                </div>
              </Col>
            </Row>
          </div>

          {/* Step 4: Sampling */}
          <div className="mb-4">
            <div className="d-flex align-items-center mb-3">
              <Badge bg="primary" className="me-2">4</Badge>
              <h6 className="mb-0">{t('rules.samplingRate', 'Sampling Rate')}</h6>
            </div>

            <Form.Group>
              <div className="d-flex justify-content-between mb-2">
                <span>{t('rules.analyzePercent', 'Analyze % of matching calls')}</span>
                <Badge bg="success">{formData.sampling_rate}%</Badge>
              </div>
              <Form.Range
                min={0}
                max={100}
                step={5}
                value={formData.sampling_rate}
                onChange={(e) => handleChange('sampling_rate', parseInt(e.target.value))}
              />
            </Form.Group>
          </div>

          {/* Cost Estimate */}
          <div className="p-3 rounded-3" style={{
            background: 'rgba(245, 158, 11, 0.1)',
            border: '1px solid rgba(245, 158, 11, 0.3)'
          }}>
            <div className="d-flex align-items-center justify-content-between">
              <div>
                <h6 className="mb-1 text-warning">
                  <IconifyIcon icon="solar:calculator-linear" height={18} className="me-2" />
                  {t('rules.estimatedDailyCost', 'Estimated Daily Cost')}
                </h6>
                <small className="text-muted">{t('rules.basedOn100Calls', 'Based on ~100 calls/day')}</small>
              </div>
              <h4 className="mb-0 text-warning">${estimateCost()}</h4>
            </div>
          </div>
        </Modal.Body>

        <Modal.Footer style={{ borderTop: '1px solid rgba(255,255,255,0.1)' }}>
          <Button variant="secondary" onClick={onHide} disabled={loading}>
            {t('common.cancel', 'Cancel')}
          </Button>
          <Button variant="primary" type="submit" disabled={loading}>
            {loading ? (
              <>
                <Spinner size="sm" className="me-2" />
                {t('common.creating', 'Creating...')}
              </>
            ) : (
              <>
                <IconifyIcon icon="solar:add-circle-linear" height={18} className="me-1" />
                {t('rules.createRule', 'Create Rule')}
              </>
            )}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default CreateRuleModal;
