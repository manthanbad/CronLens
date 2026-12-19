import './setup.js'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { Project, User, ApiKey } from '../src/models/index.js'
import { LogEntry } from '../src/models/logs.js'
import { login } from '../src/services/auth.js'
import { createKey, revokeKey } from '../src/services/projects.js'
import { ingestRequestsPerMinute } from '../src/routes/logs.js'
import { createRuntime } from '../src/services/runtime.js'
const testLog = {
  service: 'worker',
  level: 'error',
  message: 'Payment authorization failed',
  meta: { status: 503 },
}
async function fixture() {
  const user = await User.create({
    name: 'Owner',
    email: 'owner@example.test',
    passwordHash: await bcrypt.hash('secret-pass', 4),
  })
  const project = await Project.create({ name: 'Demo', slug: 'demo', owner: user.id })
  const token = (await login({ email: user.email, password: 'secret-pass' })).accessToken
  const key = await createKey(project.id, 'test key')
  return { project, token, key }
}
test('single and batch ingestion preserve fields, update API key use, and emit batched logs', async () => {
  const { project, key } = await fixture()
  const events = []
  const runtime = createRuntime({ emit: (...args) => events.push(args) })
  const app = request(createApp(runtime))
  const send = (path) => app.post('/api/ingest' + path).set('x-api-key', key.key)
  const one = await send('').send(testLog)
  expect(one.status).toBe(201)
  expect(one.body).toMatchObject({
    success: true,
    data: { ...testLog, project: project.id, source: 'api' },
  })
  const batch = await send('/batch').send({
    entries: [
      { ...testLog, level: 'info', traceId: 'a' },
      { ...testLog, service: 'gateway' },
    ],
  })
  expect(batch.body).toEqual({ success: true, data: { accepted: 2 } })
  expect(await LogEntry.countDocuments({ project: project.id })).toBe(3)
  expect((await ApiKey.findById(key._id)).lastUsedAt).toBeInstanceOf(Date)
  runtime.stream.stop()
  expect(events[0]).toMatchObject([
    project.id,
    'log:new',
    [{ source: 'api' }, { traceId: 'a' }, { service: 'gateway' }],
  ])
})
test('rejects invalid batches, missing and revoked keys, oversized requests, and unknown fields', async () => {
  const { project, key } = await fixture()
  const app = request(createApp())
  expect((await app.post('/api/ingest').send(testLog)).status).toBe(401)
  const send = (path) => app.post('/api/ingest' + path).set('x-api-key', key.key)
  const invalid = await send('/batch').send({
    entries: [testLog, { ...testLog, level: 'verbose' }],
  })
  expect(invalid.status).toBe(400)
  expect(invalid.body).toMatchObject({ success: false, errors: [{ field: 'entries.1.level' }] })
  const impossible = await send('/batch').send({
    entries: Array.from({ length: 501 }, () => testLog),
  })
  expect(impossible.status).toBe(400)
  expect((await send('').send({ ...testLog, project: project.id })).status).toBe(400)
  expect((await send('').send({ ...testLog, message: 'x'.repeat(270_000) })).body).toEqual({
    success: false,
    message: 'Payload too large',
  })
  await revokeKey(project.id, String(key._id))
  expect((await send('').send(testLog)).status).toBe(401)
  expect(await LogEntry.countDocuments()).toBe(0)
})
test('enforces ingestion request limits with consistent errors', async () => {
  const app = request(createApp())
  for (let index = 0; index < ingestRequestsPerMinute; index++) {
    expect((await app.post('/api/ingest').send(testLog)).status).toBe(401)
  }
  const limited = await app.post('/api/ingest').send(testLog)
  expect(limited.status).toBe(429)
  expect(limited.body).toEqual({ success: false, message: 'Too many requests. Try again shortly.' })
})
test('filters persisted logs and paginates timestamp ties without duplicates', async () => {
  const { project, token } = await fixture()
  const ts = new Date()
  const base = { ...testLog, project: project.id, timestamp: ts, source: 'api' }
  const rows = await LogEntry.insertMany([
    base,
    base,
    base,
    { ...base, level: 'info' },
    { ...base, service: 'gateway' },
    { ...base, timestamp: new Date(ts.getTime() - 10 * 60_000) },
    { ...base, message: 'Different operation' },
    { ...base, meta: { status: 401 } },
  ])
  const other = await Project.create({ name: 'Other', slug: 'other', owner: project.owner })
  await LogEntry.create({ ...base, project: other.id })
  const url = '/api/projects/' + project.id + '/logs'
  const app = request(createApp())
  const get = (path = '', params) =>
    app
      .get(url + path)
      .query(params || {})
      .set('Authorization', 'Bearer ' + token)
  const filters = {
    levels: 'error,fatal',
    service: 'worker',
    q: 'authorization',
    meta: 'status:503',
    from: new Date(ts.getTime() - 300_000).toISOString(),
    to: new Date(ts.getTime() + 300_000).toISOString(),
    limit: 2,
  }
  const first = await get('', filters)
  expect(first.status).toBe(200)
  expect(first.body.data.map((row) => row._id)).toEqual([rows[2].id, rows[1].id])
  const second = await get('', { ...filters, cursor: first.body.meta.nextCursor })
  expect(second.body.data.map((row) => row._id)).toEqual([rows[0].id])
  expect(second.body.meta.nextCursor).toBeNull()
  const stats = await get('/stats', filters)
  expect(stats.body).toMatchObject({
    success: true,
    data: {
      total: 3,
      distribution: { error: 3 },
      services: [{ service: 'worker', count: 3, errors: 3 }],
    },
  })
  expect((await get('', { cursor: 'unusable_cursor' })).status).toBe(400)
  expect((await get('/' + rows[0].id)).body.data._id).toBe(rows[0].id)
  expect(await LogEntry.collection.indexes()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'log_retention', expireAfterSeconds: 1209600 }),
    ]),
  )
})
