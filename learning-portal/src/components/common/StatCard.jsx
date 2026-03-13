import { Icon } from '@iconify/react';

const COLOR_MAP = {
  accent:  { color: '#BEFF00', bg: 'rgba(190, 255, 0, 0.12)' },
  cyan:    { color: '#00e5ff', bg: 'rgba(0, 229, 255, 0.12)' },
  green:   { color: '#4ade80', bg: 'rgba(74, 222, 128, 0.12)' },
  yellow:  { color: '#fbbf24', bg: 'rgba(251, 191, 36, 0.12)' },
  red:     { color: '#ff4757', bg: 'rgba(255, 71, 87, 0.12)' },
  purple:  { color: '#a78bfa', bg: 'rgba(167, 139, 250, 0.12)' },
  orange:  { color: '#fb923c', bg: 'rgba(251, 146, 60, 0.12)' },
};

export default function StatCard({ icon, label, value, color = 'accent', suffix = '', badge = null }) {
  const c = COLOR_MAP[color] || COLOR_MAP.accent;

  return (
    <div className={`stat-card ${color}`}>
      <div className="stat-icon" style={{ color: c.color, background: c.bg }}>
        <Icon icon={icon} width={20} />
      </div>
      <div>
        <div className="stat-value">{value}{suffix}</div>
        <div className="stat-label">{label}</div>
        {badge && <div className={`stat-badge ${badge.type}`}>{badge.text}</div>}
      </div>
    </div>
  );
}
