import { Icon } from '@iconify/react';

const COLOR_MAP = {
  blue:    { color: '#2563eb', bg: '#eff6ff' },
  green:   { color: '#22c55e', bg: '#f0fdf4' },
  purple:  { color: '#8b5cf6', bg: '#faf5ff' },
  amber:   { color: '#f59e0b', bg: '#fffbeb' },
  red:     { color: '#ef4444', bg: '#fef2f2' },
  cyan:    { color: '#06b6d4', bg: '#ecfeff' },
  orange:  { color: '#fb923c', bg: '#fff7ed' },
  // Legacy aliases
  accent:  { color: '#2563eb', bg: '#eff6ff' },
  yellow:  { color: '#f59e0b', bg: '#fffbeb' },
};

export default function StatCard({ icon, label, value, color = 'blue', suffix = '', badge = null, onClick }) {
  const c = COLOR_MAP[color] || COLOR_MAP.blue;

  return (
    <div className={`stat-card ${onClick ? 'clickable' : ''}`} onClick={onClick}>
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
