import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

function getThemeColors() {
  const root = getComputedStyle(document.documentElement);
  return {
    grid: root.getPropertyValue('--chart-grid').trim() || '#e5e7eb',
    axis: root.getPropertyValue('--text-tertiary').trim() || '#9ca3af',
    accent: root.getPropertyValue('--accent').trim() || '#2563eb',
    tooltipBg: root.getPropertyValue('--chart-tooltip-bg').trim() || '#fff',
    tooltipBorder: root.getPropertyValue('--chart-tooltip-border').trim() || '#e5e7eb',
    tooltipText: root.getPropertyValue('--chart-tooltip-text').trim() || '#111827',
  };
}

export default function TeamComparisonChart({ data }) {
  if (!data || data.length === 0) return null;
  const c = getThemeColors();

  return (
    <div style={{ width: '100%', height: 300 }}>
      <ResponsiveContainer>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
          <XAxis dataKey="name" stroke={c.axis} fontSize={11} />
          <YAxis domain={[0, 100]} stroke={c.axis} fontSize={11} />
          <Tooltip
            contentStyle={{
              background: c.tooltipBg,
              border: `1px solid ${c.tooltipBorder}`,
              borderRadius: 8,
              color: c.tooltipText,
              fontSize: 13,
              boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
            }}
          />
          <Bar dataKey="avg_score" fill={c.accent} radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
