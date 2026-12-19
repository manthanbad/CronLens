import { Job, JobRun } from '../models/jobs.js'
import { objectId } from '../validators/common.js'
import { AppError } from '../utils/http.js'
import { validateTarget } from './targets.js'
import { protectHeaders } from './job-headers.js'
export const listJobs = (project) => Job.find({ project }).sort('name').lean()
export async function getJob(project, id, privateFields = false) {
  const query = Job.findOne({ _id: objectId.parse(id), project })
  if (privateFields) query.select('+privateHeaders')
  const job = await query.lean()
  if (!job) throw new AppError(404, 'Job not found')
  return job
}
export function makeJobs({ scheduler, runner, emit = () => {}, checkTarget = validateTarget }) {
  async function save(project, values, previous) {
    if (!previous || values.target.url !== previous.target.url) await checkTarget(values.target.url)
    const protectedTarget = protectHeaders(values.target.headers, previous?.privateHeaders)
    const data = { ...values, target: { ...values.target, headers: protectedTarget.headers } }
    const changes = {
      $set: data,
      ...(protectedTarget.privateHeaders ? {} : { $unset: { privateHeaders: 1 } }),
    }
    if (protectedTarget.privateHeaders) changes.$set.privateHeaders = protectedTarget.privateHeaders
    let id
    if (previous) {
      const result = await Job.updateOne({ _id: previous._id, project }, changes)
      if (!result.matchedCount) throw new AppError(404, 'Job not found')
      id = previous._id
    } else id = (await Job.create({ ...data, project }))._id
    await scheduler.reconcile(id)
    const job = await getJob(project, String(id))
    emit(project, 'job:update', job)
    emit(project, 'stats:update', {})
    return job
  }
  return {
    create: (project, values) => save(project, values),
    async edit(project, id, values) {
      return save(project, values, await getJob(project, id, true))
    },
    async status(project, id, status) {
      const job = await getJob(project, id)
      await Job.updateOne({ _id: job._id }, { $set: { status } })
      await scheduler.reconcile(id)
      const changed = await getJob(project, id)
      emit(project, 'job:update', changed)
      emit(project, 'stats:update', {})
      return changed
    },
    async remove(project, id) {
      const job = await getJob(project, id)
      await runner.whileIdle(id, () => Job.deleteOne({ _id: job._id, project }))
      await scheduler.reconcile(id)
      emit(project, 'job:update', { _id: id, deleted: true })
      emit(project, 'stats:update', {})
      return null
    },
    async run(project, id) {
      const job = await getJob(project, id, true)
      const { run } = await runner.launch(job, 'manual')
      return run
    },
    async duplicate(project, id) {
      const job = await getJob(project, id, true)
      const { name, description, scheduleCron, timezone, target, timeoutMs, retries, tags } = job
      const base = name.slice(0, 80)
      const copies = await Job.find({
        project,
        name: { $gte: base + ' (copy', $lt: base + ' (copy\uffff' },
      })
        .select('name')
        .lean()
      const names = new Set(copies.map((copy) => copy.name))
      let candidate = base + ' (copy)'
      for (let i = 2; names.has(candidate); i++) candidate = base + ' (copy ' + i + ')'
      const clone = {
        project,
        name: candidate,
        description,
        scheduleCron,
        timezone,
        target,
        timeoutMs,
        retries,
        tags,
        status: 'paused',
        privateHeaders: job.privateHeaders,
      }
      const result = await Job.create(clone)
      const created = await getJob(project, result.id)
      emit(project, 'job:update', created)
      return created
    },
  }
}
export async function listRuns(project, id, query) {
  const job = await getJob(project, id)
  const filter = { project, job: job._id }
  if (query.status) filter.status = query.status
  if (query.from || query.to)
    filter.createdAt = {
      ...(query.from && { $gte: new Date(query.from) }),
      ...(query.to && { $lte: new Date(query.to) }),
    }
  if (query.before) {
    const previous = await JobRun.findOne({ project, job: job._id, _id: query.before })
      .select('createdAt')
      .lean()
    if (!previous) throw new AppError(400, 'Run cursor is no longer available')
    filter.$or = [
      { createdAt: { $lt: previous.createdAt } },
      { createdAt: previous.createdAt, _id: { $lt: previous._id } },
    ]
  }
  const rows = await JobRun.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(query.limit + 1)
    .lean()
  const more = rows.length > query.limit
  if (more) rows.pop()
  return { rows, nextCursor: more ? rows.at(-1)._id : null }
}
export async function getRun(project, id) {
  const run = await JobRun.findOne({ project, _id: objectId.parse(id) }).lean()
  if (!run) throw new AppError(404, 'Run not found')
  return run
}
