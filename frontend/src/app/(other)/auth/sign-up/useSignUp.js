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
  const navigate = useNavigate();
  const { saveSession } = useAuthContext();
  const { showNotification } = useNotificationContext();

  const registerFormSchema = yup.object({
    username: yup.string().min(3, 'Username must be at least 3 characters').required('Please enter username'),
    password: yup.string().min(6, 'Password must be at least 6 characters').required('Please enter password'),
    confirmPassword: yup.string().oneOf([yup.ref('password')], 'Passwords must match').required('Please confirm password'),
    amocrm_token: yup.string().required('Please enter your AmoCRM access token')
  });

  const { control, handleSubmit } = useForm({
    resolver: yupResolver(registerFormSchema),
    defaultValues: {
      username: '',
      password: '',
      confirmPassword: '',
      amocrm_token: ''
    }
  });

  const register = handleSubmit(async values => {
    setLoading(true);

    // Show validation message
    showNotification({
      message: 'Validating AmoCRM token...',
      variant: 'info'
    });

    try {
      console.log('📤 Sending registration request...');
      const res = await httpClient.post('/auth/register', {
        username: values.username,
        password: values.password,
        amocrm_token: values.amocrm_token
      });

      console.log('✅ Registration response:', res.data);

      if (res.data.token) {
        console.log('💾 Saving session...');
        saveSession({
          token: res.data.token,
          user_id: res.data.user_id,
          username: res.data.username
        });

        showNotification({
          message: 'Account created! Syncing last week\'s data in background (5-10 min)...',
          variant: 'success'
        });

        console.log('🔄 Navigating to dashboard...');
        setTimeout(() => {
          navigate('/dashboards');
        }, 100);
      } else {
        console.error('❌ No token in response');
        throw new Error('No token received');
      }
    } catch (e) {
      console.error('❌ Registration error:', e);
      if (e.response?.data?.detail) {
        showNotification({
          message: e.response?.data?.detail,
          variant: 'danger'
        });
      } else {
        showNotification({
          message: 'Registration failed. Please try again.',
          variant: 'danger'
        });
      }
    } finally {
      console.log('🏁 Setting loading to false');
      setLoading(false);
    }
  });

  return {
    loading,
    register,
    control
  };
};

export default useSignUp;
