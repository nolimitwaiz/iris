'use client';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from 'recharts';
import type { CheckIn } from '@/lib/types';

interface Props {
  checkins: CheckIn[];
  thresholdGain?: number;
}

export function WeightTrendChart({ checkins, thresholdGain = 2 }: Props) {
  const data = [...checkins]
    .filter(c => c.weight_lbs)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    .map(c => ({
      date: new Date(c.created_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
      weight: c.weight_lbs,
    }));

  if (data.length === 0) {
    return (
      <div className="h-48 flex items-center justify-center text-muted-foreground text-sm">
        No weight data yet. Complete a check-in to start tracking.
      </div>
    );
  }

  const baseline = data[0]?.weight || 0;
  const alertLine = baseline + thresholdGain;
  const min = Math.min(...data.map(d => d.weight!)) - 3;
  const max = Math.max(...data.map(d => d.weight!), alertLine) + 3;

  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={data} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#EDE3D8" />
        <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#7A6E64' }} />
        <YAxis domain={[min, max]} tick={{ fontSize: 11, fill: '#7A6E64' }} />
        <Tooltip
          contentStyle={{
            background: '#FDF8F3',
            border: '1px solid #EDE3D8',
            borderRadius: '8px',
            fontSize: '13px',
          }}
          formatter={(value) => [`${value} lbs`, 'Weight']}
        />
        <ReferenceLine
          y={alertLine}
          stroke="#D4776B"
          strokeDasharray="5 5"
          label={{ value: `+${thresholdGain} lb alert`, position: 'right', fontSize: 10, fill: '#D4776B' }}
        />
        <Line
          type="monotone"
          dataKey="weight"
          stroke="#E8783A"
          strokeWidth={2.5}
          dot={{ fill: '#E8783A', r: 4 }}
          activeDot={{ r: 6 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
