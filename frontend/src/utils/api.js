export const getApiBaseUrl = () => {
  const API_BASE_URL = import.meta.env.VITE_API_URL;

  if (API_BASE_URL) {
    return API_BASE_URL;
  }

  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return 'http://localhost:8000/api';
  }

  return 'http://api.xanavi-ai.uz:8000/api';
};
