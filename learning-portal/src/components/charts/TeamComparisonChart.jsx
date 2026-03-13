import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function TeamComparisonChart({ data }) {
  if (!data || data.length === 0) return null;

  return (
    <div style={{ width: '100%', height: 300 }}>
      <ResponsiveContainer>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
          <XAxis dataKey="name" stroke="rgba(255,255,255,0.3)" fontSize={11} fontFamily="Manrope" />
          <YAxis domain={[0, 100]} stroke="rgba(255,255,255,0.3)" fontSize={11} fontFamily="Manrope" />
          <Tooltip
            contentStyle={{
              background: '#111114',
              border: '1px solid rgba(255,255,255,0.06)',
              borderRadius: 10,
              color: '#f0f0f2',
              fontFamily: 'Manrope',
              fontSize: 13,
            }}
          />
          <Bar dataKey="avg_score" fill="#BEFF00" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
