import { Job, JobRun } from '../models/jobs.js'
import { Alert } from '../models/alerts.js'
import { LogEntry } from '../models/logs.js'
import { dayMs, logStats } from './logs.js'
const hourMs = 3_600_000
const shortRange = 10 * 60_000
const bucketId = (field, interval) => ({
  $multiply: [{ $floor: { $divide: [{ $toLong: field }, interval] } }, interval],
})
const history = (buckets, interval, now, values) => {
  const end = Math.floor(now / interval) * interval
  const index = new Map(values.map((row) => [row._id, row]))
  return Array.from({ length: buckets }, (_, i) => index.get(end - (buckets - 1 - i) * interval))
}
export async function dashboard(project, hours, now = new Date()) {
  const at = Number(now)
  const lastDay = new Date(at - dayMs)
  const lastHour = new Date(at - hourMs)
  const today = new Date(now)
  today.setUTCHours(0, 0, 0, 0)
  const [active, upcoming, runCounts, failures, errorCounts, open, volume] = await Promise.all([
    Job.find({ project, status: 'active' }).select('createdAt').lean(),
    Job.find({ project, status: 'active', nextRunAt: { $ne: null } })
      .sort('nextRunAt')
      .limit(6)
      .select('name nextRunAt scheduleCron timezone lastStatus')
      .lean(),
    JobRun.aggregate([
      { $match: { project, final: true, finishedAt: { $gte: lastDay, $lte: now } } },
      {
        $group: {
          _id: bucketId('$finishedAt', hourMs),
          total: { $sum: 1 },
          success: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
          today: { $sum: { $cond: [{ $gte: ['$finishedAt', today] }, 1, 0] } },
        },
      },
    ]),
    JobRun.find({
      project,
      final: true,
      status: { $in: ['failed', 'timeout'] },
      finishedAt: { $gte: new Date(at - 7 * dayMs) },
    })
      .sort({ finishedAt: -1 })
      .limit(5)
      .select('job status error finishedAt')
      .populate('job', 'name')
      .lean(),
    LogEntry.aggregate([
      {
        $match: {
          project,
          level: { $in: ['error', 'fatal'] },
          timestamp: { $gte: lastHour, $lte: now },
        },
      },
      { $group: { _id: bucketId('$timestamp', shortRange), total: { $sum: 1 } } },
    ]),
    Alert.find({ project, status: 'open' }).select('createdAt').lean(),
    logStats(
      project,
      { from: new Date(at - hours * hourMs).toISOString(), to: now.toISOString() },
      now,
    ),
  ])
  const total = runCounts.reduce((sum, row) => sum + row.total, 0)
  const successful = runCounts.reduce((sum, row) => sum + row.success, 0)
  const recent = history(12, hourMs, at, runCounts)
  const cumulative = (items) =>
    Array.from(
      { length: 12 },
      (_, i) => items.filter((item) => Number(item.createdAt) <= at - (11 - i) * hourMs).length,
    )
  const runsToday = runCounts.reduce((sum, row) => sum + row.today, 0)
  const errors = errorCounts.reduce((sum, row) => sum + row.total, 0)
  const services = volume.services
    .slice(0, 8)
    .map((service) => ({
      ...service,
      health:
        service.errors / service.count >= 0.15
          ? 'degraded'
          : service.errors / service.count >= 0.05
            ? 'watch'
            : 'healthy',
    }))
  return {
    generatedAt: now.toISOString(),
    upcoming,
    failures,
    volume: { ...volume, services: undefined },
    services,
    metrics: {
      active: { value: active.length, points: cumulative(active) },
      success: {
        value: total ? Math.round((successful / total) * 100) : null,
        points: recent.map((row) => (row ? Math.round((row.success / row.total) * 100) : 0)),
      },
      today: { value: runsToday, points: recent.map((row) => row?.today ?? 0) },
      errors: {
        value: errors,
        points: history(7, shortRange, at, errorCounts).map((row) => row?.total ?? 0),
      },
      alerts: { value: open.length, points: cumulative(open) },
    },
  }
}
