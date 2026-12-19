import 'dotenv/config'
import { simulate } from './traffic.js'
const key = process.env.SIMULATOR_API_KEY
if (!key) {
  console.error('Set SIMULATOR_API_KEY to an active project API key.')
  process.exit(1)
}
const api =
  process.env.SIMULATOR_API_URL ||
  process.env.PUBLIC_API_URL ||
  'http://localhost:' + (process.env.PORT || 4000)
const target = new URL('/api/ingest/batch', api)
const controller = new AbortController()
function stop() {
  controller.abort()
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
let batches = 0
console.log('Sending demo traffic to ' + target.origin + '. Press Ctrl+C to stop.')
try {
  await simulate(async (entries, signal) => {
    const response = await fetch(target, {
      method: 'POST',
      signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      headers: { 'content-type': 'application/json', 'x-api-key': key },
      body: JSON.stringify({ entries }),
    })
    if (!response.ok) throw new Error('Ingestion returned HTTP ' + response.status)
    await response.json()
    batches += 1
    if (batches % 10 === 0) console.log(batches + ' batches accepted')
  }, controller.signal)
} catch (error) {
  if (!controller.signal.aborted) {
    console.error('Demo traffic stopped: ' + error.message)
    process.exitCode = 1
  }
} finally {
  process.removeListener('SIGINT', stop)
  process.removeListener('SIGTERM', stop)
  console.log('Demo traffic stopped after ' + batches + ' accepted batches.')
}
