import client from './client';

export const getTeamDashboard = () =>
  client.get('/portal/team/dashboard').then(r => r.data);

export const getTeamOperators = () =>
  client.get('/portal/team/operators').then(r => r.data);

export const createTeamOperator = (data) =>
  client.post('/portal/team/operators', data).then(r => r.data);

export const updateTeamOperator = (id, data) =>
  client.patch(`/portal/team/operators/${id}`, data).then(r => r.data);

export const getTeamTrainings = () =>
  client.get('/portal/team/trainings').then(r => r.data);

export const assignTraining = (data) =>
  client.post('/portal/team/trainings/assign', data).then(r => r.data);

export const getTeamProgress = () =>
  client.get('/portal/team/progress').then(r => r.data);

export const exportTeamCSV = () =>
  client.get('/portal/team/export-csv', { responseType: 'blob' }).then(r => r.data);

export const getTrainingTypes = () =>
  client.get('/portal/team/training-types').then(r => r.data);

export const getRecommendations = (days = 90, minCalls = 3) =>
  client.get(`/portal/team/recommendations?days=${days}&min_calls=${minCalls}`).then(r => r.data);

export const approveRecommendation = (data) =>
  client.post('/portal/team/recommendations/approve', data).then(r => r.data);

export const getRecommendationTaskStatus = (taskId) =>
  client.get(`/portal/team/recommendations/tasks/${taskId}`).then(r => r.data);
