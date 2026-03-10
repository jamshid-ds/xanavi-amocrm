import { useEffect, useState, useRef } from 'react';
import { getRecordingsStatus } from '@/services/api';

const ProcessingStatus = () => {
  const [data, setData] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [visible, setVisible] = useState(false);
  const hideTimer = useRef(null);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await getRecordingsStatus();
        setData(res);

        if (res.status === 'processing' || res.status === 'pending') {
          setVisible(true);
          if (hideTimer.current) clearTimeout(hideTimer.current);
        } else if (res.status === 'done') {
          setVisible(true);
          if (hideTimer.current) clearTimeout(hideTimer.current);
          hideTimer.current = setTimeout(() => setVisible(false), 8000);
        } else {
          if (!expanded) setVisible(false);
        }
      } catch {
        // ignore
      }
    };

    const interval = setInterval(fetchStatus, 3000);
    fetchStatus();
    return () => {
      clearInterval(interval);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [expanded]);

  if (!visible || !data) return null;

  const isActive = data.status === 'processing' || data.status === 'pending';

  return (
    <>
      <style>{`
        @keyframes processingPulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes processingDot {
          0%, 80%, 100% { transform: scale(0); }
          40% { transform: scale(1); }
        }
        .processing-widget { transition: all 0.3s ease; }
        .processing-widget:hover { transform: translateY(-2px); }
        @media (max-width: 576px) {
          .processing-widget { bottom: 80px !important; right: 12px !important; max-width: calc(100vw - 24px) !important; }
        }
      `}</style>
      <div
        className="processing-widget"
        onClick={() => setExpanded(prev => !prev)}
        style={{
          position: 'fixed',
          bottom: '24px',
          right: '24px',
          zIndex: 2000,
          cursor: 'pointer',
          minWidth: expanded ? '280px' : '180px',
          maxWidth: '320px',
          background: 'linear-gradient(180deg, rgba(26, 31, 44, 0.92) 0%, rgba(26, 31, 44, 0.85) 100%)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '14px',
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35), -1px 1px 2px 0 #283044 inset',
          padding: expanded ? '14px 16px' : '10px 14px',
          color: 'rgba(255, 255, 255, 0.9)',
          fontFamily: '-apple-system, BlinkMacSystemFont, sans-serif',
        }}
      >
        {/* Header row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {/* Status indicator */}
          <div style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: isActive ? '#BEFF1D' : (data.failed > 0 ? '#ff6b6b' : '#4ade80'),
            animation: isActive ? 'processingPulse 1.5s ease-in-out infinite' : 'none',
            flexShrink: 0,
          }} />

          {/* Title */}
          <div style={{ flex: 1, fontSize: '13px', fontWeight: 600 }}>
            {data.status === 'processing' && (
              <>
                Processing
                <span style={{ display: 'inline-flex', gap: '2px', marginLeft: '4px' }}>
                  {[0, 1, 2].map(i => (
                    <span key={i} style={{
                      width: '3px', height: '3px', borderRadius: '50%',
                      backgroundColor: '#BEFF1D', display: 'inline-block',
                      animation: `processingDot 1.4s ease-in-out ${i * 0.16}s infinite`,
                    }} />
                  ))}
                </span>
              </>
            )}
            {data.status === 'pending' && 'Queue ready'}
            {data.status === 'done' && 'Completed'}
            {data.status === 'idle' && 'Idle'}
          </div>

          {/* Counter badge */}
          {(data.pending > 0 || data.processing > 0) && (
            <div style={{
              backgroundColor: 'rgba(190, 255, 29, 0.15)',
              color: '#BEFF1D',
              fontSize: '11px',
              fontWeight: 700,
              padding: '2px 7px',
              borderRadius: '10px',
              lineHeight: '16px',
            }}>
              {data.pending + data.processing}
            </div>
          )}

          {/* Expand arrow */}
          <svg width="12" height="12" viewBox="0 0 12 12" style={{
            opacity: 0.4,
            transform: expanded ? 'rotate(180deg)' : 'rotate(0)',
            transition: 'transform 0.2s',
          }}>
            <path d="M2 4l4 4 4-4" stroke="white" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          </svg>
        </div>

        {/* Current processing */}
        {data.current && (
          <div style={{
            marginTop: '8px',
            fontSize: '11px',
            color: 'rgba(255, 255, 255, 0.6)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}>
            {data.current.name}
          </div>
        )}

        {/* Expanded details */}
        {expanded && (
          <div style={{ marginTop: '10px', borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: '10px' }}>
            {/* Stats row */}
            <div style={{ display: 'flex', gap: '12px', fontSize: '11px', color: 'rgba(255,255,255,0.5)' }}>
              <span>Pending: <b style={{ color: 'rgba(255,255,255,0.8)' }}>{data.pending}</b></span>
              <span>Done: <b style={{ color: '#4ade80' }}>{data.completed}</b></span>
              {data.failed > 0 && <span>Failed: <b style={{ color: '#ff6b6b' }}>{data.failed}</b></span>}
            </div>

            {/* Recent list */}
            {data.recent && data.recent.length > 0 && (
              <div style={{ marginTop: '8px' }}>
                {data.recent.map(r => (
                  <div key={r.id} style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '4px 0',
                    fontSize: '11px',
                    color: 'rgba(255,255,255,0.55)',
                  }}>
                    <span style={{ fontSize: '10px' }}>
                      {r.status === 'completed' ? '✓' : '✗'}
                    </span>
                    <span style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      color: r.status === 'completed' ? 'rgba(255,255,255,0.7)' : '#ff6b6b',
                    }}>
                      {r.name}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
};

export default ProcessingStatus;
