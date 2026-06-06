import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getActivityLog } from '@/services/api';
import './ActivityLog.css';

const ICONS = {
  SYNC_START: '🔄', CALL_FETCH: '📋', CALL_PROCESS: '📞',
  TRANSCRIPTION: '🎤', QUALITY: '✅', OBJECTION: '🔍',
  PHASE2: '🧠', ERROR: '❌', SYNC_END: '🏁',
};

const toTashkent = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  // UTC+5
  const tashkent = new Date(d.getTime() + 5 * 60 * 60 * 1000);
  return tashkent.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' });
};

const ActivityLog = () => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [events, setEvents] = useState([]);
  const [hasNew, setHasNew] = useState(false);
  const [lastId, setLastId] = useState(0);

  useEffect(() => {
    if (!open) return;
    const fetch = async () => {
      try {
        const data = await getActivityLog(50);
        if (Array.isArray(data)) {
          setEvents(data);
          if (data.length > 0 && data[0].id > lastId) {
            setLastId(data[0].id);
          }
        }
      } catch {}
    };
    fetch();
    const interval = setInterval(fetch, 12000);
    return () => clearInterval(interval);
  }, [open]);

  // Poll for new events even when closed (for badge)
  useEffect(() => {
    if (open) { setHasNew(false); return; }
    const check = async () => {
      try {
        const data = await getActivityLog(1);
        if (Array.isArray(data) && data.length > 0 && data[0].id > lastId) {
          setHasNew(true);
        }
      } catch {}
    };
    const interval = setInterval(check, 15000);
    return () => clearInterval(interval);
  }, [open, lastId]);

  const formatMessage = (event) => {
    const d = event.details || {};
    const msg = event.message;
    if (msg && msg.startsWith('activityLog.')) {
      return t(msg, d);
    }
    return msg;
  };

  return (
    <>
      {/* Floating button — right side */}
      <button
        className={`activity-log-button ${hasNew ? 'activity-log-button--new' : ''}`}
        onClick={() => { setOpen(v => !v); setHasNew(false); }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
          <polyline points="10 9 9 9 8 9" />
        </svg>
        {hasNew && <span className="activity-log-badge" />}
      </button>

      {/* Panel */}
      {open && (
        <div className="activity-log-panel">
          <div className="activity-log-header">
            <div className="d-flex align-items-center gap-2">
              <span className="activity-log-dot" />
              <span className="activity-log-title">{t('activityLog.title')}</span>
            </div>
            <div className="d-flex align-items-center gap-2">
              <span className="activity-log-count">{events.length} {t('activityLog.events')}</span>
              <button className="activity-log-close" onClick={() => setOpen(false)}>×</button>
            </div>
          </div>
          <div className="activity-log-body">
            {events.length === 0 ? (
              <div className="activity-log-empty">{t('activityLog.noEvents')}</div>
            ) : (
              events.map((e) => (
                <div key={e.id} className={`activity-log-item ${e.event_type === 'ERROR' ? 'activity-log-item--error' : ''}`}>
                  <span className="activity-log-time">{toTashkent(e.created_at)}</span>
                  <span className="activity-log-icon">{ICONS[e.event_type] || '📝'}</span>
                  <span className="activity-log-msg">{formatMessage(e)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </>
  );
};

export default ActivityLog;
