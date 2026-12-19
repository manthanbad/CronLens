import { randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
const samples = {
  'api-gateway': {
    ok: ['GET /v1/projects completed', 'Request routed to upstream', 'Response served from cache'],
    error: ['Upstream returned a bad gateway response', 'Request exceeded its upstream deadline'],
  },
  'auth-service': {
    ok: ['Session refreshed', 'JWT verified', 'Account profile loaded'],
    error: ['Identity provider request failed', 'Session store unavailable'],
  },
  payments: {
    ok: ['Payment authorized', 'Invoice reconciled', 'Settlement status updated'],
    error: ['Payment processor timeout', 'Payment authorization failed'],
  },
  worker: {
    ok: ['Queue batch processed', 'Task acknowledged', 'Report generation finished'],
    error: ['Worker task exhausted retry budget', 'Job payload could not be processed'],
  },
}
export const demoServices = Object.keys(samples)
const randomFrom = (array) => array[Math.floor(Math.random() * array.length)]
export function trafficEvent(service, time = new Date(), errorChance = 0.04) {
  const sample = samples[service]
  const broken = Math.random() < errorChance
  const level = broken
    ? Math.random() < 0.1
      ? 'fatal'
      : 'error'
    : randomFrom(['info', 'info', 'info', 'info', 'debug', 'warn'])
  const httpStatus = broken ? randomFrom([500, 502, 503, 504]) : 200
  return {
    service,
    level,
    message: randomFrom(broken ? sample.error : sample.ok),
    timestamp: time.toISOString(),
    traceId: randomUUID(),
    meta: {
      demo: true,
      httpStatus,
      durationMs: Math.floor(10 + Math.random() * (broken ? 1800 : 430)),
      region: randomFrom(['us-east', 'eu-west', 'ap-south']),
    },
  }
}
export async function simulate(write, signal, { pause = delay } = {}) {
  let tick = 0
  while (!signal.aborted) {
    const cycle = tick % 54
    const burst = cycle >= 8 && cycle < 19
    const count = burst ? 8 + Math.floor(Math.random() * 14) : 3 + Math.floor(Math.random() * 7)
    const rows = Array.from({ length: count }, () =>
      trafficEvent(randomFrom(demoServices), new Date(), burst ? 0.48 : 0.018),
    )
    await write(rows, signal)
    tick += 1
    try {
      await pause(650 + Math.random() * 950, undefined, { signal })
    } catch (error) {
      if (error.name !== 'AbortError') throw error
    }
  }
}
