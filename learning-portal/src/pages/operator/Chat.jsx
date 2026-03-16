import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { getTrainingDetail, sendChatMessage, evaluateChat } from '../../api/operator';
import './Chat.scss';

// ---------------------------------------------------------------------------
// Scoring criteria
// ---------------------------------------------------------------------------
const CRITERIA = [
  { id: 'listening', name: 'Active Listening', maxScore: 25, icon: 'solar:headphones-round-sound-bold', color: '#2563eb' },
  { id: 'questions', name: 'Clarifying Questions', maxScore: 25, icon: 'solar:chat-round-dots-bold', color: '#8b5cf6' },
  { id: 'value', name: 'Value Demonstration', maxScore: 30, icon: 'solar:star-bold', color: '#22c55e' },
  { id: 'closing', name: 'Next Step', maxScore: 20, icon: 'solar:flag-bold', color: '#f59e0b' },
];

// ---------------------------------------------------------------------------
// Practice goals shown in sidebar
// ---------------------------------------------------------------------------
const PRACTICE_GOALS = [
  { icon: 'solar:shield-check-bold', text: 'Listen and acknowledge the objection' },
  { icon: 'solar:chat-square-like-bold', text: 'Ask clarifying questions' },
  { icon: 'solar:medal-ribbons-star-bold', text: 'Demonstrate product value' },
  { icon: 'solar:arrow-right-up-bold', text: 'Propose a concrete next step' },
];

// ---------------------------------------------------------------------------
// Fallback keyword-based response system (used when API is unavailable)
// ---------------------------------------------------------------------------
const FALLBACK_RESPONSES = [
  {
    triggers: ['understand', 'see', 'hear you', 'get it', 'makes sense', 'ponimay', 'ponimayu'],
    response: "Understanding alone won't solve our problem. We need concrete results, not sympathy. What exactly can you offer that your competitors can't?",
    scoreUpdate: { listening: 8 },
  },
  {
    triggers: ['tell me more', 'could you explain', 'what exactly', 'specifically', 'which', 'how do you', 'pochemu', 'kakoy'],
    response: "Good question. We tried a similar solution 6 months ago and it didn't work out. The implementation took too long and the ROI was questionable.",
    scoreUpdate: { questions: 10 },
  },
  {
    triggers: ['save', 'increase', 'reduce', 'improve', 'benefit', 'result', 'roi', 'value', 'advantage'],
    response: "Those numbers sound impressive on paper. But how do I know this will actually work for our specific industry? We're not a typical company.",
    scoreUpdate: { value: 12 },
  },
  {
    triggers: ['meet', 'call', 'demo', 'schedule', 'next step', 'try', 'pilot', 'test'],
    response: "A demo might be worth considering. But I'd need to involve our CTO and that's going to be difficult to arrange this month.",
    scoreUpdate: { closing: 10 },
  },
  {
    triggers: ['price', 'cost', 'expensive', 'budget', 'afford', 'tsena', 'dorogo'],
    response: "That's exactly the issue. Our budget is already stretched thin this quarter. I can't justify another expense without guaranteed results.",
    scoreUpdate: { listening: 4, value: 5 },
  },
  {
    triggers: ['competitor', 'alternative', 'compare', 'difference', 'better', 'konkurrent'],
    response: "We've been looking at several options. Your main competitor offered a lower price point. What makes your solution worth the premium?",
    scoreUpdate: { questions: 6, value: 4 },
  },
];

const FALLBACK_DEFAULT = {
  response: "I'm not sure that addresses my concern. We're really struggling with implementation timelines and integration with our existing systems.",
  scoreUpdate: {},
};

const INITIAL_CLIENT_MESSAGE = {
  role: 'ai',
  text: "Hi. We received your proposal, but honestly, I'm not convinced. We've been working with our current provider for 3 years and switching seems like too much hassle. Why should we even consider your offer?",
};

