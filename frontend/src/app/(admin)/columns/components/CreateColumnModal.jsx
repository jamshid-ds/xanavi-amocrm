import { useState } from 'react';
import { Modal, Button, Form } from 'react-bootstrap';
import { createColumn } from '@/services/api';
import { useTranslation } from 'react-i18next';

const CreateColumnModal = ({ show, onHide, onSuccess }) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    data_type: 'text',
    list_options: '',
  });
  const [loading, setLoading] = useState(false);

  // Get placeholder example based on data type
  const getDescriptionPlaceholder = () => {
    return t(`columns.examples.${formData.data_type}`);
  };

  // Get title placeholder based on data type
  const getTitlePlaceholder = () => {
    return t(`columns.titleExamples.${formData.data_type}`);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    try {
      setLoading(true);

      // Prepare data
      const data = {
        title: formData.title,
        description: formData.description,
        data_type: formData.data_type,
      };

      // Add list_options if data_type is list
      if (formData.data_type === 'list') {
        data.list_options = formData.list_options
          .split(',')
          .map((opt) => opt.trim())
          .filter((opt) => opt.length > 0);
      }

      await createColumn(data);

      // Reset form
      setFormData({
        title: '',
        description: '',
        data_type: 'text',
        list_options: '',
      });

      if (onSuccess) onSuccess();
      onHide();
    } catch (error) {
      console.error('Error creating column:', error);
      alert('Failed to create column: ' + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal show={show} onHide={onHide} size="lg">
      <Modal.Header closeButton>
        <Modal.Title>{t('columns.createNewColumn')}</Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          <Form.Group className="mb-3">
            <Form.Label>
              {t('columns.columnTitle')} <span className="text-danger">*</span>
            </Form.Label>
            <Form.Control
              type="text"
              name="title"
              value={formData.title}
              onChange={handleChange}
              placeholder={getTitlePlaceholder()}
              required
            />
            <Form.Text className="text-muted">
              {t('columns.titleHelp')}
            </Form.Text>
          </Form.Group>

          <Form.Group className="mb-3">
            <Form.Label>
              {t('columns.dataType')} <span className="text-danger">*</span>
            </Form.Label>
            <Form.Select
              name="data_type"
              value={formData.data_type}
              onChange={handleChange}
              required
            >
              <option value="text">{t('columns.types.text')}</option>
              <option value="number">{t('columns.types.number')}</option>
              <option value="boolean">{t('columns.types.boolean')}</option>
              <option value="list">{t('columns.types.list')}</option>
              <option value="date">{t('columns.types.date')}</option>
            </Form.Select>
          </Form.Group>

          {formData.data_type === 'list' && (
            <Form.Group className="mb-3">
              <Form.Label>
                {t('columns.listOptions')} <span className="text-danger">*</span>
              </Form.Label>
              <Form.Control
                type="text"
                name="list_options"
                value={formData.list_options}
                onChange={handleChange}
                placeholder={t('columns.listOptionsPlaceholder')}
                required
              />
              <Form.Text className="text-muted">
                {t('columns.listOptionsHelp')}
              </Form.Text>
            </Form.Group>
          )}

          <Form.Group className="mb-3">
            <Form.Label>
              {t('columns.aiDescription')} <span className="text-danger">*</span>
            </Form.Label>
            <Form.Control
              as="textarea"
              rows={5}
              name="description"
              value={formData.description}
              onChange={handleChange}
              placeholder={getDescriptionPlaceholder()}
              required
            />
            <Form.Text className="text-muted">
              {t('columns.aiDescriptionHelp')}
            </Form.Text>
          </Form.Group>

          <div className="alert alert-info mb-0">
            <strong>{t('columns.note')}:</strong> {t('columns.noteText')}
            <ol className="mb-0 mt-2">
              <li>{t('columns.noteStep1')}</li>
              <li>{t('columns.noteStep2')}</li>
              <li>{t('columns.noteStep3')}</li>
            </ol>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={onHide} disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button variant="success" type="submit" disabled={loading}>
            {loading ? t('columns.creating') : t('columns.create')}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

export default CreateColumnModal;
