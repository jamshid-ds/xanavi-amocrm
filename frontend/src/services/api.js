import axios from 'axios';

// Detect API URL dynamically
let API_BASE_URL = import.meta.env.VITE_API_URL;

if (!API_BASE_URL) {
  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    API_BASE_URL = 'http://localhost:8000/api';
  } else {
    // Production: use api subdomain
    API_BASE_URL = 'http://api.xanavi-ai.uz:8000/api';
  }
}

console.log('📡 API Base URL:', API_BASE_URL);

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Stats
export const getStats = async () => {
  const response = await api.get('/stats');
  return response.data;
};

// Dashboard
export const getDashboard = async (startDate = null, endDate = null) => {
  const params = {};
  if (startDate && endDate) {
    params.start_date = startDate;
    params.end_date = endDate;
  }
  const response = await api.get('/dashboard', { params });
  return response.data;
};

// Calls
export const getCalls = async (params = {}) => {
  const response = await api.get('/calls', { params });
  return response.data;
};

export const getCall = async (id) => {
  const response = await api.get(`/calls/${id}`);
  return response.data;
};

export const exportCalls = async (params = {}) => {
  const response = await api.get('/calls', {
    params: { ...params, limit: 10000 } // Get all calls for export
  });
  return response.data;
};

// Columns
export const getColumns = async () => {
  const response = await api.get('/columns');
  return response.data;
};

export const createColumn = async (data) => {
  const response = await api.post('/columns', data);
  return response.data;
};

export const updateColumn = async (id, data) => {
  const response = await api.patch(`/columns/${id}`, data);
  return response.data;
};

export const deleteColumn = async (id) => {
  const response = await api.delete(`/columns/${id}`);
  return response.data;
};

export const testColumn = async (id) => {
  const response = await api.post(`/columns/${id}/test`);
  return response.data;
};

export const analyzeColumn = async (id, data) => {
  const response = await api.post(`/columns/${id}/analyze`, data);
  return response.data;
};

export const getAnalysisProgress = async (taskId) => {
  const response = await api.get(`/tasks/${taskId}`);
  return response.data;
};

// Operators
export const getOperators = async () => {
  const response = await api.get('/operators');
  return response.data;
};

export const getOperatorsAnalytics = async (params = {}) => {
  const response = await api.get('/operators/analytics', { params });
  return response.data;
};

// Quality Assessments
export const getQualityAssessments = async (params = {}) => {
  const response = await api.get('/quality-assessments', { params });
  return response.data;
};

export const getQualityAssessment = async (callId) => {
  const response = await api.get(`/quality-assessments/${callId}`);
  return response.data;
};

export default api;
