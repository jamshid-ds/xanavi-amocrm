import httpClient from '@/helpers/httpClient';

// Stats
export const getStats = async () => {
  return await httpClient.get('/stats');
};

// Dashboard
export const getDashboard = async (startDate = null, endDate = null) => {
  const params = {};
  if (startDate && endDate) {
    params.start_date = startDate;
    params.end_date = endDate;
  }
  return await httpClient.get('/dashboard', { params });
};

export const getDashboardStats = async (startDate = null, endDate = null) => {
  const params = {};
  if (startDate && endDate) {
    params.start_date = startDate;
    params.end_date = endDate;
  }
  return await httpClient.get('/dashboard/stats', { params });
};

// Calls
export const getCalls = async (params = {}) => {
  return await httpClient.get('/calls', { params });
};

export const getCall = async (id) => {
  return await httpClient.get(`/calls/${id}`);
};

export const exportCalls = async (params = {}) => {
  return await httpClient.get('/calls', {
    params: { ...params, limit: 10000 } // Get all calls for export
  });
};

export const analyzeCallMessages = async (callId) => {
  return await httpClient.post(`/calls/${callId}/analyze-messages`);
};

// Columns
export const getColumns = async () => {
  return await httpClient.get('/columns');
};

export const createColumn = async (data) => {
  return await httpClient.post('/columns', data);
};

export const updateColumn = async (id, data) => {
  return await httpClient.patch(`/columns/${id}`, data);
};

export const deleteColumn = async (id) => {
  return await httpClient.delete(`/columns/${id}`);
};

export const testColumn = async (id) => {
  return await httpClient.post(`/columns/${id}/test`);
};

export const regenerateColumnIcon = async (id) => {
  return await httpClient.post(`/columns/${id}/regenerate-icon`);
};

export const analyzeColumn = async (id, data) => {
  return await httpClient.post(`/columns/${id}/analyze`, data);
};

export const enableAmoCRMSync = async (id) => {
  return await httpClient.post(`/columns/${id}/enable-amocrm-sync`);
};

export const disableAmoCRMSync = async (id) => {
  return await httpClient.delete(`/columns/${id}/disable-amocrm-sync`);
};

export const getAnalysisProgress = async (taskId) => {
  return await httpClient.get(`/tasks/${taskId}`);
};

// Operators
export const getOperators = async () => {
  return await httpClient.get('/operators');
};

export const getOperatorsAnalytics = async (params = {}) => {
  return await httpClient.get('/operators/analytics', { params });
};

// Operator Management (CRUD)
export const getOperatorsList = async () => {
  return await httpClient.get('/operators/list');
};

export const createOperator = async (data) => {
  return await httpClient.post('/operators', data);
};

export const updateOperator = async (id, data) => {
  return await httpClient.patch(`/operators/${id}`, data);
};

export const deleteOperator = async (id) => {
  return await httpClient.delete(`/operators/${id}`);
};

export const getOperatorsStats = async () => {
  return await httpClient.get('/operators/stats');
};

export const toggleOperatorStatus = async (id) => {
  return await httpClient.patch(`/operators/${id}/toggle-status`);
};

export const getRecordingsStatus = async () => {
  return await httpClient.get('/operators/recordings/status');
};

export const getActivityLog = async (limit = 50) => {
  return await httpClient.get('/activity-log', { params: { limit } });
};

// Documents
export const getDocuments = async (params = {}) => {
  return await httpClient.get('/documents', { params });
};

export const uploadDocument = async (file, onProgress) => {
  const formData = new FormData();
  formData.append('file', file);

  return await httpClient.post('/documents', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress
  });
};

export const deleteDocument = async (id) => {
  return await httpClient.delete(`/documents/${id}`);
};

export const getColumnDocuments = async (columnId) => {
  return await httpClient.get(`/documents/column/${columnId}`);
};

export const assignDocumentsToColumn = async (columnId, documentIds) => {
  return await httpClient.post(`/documents/column/${columnId}/assign`, documentIds);
};

// Objections
export const getObjectionCategories = async () => {
  return await httpClient.get('/objections/categories', { params: { _: new Date().getTime() } });
};

