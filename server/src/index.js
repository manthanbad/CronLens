import { createServer } from 'node:http'
import mongoose from 'mongoose'
import { createApp } from './app.js'
import { connect, initModels } from './config/db.js'
import { env } from './config/env.js'
import { createRuntime } from './services/runtime.js'
import { recoverRuns } from './services/runner.js'
import { attachSockets, eventHub } from './sockets/index.js'
import { startSpikeDetector } from './services/alerts.js'
await connect()
await initModels()
const hub = eventHub()
const runtime = createRuntime({ emit: hub.emit })
await recoverRuns(runtime.recoverLog)
await runtime.scheduler.start()
const server = createServer(createApp(runtime, { serveClient: true }))
const io = attachSockets(server, hub)
const detector = startSpikeDetector(runtime.engine)
server.listen(env.PORT, env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () =>
  console.log(`CronLens API listening on ${env.PORT}`),
)
const stop = async () => {
  await runtime.scheduler.stop()
  await detector.stop()
  await runtime.runner.stop()
  await runtime.simulator.stopAll()
  runtime.stream.stop()
  await new Promise((resolve) => io.close(resolve))
  await mongoose.disconnect()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
