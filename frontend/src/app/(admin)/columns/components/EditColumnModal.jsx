import { useState, useEffect } from 'react';
import { Modal, Button, Form, Spinner } from 'react-bootstrap';
import { updateColumn, regenerateColumnIcon, getDocuments, getColumnDocuments, assignDocumentsToColumn } from '@/services/api';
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

  // Document selection state
  const [documents, setDocuments] = useState([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [loadingDocuments, setLoadingDocuments] = useState(false);

  // Check if this is a system quality column
  const isSystemQualityColumn = column?.is_system && ['opening_score', 'discovery_score', 'presentation_score', 'objection_score', 'closing_score'].includes(column?.column_name);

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
      setDescription(column.description || '');
      setIcon(column.icon || '');
      setColor(column.color || '#3b82f6');
      setIconSuggestions([]);

      // Fetch documents only for non-system columns
      if (!column.is_system) {
        fetchDocuments();
      }
    }
  }, [column]);

  const fetchDocuments = async () => {
    if (!column) return;

    try {
      setLoadingDocuments(true);

      // Fetch all user documents
      const allDocs = await getDocuments({ limit: 1000 });
      // Ensure allDocs is always an array
      setDocuments(Array.isArray(allDocs) ? allDocs : []);

      // Fetch documents assigned to this column
      const assignedDocs = await getColumnDocuments(column.id);
      const docsArray = Array.isArray(assignedDocs) ? assignedDocs : [];
      const assignedIds = docsArray.map(doc => doc.id);
      setSelectedDocumentIds(assignedIds);
    } catch (error) {
      console.error('Error fetching documents:', error);
      setDocuments([]); // Reset to empty array on error
      setSelectedDocumentIds([]);
    } finally {
      setLoadingDocuments(false);
    }
  };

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

  const handleDocumentToggle = (documentId) => {
    setSelectedDocumentIds(prev => {
      if (prev.includes(documentId)) {
        return prev.filter(id => id !== documentId);
      } else {
        return [...prev, documentId];
      }
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!column) return;

    try {
      setLoading(true);

      // For system columns, only update description, icon, color (not title)
      const updateData = isSystemQualityColumn
        ? { description, icon, color }
        : { title, description, icon, color };

      await updateColumn(column.id, updateData);

      // Update document assignments only for non-system columns
      if (!isSystemQualityColumn) {
        await assignDocumentsToColumn(column.id, selectedDocumentIds);
      }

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
        <Modal.Title>
          {isSystemQualityColumn
            ? t('columns.editQualityCriteria') || 'Baholash mezonlarini tahrirlash'
            : t('columns.editColumnTitle')}
        </Modal.Title>
      </Modal.Header>
      <Form onSubmit={handleSubmit}>
        <Modal.Body>
          {/* System column info header */}
          {isSystemQualityColumn && (
            <div className="alert alert-info mb-3">
              <div className="d-flex align-items-center gap-2 mb-2">
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    backgroundColor: column.color || '#3b82f6',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white'
                  }}
                >
                  {column.icon && <IconifyIcon icon={column.icon} width={20} height={20} />}
                </div>
                <div>
                  <strong>{getColumnTitle(column, t)}</strong>
                  <div className="text-muted small">{column.column_name}</div>
                </div>
              </div>
              <small>
                {t('columns.systemColumnEditNote') || 'Bu tizim ustuni. Faqat baholash mezonlarini (description) tahrirlashingiz mumkin.'}
              </small>
            </div>
          )}

          <div className="mb-3">
            <strong>{t('columns.typeLabel')}</strong> <code>{column.data_type}</code>
          </div>

          {/* Title Input - only for non-system columns */}
          {!isSystemQualityColumn && (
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
          )}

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

          {/* Description / Evaluation Criteria */}
          <Form.Group className="mb-3">
            <Form.Label>
              {isSystemQualityColumn
                ? (t('columns.evaluationCriteria') || 'Baholash mezonlari')
                : t('columns.aiDescription')
              } <span className="text-danger">*</span>
            </Form.Label>
            <Form.Control
              as="textarea"
              rows={isSystemQualityColumn ? 8 : 5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
            <Form.Text className="text-muted">
              {isSystemQualityColumn
                ? (t('columns.evaluationCriteriaHelp') || 'Bu matn AI tomonidan qo\'ng\'iroqlarni baholashda ishlatiladigan mezonlarni belgilaydi')
                : t('columns.updateHelp')
              }
            </Form.Text>
          </Form.Group>

          {/* Document Selection (RAG) - only for non-system columns */}
          {!isSystemQualityColumn && (
            <Form.Group className="mb-3">
              <Form.Label>
                <IconifyIcon icon="solar:document-text-outline" className="me-2" />
                {t('documents.knowledgeBase')}
                {selectedDocumentIds.length > 0 && (
                  <span className="badge bg-primary ms-2">{selectedDocumentIds.length} {t('documents.documentsSelected')}</span>
                )}
              </Form.Label>

              {loadingDocuments ? (
                <div className="text-center py-3">
                  <Spinner animation="border" size="sm" className="me-2" />
                  {t('documents.loadingDocuments')}
                </div>
              ) : documents.length === 0 ? (
                <div className="alert alert-info mb-0">
                  <IconifyIcon icon="solar:info-circle-outline" className="me-2" />
                  {t('documents.noDocuments')}
                </div>
              ) : (
                <div style={{ maxHeight: '250px', overflowY: 'auto', border: '1px solid #dee2e6', borderRadius: '6px', padding: '12px' }}>
                  {documents
                    .filter(doc => doc.processing_status === 'completed')
                    .map(doc => (
                      <Form.Check
                        key={doc.id}
                        type="checkbox"
                        id={`doc-${doc.id}`}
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

              <Form.Text className="text-muted">
                <IconifyIcon icon="solar:lightbulb-outline" className="me-1" />
                {t('documents.knowledgeBaseHelp')}
              </Form.Text>
            </Form.Group>
          )}

          {/* Warning note */}
          <div className={`alert ${isSystemQualityColumn ? 'alert-info' : 'alert-warning'} mb-0`}>
            <strong>{t('columns.note')}:</strong>{' '}
            {isSystemQualityColumn
              ? (t('columns.systemEditNote') || 'O\'zgartirishlar keyingi baholashlarga ta\'sir qiladi. Avvalgi natijalar o\'zgarmaydi.')
              : t('columns.editNote')
            }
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