// ---------------------------------------------------------------------------
// Client persona
// ---------------------------------------------------------------------------
const CLIENT_PERSONA = {
  name: 'Dmitry Volkov',
  role: 'Head of Procurement',
  company: 'TechnoGroup Ltd.',
  mood: 'Skeptical, busy, values data over promises',
  avatar: 'D',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getScoreLabel(score) {
  if (score >= 80) return { text: 'Excellent!', cls: 'excellent' };
  if (score >= 60) return { text: 'Good', cls: 'good' };
  return { text: 'Needs Practice', cls: 'needs-practice' };
}

function getBarColor(pct) {
  if (pct >= 70) return 'green';
  if (pct >= 40) return 'blue';
  return 'amber';
}

function matchFallback(text) {
  const lower = text.toLowerCase();
  for (const entry of FALLBACK_RESPONSES) {
    if (entry.triggers.some(t => lower.includes(t))) return entry;
  }
  return FALLBACK_DEFAULT;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function Chat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();

  // State
  const [training, setTraining] = useState(null);
  const [messages, setMessages] = useState([INITIAL_CLIENT_MESSAGE]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [sessionId, setSessionId] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [scores, setScores] = useState({ listening: 0, questions: 0, value: 0, closing: 0 });
  const [completed, setCompleted] = useState(false);
  const [results, setResults] = useState(null);
  const [evaluating, setEvaluating] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const [hintText, setHintText] = useState('');

  // Refs
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const timerRef = useRef(null);

  // ---- Load training metadata ----
  useEffect(() => {
    getTrainingDetail(id)
      .then(setTraining)
      .catch(() => {});
  }, [id]);

  // ---- Timer ----
  useEffect(() => {
    if (completed) return;
    timerRef.current = setInterval(() => setElapsed(prev => prev + 1), 1000);
    return () => clearInterval(timerRef.current);
  }, [completed]);

  // ---- Auto-scroll ----
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typing]);

  // ---- Show hint after a while of inactivity ----
  useEffect(() => {
    if (messages.length === 1 && !completed) {
      const timer = setTimeout(() => {
        setHintVisible(true);
        setHintText('Try acknowledging the client\'s concern first, then ask a clarifying question about their current provider.');
      }, 12000);
      return () => clearTimeout(timer);
    }
    setHintVisible(false);
  }, [messages.length, completed]);

  // ---- Compute total score ----
  const totalScore = CRITERIA.reduce((sum, c) => sum + Math.min(scores[c.id] || 0, c.maxScore), 0);

  // ---- Send message ----
  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || sending || completed) return;

    setInput('');
    setSending(true);
    setHintVisible(false);

    // Add user message
    setMessages(prev => [...prev, { role: 'user', text }]);

    // Simulate typing
    setTyping(true);

    try {
      if (useFallback) throw new Error('using fallback');

      const data = await sendChatMessage(id, text, sessionId);

      // Store session_id from first response
      if (data.session_id && !sessionId) {
        setSessionId(data.session_id);
      }

      // Update scores from API
      if (data.scores) {
        setScores(prev => {
          const updated = { ...prev };
          for (const [key, val] of Object.entries(data.scores)) {
            if (CRITERIA.find(c => c.id === key)) {
              updated[key] = Math.min(val, CRITERIA.find(c => c.id === key).maxScore);
            }
          }
          return updated;
        });
      }

      // Add AI response
      setTimeout(() => {
        setTyping(false);
        setMessages(prev => [...prev, { role: 'ai', text: data.response }]);
        setSending(false);
      }, 600 + Math.random() * 800);

    } catch {
      // Fallback to keyword matching
      setUseFallback(true);
      const match = matchFallback(text);

      // Update scores from fallback
      if (match.scoreUpdate) {
        setScores(prev => {
          const updated = { ...prev };
          for (const [key, val] of Object.entries(match.scoreUpdate)) {
            const criterion = CRITERIA.find(c => c.id === key);
            if (criterion) {
              updated[key] = Math.min((updated[key] || 0) + val, criterion.maxScore);
            }
          }
          return updated;
        });
      }

      setTimeout(() => {
        setTyping(false);
        setMessages(prev => [...prev, { role: 'ai', text: match.response }]);
        setSending(false);
      }, 1000 + Math.random() * 1000);
    }
  }, [input, sending, completed, id, sessionId, useFallback]);

  // ---- Finish session ----
  const handleFinish = useCallback(async () => {
    if (completed) return;
    setEvaluating(true);
    clearInterval(timerRef.current);

    try {
      if (useFallback || !sessionId) throw new Error('using fallback');
      const data = await evaluateChat(id, sessionId);
      setResults({
        totalScore: data.total_score,
        criteriaScores: data.criteria_scores || scores,
        recommendations: data.recommendations || [],
      });
    } catch {
      // Fallback results
      const recs = [];
      if (scores.listening < 15) recs.push('Practice acknowledging client concerns before presenting solutions.');
      if (scores.questions < 15) recs.push('Ask more open-ended questions to understand the client\'s specific needs.');
      if (scores.value < 20) recs.push('Focus on concrete ROI and measurable benefits for the client\'s business.');
      if (scores.closing < 12) recs.push('Always propose a specific next step with a clear timeline.');
      if (recs.length === 0) recs.push('Great job! Continue practicing to maintain your skills.');

      setResults({
        totalScore,
        criteriaScores: scores,
        recommendations: recs,
      });
    }

    setCompleted(true);
    setEvaluating(false);
  }, [completed, id, sessionId, scores, totalScore, useFallback]);

  // ---- Key handler ----
  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // ---- Try again ----
  const handleRetry = () => {
    setMessages([INITIAL_CLIENT_MESSAGE]);
    setInput('');
    setScores({ listening: 0, questions: 0, value: 0, closing: 0 });
    setCompleted(false);
    setResults(null);
    setSessionId(null);
    setElapsed(0);
    setUseFallback(false);
    setHintVisible(false);
  };

  // ===== RESULTS VIEW =====
  if (completed && results) {
    const label = getScoreLabel(results.totalScore);
    const finalScores = results.criteriaScores || scores;

    return (
      <div className="chat-page chat-page--results">
        <div className="results-container">
          <div className="results-card">
            {/* Award icon */}
            <div className={`results-award ${label.cls}`}>
              <Icon icon="solar:cup-star-bold" width={48} />
            </div>

            <h1 className="results-title">Session Complete!</h1>
            <div className={`results-label ${label.cls}`}>{label.text}</div>

            {/* Score + time */}
            <div className="results-stats">
              <div className="results-stat">
                <span className="results-stat__value">{results.totalScore}</span>
                <span className="results-stat__label">/ 100 points</span>
              </div>
              <div className="results-stat">
                <Icon icon="solar:clock-circle-bold" width={18} />
                <span className="results-stat__value">{formatTime(elapsed)}</span>
                <span className="results-stat__label">elapsed</span>
              </div>
            </div>

            {/* Criteria breakdown */}
            <div className="results-criteria">
              <h3>Score Breakdown</h3>
              {CRITERIA.map(c => {
                const val = Math.min(finalScores[c.id] || 0, c.maxScore);
                const pct = Math.round((val / c.maxScore) * 100);
                return (
                  <div key={c.id} className="results-criterion">
                    <div className="results-criterion__header">
                      <div className="results-criterion__name">
                        <Icon icon={c.icon} width={16} style={{ color: c.color }} />
                        {c.name}
                      </div>
                      <span className="results-criterion__score">{val}/{c.maxScore}</span>
                    </div>
                    <div className="progress-bar">
                      <div
                        className={`progress-fill ${getBarColor(pct)}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Recommendations */}
            {results.recommendations?.length > 0 && (
              <div className="results-recs">
                <h3>
                  <Icon icon="solar:lightbulb-bolt-bold" width={18} />
                  Recommendations
                </h3>
                <ul>
                  {results.recommendations.map((rec, i) => (
                    <li key={i}>
                      <Icon icon="solar:arrow-right-bold" width={14} />
                      {rec}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Actions */}
            <div className="results-actions">
              <button className="btn btn-secondary" onClick={() => navigate(`/training/${id}`)}>
                <Icon icon="solar:arrow-left-bold" width={16} />
                Back to materials
              </button>
              <button className="btn btn-primary" onClick={handleRetry}>
                <Icon icon="solar:refresh-bold" width={16} />
                Try again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== CHAT VIEW =====
  return (
    <div className="chat-page">
      {/* ── Top Bar ── */}
      <div className="chat-topbar">
        <div className="chat-topbar__left">
          <button className="chat-topbar__back" onClick={() => navigate(`/training/${id}`)}>
            <Icon icon="solar:arrow-left-bold" width={18} />
          </button>
          <div className="chat-topbar__info">
            <h1>{training?.training_name || t('training')}</h1>
            <span>Practice with AI</span>
          </div>
        </div>
        <div className="chat-topbar__right">
          <div className="chat-topbar__timer">
            <Icon icon="solar:clock-circle-bold" width={16} />
            {formatTime(elapsed)}
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={handleFinish}
            disabled={evaluating || messages.length < 3}
          >
            {evaluating ? (
              <>
                <span className="chat-spinner" />
                Evaluating...
              </>
            ) : (
              <>
                <Icon icon="solar:flag-bold" width={14} />
                Finish
              </>
            )}
          </button>
        </div>
      </div>

      {/* ── Main area ── */}
      <div className="chat-main">
        {/* LEFT: Chat */}
        <div className="chat-area">
          {/* Persona card */}
          <div className="chat-persona">
            <div className="chat-persona__avatar">{CLIENT_PERSONA.avatar}</div>
            <div className="chat-persona__info">
              <div className="chat-persona__name">{CLIENT_PERSONA.name}</div>
              <div className="chat-persona__role">{CLIENT_PERSONA.role} @ {CLIENT_PERSONA.company}</div>
              <div className="chat-persona__mood">
                <Icon icon="solar:emoji-funny-square-bold" width={14} />
                {CLIENT_PERSONA.mood}
              </div>
            </div>
          </div>

          {/* Messages */}
          <div className="chat-messages">
            {messages.map((msg, i) => (
              <div key={i} className={`chat-bubble chat-bubble--${msg.role}`}>
                {msg.role === 'ai' && <div className="chat-bubble__label">Client</div>}
                {msg.role === 'user' && <div className="chat-bubble__label">You</div>}
                <div className="chat-bubble__text">{msg.text}</div>
              </div>
            ))}

            {/* Typing indicator */}
            {typing && (
              <div className="chat-bubble chat-bubble--ai">
                <div className="chat-bubble__label">Client</div>
                <div className="chat-typing">
                  <span /><span /><span />
                </div>
              </div>
            )}

            {/* Hint */}
            {hintVisible && !typing && (
              <div className="chat-hint">
                <Icon icon="solar:lightbulb-bold" width={18} />
                <div>
                  <strong>Hint:</strong> {hintText}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="chat-input-bar">
            <div className="chat-input-wrap">
              <input
                ref={inputRef}
                type="text"
                className="chat-input"
                placeholder="Enter your response..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={sending || completed}
                autoFocus
              />
              <button
                className="chat-send-btn"
                onClick={handleSend}
                disabled={!input.trim() || sending || completed}
              >
                <Icon icon="solar:plain-bold" width={20} />
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: Sidebar */}
        <div className="chat-sidebar">
          {/* Practice Goals */}
          <div className="chat-sidebar__section">
            <h3 className="chat-sidebar__title">
              <Icon icon="solar:target-bold" width={18} />
              Practice Goals
            </h3>
            <div className="chat-goals">
              {PRACTICE_GOALS.map((goal, i) => {
                const criterion = CRITERIA[i];
                const achieved = criterion && (scores[criterion.id] || 0) > 0;
                return (
                  <div key={i} className={`chat-goal ${achieved ? 'chat-goal--done' : ''}`}>
                    <div className="chat-goal__icon">
                      <Icon icon={goal.icon} width={16} />
                    </div>
                    <span>{goal.text}</span>
                    {achieved && <Icon icon="solar:check-circle-bold" width={16} className="chat-goal__check" />}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Current Scores */}
          <div className="chat-sidebar__section">
            <h3 className="chat-sidebar__title">
              <Icon icon="solar:chart-2-bold" width={18} />
              Current Scores
            </h3>
            <div className="chat-scores">
              {CRITERIA.map(c => {
                const val = Math.min(scores[c.id] || 0, c.maxScore);
                const pct = c.maxScore > 0 ? Math.round((val / c.maxScore) * 100) : 0;
                return (
                  <div key={c.id} className="chat-score-item">
                    <div className="chat-score-item__header">
                      <span className="chat-score-item__name">
                        <Icon icon={c.icon} width={14} style={{ color: c.color }} />
                        {c.name}
                      </span>
                      <span className="chat-score-item__value">{val}/{c.maxScore}</span>
                    </div>
                    <div className="progress-bar sm">
                      <div
                        className={`progress-fill ${getBarColor(pct)}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Total */}
            <div className="chat-total-score">
              <span className="chat-total-score__label">Total</span>
              <span className="chat-total-score__value">{totalScore}<small>/100</small></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
