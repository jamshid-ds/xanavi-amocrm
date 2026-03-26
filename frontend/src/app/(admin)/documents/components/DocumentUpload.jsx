"use client";

import React, { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { Icon } from '@iconify/react';
import { useTranslation } from 'react-i18next';
import { uploadDocument } from '@/services/api';

const DocumentUpload = ({ onSuccess }) => {
  const { t } = useTranslation();
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState(null);

  const onDrop = useCallback(async (acceptedFiles) => {
    if (acceptedFiles.length === 0) return;

    const file = acceptedFiles[0];

    // Check file size (25MB limit)
    if (file.size > 25 * 1024 * 1024) {
      alert('File size must be less than 25MB');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setError(null);

    try {
      await uploadDocument(file, (progressEvent) => {
        const progress = Math.round((progressEvent.loaded / progressEvent.total) * 100);
        setUploadProgress(progress);
      });

      console.log('✅ Document uploaded successfully');
      onSuccess && onSuccess();
      setUploadProgress(100);
      setError(null);

      setTimeout(() => {
        setUploading(false);
        setUploadProgress(0);
      }, 500);

    } catch (error) {
      console.error('❌ Upload error:', error);
      setError(error.response?.data?.detail || 'Upload failed: ' + error.message);
      setUploading(false);
    }
  }, [onSuccess]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'application/msword': ['.doc'],
      'text/plain': ['.txt'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png']
    },
    maxFiles: 1,
    disabled: uploading
  });

  return (
    <div>
      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-lg p-5 text-center cursor-pointer transition-all ${
          isDragActive ? 'border-primary bg-primary bg-opacity-10' : 'border-gray-300'
        } ${uploading ? 'opacity-50 cursor-not-allowed' : 'hover:border-primary'}`}
        style={{ minHeight: '150px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}
      >
        <input {...getInputProps()} />

        {uploading ? (
          <div className="w-100">
            <Icon icon="solar:upload-minimalistic-bold-duotone" className="fs-1 text-primary mb-3" />
            <p className="mb-2">{t('documents.uploading')} {uploadProgress}%</p>
            <div className="progress" style={{ height: '6px' }}>
              <div
                className="progress-bar progress-bar-striped progress-bar-animated"
                role="progressbar"
                style={{ width: `${uploadProgress}%` }}
              ></div>
            </div>
          </div>
        ) : isDragActive ? (
          <>
            <Icon icon="solar:upload-minimalistic-bold-duotone" className="fs-1 text-primary mb-3" />
            <p className="mb-0 text-primary fw-semibold">{t('documents.dropHere')}</p>
          </>
        ) : (
          <>
            <Icon icon="solar:upload-minimalistic-bold-duotone" className="fs-1 text-muted mb-3" />
            <p className="mb-2 fw-semibold">{t('documents.dragDrop')}</p>
            <p className="text-muted small mb-0">
              {t('documents.supportedFormats')}
            </p>
          </>
        )}
      </div>

      {error && (
        <div className="alert alert-danger mt-3 mb-0" role="alert">
          <Icon icon="solar:danger-circle-bold" className="me-2" />
          {error}
        </div>
      )}

      <div className="mt-3 text-muted small">
        <Icon icon="solar:info-circle-bold" className="me-1" />
        {t('documents.uploadInfo')}
      </div>
    </div>
  );
};

export default DocumentUpload;
