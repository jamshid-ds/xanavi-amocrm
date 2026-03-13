import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';

export default function ScoreTrendChart({ data }) {
  if (!data || data.length === 0) return null;

  return (
    <div style={{ width: '100%', height: 250 }}>
      <ResponsiveContainer>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
          <XAxis
            dataKey="week"
            tickFormatter={(v) => {
              const d = new Date(v * 1000);
              return `${d.getDate()}/${d.getMonth() + 1}`;
            }}
            stroke="rgba(255,255,255,0.3)"
            fontSize={11}
            fontFamily="Manrope"
          />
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
          <Line
            type="monotone"
            dataKey="avg_score"
            stroke="#BEFF00"
            strokeWidth={2}
            dot={{ fill: '#BEFF00', r: 4, strokeWidth: 0 }}
            activeDot={{ fill: '#BEFF00', r: 6, strokeWidth: 2, stroke: '#111114' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
