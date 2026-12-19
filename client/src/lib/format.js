export const number = (value) => new Intl.NumberFormat().format(value ?? 0)
export const dateTime = (value, options = {}) =>
  value
    ? new Intl.DateTimeFormat(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
        ...options,
      }).format(new Date(value))
    : '—'
export const duration = (value) =>
  value == null ? '—' : value < 1000 ? value + ' ms' : (value / 1000).toFixed(1) + ' s'
export const relative = (value, now = Date.now()) => {
  if (!value) return '—'
  const seconds = Math.round((new Date(value) - now) / 1000)
  const absolute = Math.abs(seconds)
  const unit =
    absolute >= 86400 ? 'day' : absolute >= 3600 ? 'hour' : absolute >= 60 ? 'minute' : 'second'
  const factor = { day: 86400, hour: 3600, minute: 60, second: 1 }[unit]
  return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(
    Math.round(seconds / factor),
    unit,
  )
}
export const idOf = (value) => (typeof value === 'object' ? value?._id : value)
