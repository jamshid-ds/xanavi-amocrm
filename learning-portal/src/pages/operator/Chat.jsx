import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import { getTrainingDetail, sendChatMessage, evaluateChat } from '../../api/operator';
import i18n from '../../i18n';
import './Chat.scss';

// ---------------------------------------------------------------------------
// Fallback keyword-based response system (used when API is unavailable)
// Multi-language: triggers cover ru/uz/en, responses per language
// ---------------------------------------------------------------------------
const FALLBACK_RESPONSES = [
  {
    triggers: ['понимаю', 'слышу', 'вижу', 'ясно', 'tushunaman', 'ko\'ryapman', 'understand', 'see', 'hear'],
    response: {
      ru: 'Понимание — это хорошо, но оно не решит нашу проблему. Нам нужны конкретные результаты. Что именно вы можете предложить такого, чего нет у конкурентов?',
      uz: "Tushunish yaxshi, lekin bu bizning muammomizni hal qilmaydi. Bizga aniq natijalar kerak. Raqobatchilardan qanday farq qilasiz?",
      en: "Understanding alone won't solve our problem. We need concrete results. What exactly can you offer that competitors can't?",
    },
    scoreUpdate: { listening: 8 },
  },
  {
    triggers: ['расскажите', 'объясните', 'конкретно', 'какой', 'почему', 'как', 'gapirib', 'tushuntiring', 'qanday', 'nima uchun', 'tell me', 'explain', 'specifically'],
    response: {
      ru: 'Хороший вопрос. Мы пробовали похожее решение полгода назад — не сработало. Внедрение затянулось, а ROI был под вопросом.',
      uz: "Yaxshi savol. Biz yarim yil oldin shunga o'xshash yechimni sinab ko'rgan edik — ishlamadi. Joriy etish cho'zildi va ROI savollar ostida edi.",
      en: "Good question. We tried a similar solution 6 months ago and it didn't work out. Implementation took too long and ROI was questionable.",
    },
    scoreUpdate: { questions: 10 },
  },
  {
    triggers: ['экономия', 'увеличит', 'снизит', 'улучшит', 'выгода', 'результат', 'roi', 'преимущество', 'tejash', 'oshirish', 'foyda', 'natija', 'save', 'increase', 'benefit', 'value'],
    response: {
      ru: 'На бумаге цифры впечатляют. Но откуда мне знать, что это сработает именно в нашей отрасли? Мы не типичная компания.',
      uz: "Raqamlar qog'ozda ta'sirli. Lekin bu bizning sohamizda ishlashini qayerdan bilaman? Biz oddiy kompaniya emasmiz.",
      en: "Those numbers look impressive on paper. But how do I know this will work for our specific industry? We're not a typical company.",
    },
    scoreUpdate: { value: 12 },
  },
  {
    triggers: ['встреча', 'звонок', 'демо', 'пилот', 'попробовать', 'следующий шаг', 'uchrashuv', 'demo', 'sinab', 'keyingi qadam', 'meet', 'call', 'demo', 'pilot', 'next step'],
    response: {
      ru: 'Демо стоит рассмотреть. Но мне нужно подключить нашего CTO, а это будет сложно организовать в этом месяце.',
      uz: "Demo ko'rib chiqishga arziydi. Lekin men CTO ni ham jalb qilishim kerak, va bu oyda uni tashkil qilish qiyin bo'ladi.",
      en: "A demo might be worth considering. But I'd need to involve our CTO and that's going to be difficult to arrange this month.",
    },
    scoreUpdate: { closing: 10 },
  },
  {
    triggers: ['цена', 'стоимость', 'дорого', 'бюджет', 'narx', 'qimmat', 'byudjet', 'price', 'cost', 'expensive', 'budget'],
    response: {
      ru: 'Именно! Наш бюджет и так на пределе в этом квартале. Я не могу обосновать ещё одну статью расходов без гарантированных результатов.',
      uz: "Aynan shu! Bizning byudjetimiz bu chorakda allaqachon chegarada. Kafolatlangan natijalarsiz yana bir xarajatni asoslash qiyin.",
      en: "That's exactly the issue. Our budget is already stretched thin this quarter. I can't justify another expense without guaranteed results.",
    },
    scoreUpdate: { listening: 4, value: 5 },
  },
  {
    triggers: ['конкурент', 'альтернатив', 'сравнен', 'raqobat', 'muqobil', 'solishtir', 'competitor', 'alternative', 'compare'],
    response: {
      ru: 'Мы рассматриваем несколько вариантов. Ваш основной конкурент предложил цену ниже. Чем ваше решение стоит такой надбавки?',
      uz: "Biz bir nechta variantni ko'rib chiqyapmiz. Sizning asosiy raqobatingiz pastroq narx taklif qildi. Sizning yechimingiz nima bilan afzal?",
      en: "We've been looking at several options. Your main competitor offered a lower price. What makes your solution worth the premium?",
    },
    scoreUpdate: { questions: 6, value: 4 },
  },
];

