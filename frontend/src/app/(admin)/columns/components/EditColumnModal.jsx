import { useState, useEffect } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { updateColumn } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';

const EditColumnModal = ({ show, onHide, column, onSuccess }) => {
  const { t } = useTranslation();
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (column) {
      setDescription(column.description);
    }
  }, [column]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!column) return;

    try {
      setLoading(true);
      await updateColumn(column.id, { description });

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
            <strong>{t('columns.columnLabel')}</strong> {getColumnTitle(column, t)}
            <br />
            <strong>{t('columns.typeLabel')}</strong> <code>{column.data_type}</code>
          </div>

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
