import './ScoreCircle.scss';

export default function ScoreCircle({ score, max = 100, size = 60 }) {
  const pct = max > 0 ? (score / max) * 100 : 0;
  const color = pct >= 70 ? '#4ade80' : pct >= 40 ? '#fbbf24' : '#ff4757';
  const circumference = 2 * Math.PI * 22;
  const offset = circumference - (pct / 100) * circumference;

  return (
    <div className="score-circle" style={{ width: size, height: size }}>
      <svg viewBox="0 0 50 50">
        <circle cx="25" cy="25" r="22" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="3" />
        <circle
          cx="25" cy="25" r="22" fill="none"
          stroke={color} strokeWidth="3" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={offset}
          transform="rotate(-90 25 25)"
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <span className="score-value" style={{ color, fontSize: size * 0.28 }}>
        {Math.round(score)}
      </span>
    </div>
  );
}
