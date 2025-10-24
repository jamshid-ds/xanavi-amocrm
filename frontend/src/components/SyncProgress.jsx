import { useEffect, useState } from 'react';
import httpClient from '@/helpers/httpClient';

const SyncProgress = () => {
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    const fetchProgress = async () => {
      try {
        const res = await httpClient.get('/sync/progress');
        if (res.data.status !== 'idle' && res.data.status !== 'completed') {
          setProgress(res.data);
        } else if (res.data.status === 'completed') {
          // Show for 3 seconds then hide
          setProgress(res.data);
          setTimeout(() => setProgress(null), 3000);
        } else {
          setProgress(null);
        }
      } catch (error) {
        // Ignore errors (user not logged in, etc.)
      }
    };

    // Poll every 2 seconds
    const interval = setInterval(fetchProgress, 2000);
    fetchProgress(); // Initial fetch

    return () => clearInterval(interval);
  }, []);

  if (!progress || progress.status === 'idle') return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '20px',
        right: '20px',
        backgroundColor: '#1e293b',
        color: 'white',
        padding: '12px 20px',
        borderRadius: '8px',
        boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
        zIndex: 9999,
        fontSize: '14px',
        minWidth: '200px'
      }}
    >
      <div style={{ fontWeight: '600', marginBottom: '4px' }}>
        {progress.status === 'processing' && '⏳ Processing...'}
        {progress.status === 'completed' && '✅ Completed'}
        {progress.status === 'error' && '❌ Error'}
      </div>
      <div style={{ fontSize: '12px', opacity: 0.9 }}>
        {progress.message || `${progress.processed}/${progress.total}`}
      </div>
    </div>
  );
};

export default SyncProgress;
