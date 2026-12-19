import { Types } from 'mongoose'
import { setTimeout as delay } from 'node:timers/promises'
import { Job, JobRun } from '../models/jobs.js'
import { decryptHeaders, redactSnippet } from './job-headers.js'
import { requestTarget } from './targets.js'
import { AppError } from '../utils/http.js'

export function createRunner({
  request = requestTarget,
  sleep = delay,
  emit = () => {},
  onRun = async () => {},
  onFinal = async () => {},
} = {}) {
  const active = new Map()
  const shutdown = new AbortController()
  const publish = (run) => emit(run.project, 'run:update', run.toObject())
  const record = async (job, run, stage) => {
    publish(run)
    try {
      await onRun(job, run, stage)
    } catch (error) {
      console.error('Could not write run event:', error.message)
    }
  }
  async function execute(job, run) {
    let attempt = run.attempt
    for (;;) {
      run.status = 'running'
      run.startedAt = new Date()
      await run.save()
      await record(job, run, 'start')
      try {
        const secret = decryptHeaders(job.privateHeaders)
        const result = await request(
          { ...job.target, headers: { ...job.target.headers, ...secret } },
          job.timeoutMs,
          shutdown.signal,
        )
        run.httpStatus = result.httpStatus
        const values = Object.values(secret).flatMap((value) => [
          value,
          value.match(/^(?:Bearer|Basic)\s+(.+)$/i)?.[1],
        ])
        run.responseSnippet = redactSnippet(result.responseSnippet, values).slice(0, 4096)
        run.status = result.httpStatus >= 200 && result.httpStatus < 300 ? 'success' : 'failed'
        if (run.status === 'failed') run.error = 'Target returned HTTP ' + result.httpStatus
      } catch (error) {
        run.status = error.status === 408 ? 'timeout' : 'failed'
        run.error = error instanceof AppError ? error.message : 'Could not execute the HTTP request'
      }
      run.finishedAt = new Date()
      run.durationMs = Math.max(0, run.finishedAt - run.startedAt)
      run.final = run.status === 'success' || attempt > job.retries.max || shutdown.signal.aborted
      await run.save()
      await record(job, run, 'finish')
      if (run.final) break
      try {
        await sleep(job.retries.backoffMs * 2 ** (attempt - 1), undefined, {
          signal: shutdown.signal,
        })
      } catch {
        run.final = true
        await run.save()
        publish(run)
        break
      }
      attempt += 1
      run = await JobRun.create({
        job: job._id,
        project: job.project,
        executionId: run.executionId,
        trigger: 'retry',
        attempt,
        status: 'queued',
      })
      await record(job, run, 'retry')
    }
    await Job.updateOne(
      { _id: job._id },
      { $set: { lastRunAt: run.finishedAt, lastStatus: run.status } },
    )
    emit(job.project, 'job:update', {
      _id: job._id,
      lastRunAt: run.finishedAt,
      lastStatus: run.status,
    })
    emit(job.project, 'stats:update', {})
    try {
      await onFinal(job, run)
    } catch (error) {
      console.error('Could not process final run:', error.message)
    }
    return run
  }
  async function launch(job, trigger = 'manual') {
    const key = String(job._id)
    if (shutdown.signal.aborted) throw new AppError(503, 'Job runner is shutting down')
    if (active.has(key)) throw new AppError(409, 'This job is already running')
    const entry = {}
    active.set(key, entry)
    const accepted = (async () => {
      if (!(await Job.exists({ _id: job._id, project: job.project })))
        throw new AppError(404, 'Job not found')
      const _id = new Types.ObjectId()
      return JobRun.create({
        _id,
        job: job._id,
        project: job.project,
        executionId: _id,
        trigger,
        attempt: 1,
        status: 'queued',
      })
    })()
    entry.done = accepted
      .then((run) => {
        publish(run)
        return execute(job, run)
      })
      .finally(() => active.delete(key))
    entry.done.catch((error) => {
      if (!(error instanceof AppError))
        console.error('Job execution could not be completed:', error.message)
    })
    return { run: await accepted, done: entry.done }
  }
  async function whileIdle(id, work) {
    const key = String(id)
    if (active.has(key))
      throw new AppError(409, 'Wait for the current execution before deleting this job')
    const entry = {}
    active.set(key, entry)
    entry.done = Promise.resolve()
      .then(work)
      .finally(() => active.delete(key))
    return entry.done
  }
  return {
    launch,
    whileIdle,
    isRunning: (id) => active.has(String(id)),
    async stop() {
      shutdown.abort()
      await Promise.allSettled(Array.from(active.values(), (entry) => entry.done))
    },
  }
}

export async function recoverRuns(onRecovery) {
  const interrupted = await JobRun.find({ status: { $in: ['queued', 'running'] } })
  const at = new Date()
  for (const run of interrupted) {
    run.status = 'failed'
    run.error = 'Execution interrupted by server restart'
    run.finishedAt = at
    run.durationMs = run.startedAt ? at - run.startedAt : 0
    run.final = true
    await run.save()
    await Job.updateOne({ _id: run.job }, { $set: { lastRunAt: at, lastStatus: 'failed' } })
    if (onRecovery) {
      const job = await Job.findById(run.job).lean()
      if (job) await onRecovery(job, run, 'finish')
    }
  }
  const pending = await JobRun.aggregate([
    { $sort: { attempt: -1 } },
    { $group: { _id: '$executionId', last: { $first: '$$ROOT' } } },
    { $match: { 'last.final': false } },
  ])
  for (const { last } of pending) {
    await JobRun.updateOne({ _id: last._id }, { $set: { final: true } })
    await Job.updateOne(
      { _id: last.job },
      { $set: { lastRunAt: last.finishedAt, lastStatus: last.status } },
    )
  }
}