export const getObjectionMatrix = async (params = {}) => {
  const newParams = { ...params, _: new Date().getTime() };
  return await httpClient.get('/objections/matrix', { params: newParams });
};

export const getObjectionsByOperator = async (params = {}) => {
  return await httpClient.get('/objections/by-operator', { params });
};

export const getObjectionInstances = async (params = {}) => {
  return await httpClient.get('/objections/instances', { params });
};

export const getObjectionOperators = async () => {
  return await httpClient.get('/objections/operators');
};

export const getObjectionStats = async (params = {}) => {
  return await httpClient.get('/objections/stats', { params });
};

// ============================================================================
// Analysis Rules
// ============================================================================

export const getRulesStats = async () => {
  return await httpClient.get('/rules/stats');
};

export const getRules = async () => {
  return await httpClient.get('/rules');
};

export const createRule = async (data) => {
  return await httpClient.post('/rules', data);
};

export const updateRule = async (id, data) => {
  return await httpClient.patch(`/rules/${id}`, data);
};

export const deleteRule = async (id) => {
  return await httpClient.delete(`/rules/${id}`);
};

export const toggleRule = async (id) => {
  return await httpClient.post(`/rules/${id}/toggle`);
};

export const previewRule = async (id) => {
  return await httpClient.get(`/rules/${id}/preview`);
};

export const getRuleOperators = async () => {
  return await httpClient.get('/rules/operators/list');
};

// ============================================================================
// Billing & Usage
// ============================================================================

export const getBillingOverview = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  return await httpClient.get('/billing/overview', { params });
};

export const getBillingByFeature = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  return await httpClient.get('/billing/by-feature', { params });
};

export const getBillingByOperator = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  return await httpClient.get('/billing/by-operator', { params });
};

export const getDailyCosts = async (year = null, month = null) => {
  const params = {};
  if (year) params.year = year;
  if (month) params.month = month;
  return await httpClient.get('/billing/daily-costs', { params });
};

export const getInvoices = async (limit = 12) => {
  return await httpClient.get('/billing/invoices', { params: { limit } });
};

export const getCostForecast = async (samplingRate = 100) => {
  return await httpClient.get('/billing/forecast', { params: { sampling_rate: samplingRate } });
};

export const getPricing = async () => {
  return await httpClient.get('/billing/pricing');
};

// ============================================================================
// Training
// ============================================================================

export const getTeams = async () => {
  return await httpClient.get('/training/teams');
};

export const createTeam = async (data) => {
  return await httpClient.post('/training/teams', data);
};

export const updateTeam = async (id, data) => {
  return await httpClient.patch(`/training/teams/${id}`, data);
};

export const deleteTeam = async (id) => {
  return await httpClient.delete(`/training/teams/${id}`);
};

export const getTrainingDashboard = async (teamId) => {
  return await httpClient.get(`/training/dashboard/${teamId}`);
};

export const getTrainingTypes = async () => {
  return await httpClient.get('/training/types');
};

export const createTrainingType = async (data) => {
  return await httpClient.post('/training/types', data);
};

export const updateTrainingType = async (id, data) => {
  return await httpClient.patch(`/training/types/${id}`, data);
};

export const deleteTrainingType = async (id) => {
  return await httpClient.delete(`/training/types/${id}`);
};

export const assignTraining = async (data) => {
  return await httpClient.post('/training/assign', data);
};

export const completeTraining = async (assignmentId, operatorId, data = {}) => {
  return await httpClient.post(
    `/training/complete/${assignmentId}/operator/${operatorId}`,
    data
  );
};

export const getTeamAssignments = async (teamId) => {
  return await httpClient.get(`/training/teams/${teamId}/assignments`);
};

// =============================================================================
// Operator-specific API (for operator web interface)
// =============================================================================

export const getOperatorDashboard = async () => {
  return await httpClient.get('/training/operator/dashboard');
};

export const completeOperatorTraining = async (assignmentId, score) => {
  return await httpClient.post(
    `/training/operator/training/${assignmentId}/complete`,
    { score }
  );
};

export const getOperatorTrainingContent = async (assignmentId) => {
  return await httpClient.get(`/training/operator/training/${assignmentId}`);
};

