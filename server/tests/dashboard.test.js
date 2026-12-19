import './setup.js'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { Project, User } from '../src/models/index.js'
import { Job } from '../src/models/jobs.js'
import { LogEntry } from '../src/models/logs.js'
import { login } from '../src/services/auth.js'
import { createRuntime } from '../src/services/runtime.js'
test('owner can start and stop project demo traffic and dashboard aggregates stored data', async () => {
  const password = 'test-password'
  const passwordHash = await bcrypt.hash(password, 4)
  const [owner, viewer] = await User.create([
    { name: 'Owner', email: 'owner@example.test', passwordHash },
    { name: 'Viewer', email: 'viewer@example.test', passwordHash },
  ])
  const project = await Project.create({
    name: 'Demo',
    slug: 'demo',
    owner: owner.id,
    members: [{ user: viewer.id, role: 'viewer' }],
  })
  const token = (await login({ email: owner.email, password })).accessToken
  const view = (await login({ email: viewer.email, password })).accessToken
  await Job.create({
    project: project.id,
    name: 'monitor',
    scheduleCron: '*/5 * * * *',
    timezone: 'UTC',
    status: 'active',
    nextRunAt: new Date(Date.now() + 60_000),
  })
  const runtime = createRuntime()
  const app = request(createApp(runtime))
  const path = '/api/projects/' + project.id
  const auth = (req, who = token) => req.set('Authorization', 'Bearer ' + who)
  try {
    expect((await auth(app.post(path + '/simulator/start'), view).send({})).status).toBe(403)
    const start = await auth(app.post(path + '/simulator/start')).send({})
    expect(start.status).toBe(202)
    expect(start.body).toMatchObject({ success: true, data: { running: true } })
    for (let i = 0; i < 30 && !(await LogEntry.exists({ project: project.id })); i++)
      await new Promise((resolve) => setTimeout(resolve, 25))
    const dashboard = await auth(app.get(path + '/dashboard?hours=1'), view)
    expect(dashboard.status).toBe(200)
    expect(dashboard.body).toMatchObject({
      success: true,
      data: { metrics: { active: { value: 1 } }, upcoming: [{ name: 'monitor' }] },
    })
    expect(dashboard.body.data.volume.total).toBeGreaterThan(0)
    expect(dashboard.body.data.services.length).toBeGreaterThan(0)
    expect((await auth(app.post(path + '/simulator/stop')).send({})).body.data).toEqual({
      running: false,
      startedAt: null,
    })
    const count = await LogEntry.countDocuments({ project: project.id })
    await new Promise((resolve) => setTimeout(resolve, 750))
    expect(await LogEntry.countDocuments({ project: project.id })).toBe(count)
  } finally {
    await runtime.simulator.stopAll()
    runtime.stream.stop()
  }
})
