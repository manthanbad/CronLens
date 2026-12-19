import { Router } from 'express'
import { asyncHandler as run } from '../utils/http.js'
import { logInput, batchInput } from '../validators/logs.js'
import { ingestKey } from '../middleware/ingestion.js'
import { limit } from '../middleware/limits.js'
import * as c from '../controllers/logs.js'
import { validate } from '../validators/common.js'
export const ingestRequestsPerMinute = 120
export function createIngestRoutes() {
  const router = Router()
  router.use(limit(60_000, ingestRequestsPerMinute), ingestKey)
  router.post('/', validate(logInput), run(c.ingest))
  router.post('/batch', validate(batchInput), run(c.ingestBatch))
  return router
}
export const logRoutes = Router()
logRoutes.get('/', run(c.list))
logRoutes.get('/stats', run(c.stats))
logRoutes.get('/:logId', run(c.get))
