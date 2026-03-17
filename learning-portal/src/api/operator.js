import client from './client';

export const getMyCalls = (params) =>
  client.get('/portal/my-calls', { params }).then(r => r.data);

export const getMyCallDetail = (id) =>
  client.get(`/portal/my-calls/${id}`).then(r => r.data);

export const getMyScores = (days = 30) =>
  client.get('/portal/my-scores', { params: { days } }).then(r => r.data);

export const getMyTrainings = () =>
  client.get('/portal/my-trainings').then(r => r.data);

export const getTrainingDetail = (id) =>
  client.get(`/portal/training/${id}`).then(r => r.data);

export const startTraining = (id) =>
  client.post(`/portal/training/${id}/start`).then(r => r.data);

export const completeTraining = (id, score = null) =>
  client.post(`/portal/training/${id}/complete`, { score }).then(r => r.data);

export const sendChatMessage = (trainingId, message, sessionId, language = 'ru') =>
  client.post(`/portal/training/${trainingId}/chat`, { message, session_id: sessionId, language }).then(r => r.data);

export const evaluateChat = (trainingId, sessionId, language = 'ru') =>
  client.post(`/portal/training/${trainingId}/chat/evaluate`, { session_id: sessionId, language }).then(r => r.data);
