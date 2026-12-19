import { Types } from 'mongoose'
import { ApiKey } from '../models/index.js'
import { Alert } from '../models/alerts.js'
import { levels, LogEntry } from '../models/logs.js'
import { objectId } from '../validators/common.js'
import { AppError } from '../utils/http.js'
const minute = 60_000
export const dayMs = 86_400_000
const logBatchMs = 180
const streamBatchSize = 250
export function createLogStream(emit) {
  const queues = new Map()
  function flush(project, entry) {
    queues.delete(project)
    clearTimeout(entry.timer)
    emit(project, 'log:new', entry.rows)
    emit(project, 'stats:update', {})
  }
  return {
    push(project, rows) {
      const id = String(project)
      let entry = queues.get(id)
      if (!entry) {
        entry = { rows: [] }
        entry.timer = setTimeout(() => flush(id, entry), logBatchMs)
        entry.timer.unref()
        queues.set(id, entry)
      }
      entry.rows.push(...rows)
      if (entry.rows.length >= streamBatchSize) flush(id, entry)
    },
    stop() {
      for (const [id, entry] of queues) flush(id, entry)
    },
  }
}
export function makeLogs(stream) {
  async function write(project, entries, source) {
    const saved = await LogEntry.insertMany(entries.map((entry) => ({ ...entry, project, source })))
    stream.push(
      project,
      saved.map((doc) => doc.toObject()),
    )
    return saved
  }
  return {
    write,
    async ingest(key, entries) {
      const rows = await write(key.project, entries, 'api')
      await ApiKey.updateOne({ _id: key._id }, { $max: { lastUsedAt: new Date() } })
      return rows
    },
  }
}
function metaValues(value) {
  const trimmed = value.trim()
  if (trimmed === 'true' || trimmed === 'false') return [trimmed, trimmed === 'true']
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed) && Number.isFinite(Number(trimmed)))
    return [trimmed, Number(trimmed)]
  return [trimmed]
}
function logFilter(project, query) {
  const filter = { project: new Types.ObjectId(project) }
  if (query.levels?.length) filter.level = { $in: query.levels }
  if (query.service) filter.service = query.service
  if (query.from || query.to)
    filter.timestamp = {
      ...(query.from && { $gte: new Date(query.from) }),
      ...(query.to && { $lte: new Date(query.to) }),
    }
  if (query.q) filter.$text = { $search: query.q }
  if (query.meta) {
    const [key, ...parts] = query.meta.split(':')
    filter['meta.' + key] = { $in: metaValues(parts.join(':')) }
  }
  if (query.runId) filter.jobRun = new Types.ObjectId(query.runId)
  if (query.jobId) filter.job = new Types.ObjectId(query.jobId)
  return filter
}
const encode = (row) =>
  Buffer.from(JSON.stringify([row.timestamp.toISOString(), row._id.toString()])).toString(
    'base64url',
  )
function decode(value) {
  try {
    const [timestamp, id] = JSON.parse(Buffer.from(value, 'base64url').toString())
    if (!Number.isFinite(Date.parse(timestamp)) || !objectId.safeParse(id).success)
      throw new Error()
    return { timestamp: new Date(timestamp), id: new Types.ObjectId(id) }
  } catch {
    throw new AppError(400, 'Invalid log cursor')
  }
}
export async function searchLogs(project, query) {
  const filter = logFilter(project, query)
  if (query.cursor) {
    const { timestamp, id } = decode(query.cursor)
    filter.$or = [{ timestamp: { $lt: timestamp } }, { timestamp, _id: { $lt: id } }]
  }
  const entries = await LogEntry.find(filter)
    .sort({ timestamp: -1, _id: -1 })
    .limit(query.limit + 1)
    .lean()
  const more = entries.length > query.limit
  if (more) entries.pop()
  return { entries, nextCursor: more ? encode(entries.at(-1)) : null }
}
export async function getLog(project, id) {
  const result = await LogEntry.findOne({ project, _id: objectId.parse(id) }).lean()
  if (!result) throw new AppError(404, 'Log entry not found')
  return result
}
export async function logStats(project, query = {}, now = new Date()) {
  const historical =
    !query.to && !query.from && (query.runId || query.jobId)
      ? await LogEntry.findOne(logFilter(project, query))
          .sort({ timestamp: -1 })
          .select('timestamp')
          .lean()
      : null
  const to = query.to ? new Date(query.to) : historical?.timestamp || now
  const from = new Date(
    Math.max(
      query.from ? Date.parse(query.from) : Number(to) - 60 * minute,
      Number(to) - 30 * dayMs,
    ),
  )
  const difference = Math.max(1, to - from)
  const interval =
    [minute, 5 * minute, 15 * minute, 60 * minute, 6 * 60 * minute, dayMs].find(
      (ms) => difference / ms <= 80,
    ) || dayMs
  const bucketStart = Math.floor(Number(from) / interval) * interval
  const match = logFilter(project, { ...query, from: from.toISOString(), to: to.toISOString() })
  const [data] = await LogEntry.aggregate([
    { $match: match },
    {
      $facet: {
        times: [
          {
            $group: {
              _id: {
                time: {
                  $multiply: [
                    { $floor: { $divide: [{ $toLong: '$timestamp' }, interval] } },
                    interval,
                  ],
                },
                level: '$level',
              },
              count: { $sum: 1 },
            },
          },
        ],
        levels: [{ $group: { _id: '$level', count: { $sum: 1 } } }],
        services: [
          {
            $group: {
              _id: '$service',
              count: { $sum: 1 },
              errors: { $sum: { $cond: [{ $in: ['$level', ['error', 'fatal']] }, 1, 0] } },
            },
          },
          { $sort: { count: -1, _id: 1 } },
          { $limit: 12 },
        ],
      },
    },
  ])
  const bucket = Object.fromEntries(levels.map((level) => [level, 0]))
  const times = new Map()
  for (const row of data.times) {
    if (!times.has(row._id.time)) times.set(row._id.time, { ...bucket })
    times.get(row._id.time)[row._id.level] = row.count
  }
  const series = []
  for (let t = bucketStart; t <= Number(to); t += interval)
    series.push({ timestamp: new Date(t).toISOString(), ...(times.get(t) || bucket) })
  const distribution = {
    ...bucket,
    ...Object.fromEntries(data.levels.map((row) => [row._id, row.count])),
  }
  const spikes = await Alert.find({
    project,
    type: 'error_rate_spike',
    createdAt: { $gte: from, $lte: to },
  })
    .sort('createdAt')
    .limit(100)
    .select('createdAt severity measurement')
    .lean()
  return {
    series,
    distribution,
    spikes,
    services: data.services.map(({ _id, ...service }) => ({ service: _id, ...service })),
    from: from.toISOString(),
    to: to.toISOString(),
    interval,
    total: Object.values(distribution).reduce((sum, count) => sum + count, 0),
  }
}
