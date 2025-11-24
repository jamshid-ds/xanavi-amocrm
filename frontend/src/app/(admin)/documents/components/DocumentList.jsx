"use client";

import React from 'react';
import { useTranslation } from 'react-i18next';
import DocumentCard from './DocumentCard';

const DocumentList = ({ documents, onDelete }) => {
  const { t } = useTranslation();

  if (documents.length === 0) {
    return (
      <div className="text-center py-5">
        <p className="text-muted mb-0">{t('documents.noDocumentsYet')}</p>
        <p className="text-muted small">{t('documents.uploadFirstDocument')}</p>
      </div>
    );
  }

  return (
    <div className="row g-3">
      {documents.map((doc) => (
        <div key={doc.id} className="col-12 col-md-6 col-lg-4">
          <DocumentCard document={doc} onDelete={onDelete} />
        </div>
      ))}
    </div>
  );
};

export default DocumentList;