const FALLBACK_DEFAULT = {
  response: {
    ru: 'Не уверен, что это отвечает на мою озабоченность. Нас больше всего беспокоят сроки внедрения и интеграция с нашими текущими системами.',
    uz: "Mening tashvishimga javob berganingizga ishonchim komil emas. Bizni ko'proq joriy etish muddatlari va mavjud tizimlarimiz bilan integratsiya tashvishlantiradi.",
    en: "I'm not sure that addresses my concern. We're really struggling with implementation timelines and integration with our existing systems.",
  },
  scoreUpdate: {},
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getBarColor(pct) {
  if (pct >= 70) return 'green';
  if (pct >= 40) return 'blue';
  return 'amber';
}

function matchFallback(text, lang = 'ru') {
  const lower = text.toLowerCase();
  for (const entry of FALLBACK_RESPONSES) {
    if (entry.triggers.some(t => lower.includes(t))) {
      return { response: entry.response[lang] || entry.response.ru, scoreUpdate: entry.scoreUpdate };
    }
  }
  return { response: FALLBACK_DEFAULT.response[lang] || FALLBACK_DEFAULT.response.ru, scoreUpdate: FALLBACK_DEFAULT.scoreUpdate };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function Chat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();

  // ---------------------------------------------------------------------------
  // Translated constants (must be inside component where t() is available)
  // ---------------------------------------------------------------------------
  const CRITERIA = useMemo(() => [
    { id: 'listening', name: t('chat_active_listening'), maxScore: 100, icon: 'solar:headphones-round-sound-bold', color: '#2563eb' },
    { id: 'questions', name: t('chat_clarifying_questions'), maxScore: 100, icon: 'solar:chat-round-dots-bold', color: '#8b5cf6' },
    { id: 'value', name: t('chat_value_demonstration'), maxScore: 100, icon: 'solar:star-bold', color: '#22c55e' },
    { id: 'closing', name: t('chat_next_step'), maxScore: 100, icon: 'solar:flag-bold', color: '#f59e0b' },
  ], [t]);

  const PRACTICE_GOALS = useMemo(() => [
    { icon: 'solar:shield-check-bold', text: t('chat_goal_listen') },
    { icon: 'solar:chat-square-like-bold', text: t('chat_goal_questions') },
    { icon: 'solar:medal-ribbons-star-bold', text: t('chat_goal_value') },
    { icon: 'solar:arrow-right-up-bold', text: t('chat_goal_next_step') },
  ], [t]);

  const CLIENT_PERSONA = useMemo(() => ({
    name: t('chat_persona_name'),
    role: t('chat_persona_role'),
    company: t('chat_persona_company'),
    mood: t('chat_persona_mood'),
    avatar: 'D',
  }), [t]);

  const INITIAL_CLIENT_MESSAGE = useMemo(() => ({
    role: 'ai',
    text: t('chat_initial_message'),
  }), [t]);

  function getScoreLabel(score) {
    if (score >= 80) return { text: t('excellent'), cls: 'excellent' };
    if (score >= 60) return { text: t('good'), cls: 'good' };
    return { text: t('needs_practice'), cls: 'needs-practice' };
  }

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
        setHintText(t('chat_hint_text'));
      }, 12000);
      return () => clearTimeout(timer);
    }
    setHintVisible(false);
  }, [messages.length, completed, t]);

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

      const data = await sendChatMessage(id, text, sessionId, i18n.language);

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
      const match = matchFallback(text, i18n.language);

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
  }, [input, sending, completed, id, sessionId, useFallback, CRITERIA]);

  // ---- Finish session ----
  const handleFinish = useCallback(async () => {
    if (completed) return;
    setEvaluating(true);
    clearInterval(timerRef.current);

    try {
      if (useFallback || !sessionId) throw new Error('using fallback');
      const data = await evaluateChat(id, sessionId, i18n.language);
      setResults({
        totalScore: data.total_score,
        criteriaScores: data.criteria_scores || scores,
        recommendations: data.recommendations || [],
      });
    } catch {
      // Fallback results
      const recs = [];
      if (scores.listening < 15) recs.push(t('chat_rec_listening'));
      if (scores.questions < 15) recs.push(t('chat_rec_questions'));
      if (scores.value < 20) recs.push(t('chat_rec_value'));
      if (scores.closing < 12) recs.push(t('chat_rec_closing'));
      if (recs.length === 0) recs.push(t('chat_rec_great'));

      setResults({
        totalScore,
        criteriaScores: scores,
        recommendations: recs,
      });
    }

    setCompleted(true);
    setEvaluating(false);
  }, [completed, id, sessionId, scores, totalScore, useFallback, t]);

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

            <h1 className="results-title">{t('session_complete')}</h1>
            <div className={`results-label ${label.cls}`}>{label.text}</div>

            {/* Score + time */}
            <div className="results-stats">
              <div className="results-stat">
                <span className="results-stat__value">{results.totalScore}</span>
                <span className="results-stat__label">/ 100 {t('chat_points')}</span>
              </div>
              <div className="results-stat">
                <Icon icon="solar:clock-circle-bold" width={18} />
                <span className="results-stat__value">{formatTime(elapsed)}</span>
                <span className="results-stat__label">{t('chat_elapsed')}</span>
              </div>
            </div>

            {/* Criteria breakdown */}
            <div className="results-criteria">
              <h3>{t('score_details')}</h3>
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
                  {t('ai_recommendations')}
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
                {t('back_to_materials')}
              </button>
              <button className="btn btn-primary" onClick={handleRetry}>
                <Icon icon="solar:refresh-bold" width={16} />
                {t('try_again')}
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
            <span>{t('practice_with_ai')}</span>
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
                {t('chat_evaluating')}
              </>
            ) : (
              <>
                <Icon icon="solar:flag-bold" width={14} />
                {t('finish')}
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
                {msg.role === 'ai' && <div className="chat-bubble__label">{t('client')}</div>}
                {msg.role === 'user' && <div className="chat-bubble__label">{t('chat_you')}</div>}
                <div className="chat-bubble__text">{msg.text}</div>
              </div>
            ))}

            {/* Typing indicator */}
            {typing && (
              <div className="chat-bubble chat-bubble--ai">
                <div className="chat-bubble__label">{t('client')}</div>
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
                  <strong>{t('chat_hint_prefix')}</strong> {hintText}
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
                placeholder={t('enter_response')}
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
              {t('practice_goals')}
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
              {t('current_scores')}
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
              <span className="chat-total-score__label">{t('chat_total')}</span>
              <span className="chat-total-score__value">{totalScore}<small>/100</small></span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
