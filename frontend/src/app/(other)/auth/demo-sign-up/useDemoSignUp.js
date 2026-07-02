import { yupResolver } from '@hookform/resolvers/yup';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import * as yup from 'yup';
import { useAuthContext } from '@/context/useAuthContext';
import { useNotificationContext } from '@/context/useNotificationContext';
import httpClient from '@/helpers/httpClient';

const useDemoSignUp = () => {
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { saveSession } = useAuthContext();
  const { showNotification } = useNotificationContext();

  const registerFormSchema = yup.object({
    username: yup.string().min(3, 'Username must be at least 3 characters').required('Please enter username'),
    password: yup.string().min(6, 'Password must be at least 6 characters').required('Please enter password'),
    confirmPassword: yup.string().oneOf([yup.ref('password')], 'Passwords must match').required('Please confirm password'),
    folder_path: yup.string().required('Please enter folder path')
  });

  const { control, handleSubmit, setValue } = useForm({
    resolver: yupResolver(registerFormSchema),
    defaultValues: {
      username: '',
      password: '',
      confirmPassword: '',
      folder_path: '/Users/jamshid/Downloads/Ghost'
    }
  });

  // Preset paths for quick selection
  const presetPaths = [
    { label: 'Ghost', path: '/Users/jamshid/Downloads/Ghost' },
    { label: 'Downloads', path: '/Users/jamshid/Downloads' },
    { label: 'Desktop', path: '/Users/jamshid/Desktop' }
  ];

  const selectPresetPath = (path) => {
    setValue('folder_path', path);
  };

  const register = handleSubmit(async values => {
    setLoading(true);

    showNotification({
      message: 'Creating demo account...',
      variant: 'info'
    });

    try {
      console.log('📤 Sending demo registration request...');
      const res = await httpClient.post('/auth/demo-register', {
        username: values.username,
        password: values.password,
        folder_path: values.folder_path
      });

      console.log('✅ Demo registration response:', res);

      if (res.token) {
        console.log('💾 Saving session...');
        saveSession({
          token: res.token,
          user_id: res.user_id,
          username: res.username,
          role: 'user',
        });

        showNotification({
          message: `Demo account created! Importing ${res.total_files} audio files in background...`,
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
      console.error('❌ Demo registration error:', e);
      if (e.response?.data?.detail) {
        showNotification({
          message: e.response?.data?.detail,
          variant: 'danger'
        });
      } else {
        showNotification({
          message: 'Demo registration failed. Please try again.',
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
    control,
    presetPaths,
    selectPresetPath
  };
};

export default useDemoSignUp;
