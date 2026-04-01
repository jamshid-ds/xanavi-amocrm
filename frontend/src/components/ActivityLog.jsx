import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getActivityLog } from '@/services/api';

const ICONS = {
  SYNC_START: '🔄',
  CALL_FETCH: '📋',
  CALL_PROCESS: '📞',
  TRANSCRIPTION: '🎤',
  QUALITY: '✅',
  OBJECTION: '🔍',
  PHASE2: '🧠',
  ERROR: '❌',
  SYNC_END: '🏁',
};

const ActivityLog = () => {
  const { t } = useTranslation();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch = async () => {
      try {
        const data = await getActivityLog(50);
        setEvents(Array.isArray(data) ? data : []);
      } catch {
        // silent
      } finally {
        setLoading(false);
      }
    };

    fetch();
    const interval = setInterval(fetch, 3000);
    return () => clearInterval(interval);
  }, []);

  const formatTime = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const formatMessage = (event) => {
    const d = event.details || {};
    const msg = event.message;

    // Translate i18n keys with interpolation
    if (msg.startsWith('activityLog.')) {
      return t(msg, d);
    }
    return msg;
  };

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div className="card-header d-flex align-items-center justify-content-between" style={{ padding: '10px 16px' }}>
        <div className="d-flex align-items-center gap-2">
          <span style={{
            width: 8, height: 8, borderRadius: '50%',
            background: events.length > 0 ? '#22c55e' : '#64748b',
            display: 'inline-block',
            boxShadow: events.length > 0 ? '0 0 6px #22c55e' : 'none'
          }} />
          <span style={{ fontWeight: 600, fontSize: 13 }}>{t('activityLog.title')}</span>
        </div>
        <span style={{ fontSize: 11, color: '#888' }}>{events.length} {t('activityLog.events')}</span>
      </div>
      <div className="card-body p-0" style={{ maxHeight: 280, overflowY: 'auto' }}>
        {loading ? (
          <div style={{ padding: 16, textAlign: 'center', color: '#888', fontSize: 12 }}>
            {t('common.loading')}
          </div>
        ) : events.length === 0 ? (
          <div style={{ padding: 16, textAlign: 'center', color: '#888', fontSize: 12 }}>
            {t('activityLog.noEvents')}
          </div>
        ) : (
          <div style={{ fontSize: 12 }}>
            {events.map((e) => (
              <div key={e.id} style={{
                display: 'flex', alignItems: 'flex-start', gap: 8,
                padding: '6px 14px', borderBottom: '1px solid rgba(255,255,255,0.04)',
              }}>
                <span style={{ flexShrink: 0, width: 55, color: '#888', fontSize: 11, paddingTop: 1 }}>
                  {formatTime(e.created_at)}
                </span>
                <span style={{ flexShrink: 0 }}>{ICONS[e.event_type] || '📝'}</span>
                <span style={{ color: e.event_type === 'ERROR' ? '#ef4444' : '#d1d5db' }}>
                  {formatMessage(e)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ActivityLog;
