import express from 'express'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import mongoose from 'mongoose'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import mongoSanitize from 'express-mongo-sanitize'
import { env } from './config/env.js'
import { errorHandler, notFound } from './middleware/errors.js'
import { limit } from './middleware/limits.js'
import auth from './routes/auth.js'
import projects from './routes/projects.js'
import demo from './routes/demo.js'
import { createIngestRoutes } from './routes/logs.js'
import { createRuntime } from './services/runtime.js'
import { AppError, success } from './utils/http.js'

const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url))
const clientIndex = join(clientDist, 'index.html')
export function createApp(runtime = createRuntime(), { serveClient = false } = {}) {
  const app = express()
  app.locals.jobs = runtime.jobs
  app.locals.logs = runtime.logs
  app.locals.emit = runtime.emit
  app.locals.simulator = runtime.simulator
  app.disable('x-powered-by')
  app.set('trust proxy', env.TRUST_PROXY_HOPS)
  app.use(helmet(), cors({ origin: env.CLIENT_URL, credentials: true }), cookieParser())
  app.use('/api', limit(60_000, 1200), express.json({ limit: '256kb' }), mongoSanitize())
  app.get('/api/health', (_req, res, next) =>
    mongoose.connection.readyState === 1
      ? success(res, { status: 'ok' })
      : next(new AppError(503, 'Database is not connected')),
  )
  app.use('/api/auth', auth)
  app.use('/api/projects', projects)
  app.use('/api/demo', demo)
  app.use('/api/ingest', createIngestRoutes())
  app.use('/api', notFound)
  if (serveClient && existsSync(clientIndex)) {
    app.use(
      '/assets',
      express.static(join(clientDist, 'assets'), { immutable: true, maxAge: '1y' }),
    )
    app.get('*', (req, res, next) => {
      if (req.path !== '/' && !req.get('accept')?.includes('text/html')) return next()
      res.set('Cache-Control', 'no-cache').sendFile(clientIndex)
    })
  }
  app.use(notFound, errorHandler)
  return app
}
