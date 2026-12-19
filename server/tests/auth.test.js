import './setup.js'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { ApiKey, Project, Session, User } from '../src/models/index.js'
const app = request(createApp())
const register = (email = 'owner@example.com') =>
  app.post('/api/auth/register').send({ name: 'Demo User', email, password: 'long-passphrase' })
const auth = (req, token) => req.set('Authorization', 'Bearer ' + token)
test('registers, logs in, rotates the refresh cookie and logs out', async () => {
  const signup = await register()
  expect(signup.status).toBe(201)
  expect(signup.body).toMatchObject({ success: true, data: { user: { name: 'Demo User' } } })
  expect(signup.headers['set-cookie'][0]).toContain('HttpOnly')
  expect((await User.findOne().select('+passwordHash')).passwordHash).toMatch(/^\$2/)
  expect((await register()).status).toBe(409)
  const login = await app
    .post('/api/auth/login')
    .send({ email: 'owner@example.com', password: 'long-passphrase' })
  expect(login.status).toBe(200)
  const cookie = login.headers['set-cookie'][0].split(';')[0]
  const refreshed = await app.post('/api/auth/refresh').set('Cookie', cookie)
  expect(refreshed.status).toBe(200)
  expect((await app.post('/api/auth/refresh').set('Cookie', cookie)).status).toBe(401)
  expect(
    (
      await app
        .post('/api/auth/logout')
        .set('Cookie', refreshed.headers['set-cookie'][0].split(';')[0])
    ).status,
  ).toBe(200)
  expect(await Session.countDocuments()).toBe(1)
})
test('enforces membership and owner permissions and stores only key hash', async () => {
  const owner = (await register()).body.data.accessToken
  const viewer = (await register('viewer@example.com')).body.data.accessToken
  const created = await auth(app.post('/api/projects'), owner).send({ name: 'Demo' })
  expect(created.status).toBe(201)
  const path = '/api/projects/' + created.body.data._id
  expect((await auth(app.get(path), viewer)).status).toBe(403)
  expect(
    (
      await auth(app.post(path + '/members'), owner).send({
        email: 'viewer@example.com',
        role: 'viewer',
      })
    ).status,
  ).toBe(201)
  expect((await Project.findOne()).members).toHaveLength(1)
  expect((await auth(app.get(path), viewer)).body.data.role).toBe('viewer')
  expect((await auth(app.post(path + '/keys'), viewer).send({ name: 'Key' })).status).toBe(403)
  const key = await auth(app.post(path + '/keys'), owner).send({ name: 'Key' })
  expect(key.status).toBe(201)
  expect(key.body.data).not.toHaveProperty('keyHash')
  expect((await ApiKey.findOne().select('+keyHash')).keyHash).not.toContain(key.body.data.key)
  expect((await auth(app.delete(path + '/keys/' + key.body.data._id), owner)).status).toBe(200)
  expect((await ApiKey.findOne()).revokedAt).toBeInstanceOf(Date)
})
test('returns consistent validation and authentication errors', async () => {
  expect((await app.post('/api/auth/register').send({ email: 'bad' })).body).toMatchObject({
    success: false,
    errors: [{ field: 'email' }, { field: 'password' }, { field: 'name' }],
  })
  expect((await app.get('/api/projects')).body).toMatchObject({
    success: false,
    message: expect.any(String),
  })
})
