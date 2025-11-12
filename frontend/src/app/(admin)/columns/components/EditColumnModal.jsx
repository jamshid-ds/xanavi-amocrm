import { useState, useEffect } from 'react';
import { Modal, Button, Form, Spinner } from 'react-bootstrap';
import { updateColumn, regenerateColumnIcon } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';
import IconifyIcon from '@/components/wrapper/IconifyIcon';

const EditColumnModal = ({ show, onHide, column, onSuccess }) => {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState('');
  const [loading, setLoading] = useState(false);
  const [generatingIcons, setGeneratingIcons] = useState(false);
  const [iconSuggestions, setIconSuggestions] = useState([]);

  // Predefined color palette
  const colorPalette = [
    '#3b82f6', // Blue
    '#BEFF1D', // Green
    '#f59e0b', // Orange
    '#8b5cf6', // Purple
    '#ef4444', // Red
    '#06b6d4', // Cyan
    '#f97316', // Orange-red
    '#84cc16', // Lime
    '#ec4899', // Pink
    '#6366f1', // Indigo
    '#14b8a6', // Teal
    '#f43f5e', // Rose
  ];

  useEffect(() => {
    if (column) {
      setTitle(column.title || '');
      setDescription(column.description);
      setIcon(column.icon || '');
      setColor(column.color || '#3b82f6');
      setIconSuggestions([]);
    }
  }, [column]);

  const handleRegenerateIcon = async () => {
    if (!column) return;

    try {
      setGeneratingIcons(true);
      const response = await regenerateColumnIcon(column.id);
      setIconSuggestions(response.suggestions || []);
    } catch (error) {
      console.error('Error regenerating icon:', error);
      alert('Failed to generate icon suggestions: ' + (error.response?.data?.detail || error.message));
    } finally {
      setGeneratingIcons(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!column) return;

    try {
      setLoading(true);
      const updateData = { title, description, icon, color };
      await updateColumn(column.id, updateData);

      if (onSuccess) onSuccess();
      onHide();
    } catch (error) {
      console.error('Error updating column:', error);
      alert('Failed to update column: ' + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  if (!column) return null;

  return (
    <Modal show={show} onHide={onHide} size="lg">
      <Modal.Header closeButton>
        <Modal.Title>{t('columns.editColumnTitle')}</Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          <div className="mb-3">
            <strong>{t('columns.typeLabel')}</strong> <code>{column.data_type}</code>
          </div>

          {/* Title Input */}
          <Form.Group className="mb-3">
            <Form.Label>{t('columns.columnTitle')}</Form.Label>
            <Form.Control
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('columns.titlePlaceholder')}
              required
            />
            <Form.Text className="text-muted">
              {t('columns.titleHelp')}
            </Form.Text>
          </Form.Group>

          {/* Icon Selection */}
          <Form.Group className="mb-3">
            <Form.Label>
              {t('columns.iconLabel')} {icon && <span className="text-muted">({icon})</span>}
            </Form.Label>
            <div className="d-flex align-items-center gap-3 mb-2">
              {/* Current Icon Preview */}
              <div
                style={{
                  width: '48px',
                  height: '48px',
                  borderRadius: '8px',
                  backgroundColor: color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'white'
                }}
              >
                {icon && <IconifyIcon icon={icon} width={24} height={24} />}
              </div>

              {/* Regenerate Button */}
              <Button
                variant="outline-primary"
                size="sm"
                onClick={handleRegenerateIcon}
                disabled={generatingIcons}
              >
                {generatingIcons ? (
                  <>
                    <Spinner animation="border" size="sm" className="me-2" />
                    {t('columns.generating')}
                  </>
                ) : (
                  <>
                    <IconifyIcon icon="solar:refresh-outline" className="me-1" />
                    {t('columns.getRecommendations')}
                  </>
                )}
              </Button>
            </div>

            {/* Icon Suggestions */}
            {iconSuggestions.length > 0 && (
              <div className="d-flex gap-2 mb-2">
                {iconSuggestions.map((suggestedIcon, idx) => (
                  <div
                    key={idx}
                    onClick={() => setIcon(suggestedIcon)}
                    style={{
                      width: '48px',
                      height: '48px',
                      borderRadius: '8px',
                      backgroundColor: color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'white',
                      cursor: 'pointer',
                      border: icon === suggestedIcon ? '2px solid #0d6efd' : '2px solid transparent',
                      transition: 'all 0.2s'
                    }}
                    onMouseEnter={(e) => e.currentTarget.style.opacity = '0.8'}
                    onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
                  >
                    <IconifyIcon icon={suggestedIcon} width={24} height={24} />
                  </div>
                ))}
              </div>
            )}

            <Form.Control
              type="text"
              value={icon}
              onChange={(e) => setIcon(e.target.value)}
              placeholder="e.g., solar:user-outline"
            />
            <Form.Text className="text-muted">
              {t('columns.enterIconName')}
            </Form.Text>
          </Form.Group>

          {/* Color Selection */}
          <Form.Group className="mb-3">
            <Form.Label>{t('columns.colorLabel')}</Form.Label>
            <div className="d-flex gap-2 mb-2">
              {/* Predefined Colors */}
              {colorPalette.map((presetColor) => (
                <div
                  key={presetColor}
                  onClick={() => setColor(presetColor)}
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '6px',
                    backgroundColor: presetColor,
                    cursor: 'pointer',
                    border: color === presetColor ? '2px solid #0d6efd' : '2px solid transparent',
                    transition: 'all 0.2s'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.opacity = '0.7'}
                  onMouseLeave={(e) => e.currentTarget.style.opacity = '1'}
                  title={presetColor}
                />
              ))}
            </div>

            {/* Custom Color Picker */}
            <div className="d-flex gap-2 align-items-center">
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                style={{ width: '48px', height: '36px', cursor: 'pointer' }}
              />
              <Form.Control
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="#3b82f6"
                style={{ flex: 1 }}
              />
            </div>
            <Form.Text className="text-muted">
              {t('columns.selectFromPalette')}
            </Form.Text>
          </Form.Group>

          {/* Description */}
          <Form.Group className="mb-3">
            <Form.Label>
              {t('columns.aiDescription')} <span className="text-danger">*</span>
            </Form.Label>
            <Form.Control
              as="textarea"
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
            <Form.Text className="text-muted">
              {t('columns.updateHelp')}
            </Form.Text>
          </Form.Group>

          <div className="alert alert-warning mb-0">
            <strong>{t('columns.note')}:</strong> {t('columns.editNote')}
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={onHide} disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" type="submit" disabled={loading}>
            {loading ? t('columns.saving') : t('columns.saveChanges')}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default EditColumnModal;
