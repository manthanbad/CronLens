import { Router } from 'express'
import { setTimeout as delay } from 'node:timers/promises'
import { validate } from '../validators/common.js'
import { z } from 'zod'
import { asyncHandler, success } from '../utils/http.js'
import { limit } from '../middleware/limits.js'
const router = Router()
router.use(limit(60_000, 90))
const reply = (res, status, details) =>
  status < 400
    ? success(res, details, status)
    : res.status(status).json({ success: false, message: details })
const demos = {
  ok: [200, { message: 'Demo request processed' }],
  fail: [503, 'The demo upstream is unavailable'],
}
for (const [kind, [status, message]] of Object.entries(demos))
  router.get('/' + kind, (_req, res) => reply(res, status, message))
router.post('/ok', validate(z.json().optional()), (_req, res) => reply(res, 200, demos.ok[1]))
router.get('/flaky', (_req, res) =>
  Math.random() < 0.35
    ? reply(res, 502, 'The demo upstream was interrupted')
    : reply(res, 200, demos.ok[1]),
)
router.get(
  '/slow',
  asyncHandler(async (req, res) => {
    const controller = new AbortController()
    res.once('close', () => controller.abort())
    try {
      await delay(3200, undefined, { signal: controller.signal })
      reply(res, 200, { message: 'Slow demo request processed' })
    } catch (error) {
      if (error.name !== 'AbortError') throw error
    }
  }),
)
export default router
