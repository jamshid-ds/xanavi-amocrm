import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { getTrainingDetail, startTraining, completeTraining } from '../../api/operator';
import { Icon } from '@iconify/react';
import { toast } from 'react-toastify';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import './TrainingSession.scss';

// Resolve relative /api/ media paths to absolute URLs (cross-origin learning portal)
const _API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000/api').replace(/\/api$/, '');
const getMediaUrl = (u) => (u && typeof u === 'string' && u.startsWith('/api/')) ? _API_BASE + u : u;

// ── Block config ──────────────────────────────────────────────
const BLOCK_META = {
  video:       { icon: 'solar:videocamera-record-bold',  color: 'blue',   label: 'video' },
  audio:       { icon: 'solar:music-note-2-bold',        color: 'purple', label: 'audio' },
  text:        { icon: 'solar:document-text-bold',        color: 'amber',  label: 'text' },
  infographic: { icon: 'solar:chart-square-bold',         color: 'teal',   label: 'infographic' },
  checklist:   { icon: 'solar:checklist-minimalistic-bold', color: 'green',  label: 'checklist' },
  phrases:     { icon: 'solar:chat-round-dots-bold',      color: 'indigo', label: 'phrases' },
};

const PHRASE_COLORS = ['blue', 'green', 'purple'];

function estimateReadTime(block, t) {
  if (block.type === 'video') return '3:00';
  if (block.type === 'audio') return '2:00';
  if (block.type === 'text') {
    const words = (block.content || '').split(/\s+/).length;
    const mins = Math.max(1, Math.ceil(words / 200));
    return `${mins} ${t('min')}`;
  }
  if (block.type === 'infographic') return `${(block.steps || []).length} ${t('ts_steps')}`;
  if (block.type === 'checklist') return `${(block.items || []).length} ${t('ts_items')}`;
  if (block.type === 'phrases') return `${(block.items || []).length} ${t('ts_phrases')}`;
  return '';
}

