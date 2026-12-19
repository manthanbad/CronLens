import bcrypt from 'bcrypt'
import mongoose, { Types } from 'mongoose'
import { env } from '../config/env.js'
import { connect, initModels } from '../config/db.js'
import { Alert, AlertRule } from '../models/alerts.js'
import { ApiKey, Project, User } from '../models/index.js'
import { Job, JobRun } from '../models/jobs.js'
import { LogEntry } from '../models/logs.js'
import { alertEngine, ensureRules } from '../services/alerts.js'
import { createKey } from '../services/projects.js'
import { nextRun } from '../scheduler/cron.js'
import { demoServices, trafficEvent } from '../simulator/traffic.js'
const demoPassword = 'CronLens-demo-2026'
const demoOwner = 'owner@cronlens.test'
const demoViewer = 'viewer@cronlens.test'
const minutes = 60_000
const hours = 60 * minutes
const demoJobs = [
  [
    'Payments sync',
    'Synchronize payment authorizations with the ledger.',
    '*/10 * * * *',
    'ok',
    'active',
    'payments',
  ],
  [
    'Inventory refresh',
    'Refresh product quantities from the warehouse.',
    '*/15 * * * *',
    'ok',
    'active',
    'commerce',
  ],
  [
    'Webhook delivery',
    'Deliver queued events to an upstream demo endpoint.',
    '*/7 * * * *',
    'flaky',
    'active',
    'gateway',
  ],
  [
    'Daily report',
    'Generate and publish a morning operations report.',
    '0 9 * * *',
    'slow',
    'active',
    'reporting',
  ],
  [
    'Session cleanup',
    'Remove stale sessions and authentication artifacts.',
    '0 * * * *',
    'ok',
    'active',
    'auth',
  ],
  [
    'Settlement export',
    'Export settled transactions for reconciliation.',
    '30 17 * * 1-5',
    'fail',
    'paused',
    'payments',
  ],
]
async function upsertUser(name, email, role, passwordHash) {
  return User.findOneAndUpdate(
    { email },
    { $setOnInsert: { name, email, role, passwordHash } },
    { upsert: true, returnDocument: 'after' },
  )
}
async function seedRuns(project, jobs, now) {
  if (await JobRun.exists({ project, trigger: 'schedule' })) return
  const rows = []
  const logs = []
  for (const [i, job] of jobs.entries()) {
    const count = i === 3 ? 7 : 74 - i * 7
    const jobRows = []
    for (let step = 0; step < count; step++) {
      const ending = new Date(now - (i * 5 + 9) * minutes - step * ((7 * 24 * hours) / count))
      const failure = (step === 0 && [2, 5].includes(i)) || (step + i * 2) % 23 === 6
      const elapsed = 140 + Math.floor(Math.random() * 2700)
      const started = new Date(ending - elapsed)
      const _id = new Types.ObjectId()
      const status = failure ? 'failed' : 'success'
      const httpStatus = failure ? 503 : 200
      const row = {
        _id,
        executionId: _id,
        job: job._id,
        project,
        trigger: 'schedule',
        attempt: 1,
        status,
        startedAt: started,
        finishedAt: ending,
        durationMs: elapsed,
        httpStatus,
        final: true,
        createdAt: started,
        ...(failure && { error: 'Target returned HTTP 503' }),
      }
      jobRows.push(row)
      for (const [stage, time] of [
        ['Execution started', started],
        [failure ? 'Execution failed' : 'Execution succeeded', ending],
      ]) {
        logs.push({
          job: job._id,
          jobRun: _id,
          project,
          service: job.name,
          level: time === ending && failure ? 'error' : 'info',
          message: stage,
          timestamp: time,
          source: 'job',
          meta: {
            demo: true,
            attempt: 1,
            executionId: String(_id),
            status: time === started ? 'running' : status,
            httpStatus,
          },
        })
      }
    }
    await Job.updateOne(
      { _id: job._id },
      { $set: { lastRunAt: jobRows[0].finishedAt, lastStatus: jobRows[0].status } },
    )
    rows.push(...jobRows)
  }
  await JobRun.insertMany(rows)
  await LogEntry.insertMany(logs)
}
async function seedLogs(project, now) {
  if (await LogEntry.exists({ project, source: 'api', 'meta.demo': true })) return
  const patterns = [3.8, 7.2, 18.4, 31, 60]
  const rows = Array.from({ length: 4200 }, (_, i) => {
    const offset = i < 1450 ? (i / 1450) * 23.5 * hours : (24 + ((i - 1450) / 2750) * 144) * hours
    const age = Math.max(4 * minutes, offset + Math.random() * 22 * minutes)
    const burst = patterns.some((spot) => Math.abs(age / hours - spot) < 0.35)
    const service = demoServices[i % demoServices.length]
    return {
      ...trafficEvent(
        service,
        new Date(now - age),
        burst ? 0.42 : service === 'payments' ? 0.045 : 0.019,
      ),
      project,
      source: 'api',
    }
  })
  await LogEntry.insertMany(rows)
}
async function seedAlerts(project, jobs, now) {
  if (await Alert.exists({ project })) return
  const engine = alertEngine()
  const failed = await JobRun.findOne({ project, job: jobs[2]._id, status: 'failed' })
    .sort({ finishedAt: -1 })
    .lean()
  const jobRule = await AlertRule.findOne({ project, type: 'job_failed' })
  const spikeRule = await AlertRule.findOne({ project, type: 'error_rate_spike' })
  if (failed)
    await engine.deliver({
      project,
      rule: jobRule._id,
      type: 'job_failed',
      fingerprint: 'seed-job',
      severity: 'critical',
      title: 'Webhook delivery failed',
      details: 'The demo upstream returned HTTP 503 during the last delivery attempt.',
      relatedJob: failed.job,
      relatedRun: failed._id,
      createdAt: failed.finishedAt,
    })
  const at = new Date(now - 3.8 * hours)
  await engine.deliver({
    project,
    rule: spikeRule._id,
    type: 'error_rate_spike',
    fingerprint: 'seed-spike',
    severity: 'warning',
    title: 'Payment errors rose above baseline',
    details: 'A burst of processor timeouts increased the error rate.',
    createdAt: at,
    measurement: {
      from: new Date(at - 15 * minutes).toISOString(),
      to: at.toISOString(),
      rate: 0.24,
      baseline: 0.04,
      ratio: 6,
    },
  })
}
if (env.NODE_ENV === 'production' && process.env.SEED_DEMO_IN_PRODUCTION !== 'true') {
  console.error(
    'Demo credentials are public. Use a dedicated demo deployment to enable production seeding.',
  )
  process.exit(1)
}
try {
  await connect()
  await initModels()
  const now = Date.now()
  const hash = await bcrypt.hash(demoPassword, 12)
  const owner = await upsertUser('Alex Morgan', demoOwner, 'owner', hash)
  const viewer = await upsertUser('Taylor Chen', demoViewer, 'viewer', hash)
  const project = await Project.findOneAndUpdate(
    { owner: owner.id, slug: 'production-observability' },
    {
      $setOnInsert: {
        name: 'Production observability',
        members: [{ user: viewer.id, role: 'viewer' }],
      },
    },
    { upsert: true, returnDocument: 'after' },
  )
  const projectId = project._id
  await ensureRules(projectId)
  const base = new URL(env.PUBLIC_API_URL || 'http://localhost:' + env.PORT)
  const jobs = await Promise.all(
    demoJobs.map(([name, description, scheduleCron, endpoint, status, tag]) =>
      Job.findOneAndUpdate(
        { project: projectId, name },
        {
          $setOnInsert: {
            description,
            scheduleCron,
            timezone: 'UTC',
            status,
            target: {
              method: 'GET',
              url: new URL('/api/demo/' + endpoint, base).href,
              headers: {},
            },
            tags: [tag],
            timeoutMs: endpoint === 'slow' ? 4500 : 3500,
            retries: { max: endpoint === 'ok' ? 0 : 2, backoffMs: 600 },
            nextRunAt: status === 'active' ? nextRun(scheduleCron, 'UTC', new Date(now)) : null,
            createdAt: new Date(now - 7 * 24 * hours),
          },
        },
        { upsert: true, returnDocument: 'after', timestamps: false },
      ),
    ),
  )
  await seedRuns(projectId, jobs, now)
  await seedLogs(projectId, now)
  await seedAlerts(projectId, jobs, now)
  const existing = await ApiKey.exists({
    project: projectId,
    name: 'Demo ingestion key',
    revokedAt: null,
  })
  if (!existing) {
    const key = await createKey(projectId, 'Demo ingestion key')
    console.log('Demo API key (shown once): ' + key.key)
  } else console.log('Demo API key already exists. Create a new key in Settings if needed.')
  console.log('Owner: ' + demoOwner + ' / ' + demoPassword)
  console.log('Viewer: ' + demoViewer + ' / ' + demoPassword)
  console.log('Demo project ready: ' + project.name)
} finally {
  await mongoose.disconnect()
}
