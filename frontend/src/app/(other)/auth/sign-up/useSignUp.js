import { yupResolver } from '@hookform/resolvers/yup';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import * as yup from 'yup';
import { useAuthContext } from '@/context/useAuthContext';
import { useNotificationContext } from '@/context/useNotificationContext';
import httpClient from '@/helpers/httpClient';

const useSignUp = () => {
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState(null);
  const navigate = useNavigate();
  const { saveSession } = useAuthContext();
  const { showNotification } = useNotificationContext();

  const registerFormSchema = yup.object({
    username: yup.string().min(3, 'Username must be at least 3 characters').required('Please enter username'),
    password: yup.string().min(6, 'Password must be at least 6 characters').required('Please enter password'),
    confirmPassword: yup.string().oneOf([yup.ref('password')], 'Passwords must match').required('Please confirm password'),
    amocrm_token: yup.string().required('Please enter your AmoCRM access token'),
  });

  const { handleSubmit, register: formRegister } = useForm({
    resolver: yupResolver(registerFormSchema),
    defaultValues: {
      username: '',
      password: '',
      confirmPassword: '',
      amocrm_token: '',
    },
  });

  const register = handleSubmit(async (values) => {
    setLoading(true);
    setApiError(null);

    showNotification({ message: 'Validating AmoCRM token...', variant: 'info' });

    try {
      const res = await httpClient.post('/auth/register', {
        username: values.username,
        password: values.password,
        amocrm_token: values.amocrm_token,
      });

      if (res.token) {
        saveSession({
          token: res.token,
          user_id: res.user_id,
          username: res.username,
          role: 'user',
        });

        showNotification({
          message: "Account created! Syncing last week's data in background (5-10 min)...",
          variant: 'success',
        });

        setTimeout(() => navigate('/dashboards'), 100);
      } else {
        throw new Error('No token received');
      }
    } catch (e) {
      const msg = e.response?.data?.detail || 'Registration failed. Please try again.';
      setApiError(msg);
      showNotification({ message: msg, variant: 'danger' });
    } finally {
      setLoading(false);
    }
  });

  return { loading, register, control: { register: formRegister }, apiError };
};

export default useSignUp;