// ── Main component ────────────────────────────────────────────
export default function TrainingSession() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [training, setTraining] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [activeBlock, setActiveBlock] = useState(0);
  const [completedBlocks, setCompletedBlocks] = useState(new Set());
  const [checkedItems, setCheckedItems] = useState({});
  const [audioPlaying, setAudioPlaying] = useState(null);
  // { [idx]: { current: number, duration: number } }
  const [audioState, setAudioState] = useState({});

  const blockRefs = useRef([]);
  const sidebarRef = useRef(null);
  const audioRefs = useRef({});

  const toggleAudio = (idx) => {
    const audio = audioRefs.current[idx];
    if (!audio) return;
    if (audio.paused) {
      Object.entries(audioRefs.current).forEach(([k, a]) => {
        if (parseInt(k) !== idx && a && !a.paused) a.pause();
      });
      audio.play();
      setAudioPlaying(idx);
    } else {
      audio.pause();
      setAudioPlaying(null);
    }
  };

  const updateAudioState = (idx, audio) => {
    if (!audio) return;
    setAudioState(prev => ({
      ...prev,
      [idx]: {
        current: audio.currentTime || 0,
        duration: audio.duration || 0,
      },
    }));
  };

  const seekAudio = (idx, e) => {
    const audio = audioRefs.current[idx];
    if (!audio || !audio.duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * audio.duration;
    updateAudioState(idx, audio);
  };

  const formatTime = (sec) => {
    if (!sec || !isFinite(sec)) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  // ── Data loading ──
  const load = useCallback(() => {
    getTrainingDetail(id)
      .then(setTraining)
      .catch(() => navigate('/hub'))
      .finally(() => setLoading(false));
  }, [id, navigate]);

  useEffect(() => { load(); }, [load]);

  // ── Prepare content blocks (inject audio_url if needed) ──
  const blocks = useMemo(() => {
    if (!training) return [];
    const raw = [...(training.content_blocks || [])];
    if (training.audio_url && !raw.some(b => b.type === 'audio')) {
      raw.unshift({
        type: 'audio',
        title: t('audio'),
        url: training.audio_url,
      });
    }
    return raw;
  }, [training, t]);

  // ── Scroll to block ──
  const scrollToBlock = useCallback((index) => {
    setActiveBlock(index);
    blockRefs.current[index]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  // ── Mark block completed when scrolling past ──
  useEffect(() => {
    if (!blocks.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const idx = Number(entry.target.dataset.blockIndex);
            if (!isNaN(idx)) {
              setActiveBlock(idx);
              setCompletedBlocks((prev) => {
                const next = new Set(prev);
                next.add(idx);
                return next;
              });
            }
          }
        });
      },
      { rootMargin: '-20% 0px -60% 0px', threshold: 0 }
    );
    blockRefs.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, [blocks.length]);

  // ── Progress ──
  const progress = blocks.length > 0
    ? Math.round((completedBlocks.size / blocks.length) * 100)
    : 0;

  // ── Actions ──
  const handleStart = async () => {
    setActionLoading(true);
    try {
      await startTraining(id);
      toast.success(t('training_started'));
      load();
    } catch { toast.error(t('error')); }
    finally { setActionLoading(false); }
  };

  const handleComplete = async () => {
    setActionLoading(true);
    try {
      await completeTraining(id);
      toast.success(t('training_completed'));
      load();
    } catch { toast.error(t('error')); }
    finally { setActionLoading(false); }
  };

  // ── Checklist toggle ──
  const toggleCheck = (blockIdx, itemIdx) => {
    setCheckedItems((prev) => {
      const key = `${blockIdx}-${itemIdx}`;
      const next = { ...prev };
      next[key] = !next[key];
      return next;
    });
  };

  // ── Prev / Next ──
  const goPrev = () => activeBlock > 0 && scrollToBlock(activeBlock - 1);
  const goNext = () => activeBlock < blocks.length - 1 && scrollToBlock(activeBlock + 1);

  // ── Loading / empty ──
  if (loading) return <LoadingSpinner />;
  if (!training) return null;

  const status = training.my_status;

  return (
    <div className="ts">
      {/* ── Breadcrumbs ── */}
      <nav className="ts__breadcrumbs">
        <button className="ts__crumb" onClick={() => navigate('/hub')}>
          <Icon icon="solar:home-2-bold" width={14} />
          {t('dashboard')}
        </button>
        <Icon icon="solar:alt-arrow-right-linear" width={14} className="ts__crumb-sep" />
        <button className="ts__crumb" onClick={() => navigate('/hub')}>
          {t('my_trainings')}
        </button>
        <Icon icon="solar:alt-arrow-right-linear" width={14} className="ts__crumb-sep" />
        <span className="ts__crumb ts__crumb--active">{training.training_name}</span>
      </nav>

      {/* ── Header ── */}
      <header className="ts__header">
        <div className="ts__header-body">
          <h1 className="ts__title">{training.training_name}</h1>
          {training.description && (
            <p className="ts__desc">{training.description}</p>
          )}
          <div className="ts__meta">
            <span className={`status-badge ${status}`}>{t(status)}</span>
            <span className="ts__meta-item">
              <Icon icon="solar:clock-circle-bold" width={14} />
              {training.duration_minutes} {t('min')}
            </span>
            <span className="ts__meta-item">
              <Icon icon="solar:layers-bold" width={14} />
              {blocks.length} {t('blocks_count')}
            </span>
          </div>
        </div>
        <div className="ts__header-actions">
          {status === 'pending' && (
            <button className="btn btn-primary" onClick={handleStart} disabled={actionLoading}>
              <Icon icon="solar:play-bold" width={16} />
              {t('start_training')}
            </button>
          )}
          {status === 'completed' && (
            <span className="ts__completed-badge">
              <Icon icon="solar:verified-check-bold" width={22} />
              {t('completed')}
            </span>
          )}
        </div>
      </header>

      {/* ── Main layout ── */}
      <div className="ts__layout">
        {/* LEFT — Content blocks */}
        <main className="ts__content">
          {blocks.length === 0 && (
            <div className="ts__empty-state" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary, #666)' }}>
              <Icon icon="solar:document-text-outline" width={48} style={{ opacity: 0.4, marginBottom: '1rem', display: 'block', margin: '0 auto 1rem' }} />
              <h3 style={{ marginBottom: '0.5rem' }}>{t('no_content_title') || 'Kontent hali tayyor emas'}</h3>
              <p>{t('no_content_desc') || 'Trening materiallari tayyorlanmoqda. Iltimos, keyinroq qaytib keling.'}</p>
            </div>
          )}
          {blocks.map((block, i) => {
            const meta = BLOCK_META[block.type] || BLOCK_META.text;
            const isActive = activeBlock === i;
            const isCompleted = completedBlocks.has(i);
            return (
              <section
                key={i}
                ref={(el) => (blockRefs.current[i] = el)}
                data-block-index={i}
                className={`ts__block ${isActive ? 'ts__block--active' : ''}`}
                id={`block-${i}`}
              >
                {/* Block header */}
                <div className="ts__block-head">
                  <div className={`ts__block-icon ts__block-icon--${meta.color}`}>
                    <Icon icon={meta.icon} width={18} />
                  </div>
                  <div className="ts__block-head-info">
                    <span className="ts__block-type">{t(meta.label)}</span>
                    {block.title && <h3 className="ts__block-title">{block.title}</h3>}
                  </div>
                  <div className="ts__block-head-right">
                    <span className="ts__block-estimate">{estimateReadTime(block, t)}</span>
                    {isCompleted && (
                      <span className="ts__block-check">
                        <Icon icon="solar:check-circle-bold" width={18} />
                      </span>
                    )}
                  </div>
                </div>

                {/* Block body */}
                <div className="ts__block-body">
                  {/* VIDEO */}
                  {block.type === 'video' && (
                    <div className="ts__video">
                      {block.url ? (
                        <video controls src={getMediaUrl(block.url)} className="ts__video-player" />
                      ) : (
                        <div className="ts__video-placeholder">
                          <div className="ts__video-play">
                            <Icon icon="solar:play-bold" width={32} />
                          </div>
                          <span className="ts__video-duration">3:00</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* AUDIO */}
                  {block.type === 'audio' && block.url && (() => {
                    const st = audioState[i] || { current: 0, duration: 0 };
                    const progress = st.duration > 0 ? (st.current / st.duration) * 100 : 0;
                    return (
                      <div className="ts__audio">
                        <button
                          className="ts__audio-play"
                          onClick={() => toggleAudio(i)}
                        >
                          <Icon
                            icon={audioPlaying === i ? 'solar:pause-bold' : 'solar:play-bold'}
                            width={20}
                          />
                        </button>
                        <div className="ts__audio-track">
                          <div
                            className="ts__audio-wave"
                            onClick={(e) => seekAudio(i, e)}
                            style={{ cursor: 'pointer', position: 'relative' }}
                          >
                            {Array.from({ length: 40 }).map((_, j) => {
                              const barProgress = (j / 40) * 100;
                              const filled = barProgress <= progress;
                              return (
                                <span
                                  key={j}
                                  className="ts__audio-bar"
                                  style={{
                                    height: `${30 + ((j * 7) % 50)}%`,
                                    background: filled ? '#a78bfa' : 'rgba(167, 139, 250, 0.3)',
                                    transition: 'background 0.1s',
                                  }}
                                />
                              );
                            })}
                          </div>
                          <div className="ts__audio-time" style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: 11,
                            color: '#9ca3af',
                            marginTop: 6,
                            fontVariantNumeric: 'tabular-nums',
                          }}>
                            <span>{formatTime(st.current)}</span>
                            <span>{formatTime(st.duration)}</span>
                          </div>
                          <audio
                            ref={(el) => { audioRefs.current[i] = el; }}
                            src={getMediaUrl(block.url)}
                            onLoadedMetadata={(e) => updateAudioState(i, e.target)}
                            onTimeUpdate={(e) => updateAudioState(i, e.target)}
                            onEnded={() => { setAudioPlaying(null); }}
                            onPause={() => { if (audioPlaying === i) setAudioPlaying(null); }}
                            onPlay={() => setAudioPlaying(i)}
                            style={{ display: 'none' }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* TEXT */}
                  {block.type === 'text' && (
                    <div className="ts__text-content">
                      {(block.content || '').split('\n\n').map((para, pi) => (
                        <p key={pi}>{para}</p>
                      ))}
                    </div>
                  )}

                  {/* INFOGRAPHIC */}
                  {block.type === 'infographic' && block.steps && (
                    <div className="ts__infographic">
                      {block.steps.map((step, si) => (
                        <div key={si} className="ts__step-card">
                          <div className="ts__step-num">{step.num || si + 1}</div>
                          <h4 className="ts__step-title">{step.title}</h4>
                          <p className="ts__step-desc">{step.desc}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* CHECKLIST */}
                  {block.type === 'checklist' && block.items && (
                    <ul className="ts__checklist">
                      {block.items.map((item, ci) => {
                        const isChecked = !!checkedItems[`${i}-${ci}`];
                        return (
                          <li
                            key={ci}
                            className={`ts__check-item ${isChecked ? 'ts__check-item--done' : ''}`}
                            onClick={() => toggleCheck(i, ci)}
                          >
                            <span className="ts__check-box">
                              {isChecked && <Icon icon="solar:check-read-bold" width={14} />}
                            </span>
                            <span className="ts__check-label">{item}</span>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {/* PHRASES */}
                  {block.type === 'phrases' && block.items && (
                    <div className="ts__phrases">
                      {block.items.map((phrase, pi) => (
                        <div
                          key={pi}
                          className={`ts__phrase ts__phrase--${PHRASE_COLORS[pi % PHRASE_COLORS.length]}`}
                        >
                          <div className="ts__phrase-label">{phrase.label || `#${pi + 1}`}</div>
                          <div className="ts__phrase-text">{phrase.text}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            );
          })}

          {/* ── Bottom navigation ── */}
          {blocks.length > 1 && (
            <div className="ts__bottom-nav">
              <button
                className="btn btn-secondary"
                onClick={goPrev}
                disabled={activeBlock === 0}
              >
                <Icon icon="solar:arrow-left-bold" width={16} />
                {t('prev_block')}
              </button>
              <span className="ts__bottom-nav-label">
                {activeBlock + 1} / {blocks.length}
              </span>
              <button
                className="btn btn-secondary"
                onClick={goNext}
                disabled={activeBlock === blocks.length - 1}
              >
                {t('next_block')}
                <Icon icon="solar:arrow-right-bold" width={16} />
              </button>
            </div>
          )}
        </main>

        {/* RIGHT — Sidebar */}
        <aside className="ts__sidebar" ref={sidebarRef}>
          <div className="ts__sidebar-inner">
            {/* Progress */}
            <div className="ts__sidebar-section">
              <div className="ts__progress-header">
                <span className="ts__progress-label">{t('progress')}</span>
                <span className="ts__progress-pct">{progress}%</span>
              </div>
              <div className="ts__progress-bar">
                <div
                  className="ts__progress-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="ts__progress-meta">
                <Icon icon="solar:clock-circle-bold" width={14} />
                <span>{training.duration_minutes} {t('min')} {t('estimated_time')}</span>
              </div>
            </div>

            {/* Block navigation */}
            <div className="ts__sidebar-section">
              <h4 className="ts__sidebar-title">{t('content_blocks')}</h4>
              <ul className="ts__nav-list">
                {blocks.map((block, i) => {
                  const meta = BLOCK_META[block.type] || BLOCK_META.text;
                  const isActive = activeBlock === i;
                  const isDone = completedBlocks.has(i);
                  return (
                    <li
                      key={i}
                      className={`ts__nav-item ${isActive ? 'ts__nav-item--active' : ''} ${isDone ? 'ts__nav-item--done' : ''}`}
                      onClick={() => scrollToBlock(i)}
                    >
                      <span className={`ts__nav-icon ts__nav-icon--${meta.color}`}>
                        <Icon icon={meta.icon} width={14} />
                      </span>
                      <span className="ts__nav-label">
                        {block.title || t(meta.label)}
                      </span>
                      <span className="ts__nav-status">
                        {isDone ? (
                          <Icon icon="solar:check-circle-bold" width={16} className="ts__nav-check" />
                        ) : (
                          <span className="ts__nav-dot" />
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Actions */}
            <div className="ts__sidebar-actions">
              {status === 'in_progress' && (
                <button
                  className="btn btn-primary ts__sidebar-btn"
                  onClick={handleComplete}
                  disabled={actionLoading}
                >
                  <Icon icon="solar:check-circle-bold" width={18} />
                  {t('complete_training')}
                </button>
              )}
              <button
                className="btn btn-primary ts__sidebar-btn ts__sidebar-btn--practice"
                onClick={() => navigate(`/training/${id}/practice`)}
              >
                <Icon icon="solar:chat-round-dots-bold" width={18} />
                {t('practice_with_ai')}
              </button>
              <div className="ts__sidebar-ghost-row">
                <button className="btn btn-ghost btn-sm">
                  <Icon icon="solar:download-minimalistic-bold" width={16} />
                  {t('download')}
                </button>
                <button className="btn btn-ghost btn-sm">
                  <Icon icon="solar:restart-bold" width={16} />
                  {t('reset_progress')}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
