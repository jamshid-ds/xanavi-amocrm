import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastContainer } from 'react-toastify';
import { router } from './router';
import './i18n';
import 'react-toastify/dist/ReactToastify.css';
import './styles/global.scss';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
    <ToastContainer
      position="top-right"
      autoClose={3000}
      theme="dark"
      toastStyle={{ background: '#0A0D16', border: '1px solid rgba(255,255,255,0.06)' }}
    />
  </StrictMode>,
);
