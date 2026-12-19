import cron from 'cron-parser'
export function nextRuns(expression, timezone, count = 1, from = new Date()) {
  if (expression.trim().split(/\s+/).length !== 5) throw new Error('Use five cron fields')
  const iterator = cron.parseExpression(expression, { tz: timezone, currentDate: from })
  return Array.from({ length: count }, () => iterator.next().toDate())
}
export const nextRun = (expression, timezone, from) => nextRuns(expression, timezone, 1, from)[0]
