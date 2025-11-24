"use client";

import React, { useState, useEffect } from 'react';
import { Card, Row, Col } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import DocumentUpload from './components/DocumentUpload';
import DocumentList from './components/DocumentList';
import { getDocuments, deleteDocument } from '@/services/api';

const DocumentsPage = () => {
  const { t } = useTranslation();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploadKey, setUploadKey] = useState(0);

  useEffect(() => {
    fetchDocuments();
  }, []);

  const fetchDocuments = async () => {
    try {
      console.log('🔍 Fetching documents...');
      const result = await getDocuments({ page: 1, limit: 100 });
      console.log('✅ Documents loaded:', result.total || result.length);
      // Handle pagination response
      setDocuments(result.data || result);
    } catch (error) {
      console.error('❌ Failed to fetch documents:', error);
      if (error.response?.status === 401) {
        alert('Session expired. Please login again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleUploadSuccess = () => {
    fetchDocuments();
    setUploadKey(prev => prev + 1); // Reset upload component
  };

  const handleDelete = async (documentId) => {
    if (!confirm(t('documents.deleteConfirm'))) {
      return;
    }

    try {
      await deleteDocument(documentId);
      console.log('✅ Document deleted successfully');
      fetchDocuments();
    } catch (error) {
      console.error('❌ Delete failed:', error);
      alert(error.response?.data?.detail || 'Failed to delete document');
    }
  };

  return (
    <>
      <Row>
        <Col xs={12}>
          <div className="page-title-box">
            <h4 className="page-title">{t('documents.title')}</h4>
            <p className="text-muted">{t('documents.subtitle')}</p>
          </div>
        </Col>
      </Row>

      <Card className="mb-4">
        <Card.Header>
          <h4 className="card-title mb-0">{t('documents.uploadTitle')}</h4>
          <p className="text-muted mb-0">
            {t('documents.uploadSubtitle')}
          </p>
        </Card.Header>
        <Card.Body>
          <DocumentUpload key={uploadKey} onSuccess={handleUploadSuccess} />
        </Card.Body>
      </Card>

      <Card>
        <Card.Header>
          <h4 className="card-title mb-0">{t('documents.libraryTitle')}</h4>
          <p className="text-muted mb-0">
            {documents.length} {t('documents.documentsCount')}
          </p>
        </Card.Header>
        <Card.Body>
          {loading ? (
            <div className="text-center py-5">
              <div className="spinner-border text-primary" role="status">
                <span className="visually-hidden">{t('common.loading')}</span>
              </div>
            </div>
          ) : (
            <DocumentList documents={documents} onDelete={handleDelete} />
          )}
        </Card.Body>
      </Card>
    </>
  );
};

export default DocumentsPage;
