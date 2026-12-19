import { motion, useReducedMotion } from 'framer-motion'
import { CalendarDays, Timer, CheckCircle2, Clock3 } from 'lucide-react'
import { useMemo } from 'react'
import { Card, SectionHeading, EmptyState } from '../ui'
import Sparkline from '../charts/Sparkline'
import { duration, dateTime } from '../../lib/format'
import { parseCron } from './CronInput'
export function JobMetrics({ metrics }) {
  const reduced = useReducedMotion()
  return (
    <div className="job-metrics">
      <Card className="section">
        <SectionHeading title="Success rate" description="Final outcomes over 30 days" />
        <div className="ring-wrap">
          <div
            className="ring"
            role="img"
            aria-label={
              metrics.successRate == null ? 'No data' : metrics.successRate + ' percent successful'
            }
          >
            <svg viewBox="0 0 84 84" aria-hidden="true">
              <circle
                cx="42"
                cy="42"
                r="35"
                fill="none"
                stroke="var(--line-strong)"
                strokeWidth="6"
              />
              <motion.circle
                cx="42"
                cy="42"
                r="35"
                fill="none"
                stroke="var(--green)"
                strokeWidth="6"
                strokeLinecap="round"
                initial={reduced ? false : { pathLength: 0 }}
                animate={{ pathLength: (metrics.successRate || 0) / 100 }}
                transition={{ duration: reduced ? 0 : 0.28 }}
              />
            </svg>
            <strong>{metrics.successRate == null ? '—' : metrics.successRate + '%'}</strong>
          </div>
          <span className="muted small">
            <CheckCircle2 size={15} /> {metrics.total} executions
          </span>
        </div>
      </Card>
      <Card className="section">
        <SectionHeading title="Average duration" description="Final attempts over 30 days" />
        <div className="duration-metric">
          <Timer size={17} />
          <strong>{duration(metrics.averageDuration)}</strong>
        </div>
        <Sparkline
          points={metrics.durations.map((run) => run.durationMs)}
          height={53}
          color="var(--accent)"
          label="Duration of up to 20 latest executions"
        />
      </Card>
      <Card className="section heatmap-card">
        <SectionHeading title="Execution health" description="Last 30 days · UTC" />
        <div className="heatmap" role="list" aria-label="30 day execution heatmap">
          {metrics.heatmap.map((day) => {
            const title = day.date + ': ' + day.successful + ' successful of ' + day.total
            const health = !day.total
              ? 'none'
              : day.successful === day.total
                ? 'good'
                : day.successful === 0
                  ? 'bad'
                  : 'mixed'
            return (
              <span
                key={day.date}
                role="listitem"
                aria-label={title}
                title={title}
                className={'heat-' + health}
              />
            )
          })}
        </div>
        <div className="heatmap-key">
          <span>
            <i className="heat-none" />
            No runs
          </span>
          <span>
            <i className="heat-good" />
            Passed
          </span>
          <span>
            <i className="heat-mixed" />
            Mixed
          </span>
          <span>
            <i className="heat-bad" />
            Failed
          </span>
        </div>
      </Card>
    </div>
  )
}
export function ScheduleTimeline({ job }) {
  const reduced = useReducedMotion()
  const values = useMemo(() => {
    if (job.status !== 'active') return []
    const from = job.nextRunAt ? new Date(Date.parse(job.nextRunAt) - 1) : undefined
    try {
      return parseCron(job.scheduleCron, job.timezone, from).dates
    } catch {
      return []
    }
  }, [job.scheduleCron, job.timezone, job.status, job.nextRunAt])
  if (!values.length)
    return (
      <EmptyState
        icon={CalendarDays}
        title="No scheduled runs"
        description="Resume the job to see its upcoming schedule."
      />
    )
  const format = new Intl.DateTimeFormat(undefined, {
    timeZone: job.timezone,
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
  })
  const delta = values.at(-1) - values[0]
  return (
    <div className="schedule-timeline">
      <div className="timeline-axis" aria-hidden="true">
        {values.map((date, i) => (
          <motion.i
            key={date.toISOString()}
            style={{ left: ((date - values[0]) / delta) * 100 + '%' }}
            initial={reduced ? false : { scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.18, delay: reduced ? 0 : i * 0.035 }}
          />
        ))}
      </div>
      <ol>
        {values.map((date) => (
          <li key={date.toISOString()}>
            <Clock3 size={13} />
            <time dateTime={date.toISOString()} title={dateTime(date)}>
              {format.format(date)}
            </time>
          </li>
        ))}
      </ol>
    </div>
  )
}
