import httpClient from '@/helpers/httpClient';

// Stats
export const getStats = async () => {
  const response = await httpClient.get('/stats');
  return response.data;
};

// Dashboard
export const getDashboard = async (startDate = null, endDate = null) => {
  const params = {};
  if (startDate && endDate) {
    params.start_date = startDate;
    params.end_date = endDate;
  }
  const response = await httpClient.get('/dashboard', { params });
  return response.data;
};

export const getDashboardStats = async (startDate = null, endDate = null) => {
  const params = {};
  if (startDate && endDate) {
    params.start_date = startDate;
    params.end_date = endDate;
  }
  const response = await httpClient.get('/dashboard/stats', { params });
  return response.data;
};

// Calls
export const getCalls = async (params = {}) => {
  const response = await httpClient.get('/calls', { params });
  return response.data;
};

export const getCall = async (id) => {
  const response = await httpClient.get(`/calls/${id}`);
  return response.data;
};

export const exportCalls = async (params = {}) => {
  const response = await httpClient.get('/calls', {
    params: { ...params, limit: 10000 } // Get all calls for export
  });
  return response.data;
};

export const analyzeCallMessages = async (callId) => {
  const response = await httpClient.post(`/calls/${callId}/analyze-messages`);
  return response.data;
};

// Columns
export const getColumns = async () => {
  const response = await httpClient.get('/columns');
  return response.data;
};

export const createColumn = async (data) => {
  const response = await httpClient.post('/columns', data);
  return response.data;
};

export const updateColumn = async (id, data) => {
  const response = await httpClient.patch(`/columns/${id}`, data);
  return response.data;
};

export const deleteColumn = async (id) => {
  const response = await httpClient.delete(`/columns/${id}`);
  return response.data;
};

export const testColumn = async (id) => {
  const response = await httpClient.post(`/columns/${id}/test`);
  return response.data;
};

export const regenerateColumnIcon = async (id) => {
  const response = await httpClient.post(`/columns/${id}/regenerate-icon`);
  return response.data;
};

export const analyzeColumn = async (id, data) => {
  const response = await httpClient.post(`/columns/${id}/analyze`, data);
  return response.data;
};

export const enableAmoCRMSync = async (id) => {
  const response = await httpClient.post(`/columns/${id}/enable-amocrm-sync`);
  return response.data;
};

export const disableAmoCRMSync = async (id) => {
  const response = await httpClient.delete(`/columns/${id}/disable-amocrm-sync`);
  return response.data;
};

export const getAnalysisProgress = async (taskId) => {
  const response = await httpClient.get(`/tasks/${taskId}`);
  return response.data;
};

// Operators
export const getOperators = async () => {
  const response = await httpClient.get('/operators');
  return response.data;
};

export const getOperatorsAnalytics = async (params = {}) => {
  const response = await httpClient.get('/operators/analytics', { params });
  return response.data;
};

// Documents
export const getDocuments = async (params = {}) => {
  const response = await httpClient.get('/documents', { params });
  return response.data;
};

export const uploadDocument = async (file, onProgress) => {
  const formData = new FormData();
  formData.append('file', file);

  const response = await httpClient.post('/documents', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress
  });
  return response.data;
};

export const deleteDocument = async (id) => {
  const response = await httpClient.delete(`/documents/${id}`);
  return response.data;
};

export const getColumnDocuments = async (columnId) => {
  const response = await httpClient.get(`/documents/column/${columnId}`);
  return response.data;
};

export const assignDocumentsToColumn = async (columnId, documentIds) => {
  const response = await httpClient.post(`/documents/column/${columnId}/assign`, documentIds);
  return response.data;
};

// Objections
export const getObjectionCategories = async () => {
  const response = await httpClient.get('/objections/categories', { params: { _: new Date().getTime() } });
  return response.data;
};

export const getObjectionMatrix = async (params = {}) => {
  const newParams = { ...params, _: new Date().getTime() };
  const response = await httpClient.get('/objections/matrix', { params: newParams });
  return response.data;
};

export const getObjectionsByOperator = async (params = {}) => {
  const response = await httpClient.get('/objections/by-operator', { params });
  return response.data;
};

export const getObjectionInstances = async (params = {}) => {
  const response = await httpClient.get('/objections/instances', { params });
  return response.data;
};

export const getObjectionOperators = async () => {
  const response = await httpClient.get('/objections/operators');
  return response.data;
};

export const getObjectionStats = async (params = {}) => {
  const response = await httpClient.get('/objections/stats', { params });
  return response.data;
};

// ============================================================================
// Analysis Rules
// ============================================================================

export const getRulesStats = async () => {
  const response = await httpClient.get('/rules/stats');
  return response.data;
};

export const getRules = async () => {
  const response = await httpClient.get('/rules');
  return response.data;
};

export const createRule = async (data) => {
  const response = await httpClient.post('/rules', data);
  return response.data;
};

export const updateRule = async (id, data) => {
  const response = await httpClient.patch(`/rules/${id}`, data);
  return response.data;
};

export const deleteRule = async (id) => {
  const response = await httpClient.delete(`/rules/${id}`);
  return response.data;
};

export const toggleRule = async (id) => {
  const response = await httpClient.post(`/rules/${id}/toggle`);
  return response.data;
};

export const previewRule = async (id) => {
  const response = await httpClient.get(`/rules/${id}/preview`);
  return response.data;
};

export const getRuleOperators = async () => {
  const response = await httpClient.get('/rules/operators/list');
  return response.data;
};

// ============================================================================
// Billing & Usage
// ============================================================================

export const getBillingOverview = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  const response = await httpClient.get('/billing/overview', { params });
  return response.data;
};

export const getBillingByFeature = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  const response = await httpClient.get('/billing/by-feature', { params });
  return response.data;
};

export const getBillingByOperator = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  const response = await httpClient.get('/billing/by-operator', { params });
  return response.data;
};

export const getDailyCosts = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  const response = await httpClient.get('/billing/daily-costs', { params });
  return response.data;
};

export const getInvoices = async (limit = 12) => {
  const response = await httpClient.get('/billing/invoices', { params: { limit } });
  return response.data;
};

export const getCostForecast = async (samplingRate = 100) => {
  const response = await httpClient.get('/billing/forecast', { params: { sampling_rate: samplingRate } });
  return response.data;
};

export const getPricing = async () => {
  const response = await httpClient.get('/billing/pricing');
  return response.data;
};

export default httpClient;