export const updateTrainingProgress = async (assignmentId, data) => {
  return await httpClient.post(
    `/training/operator/training/${assignmentId}/progress`,
    data
  );
};

// =============================================================================
// NotebookLM Content Generation API
// =============================================================================

export const getLowScoreCalls = async (params = {}) => {
  return await httpClient.get('/notebooklm/calls/low-score', { params });
};

export const getNotebookLMStatus = async () => {
  return await httpClient.get('/notebooklm/config/status');
};

export const getNotebookLMLanguages = async () => {
  return await httpClient.get('/notebooklm/config/languages');
};

export const generateTrainingContent = async (data) => {
  return await httpClient.post('/notebooklm/generate', data);
};

export const getGenerationTaskStatus = async (taskId) => {
  return await httpClient.get(`/notebooklm/tasks/${taskId}`);
};

export const deleteGenerationTask = async (taskId) => {
  return await httpClient.delete(`/notebooklm/tasks/${taskId}`);
};

// ============================================================================
// Training ROP (Team Management)
// ============================================================================

export const getRopTeamDashboard = async (teamId) => {
  return await httpClient.get(`/training/rop/dashboard/${teamId}`);
};

export const getRopTeamOperators = async (teamId) => {
  return await httpClient.get(`/training/rop/operators/${teamId}`);
};

export const createRopOperator = async (teamId, data) => {
  return await httpClient.post(`/training/rop/operators/${teamId}`, data);
};

export const updateRopOperator = async (teamId, opId, data) => {
  return await httpClient.patch(`/training/rop/operators/${teamId}/${opId}`, data);
};

export const exportRopTeamCSV = async (teamId) => {
  return await httpClient.get(`/training/rop/export-csv/${teamId}`, { responseType: 'blob' });
};

export const getRopTrainingTypes = async () => {
  return await httpClient.get('/training/rop/training-types');
};

export const getRopTeamTrainings = async (teamId) => {
  return await httpClient.get(`/training/rop/trainings/${teamId}`);
};

export const assignRopTraining = async (teamId, data) => {
  return await httpClient.post(`/training/rop/trainings/${teamId}/assign`, data);
};

export const getRopTeamProgress = async (teamId) => {
  return await httpClient.get(`/training/rop/progress/${teamId}`);
};

export const getRopRecommendations = async (teamId, days = 90, minCalls = 3) => {
  return await httpClient.get(`/training/rop/recommendations/${teamId}`, {
    params: { days, min_calls: minCalls }
  });
};

export const approveRopRecommendation = async (teamId, data) => {
  return await httpClient.post(`/training/rop/recommendations/${teamId}/approve`, data);
};

export const getRopRecommendationTaskStatus = async (taskId) => {
  return await httpClient.get(`/training/rop/recommendations/tasks/${taskId}`);
};

export const getActiveRecommendationTasks = async () => {
  return await httpClient.get('/training/rop/recommendations/tasks/active');
};

// Onboarding
export const testCRMConnection = async (data) => {
  return await httpClient.post('/onboarding/test-connection', data);
};

export const completeOnboarding = async (data) => {
  return await httpClient.post('/onboarding/complete', data);
};

// Monitoring
export const getMonitoringQueue = async (params = {}) => {
  return await httpClient.get('/monitoring/queue', { params });
};

export const getMonitoringStats = async () => {
  return await httpClient.get('/monitoring/stats');
};

export const getMonitoringErrors = async (params = {}) => {
  return await httpClient.get('/monitoring/errors', { params });
};

export const retryMonitoringError = async (errorId) => {
  return await httpClient.post(`/monitoring/errors/${errorId}/retry`);
};

export const retryMonitoringErrors = async (errorIds) => {
  return await httpClient.post('/monitoring/errors/retry-bulk', { error_ids: errorIds });
};

export const pauseAnalysis = async () => {
  return await httpClient.post('/monitoring/pause');
};

export const resumeAnalysis = async () => {
  return await httpClient.post('/monitoring/resume');
};

export const getMonitoringStatus = async () => {
  return await httpClient.get('/monitoring/status');
};

export default httpClient;
