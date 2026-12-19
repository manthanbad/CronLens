import './setup.js'
import { once } from 'node:events'
import { createServer } from 'node:http'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { io as client } from 'socket.io-client'
import { createApp } from '../src/app.js'
import { Project, User } from '../src/models/index.js'
import { Job, JobRun } from '../src/models/jobs.js'
import { login } from '../src/services/auth.js'
import { createRuntime } from '../src/services/runtime.js'
import { attachSockets, eventHub } from '../src/sockets/index.js'
test('only project members receive run transitions and can read scoped history and metrics', async () => {
  const user = await User.create({
    name: 'Owner',
    email: 'owner@example.test',
    passwordHash: await bcrypt.hash('secret-pass', 4),
  })
  const project = await Project.create({ name: 'Demo', slug: 'demo', owner: user.id })
  const token = (await login({ email: user.email, password: 'secret-pass' })).accessToken
  const hub = eventHub()
  const runtime = createRuntime({
    emit: hub.emit,
    runnerOptions: { request: async () => ({ httpStatus: 200, responseSnippet: 'OK' }) },
  })
  const app = createApp(runtime)
  const server = createServer(app)
  const sockets = attachSockets(server, hub)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  const good = client(url, { auth: { token, projectId: project.id }, reconnection: false })
  const bad = client(url, {
    auth: { token: 'invalid', projectId: project.id },
    reconnection: false,
  })
  const states = []
  good.on('run:update', (r) => states.push(r.status))
  try {
    await Promise.all([once(good, 'connect'), once(bad, 'connect_error')])
    const job = await Job.create({
      project: project.id,
      name: 'daily import',
      timezone: 'UTC',
      scheduleCron: '0 9 * * *',
      target: { method: 'GET', url: 'http://example.com' },
      timeoutMs: 1000,
      retries: { max: 0, backoffMs: 100 },
    })
    const finalEvent = new Promise((resolve) =>
      good.on('run:update', (r) => {
        if (r.final) resolve(r)
      }),
    )
    const http = request(server)
    const path = '/api/projects/' + project.id + '/jobs/' + job.id
    const authorized = (req) => req.set('Authorization', 'Bearer ' + token)
    expect((await authorized(http.post(path + '/run'))).status).toBe(202)
    expect(await finalEvent).toMatchObject({ job: job.id, status: 'success', httpStatus: 200 })
    expect(states).toEqual(['queued', 'running', 'success'])
    const result = await authorized(http.get(path + '/runs?status=success'))
    expect(result.body).toMatchObject({
      success: true,
      data: [{ status: 'success', final: true }],
      meta: { nextCursor: null },
    })
    const metrics = await authorized(http.get(path + '/metrics'))
    expect(metrics.body).toMatchObject({ success: true, data: { total: 1, successRate: 100 } })
    expect(metrics.body.data.heatmap).toHaveLength(30)
    expect(await JobRun.countDocuments({ project: project.id })).toBe(1)
  } finally {
    good.close()
    bad.close()
    await runtime.runner.stop()
    await new Promise((resolve) => sockets.close(resolve))
  }
}, 15000)
