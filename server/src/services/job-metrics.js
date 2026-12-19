import { JobRun } from '../models/jobs.js'
import { getJob } from './jobs.js'
const dayMs = 86_400_000
export async function jobMetrics(project, id, now = new Date()) {
  const job = await getJob(project, id)
  const today = new Date(now)
  today.setUTCHours(0, 0, 0, 0)
  const start = new Date(today.getTime() - 29 * dayMs)
  const [aggregate] = await JobRun.aggregate([
    { $match: { project, job: job._id, final: true, finishedAt: { $gte: start } } },
    {
      $facet: {
        counts: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              successful: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
              average: { $avg: '$durationMs' },
            },
          },
        ],
        days: [
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$finishedAt' } },
              total: { $sum: 1 },
              successful: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
            },
          },
        ],
        durations: [
          { $sort: { finishedAt: -1 } },
          { $limit: 20 },
          { $project: { _id: 0, durationMs: 1, finishedAt: 1 } },
        ],
      },
    },
  ])
  const counts = aggregate.counts[0]
  const days = new Map(aggregate.days.map((v) => [v._id, v]))
  return {
    total: counts?.total ?? 0,
    successRate: counts ? Math.round((counts.successful / counts.total) * 100) : null,
    averageDuration: counts ? Math.round(counts.average) : null,
    durations: aggregate.durations.reverse(),
    heatmap: Array.from({ length: 30 }, (_, index) => {
      const date = new Date(start.getTime() + dayMs * index).toISOString().slice(0, 10)
      return {
        date,
        total: days.get(date)?.total ?? 0,
        successful: days.get(date)?.successful ?? 0,
      }
    }),
  }
}
