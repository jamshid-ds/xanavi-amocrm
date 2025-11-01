import { useState, useEffect } from 'react';
import { Modal, Button, Badge, Alert } from 'react-bootstrap';
import { testColumn } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';

const TestResultsModal = ({ show, onHide, column }) => {
  const { t } = useTranslation();
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (show && column) {
      runTest();
    }
  }, [show, column]);

  const runTest = async () => {
    if (!column) return;

    try {
      setLoading(true);
      const data = await testColumn(column.id);
      console.log('Test results:', data);
      setResults(data);
    } catch (error) {
      console.error('Error testing column:', error);
      alert('Failed to test column: ' + (error.response?.data?.detail || error.message));
    } finally {
      setLoading(false);
    }
  };

  if (!column) return null;

  return (
    <Modal show={show} onHide={onHide} size="xl">
      <Modal.Header closeButton>
        <Modal.Title>{t('columns.testResultsTitle')} {getColumnTitle(column, t)}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary" role="status">
              <span className="visually-hidden">{t('columns.testing')}</span>
            </div>
            <p className="mt-2">{t('columns.testingMessage')}</p>
          </div>
        ) : results ? (
          <>
            <Alert variant="info">
              <strong>{t('columns.columnLabel')}</strong> {getColumnTitle(column, t)} ({column.data_type})
              <br />
              <strong>{t('columns.instruction')}</strong> {column.description}
            </Alert>

            {results.test_calls && results.test_calls.length === 0 ? (
              <Alert variant="warning">{t('columns.noCallsFound')}</Alert>
            ) : (
              results.test_calls?.map((test, idx) => (
                <div key={idx} className="mb-4 pb-3 border-bottom">
                  <div className="d-flex justify-content-between align-items-start mb-2">
                    <div>
                      <strong>{t('columns.call')}{test.call_id}</strong>
                      {test.phone_number && (
                        <span className="ms-2 text-muted">({test.phone_number})</span>
                      )}
                    </div>
                    <Badge bg={test.confidence > 0.7 ? 'success' : test.confidence > 0.4 ? 'warning' : 'danger'}>
                      {t('columns.confidence')} {(test.confidence * 100).toFixed(0)}%
                    </Badge>
                  </div>

                  <div className="mb-2">
                    <strong>{t('columns.extractedValue')}</strong>{' '}
                    <code className="bg-light px-2 py-1 rounded">
                      {test.extracted_value !== null && test.extracted_value !== undefined
                        ? String(test.extracted_value)
                        : 'null'}
                    </code>
                  </div>

                  <div>
                    <strong>{t('columns.transcriptionPreview')}</strong>
                    <div className="bg-light p-2 rounded mt-1">
                      <small>{test.transcription_preview}</small>
                    </div>
                  </div>
                </div>
              ))
            )}
          </>
        ) : null}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onHide}>
          {t('columns.close')}
        </Button>
        <Button variant="primary" onClick={runTest} disabled={loading}>
          {t('columns.retest')}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default TestResultsModal;
