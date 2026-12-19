import { Job } from '../models/jobs.js'
import { nextRun } from './cron.js'
const maxDelay = 2 ** 31 - 1
export function createScheduler({
  runner,
  emit = () => {},
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  const schedules = new Map()
  const locks = new Map()
  let stopped = false
  function clear(id) {
    const entry = schedules.get(id)
    if (entry) clearTimer(entry.timer)
    schedules.delete(id)
  }
  function serial(id, work) {
    const task = (locks.get(id) || Promise.resolve()).catch(() => {}).then(work)
    locks.set(id, task)
    const clean = () => {
      if (locks.get(id) === task) locks.delete(id)
    }
    task.then(clean, clean)
    return task
  }
  function arm(id, entry) {
    entry.timer = setTimer(
      () =>
        serial(id, async () => {
          if (stopped || schedules.get(id) !== entry) return
          if (entry.next.getTime() > now()) {
            arm(id, entry)
            return
          }
          const job = await Job.findById(id).select('+privateHeaders').lean()
          if (
            !job ||
            job.status !== 'active' ||
            job.scheduleCron !== entry.cron ||
            job.timezone !== entry.timezone
          ) {
            await register(id, job)
            return
          }
          await register(id, job)
          try {
            await runner.launch(job, 'schedule')
          } catch (error) {
            if (error.status !== 409)
              console.error('Scheduled execution failed to start:', error.message)
          }
        }).catch((error) => {
          console.error('Cron schedule update failed:', error.message)
          if (stopped || schedules.get(id) !== entry) return
          entry.next = new Date(now() + 30_000)
          arm(id, entry)
        }),
      Math.min(maxDelay, Math.max(0, entry.next.getTime() - now())),
    )
    entry.timer?.unref?.()
  }
  async function register(id, job) {
    const next =
      !stopped && job?.status === 'active'
        ? nextRun(job.scheduleCron, job.timezone, new Date(now()))
        : null
    if (job) await Job.updateOne({ _id: id }, { $set: { nextRunAt: next } })
    clear(id)
    if (next) {
      const entry = { next, cron: job.scheduleCron, timezone: job.timezone }
      schedules.set(id, entry)
      arm(id, entry)
    }
    if (job) emit(job.project, 'job:update', { _id: id, nextRunAt: next })
    return next
  }
  return {
    reconcile(value) {
      const id = String(value)
      return serial(id, async () => register(id, await Job.findById(id).lean()))
    },
    async start() {
      const jobs = await Job.find({ status: 'active' }).select('_id').lean()
      for (const job of jobs) await this.reconcile(job._id)
    },
    async stop() {
      stopped = true
      for (const id of schedules.keys()) clear(id)
      await Promise.allSettled(locks.values())
    },
    count: () => schedules.size,
  }
}
