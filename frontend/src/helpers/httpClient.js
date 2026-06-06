import axios from 'axios';
import { cachedGet, clearCache } from './apiCache';

const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 60000, // 60 seconds for registration/slow endpoints
});

// Add token to all requests
axiosInstance.interceptors.request.use(
  (config) => {
    const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
    if (authDataStr) {
      try {
        const authData = JSON.parse(authDataStr);
        if (authData.token) {
          config.headers.Authorization = `Bearer ${authData.token}`;
        }
      } catch (e) {
        // Invalid auth data in localStorage
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Add response interceptor to handle 401 errors and return data directly
axiosInstance.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('_DARKONE_AUTH_KEY_');
      window.location.href = '/auth/sign-in';
    }
    return Promise.reject(error);
  }
);

// Raw GET (already unwrapped to response.data by the interceptor above).
const rawGet = (url, config) => axiosInstance.get(url, config);

// Mutations invalidate the cache so user edits are reflected immediately.
const withInvalidate = (method) => (...args) =>
  axiosInstance[method](...args).then((res) => {
    clearCache();
    return res;
  });

function HttpClient() {
  return {
    // Stale-while-revalidate cache for stable endpoints; transparent for the rest.
    get: (url, config) => cachedGet(rawGet, url, config),
    post: withInvalidate('post'),
    patch: withInvalidate('patch'),
    put: withInvalidate('put'),
    delete: withInvalidate('delete'),
  };
}

export default HttpClient();
