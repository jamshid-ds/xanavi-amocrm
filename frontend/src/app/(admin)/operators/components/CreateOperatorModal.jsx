import { useState } from 'react';
import { Modal, Button, Form, Spinner, Alert } from 'react-bootstrap';
import { createOperator } from '@/services/api';
import { useTranslation } from 'react-i18next';

const darkModalStyle = {
  content: {
    background: '#1a1f2c',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    color: 'rgba(255, 255, 255, 0.9)',
    borderRadius: '16px',
  },
  header: {
    borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  input: {
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    color: '#fff',
    borderRadius: '8px',
  },
  label: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontSize: '0.875rem',
  },
  hint: {
    color: 'rgba(255, 255, 255, 0.4)',
  },
  btnPrimary: {
    background: '#BEFF1D',
    borderColor: '#BEFF1D',
    color: '#000',
    fontWeight: 600,
  },
  btnLight: {
    background: 'rgba(255, 255, 255, 0.08)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
    color: 'rgba(255, 255, 255, 0.7)',
  },
  footer: {
    borderTop: '1px solid rgba(255, 255, 255, 0.05)',
  },
};

const CreateOperatorModal = ({ show, onHide, onSuccess }) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    name: '',
    login: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      setError(t('operatorManagement.nameRequired', 'Name is required'));
      return;
    }
    if (formData.login.length < 3) {
      setError(t('operatorManagement.loginMin', 'Login must be at least 3 characters'));
      return;
    }
    if (formData.password.length < 6) {
      setError(t('operatorManagement.passwordMin', 'Password must be at least 6 characters'));
      return;
    }

    try {
      setLoading(true);
      await createOperator(formData);
      setFormData({ name: '', login: '', password: '' });
      setError('');
      onHide();
      onSuccess();
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Failed to create operator';
      setError(detail);
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setFormData({ name: '', login: '', password: '' });
    setError('');
    onHide();
  };

  return (
    <Modal show={show} onHide={handleClose} centered contentClassName="border-0">
      <div style={darkModalStyle.content}>
        <Modal.Header closeButton closeVariant="white" style={darkModalStyle.header}>
          <Modal.Title style={{ fontSize: '1.1rem' }}>
            {t('operatorManagement.addOperator', 'Add Operator')}
          </Modal.Title>
        </Modal.Header>
        <Form onSubmit={handleSubmit}>
          <Modal.Body>
            {error && (
              <Alert variant="danger" className="py-2" style={{ background: 'rgba(220, 53, 69, 0.15)', border: '1px solid rgba(220, 53, 69, 0.3)', color: '#ff6b7a' }}>
                {error}
              </Alert>
            )}

            <Form.Group className="mb-3">
              <Form.Label style={darkModalStyle.label}>{t('operatorManagement.name', 'Name')}</Form.Label>
              <Form.Control
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder={t('operatorManagement.namePlaceholder', 'e.g. Aziz Karimov')}
                style={darkModalStyle.input}
                autoFocus
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label style={darkModalStyle.label}>{t('operatorManagement.login', 'Login')}</Form.Label>
              <Form.Control
                type="text"
                name="login"
                value={formData.login}
                onChange={handleChange}
                placeholder={t('operatorManagement.loginPlaceholder', 'e.g. aziz')}
                style={darkModalStyle.input}
              />
              <Form.Text style={darkModalStyle.hint}>
                {t('operatorManagement.loginHelp', 'Used to sign in from the mobile app')}
              </Form.Text>
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label style={darkModalStyle.label}>{t('operatorManagement.password', 'Password')}</Form.Label>
              <Form.Control
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder={t('operatorManagement.passwordPlaceholder', 'Min 6 characters')}
                style={darkModalStyle.input}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer style={darkModalStyle.footer}>
            <Button style={darkModalStyle.btnLight} onClick={handleClose}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={loading} style={darkModalStyle.btnPrimary}>
              {loading ? <Spinner animation="border" size="sm" className="me-1" /> : null}
              {t('common.create', 'Create')}
            </Button>
          </Modal.Footer>
        </Form>
      </div>
    </Modal>
  );
};

export default CreateOperatorModal;
