import { useId } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'
import { metricInfo } from './engine'
import { fmt, type Run } from './core'
export function Info({ name }: { name: string }) {
  const [label, , explanation] = metricInfo[name]
  return (
    <span className="help" tabIndex={0} role="note" aria-label={label + '. ' + explanation}>
      {label} <span aria-hidden>ⓘ</span>
      <span className="tip">{explanation}</span>
    </span>
  )
}
export function Stats({ run }: { run: Run }) {
  const m = run.analysis.metrics
  return (
    <div className="stats">
      {[
        'avg',
        m.low1 === undefined ? 'min' : 'low1',
        m.meanMs === undefined ? 'max' : 'meanMs',
        m.spikes === undefined ? 'gpu' : 'spikes',
      ].map((k) => (
        <div key={k}>
          <Info name={k} />
          <strong>
            {fmt(m[k])} <small>{m[k] != null && metricInfo[k][1]}</small>
          </strong>
        </div>
      ))}
    </div>
  )
}
export function Plot({
  run,
  other,
  ms = false,
  trend,
}: {
  run: Run
  other?: Run
  ms?: boolean
  trend?: Run[]
}) {
  const id = useId().replaceAll(':', '')
  const series = run.analysis.series
  const key = ms ? 'ms' : 'fps'
  const unit = ms ? 'ms' : 'FPS'
  const xLabel = trend ? 'Run' : other ? 'Progress (%)' : run.analysis.xUnit === 's' ? 'Time (s)' : 'Reading'
  function progress(r: Run) {
    const points = r.analysis.series
    const start = points[0]?.x ?? 0,
      span = (points.at(-1)?.x ?? 0) - start
    return points.map((p) => ({ x: span ? (100 * (p.x - start)) / span : 0, y: p[key] }))
  }
  function overlay(second: Run) {
    const left = progress(run),
      right = progress(second)
    const points = new Map<number, { x: number; a?: number; b?: number }>()
    for (const p of left) points.set(p.x, { x: p.x, a: p.y })
    for (const p of right) points.set(p.x, { ...points.get(p.x), x: p.x, b: p.y })
    return [...points.values()].sort((a, b) => a.x - b.x)
  }
  const data = trend
    ? trend.map((r, i) => ({ x: i + 1, a: r.analysis.metrics.avg }))
    : other
      ? overlay(other)
      : series.map((p) => ({ x: p.x, a: p[key] }))
  if (!data.some((p) => p.a != null)) return <p>There are no {unit} readings to draw.</p>
  return (
    <div className="plot" role="figure" aria-label={unit + ' by ' + xLabel}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ top: 10, right: 14, bottom: 5, left: -7 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#469cff" stopOpacity={0.32} />
              <stop offset="100%" stopColor="#469cff" stopOpacity={0.015} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 5" />
          <XAxis
            dataKey="x"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={(v) => fmt(v)}
            minTickGap={32}
            tickLine={false}
            axisLine={false}
            tickMargin={9}
            tick={{ fill: 'var(--sub)', fontSize: 12 }}
          />
          <YAxis
            width={54}
            tickLine={false}
            axisLine={false}
            tick={{ fill: 'var(--sub)', fontSize: 12 }}
            domain={[0, 'auto']}
          />
          <Tooltip
            labelFormatter={(v) => xLabel + ' · ' + fmt(Number(v))}
            formatter={(v) => fmt(Number(v)) + ' ' + unit}
            contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 8 }}
          />
          {!trend && !other && run.target && (
            <ReferenceLine
              y={ms ? 1000 / run.target : run.target}
              stroke="var(--sub)"
              strokeDasharray="6 6"
              ifOverflow="extendDomain"
            />
          )}
          <Area
            connectNulls
            dataKey="a"
            name={other ? 'Original' : unit}
            strokeWidth={1.8}
            stroke="#529fff"
            fill={'url(#' + id + ')'}
            dot={!!trend || data.length === 1}
            isAnimationActive={false}
          />
          {other && (
            <Area
              connectNulls
              dataKey="b"
              name="New"
              strokeWidth={2}
              strokeDasharray="7 3"
              stroke="#28c9bc"
              fill="none"
              isAnimationActive={false}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
      <small>
        {xLabel}
        {!trend && !other && run.target ? ' · Dashed line shows your target' : ''}
      </small>
    </div>
  )
}
