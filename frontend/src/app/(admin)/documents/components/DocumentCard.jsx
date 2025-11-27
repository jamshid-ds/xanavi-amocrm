"use client";

import React from 'react';
import { Card, Badge, Button } from 'react-bootstrap';
import { Icon } from '@iconify/react';
import { useTranslation } from 'react-i18next';

const getFileIcon = (fileType) => {
  const icons = {
    'pdf': 'solar:file-text-bold',
    'docx': 'solar:file-text-bold',
    'doc': 'solar:file-text-bold',
    'txt': 'solar:document-text-bold',
    'jpg': 'solar:gallery-bold',
    'jpeg': 'solar:gallery-bold',
    'png': 'solar:gallery-bold'
  };

  return icons[fileType.toLowerCase()] || 'solar:file-bold';
};

const getFileTypeColor = (fileType) => {
  const colors = {
    'pdf': 'danger',
    'docx': 'primary',
    'doc': 'primary',
    'txt': 'secondary',
    'jpg': 'success',
    'jpeg': 'success',
    'png': 'success'
  };

  return colors[fileType.toLowerCase()] || 'secondary';
};

const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
};

const formatDate = (dateString) => {
  // Handle both timestamp (number) and datetime string formats
  const date = typeof dateString === 'number'
    ? new Date(dateString * 1000)
    : new Date(dateString);

  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const DocumentCard = ({ document, onDelete }) => {
  const { t } = useTranslation();
  const { id, original_filename, file_type, file_size, upload_date, processing_status, num_chunks } = document;

  return (
    <Card className="h-100">
      <Card.Body>
        <div className="d-flex align-items-start justify-content-between mb-3">
          <div className="d-flex align-items-center">
            <div className={`bg-${getFileTypeColor(file_type)} bg-opacity-10 rounded p-2 me-2`}>
              <Icon
                icon={getFileIcon(file_type)}
                className={`fs-3 text-${getFileTypeColor(file_type)}`}
              />
            </div>
            <div>
              <h6 className="mb-0" style={{ fontSize: 'var(--font-size-base)', fontWeight: 600 }}>
                {original_filename}
              </h6>
              <small className="text-muted">{formatFileSize(file_size)}</small>
            </div>
          </div>

          <Button
            variant="link"
            size="sm"
            className="text-danger p-0"
            onClick={() => onDelete(id)}
            title="Delete document"
          >
            <Icon icon="solar:trash-bin-trash-bold" className="fs-5" />
          </Button>
        </div>

        <div className="mb-2">
          {processing_status === 'completed' && (
            <Badge bg="success" className="me-2">
              <Icon icon="solar:check-circle-bold" className="me-1" />
              {t('documents.processed')}
            </Badge>
          )}
          {processing_status === 'processing' && (
            <Badge bg="warning" className="me-2">
              <Icon icon="solar:refresh-bold" className="me-1" />
              {t('documents.processing')}
            </Badge>
          )}
          {processing_status === 'pending' && (
            <Badge bg="secondary" className="me-2">
              <Icon icon="solar:clock-circle-bold" className="me-1" />
              {t('documents.pending')}
            </Badge>
          )}
          {processing_status === 'failed' && (
            <Badge bg="danger" className="me-2">
              <Icon icon="solar:close-circle-bold" className="me-1" />
              {t('documents.failed')}
            </Badge>
          )}

          <Badge bg="light" text="dark">{file_type.toUpperCase()}</Badge>
        </div>

        {processing_status === 'completed' && num_chunks > 0 && (
          <div className="small text-muted mb-2">
            <Icon icon="solar:layers-minimalistic-bold" className="me-1" />
            {num_chunks} {t('documents.chunksIndexed')}
          </div>
        )}

        <div className="small text-muted">
          <Icon icon="solar:calendar-bold" className="me-1" />
          {formatDate(upload_date)}
        </div>
      </Card.Body>
    </Card>
  );
};

export default DocumentCard;
