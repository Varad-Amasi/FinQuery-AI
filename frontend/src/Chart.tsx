import {
  BarChart,
  Bar,
  LineChart,
  Line,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { ChartData } from './api';
export default function Chart({ data }: { data: ChartData }) {
  const Parent = data.line ? LineChart : BarChart;
  return (
    <figure className="border rounded-2xl p-4 my-4">
      <figcaption className="text-sm font-medium mb-4">
        {data.label} · {data.unit}
      </figcaption>
      <ResponsiveContainer width="100%" height={220}>
        <Parent data={data.points} margin={{ right: 15, top: 8 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 11, fill: 'var(--muted)' }}
            axisLine={false}
            tickLine={false}
            interval={0}
          />
          <YAxis
            width={60}
            tick={{ fontSize: 11, fill: 'var(--muted)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{ background: 'var(--paper)', borderRadius: 12 }}
            cursor={{ fill: 'var(--hover)' }}
            formatter={(v) =>
              Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' ' + data.unit
            }
          />
          {data.line ? (
            <Line dataKey="value" name={data.label} stroke="var(--accent)" strokeWidth={3} />
          ) : (
            <Bar
              dataKey="value"
              name={data.label}
              fill="var(--accent)"
              maxBarSize={88}
              radius={[6, 6, 0, 0]}
            />
          )}
        </Parent>
      </ResponsiveContainer>
    </figure>
  );
}
