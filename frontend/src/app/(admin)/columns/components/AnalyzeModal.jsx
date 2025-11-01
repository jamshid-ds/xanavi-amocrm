import { useState } from 'react';
import { Modal, Button, Form, ProgressBar, Alert } from 'react-bootstrap';
import { analyzeColumn, getAnalysisProgress } from '@/services/api';
import { useTranslation } from 'react-i18next';
import { getColumnTitle } from '@/utils/columnTranslation';

const AnalyzeModal = ({ show, onHide, column, onSuccess }) => {
  const { t } = useTranslation();
  const [timeRange, setTimeRange] = useState('all');
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(null);
  const [taskId, setTaskId] = useState(null);

  const handleAnalyze = async () => {
    if (!column) return;

    try {
      setAnalyzing(true);
      const response = await analyzeColumn(column.id, { time_range: timeRange });
      console.log('Analysis started:', response);
      setTaskId(response.task_id);

      // Poll for progress
      pollProgress(response.task_id);
    } catch (error) {
      console.error('Error starting analysis:', error);
      alert('Failed to start analysis: ' + (error.response?.data?.detail || error.message));
      setAnalyzing(false);
    }
  };

  const pollProgress = async (id) => {
    try {
      const interval = setInterval(async () => {
        try {
          const progressData = await getAnalysisProgress(id);
          console.log('📊 Progress update:', progressData);
          setProgress(progressData);

          if (progressData.status === 'completed') {
            console.log('✅ Analysis completed!');
            clearInterval(interval);
            setAnalyzing(false);
            if (onSuccess) onSuccess();
            setTimeout(() => {
              onHide();
              setProgress(null);
              setTaskId(null);
            }, 2000);
          } else if (progressData.status === 'failed') {
            console.error('❌ Analysis failed');
            clearInterval(interval);
            setAnalyzing(false);
            alert('Analysis failed');
          }
        } catch (error) {
          console.error('Error polling progress:', error);
          clearInterval(interval);
          setAnalyzing(false);
        }
      }, 2000); // Poll every 2 seconds

      // Cleanup on unmount
      return () => clearInterval(interval);
    } catch (error) {
      console.error('Error in pollProgress:', error);
      setAnalyzing(false);
    }
  };

  const handleClose = () => {
    // Allow closing even during analysis (background processing)
    onHide();
    setProgress(null);
    setTaskId(null);
    setAnalyzing(false);
  };

  if (!column) return null;

  return (
    <Modal show={show} onHide={handleClose} backdrop={true}>
      <Modal.Header closeButton>
        <Modal.Title>{t('columns.analyzeColumnTitle')} {getColumnTitle(column, t)}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {!analyzing && !progress ? (
          <>
            <Alert variant="info">
              {t('columns.analyzeInfo')}
            </Alert>

            <Form.Group className="mb-3">
              <Form.Label>{t('columns.timeRange')}</Form.Label>
              <Form.Select value={timeRange} onChange={(e) => setTimeRange(e.target.value)}>
                <option value="1day">{t('columns.timeRangeOptions.1day')}</option>
                <option value="3days">{t('columns.timeRangeOptions.3days')}</option>
                <option value="1week">{t('columns.timeRangeOptions.1week')}</option>
                <option value="1month">{t('columns.timeRangeOptions.1month')}</option>
                <option value="all">{t('columns.timeRangeOptions.all')}</option>
              </Form.Select>
            </Form.Group>

            <Alert variant="warning" className="mb-0">
              <strong>{t('columns.note')}:</strong> {t('columns.analyzeNote')}
            </Alert>
          </>
        ) : (
          <>
            <Alert variant="info" className="mb-3">
              <strong>✨ Background Processing</strong><br/>
              Analysis is running in the background. You can safely close this window - results will appear automatically in the table!
            </Alert>

            <div className="mb-3">
              <strong>{t('columns.statusLabel')}</strong>{' '}
              <span className="text-capitalize">{progress?.status || t('columns.starting')}</span>
            </div>

            {progress && (
              <>
                <div className="mb-2">
                  <strong>{t('columns.progressLabel')}</strong> {progress.processed_items || 0} / {progress.total_items || 0}{' '}
                  {t('columns.callsText')}
                </div>
                <ProgressBar
                  now={progress.progress || 0}
                  label={`${progress.progress || 0}%`}
                  variant={
                    progress.status === 'completed'
                      ? 'success'
                      : progress.status === 'failed'
                      ? 'danger'
                      : 'primary'
                  }
                  animated={progress.status === 'running' || progress.status === 'pending'}
                  striped
                />
              </>
            )}

            {progress?.status === 'completed' && (
              <Alert variant="success" className="mt-3 mb-0">
                {t('columns.analysisCompleted')}
              </Alert>
            )}

            {progress?.status === 'failed' && (
              <Alert variant="danger" className="mt-3 mb-0">
                {t('columns.analysisFailed')}
              </Alert>
            )}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={handleClose}>
          {analyzing ? t('common.close') : t('common.cancel')}
        </Button>
        {!analyzing && !progress && (
          <Button variant="primary" onClick={handleAnalyze}>
            {t('columns.startAnalysis')}
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
};

export default AnalyzeModal;
