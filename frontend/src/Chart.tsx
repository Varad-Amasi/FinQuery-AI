import {
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line,
  CartesianGrid,
  ReferenceLine,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import type { ChartData } from './api';

export default function Chart({ data }: { data: ChartData }) {
  const Parent = data.line ? LineChart : BarChart;
  const maxVal = Math.max(...data.points.map((p) => p.value));
  const hasNegative = data.points.some((p) => p.value < 0);
  const summaryText = data.points
    .map(
      (p) =>
        `${p.name}: ${p.value.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ${data.unit}`,
    )
    .join('; ');

  return (
    <figure
      className="fq-chart-wrap"
      role="img"
      aria-label={`${data.label} chart (${data.unit}). ${summaryText}`}
    >
      <figcaption className="fq-chart-cap">
        <span className="fq-chart-title">{data.label}</span>
        <span className="fq-chart-unit">{data.unit}</span>
      </figcaption>
      <ResponsiveContainer width="100%" height={230}>
        <Parent data={data.points} margin={{ right: 16, left: 4, top: 16, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--line-soft)" strokeDasharray="4 4" />
          {hasNegative && (
            <ReferenceLine y={0} stroke="var(--ink)" strokeWidth={2} />
          )}
          <XAxis
            dataKey="name"
            tick={{ fontSize: 12, fill: 'var(--ink)', fontWeight: 700, fontFamily: 'var(--font-display)' }}
            axisLine={{ stroke: 'var(--ink)', strokeWidth: 2 }}
            tickLine={false}
            interval={0}
          />
          <YAxis
            width={66}
            tick={{ fontSize: 11, fill: 'var(--muted)', fontWeight: 600 }}
            tickFormatter={(v) => Number(v).toLocaleString('en-IN', { notation: 'compact' })}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--paper)',
              border: '2px solid var(--ink)',
              borderRadius: 12,
              boxShadow: '3px 3px 0 var(--shadow-ink)',
              color: 'var(--ink)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 600,
            }}
            labelStyle={{ fontFamily: 'var(--font-display)', fontWeight: 800, marginBottom: 4 }}
            cursor={{ fill: 'var(--hover)' }}
            formatter={(v) =>
              Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }) + ' ' + data.unit
            }
          />
          {data.line ? (
            <Line
              type="monotone"
              dataKey="value"
              name={data.label}
              stroke="var(--accent)"
              strokeWidth={3.5}
              dot={{ r: 6, fill: 'var(--lime)', stroke: '#14121A', strokeWidth: 2.5 }}
              activeDot={{ r: 8, fill: 'var(--coral)', stroke: '#14121A', strokeWidth: 2.5 }}
              animationDuration={480}
            />
          ) : (
            <Bar
              dataKey="value"
              name={data.label}
              maxBarSize={92}
              radius={[12, 12, 0, 0]}
              stroke="var(--ink)"
              strokeWidth={2}
              animationDuration={480}
            >
              {data.points.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.value === maxVal && data.points.length > 1 ? 'var(--accent)' : 'var(--sky)'}
                />
              ))}
            </Bar>
          )}
        </Parent>
      </ResponsiveContainer>
    </figure>
  );
}
