import { Alert, AlertRule, Notification } from '../models/alerts.js'
import { JobRun } from '../models/jobs.js'
import { LogEntry } from '../models/logs.js'
import { Project } from '../models/index.js'
import { objectId } from '../validators/common.js'
import { alertTypes } from '../models/alerts.js'
import { AppError } from '../utils/http.js'
const defaults = [
  { type: 'job_failed', threshold: 2, windowMinutes: 60, enabled: true },
  { type: 'error_rate_spike', threshold: 3, windowMinutes: 5, enabled: true },
]
const minimumErrors = 3
const baselineFloor = 0.01
const minuteMs = 60_000
export async function ensureRules(project) {
  await AlertRule.bulkWrite(
    defaults.map((rule) => ({
      updateOne: {
        filter: { project, type: rule.type },
        update: { $setOnInsert: rule },
        upsert: true,
      },
    })),
  )
}
export async function alertRules(project) {
  await ensureRules(project)
  return AlertRule.find({ project }).select('-spikeSince').sort('type').lean()
}
export async function updateRule(project, type, data) {
  if (!alertTypes.includes(type)) throw new AppError(404, 'Alert rule not found')
  if (type === 'job_failed' && !Number.isInteger(data.threshold))
    throw new AppError(400, 'Use a whole number of consecutive failures', [
      { field: 'threshold', message: 'Enter a whole number' },
    ])
  if (type === 'error_rate_spike' && data.threshold <= 1)
    throw new AppError(400, 'The spike multiplier must exceed 1', [
      { field: 'threshold', message: 'Use a multiplier above 1' },
    ])
  await ensureRules(project)
  return AlertRule.findOneAndUpdate(
    { project, type },
    { $set: data, $unset: { spikeSince: 1 } },
    { returnDocument: 'after' },
  ).select('-spikeSince')
}
export async function listAlerts(project, { status, severity, type, before, limit }) {
  const query = {
    project,
    ...(status && { status }),
    ...(severity && { severity }),
    ...(type && { type }),
    ...(before && { _id: { $lt: before } }),
  }
  const rows = await Alert.find(query)
    .sort({ _id: -1 })
    .limit(limit + 1)
    .select('-fingerprint')
    .lean()
  const more = rows.length > limit
  if (more) rows.pop()
  return { rows, nextCursor: more ? rows.at(-1)._id : null }
}
export async function getAlert(project, id) {
  const alert = await Alert.findOne({ project, _id: objectId.parse(id) })
    .select('-fingerprint')
    .lean()
  if (!alert) throw new AppError(404, 'Alert not found')
  return alert
}
export async function setAlertStatus(project, id, status) {
  const allowed = status === 'acknowledged' ? ['open'] : ['open', 'acknowledged']
  const saved = await Alert.findOneAndUpdate(
    { _id: objectId.parse(id), project, status: { $in: allowed } },
    {
      $set: { status, [status === 'acknowledged' ? 'acknowledgedAt' : 'resolvedAt']: new Date() },
    },
    { returnDocument: 'after' },
  ).select('-fingerprint')
  if (saved) return saved
  const alert = await getAlert(project, id)
  if (alert.status === status) return alert
  throw new AppError(409, 'This alert can no longer be moved to that status')
}
export async function notifications(project, user) {
  const query = { project, user }
  const [items, unread] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(20)
      .populate('alert', 'title severity type status relatedJob relatedRun createdAt')
      .lean(),
    Notification.countDocuments({ ...query, readAt: null }),
  ])
  return { items: items.filter((item) => item.alert), unread }
}
export async function readNotifications(project, user, id) {
  const query = { project, user, readAt: null }
  if (id) query._id = objectId.parse(id)
  await Notification.updateMany(query, { $set: { readAt: new Date() } })
  return notifications(project, user)
}
export function alertEngine(emit = () => {}) {
  async function deliver(values) {
    let alert
    let created = false
    try {
      alert = await Alert.create(values)
      created = true
    } catch (error) {
      if (error.code !== 11000) throw error
      alert = await Alert.findOne({ project: values.project, fingerprint: values.fingerprint })
    }
    if (!alert) return null
    const project = await Project.findById(values.project).select('owner members').lean()
    if (!project) return alert
    const recipients = [project.owner, ...project.members.map((m) => m.user)]
    await Notification.bulkWrite(
      recipients
        .map((user) => ({
          updateOne: {
            filter: { user, alert: alert._id },
            update: { $setOnInsert: { project: project._id } },
            upsert: true,
            timestamps: false,
          },
        }))
        .map((operation) => {
          operation.updateOne.update.$setOnInsert.createdAt = alert.createdAt
          return operation
        }),
    )
    if (created) {
      const { fingerprint: _, ...publicAlert } = alert.toObject()
      emit(project._id, 'alert:new', publicAlert)
      emit(project._id, 'stats:update', {})
    }
    return alert
  }
  async function jobFailure(job, run) {
    if (!run.final || !['failed', 'timeout'].includes(run.status)) return null
    const rule = await AlertRule.findOne({
      project: job.project,
      type: 'job_failed',
      enabled: true,
    })
    if (!rule) return null
    const recent = await JobRun.find({
      job: job._id,
      project: job.project,
      final: true,
    })
      .sort({ finishedAt: -1, _id: -1 })
      .limit(rule.threshold)
      .lean()
    if (
      recent.length < rule.threshold ||
      recent.some((r) => !['failed', 'timeout'].includes(r.status))
    )
      return null
    const lastSuccess = await JobRun.findOne({
      job: job._id,
      project: job.project,
      final: true,
      status: 'success',
    })
      .sort({ finishedAt: -1, _id: -1 })
      .lean()
    const conditions = {
      job: job._id,
      project: job.project,
      final: true,
      status: { $in: ['failed', 'timeout'] },
    }
    if (lastSuccess)
      conditions.$or = [
        { finishedAt: { $gt: lastSuccess.finishedAt } },
        { finishedAt: lastSuccess.finishedAt, _id: { $gt: lastSuccess._id } },
      ]
    const firstFailure = await JobRun.findOne(conditions).sort({ finishedAt: 1, _id: 1 }).lean()
    if (!firstFailure) return null
    return deliver({
      project: job.project,
      rule: rule._id,
      type: 'job_failed',
      severity: 'critical',
      title: job.name + ' failed repeatedly',
      details: rule.threshold + ' consecutive executions failed.',
      relatedJob: job._id,
      relatedRun: run._id,
      fingerprint: 'job:' + job._id + ':' + firstFailure._id,
    })
  }
  async function evaluateSpike(rule, now = new Date()) {
    if (!rule.enabled || rule.type !== 'error_rate_spike') return null
    const currentStart = new Date(now.getTime() - rule.windowMinutes * minuteMs)
    const baselineStart = new Date(now.getTime() - rule.windowMinutes * minuteMs * 5)
    const rows = await LogEntry.aggregate([
      { $match: { project: rule.project, timestamp: { $gte: baselineStart, $lte: now } } },
      {
        $group: {
          _id: { $gte: ['$timestamp', currentStart] },
          total: { $sum: 1 },
          errors: { $sum: { $cond: [{ $in: ['$level', ['error', 'fatal']] }, 1, 0] } },
        },
      },
    ])
    const current = rows.find((row) => row._id) || { total: 0, errors: 0 }
    const baseline = rows.find((row) => !row._id) || { total: 0, errors: 0 }
    const rate = current.total ? current.errors / current.total : 0
    const previous = baseline.total ? baseline.errors / baseline.total : 0
    const ratio = rate / Math.max(previous, baselineFloor)
    if (current.errors < minimumErrors || ratio <= rule.threshold) {
      if (rule.spikeSince)
        await AlertRule.updateOne(
          { _id: rule._id, spikeSince: rule.spikeSince },
          { $unset: { spikeSince: 1 } },
        )
      return null
    }
    const opened = rule.spikeSince
      ? rule
      : (await AlertRule.findOneAndUpdate(
          {
            _id: rule._id,
            enabled: true,
            spikeSince: null,
          },
          { $set: { spikeSince: now } },
          { returnDocument: 'after' },
        )) || (await AlertRule.findOne({ _id: rule._id, enabled: true }))
    if (!opened?.spikeSince) return null
    return deliver({
      project: rule.project,
      rule: rule._id,
      type: 'error_rate_spike',
      severity: ratio >= rule.threshold * 2 ? 'critical' : 'warning',
      title: 'Error rate spike',
      details: `${(rate * 100).toFixed(1)}% errors over ${rule.windowMinutes} min · baseline ${(previous * 100).toFixed(1)}%.`,
      fingerprint: 'spike:' + rule._id + ':' + opened.spikeSince.toISOString(),
      createdAt: opened.spikeSince,
      measurement: {
        from: currentStart.toISOString(),
        to: now.toISOString(),
        rate,
        baseline: previous,
        ratio,
        errors: current.errors,
      },
    })
  }
  return { deliver, jobFailure, evaluateSpike }
}
export function startSpikeDetector(engine, intervalMs = 20_000) {
  let pending
  function evaluate() {
    if (pending) return
    pending = (async () => {
      for await (const rule of AlertRule.find({
        type: 'error_rate_spike',
        enabled: true,
      }).cursor()) {
        try {
          await engine.evaluateSpike(rule)
        } catch (error) {
          console.error('Spike evaluation failed:', error.message)
        }
      }
    })()
      .catch((error) => console.error('Alert scan failed:', error.message))
      .finally(() => {
        pending = null
      })
  }
  evaluate()
  const timer = setInterval(evaluate, intervalMs)
  timer.unref()
  return {
    async stop() {
      clearInterval(timer)
      await pending
    },
  }
}
export function makeRunLogger(logs) {
  return (job, run, stage) => {
    const failed = ['failed', 'timeout'].includes(run.status)
    const level = stage === 'retry' ? 'warn' : stage === 'finish' && failed ? 'error' : 'info'
    const labels = {
      start: 'Execution started',
      retry: 'Retry queued',
      finish: run.status === 'success' ? 'Execution succeeded' : 'Execution ' + run.status,
    }
    const meta = {
      jobId: String(job._id),
      executionId: String(run.executionId),
      attempt: run.attempt,
      trigger: run.trigger,
      status: run.status,
      ...(run.httpStatus && { httpStatus: run.httpStatus }),
      ...(run.durationMs != null && { durationMs: run.durationMs }),
      ...(run.error && { error: run.error }),
    }
    return logs.write(
      job.project,
      [{ job: job._id, jobRun: run._id, service: job.name, level, message: labels[stage], meta }],
      'job',
    )
  }
}
