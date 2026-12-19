import { Area, AreaChart, ResponsiveContainer, YAxis } from 'recharts'
import { useId } from 'react'
import { useReducedMotion } from 'framer-motion'
export default function Sparkline({
  points,
  color = 'var(--accent)',
  height = 32,
  label,
  showEmpty = false,
}) {
  const key = useId().replace(/:/g, '')
  const reduced = useReducedMotion()
  const data = points.map((value) => ({ value }))
  if (!data.length && !showEmpty) return <div className="sparkline-empty" style={{ height }} />
  if (data.length < 2) data.unshift({ value: data[0]?.value || 0 })
  return (
    <div
      className="sparkline"
      role="img"
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ height }}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={{ left: 1, right: 1, top: 3, bottom: 1 }}>
          <defs>
            <linearGradient id={key} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.26} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={[0, 'auto']} />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            fill={'url(#' + key + ')'}
            strokeWidth={1.7}
            isAnimationActive={!reduced}
            animationDuration={260}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
