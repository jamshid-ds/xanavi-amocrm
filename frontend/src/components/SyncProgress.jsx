import { useEffect, useState } from 'react';
import httpClient from '@/helpers/httpClient';

const SyncProgress = () => {
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    const fetchProgress = async () => {
      try {
        const res = await httpClient.get('/sync/progress');
        if (res.status !== 'idle' && res.status !== 'completed') {
          setProgress(res);
        } else if (res.status === 'completed') {
          // Show for 3 seconds then hide
          setProgress(res);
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
        bottom: '15px',
        right: '15px',
        backgroundColor: '#1e293b',
        color: 'white',
        padding: '12px 20px',
        borderRadius: '6px',
        boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
        zIndex: 9999,
        fontSize: '10px',
        minWidth: '150px'
      }}
    >
      <div style={{ fontWeight: '600', marginBottom: '3px' }}>
        {progress.status === 'processing' && '⏳ Processing...'}
        {progress.status === 'completed' && '✅ Completed'}
        {progress.status === 'error' && '❌ Error'}
      </div>
      <div style={{ fontSize: '9px', opacity: 0.9 }}>
        {progress.message || `${progress.processed}/${progress.total}`}
      </div>
    </div>
  );
};

export default SyncProgress;
