import client from './client';

export const login = (login, password) =>
  client.post('/operators/auth/login', { login, password }).then(r => r.data);

export const getMe = () =>
  client.get('/operators/auth/me').then(r => r.data);
