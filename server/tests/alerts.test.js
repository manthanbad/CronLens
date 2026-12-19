import './setup.js'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { Alert, AlertRule, Notification } from '../src/models/alerts.js'
import { Project, User } from '../src/models/index.js'
import { Job, JobRun } from '../src/models/jobs.js'
import { LogEntry } from '../src/models/logs.js'
import { ensureRules, alertEngine } from '../src/services/alerts.js'
import { createRuntime } from '../src/services/runtime.js'
import { login } from '../src/services/auth.js'
async function fixture() {
  const password = 'secret-password'
  const passwordHash = await bcrypt.hash(password, 4)
  const [user, viewer] = await User.create([
    { name: 'Owner', email: 'owner@example.test', passwordHash },
    { name: 'Viewer', email: 'viewer@example.test', passwordHash },
  ])
  const project = await Project.create({
    name: 'Demo',
    slug: 'demo',
    owner: user.id,
    members: [{ user: viewer.id, role: 'viewer' }],
  })
  await ensureRules(project._id)
  const token = (await login({ email: user.email, password })).accessToken
  const viewToken = (await login({ email: viewer.email, password })).accessToken
  return { project, user, viewer, token, viewToken }
}
test('detects elevated rolling error rate once per burst and fans out notifications', async () => {
  const { project } = await fixture()
  const events = []
  const engine = alertEngine((...args) => events.push(args))
  const rule = () => AlertRule.findOne({ project: project.id, type: 'error_rate_spike' })
  const now = new Date()
  const seed = (n, level, minutes) =>
    LogEntry.insertMany(
      Array.from({ length: n }, () => ({
        project: project.id,
        service: 'gateway',
        level,
        message: 'Request event',
        source: 'api',
        timestamp: new Date(now.getTime() - minutes * 60_000),
      })),
    )
  await seed(99, 'info', 12)
  await seed(1, 'error', 12)
  await seed(15, 'info', 1)
  await seed(2, 'error', 1)
  await expect(engine.evaluateSpike(await rule(), now)).resolves.toBeNull()
  expect(await Alert.countDocuments()).toBe(0)
  await seed(8, 'fatal', 1)
  const detected = await Promise.all([
    engine.evaluateSpike(await rule(), now),
    engine.evaluateSpike(await rule(), now),
  ])
  expect(detected[0]).toMatchObject({
    severity: 'critical',
    type: 'error_rate_spike',
    measurement: { rate: 0.4, baseline: 0.01, errors: 10 },
  })
  expect(detected[0].id).toBe(detected[1].id)
  expect(await Alert.countDocuments({ project: project.id })).toBe(1)
  expect(await Notification.countDocuments({ project: project.id })).toBe(2)
  expect(events.filter(([, event]) => event === 'alert:new')).toHaveLength(1)
  await seed(900, 'info', 1)
  await expect(engine.evaluateSpike(await rule(), now)).resolves.toBeNull()
  expect((await rule()).spikeSince).toBeUndefined()
})
test('bridges all attempts to LogLens, raises consecutive final failures, and enforces alert roles', async () => {
  const { project, token, viewToken, user, viewer } = await fixture()
  const runtime = createRuntime({
    runnerOptions: {
      request: async () => ({ httpStatus: 503, responseSnippet: 'Unavailable' }),
      sleep: async () => {},
    },
  })
  const job = await Job.create({
    project: project.id,
    name: 'payments-sync',
    timezone: 'UTC',
    scheduleCron: '0 10 * * *',
    target: { url: 'https://example.org', method: 'GET' },
    timeoutMs: 1000,
    retries: { max: 1, backoffMs: 200 },
  })
  const run = async () => {
    const accepted = await runtime.runner.launch(job.toObject())
    return accepted.done
  }
  const first = await run()
  expect(await Alert.countDocuments()).toBe(0)
  await JobRun.updateOne(
    { _id: first._id },
    { $set: { finishedAt: new Date(Date.now() - 86_400_000) } },
  )
  const second = await run()
  await run()
  expect(await Alert.countDocuments()).toBe(1)
  const alert = await Alert.findOne()
  expect(alert).toMatchObject({ type: 'job_failed', status: 'open', relatedRun: second._id })
  const emitted = await LogEntry.find({ project: project.id, jobRun: first._id }).lean()
  expect(emitted.map((row) => row.level)).toEqual(expect.arrayContaining(['warn', 'info', 'error']))
  expect(emitted.every((row) => row.source === 'job' && row.service === job.name)).toBe(true)
  expect(await JobRun.countDocuments({ job: job.id, final: true })).toBe(3)
  const endpoint = '/api/projects/' + project.id
  const app = request(createApp(runtime))
  const withToken = (req, value = token) => req.set('Authorization', 'Bearer ' + value)
  expect((await withToken(app.get(endpoint + '/alert-rules'))).body.data).toHaveLength(2)
  expect(
    (await withToken(app.get(endpoint + '/logs').query({ runId: first.id }))).body.data,
  ).toHaveLength(3)
  expect(
    (await withToken(app.get(endpoint + '/logs').query({ jobId: job.id }))).body.data,
  ).toHaveLength(15)
  expect(
    (
      await withToken(app.patch(endpoint + '/alerts/' + alert.id), viewToken).send({
        status: 'resolved',
      })
    ).status,
  ).toBe(403)
  expect(
    (
      await withToken(app.put(endpoint + '/alert-rules/job_failed'), viewToken).send({
        threshold: 3,
        windowMinutes: 60,
        enabled: true,
      })
    ).status,
  ).toBe(403)
  expect(
    (await withToken(app.patch(endpoint + '/alerts/' + alert.id)).send({ status: 'acknowledged' }))
      .body.data.status,
  ).toBe('acknowledged')
  expect(
    (await withToken(app.patch(endpoint + '/alerts/' + alert.id)).send({ status: 'resolved' })).body
      .data.status,
  ).toBe('resolved')
  expect((await Alert.findById(alert.id)).resolvedAt).toBeInstanceOf(Date)
  expect(
    (await withToken(app.patch(endpoint + '/alerts/' + alert.id)).send({ status: 'acknowledged' }))
      .status,
  ).toBe(409)
  expect(
    (await withToken(app.get(endpoint + '/notifications'), viewToken)).body.data,
  ).toMatchObject({ unread: 1 })
  expect(
    (await withToken(app.patch(endpoint + '/notifications/read'), viewToken)).body.data,
  ).toMatchObject({ unread: 0 })
  expect((await Notification.findOne({ user: viewer.id })).readAt).toBeInstanceOf(Date)
  expect((await Notification.findOne({ user: user.id })).readAt).toBeUndefined()
  runtime.stream.stop()
  await runtime.runner.stop()
})
