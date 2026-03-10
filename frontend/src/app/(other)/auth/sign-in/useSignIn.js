import { yupResolver } from '@hookform/resolvers/yup';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as yup from 'yup';
import { useAuthContext } from '@/context/useAuthContext';
import { useNotificationContext } from '@/context/useNotificationContext';
import httpClient from '@/helpers/httpClient';

const useSignIn = () => {
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState(null);
  const navigate = useNavigate();
  const { saveSession } = useAuthContext();
  const [searchParams] = useSearchParams();
  const { showNotification } = useNotificationContext();

  const loginFormSchema = yup.object({
    username: yup.string().required('Please enter your username'),
    password: yup.string().required('Please enter your password'),
  });

  const { control, handleSubmit, register } = useForm({
    resolver: yupResolver(loginFormSchema),
    defaultValues: { username: '', password: '' },
  });

  const redirectUser = (role) => {
    const redirectLink = searchParams.get('redirectTo');
    if (redirectLink) {
      navigate(redirectLink);
    } else if (role === 'operator') {
      navigate('/operator/training');
    } else {
      navigate('/');
    }
  };

  const login = handleSubmit(async (values) => {
    setLoading(true);
    setApiError(null);
    try {
      const res = await httpClient.post('/auth/login', values);
      if (res.token) {
        saveSession({
          token: res.token,
          user_id: res.user_id,
          username: res.username,
          role: res.role || 'user'
        });
        redirectUser(res.role);
        showNotification({
          message: 'Successfully logged in. Redirecting....',
          variant: 'success',
        });
      }
    } catch (e) {
      const msg = e.response?.data?.detail || 'Login failed. Please check your credentials.';
      setApiError(msg);
      showNotification({ message: msg, variant: 'danger' });
    } finally {
      setLoading(false);
    }
  });

  return { loading, login, control: { register }, apiError };
};

export default useSignIn;
