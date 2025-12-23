import axios from 'axios';

const axiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8002/api',
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 60000, // 60 seconds for registration/slow endpoints
});

// Add token to all requests
axiosInstance.interceptors.request.use(
  (config) => {
    // Get token from localStorage (stored by AuthContext)
    const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
    console.log('🔍 localStorage auth data:', authDataStr ? 'found' : 'not found');

    if (authDataStr) {
      try {
        const authData = JSON.parse(authDataStr);
        console.log('✅ Parsed auth data:', authData);
        console.log('   Has token:', !!authData.token);

        if (authData.token) {
          config.headers.Authorization = `Bearer ${authData.token}`;
          console.log('🔑 Added Authorization header to', config.url);
        } else {
          console.log('⚠️  Auth data exists but no token field');
        }
      } catch (e) {
        console.error('❌ Failed to parse auth data:', e);
      }
    } else {
      console.log('⚠️  No auth data in localStorage');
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
      console.log('❌ 401 Unauthorized - clearing localStorage and redirecting to login');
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
