import { useState, useEffect } from 'react';
import { Modal, Button, Form, Spinner, Alert } from 'react-bootstrap';
import { createOperator, getTeams } from '@/services/api';
import { useTranslation } from 'react-i18next';

const darkModalStyle = {
  content: {
    background: '#1a1f2c',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    color: 'rgba(255, 255, 255, 0.9)',
    borderRadius: '12px',
  },
  header: {
    borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  input: {
    background: 'rgba(255, 255, 255, 0.05)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    color: '#fff',
    borderRadius: '6px',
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
      const submitData = { ...formData };
      if (submitData.team_id) {
        submitData.team_id = parseInt(submitData.team_id);
      } else {
        delete submitData.team_id;
      }
      await createOperator(submitData);
      setFormData({ name: '', login: '', password: '', role: 'operator', team_id: '' });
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
    setFormData({ name: '', login: '', password: '', role: 'operator', team_id: '' });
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
