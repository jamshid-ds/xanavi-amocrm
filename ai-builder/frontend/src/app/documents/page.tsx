'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  FileText, Plus, MoreVertical, Trash2, Edit3, Search,
  ArrowLeft, Upload, Check, X, AlertCircle, Loader2,
  ChevronDown, ChevronRight, Download
} from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import api from '@/lib/api';
import { useLanguage, LanguageToggle } from '@/lib/LanguageContext';

interface UserDocument {
  id: number;
  filename: string;
  original_filename: string;
  display_name: string | null;
  file_type: string;
  file_size: number;
  upload_date: string;
  processing_status: string;
  processing_error: string | null;
  num_chunks: number;
  num_tokens: number | null;
  active_version_id?: number | null;
  active_version_number?: number;
}

interface DocumentVersion {
  id: number;
  version_number: number;
  original_filename: string;
  file_type: string;
  file_size: number;
  processing_status: string;
  created_at: string;
  is_active: boolean;
}

export default function DocumentsPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [documents, setDocuments] = useState<UserDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [menuOpen, setMenuOpen] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');

  // Version management state
  const [expandedDocId, setExpandedDocId] = useState<number | null>(null);
  const [docVersions, setDocVersions] = useState<Record<number, DocumentVersion[]>>({});
  const [uploadingVersion, setUploadingVersion] = useState<number | null>(null);
  const [makeVersionActive, setMakeVersionActive] = useState(true);
  const versionFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const token = api.getToken();
    if (!token) {
      router.push('/login');
      return;
    }
    loadDocuments();
  }, []);

  // Poll for document processing status
  useEffect(() => {
    const hasProcessing = documents.some(d => d.processing_status === 'processing' || d.processing_status === 'pending');
    if (!hasProcessing) return;

    const interval = setInterval(loadDocuments, 3000);
    return () => clearInterval(interval);
  }, [documents]);

  const loadDocuments = async () => {
    try {
      const response = await api.getUserDocuments();
      // Response is paginated, extract data array
      const data = (response as any).data || response;
      setDocuments(Array.isArray(data) ? data : []);
    } catch (error: any) {
      if (error.message?.toLowerCase().includes('unauthorized')) {
        localStorage.removeItem('token');
        router.push('/login');
        return;
      }
      console.error('Failed to load documents:', error);
    } finally {
      setLoading(false);
    }
  };

  const onDrop = useCallback(async (acceptedFiles: File[]) => {
    if (acceptedFiles.length === 0) return;

    setUploading(true);
    try {
      for (const file of acceptedFiles) {
        await api.uploadUserDocument(file);
      }
      await loadDocuments();
    } catch (error) {
      console.error('Upload failed:', error);
    } finally {
      setUploading(false);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'application/msword': ['.doc'],
      'text/plain': ['.txt'],
    },
    maxSize: 25 * 1024 * 1024, // 25MB
  });

  const deleteDocument = async (id: number) => {
    if (!confirm(t('deleteDocConfirm'))) return;
    try {
      await api.deleteUserDocument(id);
      setDocuments(documents.filter(d => d.id !== id));
    } catch (error) {
      console.error('Failed to delete document:', error);
    }
    setMenuOpen(null);
  };

  const startEditing = (doc: UserDocument) => {
    setEditingId(doc.id);
    setEditName(doc.display_name || doc.original_filename);
    setMenuOpen(null);
  };

  const saveDisplayName = async (id: number) => {
    try {
      await api.updateDocumentDisplayName(id, editName);
      setDocuments(documents.map(d =>
        d.id === id ? { ...d, display_name: editName } : d
      ));
    } catch (error) {
      console.error('Failed to update display name:', error);
    }
    setEditingId(null);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditName('');
  };

  // Version management functions
  const loadDocumentVersions = async (docId: number) => {
    try {
      const response = await api.getDocumentVersions(docId);
      setDocVersions(prev => ({ ...prev, [docId]: response.versions }));
    } catch (error) {
      console.error('Failed to load versions:', error);
    }
  };

  const toggleDocExpanded = async (docId: number) => {
    if (expandedDocId === docId) {
      setExpandedDocId(null);
    } else {
      setExpandedDocId(docId);
      if (!docVersions[docId]) {
        await loadDocumentVersions(docId);
      }
    }
  };

  const handleVersionUpload = async (docId: number, files: FileList | null) => {
    if (!files || files.length === 0) return;

    const file = files[0];
    const allowedTypes = ['pdf', 'docx', 'doc', 'txt', 'xlsx', 'xls'];
    const ext = file.name.split('.').pop()?.toLowerCase();

    if (!ext || !allowedTypes.includes(ext)) {
      alert(t('supportedFormats'));
      return;
    }

    if (file.size > 25 * 1024 * 1024) {
      alert(t('supportedFormats'));
      return;
    }

    setUploadingVersion(docId);
    try {
      await api.uploadDocumentVersion(docId, file, makeVersionActive);
      await loadDocuments();
      await loadDocumentVersions(docId);
    } catch (error) {
      console.error('Failed to upload version:', error);
      alert(t('uploadError') || 'Ошибка загрузки');
    } finally {
      setUploadingVersion(null);
      if (versionFileInputRef.current) {
        versionFileInputRef.current.value = '';
      }
    }
  };

  const handleSetActiveVersion = async (docId: number, versionId: number) => {
    try {
      await api.setActiveVersion(docId, versionId);
      await loadDocuments();
      await loadDocumentVersions(docId);
    } catch (error) {
      console.error('Failed to set active version:', error);
    }
  };

  const handleDeleteVersion = async (docId: number, versionId: number) => {
    if (!confirm(t('deleteVersionConfirm') || 'Удалить эту версию?')) return;

    try {
      await api.deleteDocumentVersion(docId, versionId);
      await loadDocuments();
      await loadDocumentVersions(docId);
    } catch (error: any) {
      console.error('Failed to delete version:', error);
      if (error.message?.includes('active')) {
        alert(t('cannotDeleteActiveVersion') || 'Нельзя удалить активную версию');
      }
    }
  };

  const filteredDocuments = documents.filter(doc => {
    const searchLower = search.toLowerCase();
    return (
      doc.original_filename.toLowerCase().includes(searchLower) ||
      doc.display_name?.toLowerCase().includes(searchLower)
    );
  });

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <Check className="w-4 h-4 text-green-500" />;
      case 'processing':
      case 'pending':
        return <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />;
      case 'failed':
        return <AlertCircle className="w-4 h-4 text-red-500" />;
      default:
        return null;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'completed': return t('completed');
      case 'processing': return t('processing');
      case 'pending': return t('processing');
      case 'failed': return t('failed');
      default: return status;
    }
  };

  return (
    <div className="min-h-screen" style={{ background: 'var(--background)' }}>
      {/* Header */}
      <header className="header justify-between">
        <div className="flex items-center gap-4">
          <button
            onClick={() => router.push('/')}
            className="icon-btn"
            title={t('back')}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-3">
            <div
              className="w-11 h-11 rounded-2xl flex items-center justify-center shadow-lg"
              style={{
                background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
                boxShadow: '0 4px 20px rgba(59, 130, 246, 0.3)'
              }}
            >
              <FileText className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">{t('documents')}</h1>
              <p className="text-xs text-muted">{t('documentsDesc')}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <LanguageToggle />
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto" style={{ padding: 'var(--spacer-lg)' }}>
        {/* Hidden file input for version uploads */}
        <input
          ref={versionFileInputRef}
          type="file"
          accept=".pdf,.docx,.doc,.txt,.xlsx,.xls"
          onChange={(e) => {
            if (expandedDocId) {
              handleVersionUpload(expandedDocId, e.target.files);
            }
          }}
          className="hidden"
        />

        {/* Upload Zone */}
        <div
          {...getRootProps()}
          className={`mb-6 p-8 border-2 border-dashed rounded-xl text-center cursor-pointer transition-all ${
            isDragActive ? 'border-blue-500 bg-blue-500/10' : 'border-gray-600 hover:border-gray-500'
          }`}
        >
          <input {...getInputProps()} />
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
              <p className="text-muted">Uploading...</p>
            </div>
          ) : isDragActive ? (
            <div className="flex flex-col items-center gap-2">
              <Upload className="w-8 h-8 text-blue-500" />
              <p className="text-blue-500">{t('dragDropFiles')}</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <Upload className="w-8 h-8 text-muted" />
              <p className="text-muted">{t('dragDropFiles')}</p>
              <p className="text-xs text-muted">{t('orClickToUpload')}</p>
              <p className="text-xs text-muted">{t('supportedFormats')}</p>
            </div>
          )}
        </div>

        {/* Search */}
        <div className="relative max-w-md mb-6">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted pointer-events-none" />
          <input
            type="text"
            placeholder={t('searchBots')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full"
            style={{
              background: 'var(--card)',
              borderRadius: 'var(--radius-xl)',
              paddingLeft: '48px',
              fontSize: 'var(--font-size-lg)',
              height: '48px'
            }}
          />
        </div>

        {/* Documents List */}
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <div className="spinner spinner-lg" />
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div
              className="w-20 h-20 rounded-2xl flex items-center justify-center mb-4"
              style={{
                background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2) 0%, rgba(59, 130, 246, 0.1) 100%)',
              }}
            >
              <FileText className="w-10 h-10 text-blue-500" />
            </div>
            <h3 className="text-lg font-semibold mb-2">{t('noDocuments')}</h3>
            <p className="text-muted text-sm">{t('noDocumentsDesc')}</p>
          </div>
        ) : (
          <div className="grid gap-3">
            {filteredDocuments.map((doc) => (
              <div
                key={doc.id}
                className="group relative rounded-xl transition-all overflow-hidden"
                style={{
                  background: 'var(--card)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="p-4 flex items-center gap-4">
                  {/* File Type Icon */}
                  <div
                    className="w-12 h-12 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{
                      background: doc.file_type === 'pdf'
                        ? 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)'
                        : doc.file_type === 'docx' || doc.file_type === 'doc'
                        ? 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)'
                        : 'linear-gradient(135deg, #6b7280 0%, #4b5563 100%)'
                    }}
                  >
                    <span className="text-white text-xs font-bold uppercase">
                      {doc.file_type}
                    </span>
                  </div>

                  {/* Document Info */}
                  <div className="flex-1 min-w-0">
                    {editingId === doc.id ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="flex-1 px-2 py-1 rounded"
                          style={{ background: 'var(--background)', border: '1px solid var(--border)' }}
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveDisplayName(doc.id);
                            if (e.key === 'Escape') cancelEditing();
                          }}
                        />
                        <button
                          onClick={() => saveDisplayName(doc.id)}
                          className="p-1 rounded hover:bg-green-500/20"
                        >
                          <Check className="w-4 h-4 text-green-500" />
                        </button>
                        <button
                          onClick={cancelEditing}
                          className="p-1 rounded hover:bg-red-500/20"
                        >
                          <X className="w-4 h-4 text-red-500" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <h3 className="font-medium truncate">
                          {doc.display_name || doc.original_filename}
                        </h3>
                        {doc.display_name && (
                          <p className="text-xs text-muted truncate">{doc.original_filename}</p>
                        )}
                      </>
                    )}
                    <div className="flex items-center gap-3 mt-1 text-xs text-muted flex-wrap">
                      <span>{formatFileSize(doc.file_size)}</span>
                      <span className="flex items-center gap-1">
                        {getStatusIcon(doc.processing_status)}
                        {getStatusText(doc.processing_status)}
                      </span>
                      {doc.processing_status === 'completed' && (
                        <span>{doc.num_chunks} {t('chunks')}</span>
                      )}
                      {doc.active_version_number && (
                        <span
                          className="px-1.5 py-0.5 rounded-full font-medium"
                          style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#3b82f6' }}
                        >
                          v{doc.active_version_number}
                        </span>
                      )}
                      {doc.processing_error && (
                        <span className="text-red-500 truncate">{doc.processing_error}</span>
                      )}
                    </div>
                  </div>

                  {/* Expand versions button */}
                  <button
                    onClick={() => toggleDocExpanded(doc.id)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center transition-all hover:bg-[var(--background)] flex-shrink-0"
                    title={t('versions') || 'Версии'}
                  >
                    {expandedDocId === doc.id ? (
                      <ChevronDown className="w-5 h-5 text-muted" />
                    ) : (
                      <ChevronRight className="w-5 h-5 text-muted" />
                    )}
                  </button>

                  {/* Download button */}
                  <button
                    onClick={() => api.downloadUserDocument(doc.id, doc.display_name || doc.original_filename)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center transition-all hover:bg-[var(--background)] flex-shrink-0"
                    title={t('download') || 'Скачать'}
                  >
                    <Download className="w-5 h-5 text-muted" />
                  </button>

                  {/* Actions */}
                  <div className="relative">
                    <button
                      onClick={() => setMenuOpen(menuOpen === doc.id ? null : doc.id)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center transition-all hover:bg-[var(--background)]"
                    >
                      <MoreVertical className="w-5 h-5 text-muted" />
                    </button>

                    {menuOpen === doc.id && (
                      <div
                        className="absolute right-full top-0 mr-2 w-40 overflow-hidden z-50 animate-scale-in"
                        style={{
                          background: 'var(--background-secondary)',
                          border: '1px solid var(--border)',
                          borderRadius: 'var(--radius-lg)',
                          padding: '6px',
                          boxShadow: 'var(--shadow-xl)',
                        }}
                      >
                        <button
                          onClick={() => startEditing(doc)}
                          className="dropdown-item"
                        >
                          <Edit3 className="w-4 h-4" />
                          {t('editVariable')}
                        </button>
                        <button
                          onClick={() => deleteDocument(doc.id)}
                          className="dropdown-item danger"
                        >
                          <Trash2 className="w-4 h-4" />
                          {t('delete')}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Expanded versions section */}
                {expandedDocId === doc.id && (
                  <div
                    className="px-4 pb-4 pt-0"
                    style={{ borderTop: '1px solid var(--border)' }}
                  >
                    {/* Upload new version */}
                    <div className="flex items-center gap-3 mt-3 mb-3">
                      <button
                        onClick={() => versionFileInputRef.current?.click()}
                        disabled={uploadingVersion === doc.id}
                        className="flex items-center gap-2 px-3 py-1.5 text-sm rounded-lg transition-all"
                        style={{
                          background: 'var(--background)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        {uploadingVersion === doc.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Upload className="w-4 h-4" />
                        )}
                        {t('addVersion') || 'Добавить версию'}
                      </button>
                      <label className="flex items-center gap-2 text-sm text-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={makeVersionActive}
                          onChange={(e) => setMakeVersionActive(e.target.checked)}
                          className="rounded"
                        />
                        {t('makeActive') || 'Сделать активной'}
                      </label>
                    </div>

                    {/* Version list */}
                    <div className="space-y-2">
                      {!docVersions[doc.id] ? (
                        <div className="flex items-center justify-center py-3">
                          <Loader2 className="w-5 h-5 animate-spin text-muted" />
                        </div>
                      ) : docVersions[doc.id].length === 0 ? (
                        <p className="text-sm text-muted py-2">{t('noVersions') || 'Нет версий'}</p>
                      ) : (
                        docVersions[doc.id].map((version) => (
                          <div
                            key={version.id}
                            className="flex items-center gap-3 p-3 rounded-lg"
                            style={{
                              background: version.is_active ? 'rgba(59, 130, 246, 0.1)' : 'var(--background)',
                              border: version.is_active ? '1px solid #3b82f6' : '1px solid transparent'
                            }}
                          >
                            <span
                              className="text-xs font-medium px-2 py-0.5 rounded"
                              style={{
                                background: version.is_active ? '#3b82f6' : 'var(--border)',
                                color: version.is_active ? 'white' : 'inherit'
                              }}
                            >
                              v{version.version_number}
                            </span>
                            <span className="text-sm flex-1 truncate" title={version.original_filename}>
                              {version.original_filename}
                            </span>
                            <span className="text-xs text-muted">
                              {formatFileSize(version.file_size)}
                            </span>
                            {version.processing_status === 'processing' && (
                              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
                            )}
                            {version.processing_status === 'failed' && (
                              <AlertCircle className="w-4 h-4 text-red-500" />
                            )}
                            {!version.is_active && version.processing_status === 'completed' && (
                              <button
                                onClick={() => handleSetActiveVersion(doc.id, version.id)}
                                className="text-xs px-2 py-1 rounded transition-all"
                                style={{ background: 'rgba(34, 197, 94, 0.1)', color: '#22c55e' }}
                                title={t('setActive') || 'Сделать активной'}
                              >
                                {t('activate') || 'Активировать'}
                              </button>
                            )}
                            {!version.is_active && (
                              <button
                                onClick={() => handleDeleteVersion(doc.id, version.id)}
                                className="p-1 rounded hover:bg-red-500/10 transition-all"
                                title={t('deleteVersion') || 'Удалить версию'}
                              >
                                <Trash2 className="w-4 h-4 text-red-500" />
                              </button>
                            )}
                            {version.is_active && (
                              <span
                                className="text-xs px-2 py-1 rounded"
                                style={{ background: '#3b82f6', color: 'white' }}
                              >
                                {t('active') || 'Активна'}
                              </span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Click outside to close menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(null)} />
      )}
    </div>
  );
}
