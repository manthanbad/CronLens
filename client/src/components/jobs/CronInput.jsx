import { useMemo } from 'react'
import cron from 'cron-parser'
import cronstrue from 'cronstrue'
import { CalendarClock } from 'lucide-react'
import { Button, Input } from '../ui'
export const presets = [
  ['Every minute', '* * * * *'],
  ['Hourly', '0 * * * *'],
  ['Daily at 9 AM', '0 9 * * *'],
  ['Weekly', '0 9 * * 1'],
]
export function parseCron(expression, timezone, currentDate) {
  if (expression.trim().split(/\s+/).length !== 5)
    throw new Error('Use a five-field cron expression.')
  const schedule = cron.parseExpression(expression, { tz: timezone, currentDate })
  return {
    summary: cronstrue.toString(expression),
    dates: Array.from({ length: 5 }, () => schedule.next().toDate()),
  }
}
export default function CronInput({ cronValue, timezone, onChange, error }) {
  const preview = useMemo(() => {
    try {
      return parseCron(cronValue, timezone)
    } catch {
      return { error: 'Enter a valid five-field cron expression.' }
    }
  }, [cronValue, timezone])
  const date = new Intl.DateTimeFormat(undefined, {
    timeZone: timezone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return (
    <div className="form-stack">
      <Input
        label="Cron expression"
        value={cronValue}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        required
        error={error || preview.error}
      />
      <div className="inline-actions">
        {presets.map(([label, value]) => (
          <Button key={value} onClick={() => onChange(value)} aria-pressed={value === cronValue}>
            {label}
          </Button>
        ))}
      </div>
      {!preview.error && (
        <div className="cron-preview" aria-live="polite">
          <div>
            <CalendarClock size={17} />
            <strong>{preview.summary}</strong>
          </div>
          <p>Next 5 runs in {timezone}</p>
          <ol>
            {preview.dates.map((value) => (
              <li key={value.toISOString()}>
                <time dateTime={value.toISOString()}>{date.format(value)}</time>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  )
}
