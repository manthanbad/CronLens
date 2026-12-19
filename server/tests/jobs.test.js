import './setup.js'
import { jest } from '@jest/globals'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { Project, User } from '../src/models/index.js'
import { Job, JobRun } from '../src/models/jobs.js'
import { createRuntime } from '../src/services/runtime.js'
import { createRunner, recoverRuns } from '../src/services/runner.js'
import { nextRun, nextRuns } from '../src/scheduler/cron.js'
import { resolveTarget } from '../src/services/targets.js'
import { login } from '../src/services/auth.js'
import { AppError } from '../src/utils/http.js'
import bcrypt from 'bcrypt'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { requestTarget } from '../src/services/targets.js'
import { env } from '../src/config/env.js'
const payload = {
  name: 'payments-sync',
  scheduleCron: '*/5 * * * *',
  timezone: 'UTC',
  target: {
    method: 'GET',
    url: 'https://example.com/tasks',
    headers: { Authorization: 'Bearer demo-token' },
  },
  retries: { max: 2, backoffMs: 200 },
}
async function projectFixture() {
  const user = await User.create({
    name: 'Owner',
    email: 'owner@example.test',
    passwordHash: await bcrypt.hash('secret-pass', 4),
  })
  return { user, project: await Project.create({ name: 'Jobs', slug: 'jobs', owner: user.id }) }
}
test('validates five cron fields and calculates timezone-aware future times', () => {
  const base = new Date('2026-01-01T00:00:00.000Z')
  expect(nextRuns('*/10 * * * *', 'UTC', 2, base).map((d) => d.toISOString())).toEqual([
    '2026-01-01T00:10:00.000Z',
    '2026-01-01T00:20:00.000Z',
  ])
  expect(nextRun('0 9 * * *', 'Asia/Kolkata', base).toISOString()).toBe('2026-01-01T03:30:00.000Z')
  expect(() => nextRun('* * * * * *', 'UTC', base)).toThrow()
  expect(() => nextRun('61 * * * *', 'UTC', base)).toThrow()
})
test('rejects private, special-use and mixed DNS results, allows public DNS', async () => {
  for (const url of [
    'http://localhost',
    'http://127.0.0.1',
    'http://10.0.0.1',
    'http://169.254.169.254',
    'http://[::ffff:192.168.1.4]',
    'http://192.0.2.3',
  ]) {
    await expect(resolveTarget(url, { allowPrivate: false })).rejects.toMatchObject({ status: 400 })
  }
  const resolve = jest.fn().mockResolvedValue([
    { address: '93.184.216.34', family: 4 },
    { address: '172.16.0.1', family: 4 },
  ])
  await expect(
    resolveTarget('https://example.org', { resolve, allowPrivate: false }),
  ).rejects.toMatchObject({ status: 400 })
  resolve.mockResolvedValue([{ address: '93.184.216.34', family: 4 }])
  await expect(
    resolveTarget('https://example.org', { resolve, allowPrivate: false }),
  ).resolves.toMatchObject({ address: '93.184.216.34', family: 4 })
  expect(resolve).toHaveBeenCalledWith('example.org', { all: true })
  await expect(
    resolveTarget('ftp://example.org', { resolve, allowPrivate: false }),
  ).rejects.toMatchObject({ status: 400 })
})
test('CRUD arms, updates, boots, pauses and removes exactly one schedule per job', async () => {
  const { project } = await projectFixture()
  const token = (await login({ email: 'owner@example.test', password: 'secret-pass' })).accessToken
  const timers = new Map()
  let now = Date.parse('2026-01-01T00:00:00Z')
  const requestTarget = jest
    .fn()
    .mockResolvedValue({ httpStatus: 200, responseSnippet: 'Bearer demo-token ok' })
  const runtime = createRuntime({
    checkTarget: jest.fn(),
    schedulerOptions: {
      now: () => now,
      setTimer: (fn, delay) => {
        const key = Symbol()
        timers.set(key, { fn, delay })
        return key
      },
      clearTimer: (key) => timers.delete(key),
    },
    runnerOptions: { request: requestTarget },
  })
  const http = request(createApp(runtime))
  const path = '/api/projects/' + project.id + '/jobs'
  const auth = (req) => req.set('Authorization', 'Bearer ' + token)
  try {
    const bad = await auth(http.post(path)).send({ ...payload, scheduleCron: 'bad' })
    expect(bad.status).toBe(400)
    expect(bad.body.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'scheduleCron' })]),
    )
    const created = await auth(http.post(path)).send(payload)
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      success: true,
      data: {
        nextRunAt: '2026-01-01T00:05:00.000Z',
        target: { headers: { authorization: '[redacted]' } },
      },
    })
    const id = created.body.data._id
    expect(JSON.stringify(created.body)).not.toContain('Bearer demo-token')
    expect((await Job.findById(id).select('+privateHeaders')).privateHeaders).toBeTruthy()
    expect(timers.size).toBe(1)
    await runtime.scheduler.start()
    await runtime.scheduler.start()
    expect(runtime.scheduler.count()).toBe(1)
    expect(timers.size).toBe(1)
    const [timer] = timers.values()
    expect(timer.delay).toBe(300_000)
    now += timer.delay
    await timer.fn()
    while (runtime.runner.isRunning(id)) await new Promise((resolve) => setTimeout(resolve, 5))
    const run = await JobRun.findOne({ job: id })
    expect(run).toMatchObject({
      trigger: 'schedule',
      status: 'success',
      responseSnippet: '[redacted] ok',
      httpStatus: 200,
    })
    expect(requestTarget.mock.calls[0][0].headers.authorization).toBe('Bearer demo-token')
    expect(
      (await auth(http.patch(path + '/' + id + '/status')).send({ status: 'paused' })).body.data
        .nextRunAt,
    ).toBeNull()
    expect(timers.size).toBe(0)
    const resumed = await auth(http.patch(path + '/' + id + '/status')).send({ status: 'active' })
    expect(resumed.status).toBe(200)
    const cloned = await auth(http.post(path + '/' + id + '/duplicate')).send({})
    expect(cloned.body.data.status).toBe('paused')
    expect(timers.size).toBe(1)
    const deleted = await auth(http.delete(path + '/' + id))
    expect(deleted.status).toBe(200)
    expect(await Job.findById(id)).toBeNull()
    expect(timers.size).toBe(0)
    expect(await JobRun.countDocuments({ job: id })).toBe(1)
  } finally {
    await runtime.scheduler.stop()
    await runtime.runner.stop()
  }
})
test('prevents overlapping runs and persists exponential retries, timeout and final status', async () => {
  const { project } = await projectFixture()
  const job = await Job.create({ ...payload, project: project.id })
  let release
  const request = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )
    .mockRejectedValueOnce(new AppError(408, 'Target request timed out'))
    .mockResolvedValueOnce({ httpStatus: 503, responseSnippet: 'temporary' })
  const sleep = jest.fn().mockResolvedValue(undefined)
  const runner = createRunner({ request, sleep })
  const { done } = await runner.launch(job.toObject())
  await expect(runner.launch(job.toObject())).rejects.toMatchObject({ status: 409 })
  while (!release) await new Promise((resolve) => setTimeout(resolve, 5))
  release({ httpStatus: 502, responseSnippet: 'upstream failure' })
  await expect(done).resolves.toMatchObject({
    status: 'failed',
    final: true,
    attempt: 3,
    httpStatus: 503,
  })
  expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([200, 400])
  const runs = await JobRun.find({ job: job.id }).sort('attempt').lean()
  expect(runs.map((r) => [r.trigger, r.status, r.final])).toEqual([
    ['manual', 'failed', false],
    ['retry', 'timeout', false],
    ['retry', 'failed', true],
  ])
  expect(new Set(runs.map((r) => String(r.executionId))).size).toBe(1)
  expect((await Job.findById(job.id)).lastStatus).toBe('failed')
  await runner.stop()
})
test('recovers interrupted executions on startup without replaying the target', async () => {
  const { project } = await projectFixture()
  const job = await Job.create({ ...payload, project: project.id })
  const executionId = job._id
  await JobRun.create({
    job: job.id,
    project: project.id,
    executionId,
    trigger: 'schedule',
    attempt: 1,
    status: 'running',
  })
  await recoverRuns()
  expect(await JobRun.findOne({ executionId })).toMatchObject({
    status: 'failed',
    final: true,
    error: expect.stringContaining('restart'),
  })
  expect((await Job.findById(job.id)).lastStatus).toBe('failed')
})
test('serializes a concurrent deletion against launch and rejects stale job records', async () => {
  const { project } = await projectFixture()
  const job = await Job.create({ ...payload, project: project.id })
  const runner = createRunner()
  let proceed
  const boundary = new Promise((resolve) => {
    proceed = resolve
  })
  const deleting = runner.whileIdle(job.id, async () => {
    await boundary
    return Job.deleteOne({ _id: job.id })
  })
  await expect(runner.launch(job.toObject())).rejects.toMatchObject({ status: 409 })
  proceed()
  await deleting
  await expect(runner.launch(job.toObject())).rejects.toMatchObject({ status: 404 })
  expect(await JobRun.countDocuments()).toBe(0)
})
test('real HTTP runner caps response reads, enforces the timeout and leaves redirects unfollowed', async () => {
  const old = env.ALLOW_PRIVATE_TARGETS
  env.ALLOW_PRIVATE_TARGETS = true
  let redirected = 0
  const http = createServer((req, res) => {
    if (req.url === '/timeout') return
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/redirected' })
      res.end()
      return
    }
    if (req.url === '/redirected') redirected += 1
    res.end('x'.repeat(40_000))
  })
  http.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const get = (path, time = 5000) =>
    requestTarget(
      { method: 'GET', url: 'http://127.0.0.1:' + http.address().port + path, headers: {} },
      time,
    )
  try {
    const capped = await get('/cap')
    expect(capped).toMatchObject({ httpStatus: 200, responseSnippet: 'x'.repeat(4096) })
    await expect(get('/timeout', 100)).rejects.toMatchObject({ status: 408 })
    await expect(get('/redirect')).resolves.toMatchObject({ httpStatus: 302 })
    expect(redirected).toBe(0)
  } finally {
    env.ALLOW_PRIVATE_TARGETS = old
    http.closeAllConnections()
    await new Promise((resolve) => http.close(resolve))
  }
})
