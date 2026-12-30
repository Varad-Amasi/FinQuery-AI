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
      <ResponsiveContainer width="100%" height={235}>
        <Parent data={data.points} margin={{ right: 16, left: 4, top: 14, bottom: 4 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeDasharray="3 4" />
          {hasNegative && (
            <ReferenceLine y={0} stroke="var(--muted)" strokeOpacity={0.45} strokeWidth={1.25} />
          )}
          <XAxis
            dataKey="name"
            tick={{ fontSize: 12, fill: 'var(--muted)', fontWeight: 500 }}
            axisLine={false}
            tickLine={false}
            interval={0}
          />
          <YAxis
            width={66}
            tick={{ fontSize: 11, fill: 'var(--muted)' }}
            tickFormatter={(v) => Number(v).toLocaleString('en-IN', { notation: 'compact' })}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: 'var(--paper)',
              border: '1px solid var(--line)',
              borderRadius: 14,
              boxShadow: 'var(--shadow)',
              color: 'var(--ink)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
            }}
            labelStyle={{ fontWeight: 600, marginBottom: 4 }}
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
              strokeWidth={3}
              dot={{ r: 5, fill: 'var(--lime)', stroke: 'var(--accent)', strokeWidth: 2 }}
              activeDot={{ r: 7, fill: 'var(--accent)', stroke: 'var(--lime)', strokeWidth: 2 }}
              animationDuration={500}
            />
          ) : (
            <Bar
              dataKey="value"
              name={data.label}
              maxBarSize={86}
              radius={[12, 12, 4, 4]}
              animationDuration={500}
            >
              {data.points.map((entry, idx) => (
                <Cell
                  key={idx}
                  fill={entry.value === maxVal && data.points.length > 1 ? 'var(--accent)' : 'var(--bar-muted)'}
                />
              ))}
            </Bar>
          )}
        </Parent>
      </ResponsiveContainer>
    </figure>
  );
}
