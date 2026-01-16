import { useState, useEffect } from 'react';
import { Modal, Button, Form, Spinner } from 'react-bootstrap';
import { createColumn, getDocuments, assignDocumentsToColumn } from '@/services/api';
import { useTranslation } from 'react-i18next';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import httpClient from '@/services/api';

const CreateColumnModal = ({ show, onHide, onSuccess }) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    data_type: 'text',
    list_options: '',
    number_format: 'plain',  // Number format: plain, currency, percentage, decimal, integer
  });
  const [loading, setLoading] = useState(false);
  const [improving, setImproving] = useState(false);
  const [descriptionHistory, setDescriptionHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);

  // Document selection state
  const [documents, setDocuments] = useState([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [loadingDocuments, setLoadingDocuments] = useState(false);

  // Fetch documents when modal opens
  useEffect(() => {
    if (show) {
      fetchDocuments();
    }
  }, [show]);

  const fetchDocuments = async () => {
    try {
      setLoadingDocuments(true);
      const allDocs = await getDocuments({ limit: 1000 });
      // Ensure allDocs is always an array
      setDocuments(Array.isArray(allDocs) ? allDocs : []);
    } catch (error) {
      console.error('Error fetching documents:', error);
      setDocuments([]); // Reset to empty array on error
    } finally {
      setLoadingDocuments(false);
    }
  };

  const handleDocumentToggle = (documentId) => {
    setSelectedDocumentIds(prev => {
      if (prev.includes(documentId)) {
        return prev.filter(id => id !== documentId);
      } else {
        return [...prev, documentId];
      }
    });
  };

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

    // Save to history if description changed manually
    if (name === 'description' && value !== formData.description) {
      saveToHistory(value);
    }

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const saveToHistory = (newDescription) => {
    const newHistory = descriptionHistory.slice(0, historyIndex + 1);
    newHistory.push(newDescription);
    setDescriptionHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  const handleImprovePrompt = async () => {
    if (!formData.description.trim()) {
      alert('Please enter a description first');
      return;
    }

    try {
      setImproving(true);

      const response = await httpClient.post('/columns/improve-prompt', {
        prompt: formData.description,
        data_type: formData.data_type
      });

      const improved = response.improved;

      // Save current to history before improving
      if (descriptionHistory.length === 0 || descriptionHistory[historyIndex] !== formData.description) {
        saveToHistory(formData.description);
      }

      // Set improved and add to history
      setFormData(prev => ({ ...prev, description: improved }));
      saveToHistory(improved);

    } catch (error) {
      console.error('Error improving prompt:', error);
      alert('Failed to improve prompt: ' + (error.response?.data?.detail || error.message));
    } finally {
      setImproving(false);
    }
  };

  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setFormData(prev => ({ ...prev, description: descriptionHistory[newIndex] }));
    }
  };

  const handleRedo = () => {
    if (historyIndex < descriptionHistory.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setFormData(prev => ({ ...prev, description: descriptionHistory[newIndex] }));
    }
  };

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < descriptionHistory.length - 1;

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

      // Add number_format if data_type is number
      if (formData.data_type === 'number') {
        data.number_format = formData.number_format;
      }

      // Add list_options if data_type is list
      if (formData.data_type === 'list') {
        data.list_options = formData.list_options
          .split(',')
          .map((opt) => opt.trim())
          .filter((opt) => opt.length > 0);
      }

      const result = await createColumn(data);
      const newColumnId = result.id;

      // Assign documents if any selected
      if (selectedDocumentIds.length > 0) {
        try {
          await assignDocumentsToColumn(newColumnId, selectedDocumentIds);
          console.log(`✅ Assigned ${selectedDocumentIds.length} documents to column ${newColumnId}`);
        } catch (error) {
          console.error('Error assigning documents:', error);
          // Don't fail the whole operation if document assignment fails
        }
      }

      // Reset form
      setFormData({
        title: '',
        description: '',
        data_type: 'text',
        list_options: '',
        number_format: 'plain',
      });
      setSelectedDocumentIds([]);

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

          {formData.data_type === 'number' && (
            <Form.Group className="mb-3">
              <Form.Label>
                {t('columns.numberFormat') || 'Number Format'} <span className="text-danger">*</span>
              </Form.Label>
              <Form.Select
                name="number_format"
                value={formData.number_format}
                onChange={handleChange}
                required
              >
                <option value="plain">{t('columns.formats.plain') || 'Plain (1234.5)'}</option>
                <option value="currency">{t('columns.formats.currency') || 'Currency ($1,234.50)'}</option>
                <option value="percentage">{t('columns.formats.percentage') || 'Percentage (85.5%)'}</option>
                <option value="decimal">{t('columns.formats.decimal') || 'Decimal (1,234.50)'}</option>
                <option value="integer">{t('columns.formats.integer') || 'Integer (1,234)'}</option>
              </Form.Select>
              <Form.Text className="text-muted">
                {t('columns.numberFormatHelp') || 'Choose how to display number values'}
              </Form.Text>
            </Form.Group>
          )}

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
            <div className="d-flex justify-content-between align-items-center mb-2">
              <Form.Label className="mb-0">
                {t('columns.aiDescription')} <span className="text-danger">*</span>
              </Form.Label>
              <div className="d-flex gap-2">
                <Button
                  variant="outline-secondary"
                  size="sm"
                  onClick={handleUndo}
                  disabled={!canUndo || improving}
                  title="Undo (Ctrl+Z)"
                >
                  <IconifyIcon icon="solar:undo-left-outline" />
                </Button>
                <Button
                  variant="outline-secondary"
                  size="sm"
                  onClick={handleRedo}
                  disabled={!canRedo || improving}
                  title="Redo (Ctrl+Y)"
                >
                  <IconifyIcon icon="solar:undo-right-outline" />
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleImprovePrompt}
                  disabled={improving || !formData.description.trim()}
                >
                  {improving ? (
                    <>
                      <Spinner
                        as="span"
                        animation="border"
                        size="sm"
                        role="status"
                        aria-hidden="true"
                        className="me-1"
                      />
                      {t('columns.improving')}
                    </>
                  ) : (
                    <>
                      <IconifyIcon icon="solar:stars-line-outline" className="me-1" />
                      {t('columns.improveWithAI')}
                    </>
                  )}
                </Button>
              </div>
            </div>
            <Form.Control
              as="textarea"
              rows={5}
              name="description"
              value={formData.description}
              onChange={handleChange}
              placeholder={getDescriptionPlaceholder()}
              required
              disabled={improving}
            />
            <Form.Text className="text-muted">
              {t('columns.aiDescriptionHelp')}
            </Form.Text>
          </Form.Group>

          {/* Document Selection */}
          <Form.Group className="mb-3">
            <Form.Label>
              <IconifyIcon icon="solar:document-text-bold" className="me-2" />
              {t('documents.knowledgeBase')}
            </Form.Label>
            <Form.Text className="d-block mb-2 text-muted">
              <IconifyIcon icon="solar:lightbulb-bolt-outline" className="me-1" />
              {t('documents.knowledgeBaseHelp')}
            </Form.Text>

            {loadingDocuments ? (
              <div className="text-center py-3">
                <Spinner animation="border" size="sm" variant="primary" />
                <span className="ms-2">{t('documents.loadingDocuments')}</span>
              </div>
            ) : documents.length === 0 ? (
              <div className="alert alert-info mb-0">
                <IconifyIcon icon="solar:info-circle-outline" className="me-2" />
                {t('documents.noDocuments')}
              </div>
            ) : (
              <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid #dee2e6', borderRadius: '6px', padding: '12px' }}>
                {documents
                  .filter(doc => doc.processing_status === 'completed')
                  .map(doc => (
                    <Form.Check
                      key={doc.id}
                      type="checkbox"
                      id={`doc-create-${doc.id}`}
                      className="mb-2"
                      checked={selectedDocumentIds.includes(doc.id)}
                      onChange={() => handleDocumentToggle(doc.id)}
                      label={
                        <div className="d-flex align-items-center">
                          <IconifyIcon
                            icon={
                              doc.file_type === 'pdf' ? 'solar:file-text-bold' :
                              doc.file_type === 'docx' || doc.file_type === 'doc' ? 'solar:document-bold' :
                              doc.file_type === 'txt' ? 'solar:notes-outline' :
                              'solar:gallery-bold'
                            }
                            className="me-2"
                            style={{ fontSize: '18px' }}
                          />
                          <span>
                            {doc.original_filename}
                            {doc.num_chunks > 0 && (
                              <small className="text-muted ms-2">({doc.num_chunks} chunks)</small>
                            )}
                          </span>
                        </div>
                      }
                    />
                  ))}

                {documents.filter(doc => doc.processing_status === 'completed').length === 0 && (
                  <div className="text-muted small">
                    <IconifyIcon icon="solar:hourglass-outline" className="me-2" />
                    {t('documents.allProcessing')}
                  </div>
                )}
              </div>
            )}

            {selectedDocumentIds.length > 0 && (
              <Form.Text className="d-block mt-2 text-success">
                <IconifyIcon icon="solar:check-circle-bold" className="me-1" />
                {selectedDocumentIds.length} {t('documents.documentsSelected')}
              </Form.Text>
            )}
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
