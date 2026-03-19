import axios from 'axios';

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

function HttpClient() {
  return {
    get: axiosInstance.get,
    post: axiosInstance.post,
    patch: axiosInstance.patch,
    put: axiosInstance.put,
    delete: axiosInstance.delete
  };
}

export default HttpClient();
