import {
  Bar,
  BarChart,
  Brush,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useReducedMotion } from 'framer-motion'
import { useId } from 'react'
export const colors = {
  debug: '#7182a4',
  info: '#8670ef',
  warn: '#eeb269',
  error: '#f47c91',
  fatal: '#c997f5',
}
const order = ['info', 'debug', 'warn', 'error', 'fatal']
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="chart-tooltip">
      <strong>{new Date(label).toLocaleString()}</strong>
      {payload.map((item) => (
        <div key={item.name}>
          <span>
            <i style={{ background: item.color }} />
            {item.name}
          </span>
          <b>{item.value}</b>
        </div>
      ))}
    </div>
  )
}
export default function LogVolume({
  series,
  interval,
  spikes = [],
  compact = false,
  brush = !compact,
}) {
  const reduced = useReducedMotion()
  const id = useId().replaceAll(':', '')
  const labels =
    interval >= 86_400_000
      ? { month: 'short', day: 'numeric' }
      : { hour: 'numeric', minute: '2-digit' }
  const format = new Intl.DateTimeFormat(undefined, labels)
  const tick = (value) => format.format(new Date(value))
  const seriesKeys = new Set(series.map((row) => row.timestamp))
  const affected = new Set(
    spikes
      .map((s) => new Date(Math.floor(Date.parse(s.createdAt) / interval) * interval).toISOString())
      .filter((t) => seriesKeys.has(t)),
  )
  return (
    <div
      className={'volume-chart ' + (compact ? 'volume-compact' : '')}
      role="region"
      aria-label={
        'Log volume over time by level' + (affected.size ? ' with detected error spikes' : '')
      }
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={series}
          margin={{ top: 10, right: 9, bottom: 0, left: -12 }}
          barCategoryGap="23%"
        >
          <defs>
            {order.map((level) => (
              <linearGradient key={level} id={id + level} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={colors[level]} stopOpacity={0.98} />
                <stop offset="100%" stopColor={colors[level]} stopOpacity={0.69} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke="#2a2e3e" strokeDasharray="3 5" />
          <XAxis
            dataKey="timestamp"
            tickFormatter={tick}
            tick={{ fill: '#a0a8bc', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            minTickGap={compact ? 38 : 30}
            height={26}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: '#a0a8bc', fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={43}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#ffffff0b' }} />
          {order.map((level) => (
            <Bar
              key={level}
              stackId="volume"
              dataKey={level}
              fill={'url(#' + id + level + ')'}
              isAnimationActive={!reduced}
              animationDuration={280}
            />
          ))}
          {[...affected].map((t) => (
            <ReferenceLine
              key={t}
              x={t}
              stroke="var(--red)"
              strokeWidth={2}
              strokeDasharray="3 3"
              ifOverflow="hidden"
            />
          ))}
          {brush && series.length > 8 && (
            <Brush
              dataKey="timestamp"
              tickFormatter={tick}
              height={23}
              travellerWidth={9}
              stroke="#63548f"
              fill="#1c1b2d"
            />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
export function VolumeLegend() {
  return (
    <div className="volume-legend">
      {order.map((level) => (
        <span key={level}>
          <i style={{ background: colors[level] }} />
          {level}
        </span>
      ))}
    </div>
  )
}
