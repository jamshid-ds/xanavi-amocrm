import { useState, useEffect } from 'react';
import { Modal, Button, Form, Spinner, Alert } from 'react-bootstrap';
import { updateOperator, getTeams } from '@/services/api';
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
  switchLabel: {
    color: 'rgba(255, 255, 255, 0.7)',
  },
};

const EditOperatorModal = ({ show, onHide, operator, onSuccess }) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    name: '',
    login: '',
    password: '',
    is_active: true,
    role: 'operator',
    team_id: '',
  });
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (show) {
      getTeams().then(res => setTeams(res?.teams || [])).catch(() => {});
    }
  }, [show]);

  useEffect(() => {
    if (operator) {
      setFormData({
        name: operator.name || '',
        login: operator.login || '',
        password: '',
        is_active: operator.is_active !== false,
        role: operator.role || 'operator',
        team_id: operator.team_id || '',
      });
      setError('');
    }
  }, [operator]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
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
    if (formData.password && formData.password.length < 6) {
      setError(t('operatorManagement.passwordMin', 'Password must be at least 6 characters'));
      return;
    }

    try {
      setLoading(true);

      const updateData = {
        name: formData.name,
        login: formData.login,
        is_active: formData.is_active,
        role: formData.role,
        team_id: formData.team_id ? parseInt(formData.team_id) : null,
      };

      if (formData.password) {
        updateData.password = formData.password;
      }

      await updateOperator(operator.id, updateData);
      setError('');
      onHide();
      onSuccess();
    } catch (err) {
      const detail = err.response?.data?.detail || err.message || 'Failed to update operator';
      setError(detail);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal show={show} onHide={onHide} centered contentClassName="border-0">
      <div style={darkModalStyle.content}>
        <Modal.Header closeButton closeVariant="white" style={darkModalStyle.header}>
          <Modal.Title style={{ fontSize: '1.1rem' }}>
            {t('operatorManagement.editOperator', 'Edit Operator')}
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
                style={darkModalStyle.input}
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label style={darkModalStyle.label}>{t('operatorManagement.newPassword', 'New Password')}</Form.Label>
              <Form.Control
                type="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder={t('operatorManagement.passwordLeaveEmpty', 'Leave empty to keep current')}
                style={darkModalStyle.input}
              />
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label style={darkModalStyle.label}>{t('operatorManagement.role', 'Role')}</Form.Label>
              <Form.Select
                name="role"
                value={formData.role}
                onChange={handleChange}
                style={darkModalStyle.input}
              >
                <option value="operator">Operator</option>
                <option value="rop">ROP</option>
                <option value="admin">Admin</option>
              </Form.Select>
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Label style={darkModalStyle.label}>{t('operatorManagement.team', 'Team')}</Form.Label>
              <Form.Select
                name="team_id"
                value={formData.team_id}
                onChange={handleChange}
                style={darkModalStyle.input}
              >
                <option value="">{t('operatorManagement.noTeam', '— No team —')}</option>
                {teams.map(team => (
                  <option key={team.id} value={team.id}>{team.name}</option>
                ))}
              </Form.Select>
            </Form.Group>

            <Form.Group className="mb-3">
              <Form.Check
                type="switch"
                id="is_active"
                name="is_active"
                label={t('operatorManagement.active', 'Active')}
                checked={formData.is_active}
                onChange={handleChange}
                style={darkModalStyle.switchLabel}
              />
            </Form.Group>
          </Modal.Body>
          <Modal.Footer style={darkModalStyle.footer}>
            <Button style={darkModalStyle.btnLight} onClick={onHide}>
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={loading} style={darkModalStyle.btnPrimary}>
              {loading ? <Spinner animation="border" size="sm" className="me-1" /> : null}
              {t('common.save', 'Save')}
            </Button>
          </Modal.Footer>
        </Form>
      </div>
    </Modal>
  );
};

export default EditOperatorModal;
