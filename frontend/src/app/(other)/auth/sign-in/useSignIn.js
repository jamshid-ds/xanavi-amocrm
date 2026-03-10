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
  const navigate = useNavigate();
  const {
    saveSession
  } = useAuthContext();
  const [searchParams] = useSearchParams();
  const {
    showNotification
  } = useNotificationContext();
  const loginFormSchema = yup.object({
    username: yup.string().required('Please enter your username'),
    password: yup.string().required('Please enter your password')
  });
  const {
    control,
    handleSubmit
  } = useForm({
    resolver: yupResolver(loginFormSchema),
    defaultValues: {
      username: '',
      password: ''
    }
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
  const login = handleSubmit(async values => {
    setLoading(true);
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
          variant: 'success'
        });
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (e) {
      if (e.response?.data?.detail) {
        showNotification({
          message: e.response?.data?.detail,
          variant: 'danger'
        });
      } else {
        showNotification({
          message: 'Login failed. Please check your credentials.',
          variant: 'danger'
        });
      }
    } finally {
      setLoading(false);
    }
  });
  return {
    loading,
    login,
    control
  };
};
export default useSignIn;