import { Router } from 'express'
import * as c from '../controllers/jobs.js'
import { roles } from '../middleware/auth.js'
import { asyncHandler as run } from '../utils/http.js'
import { empty, validate } from '../validators/common.js'
import { jobInput, jobStatusInput } from '../validators/jobs.js'
const router = Router({ mergeParams: true })
const write = roles('owner', 'member')
router.get('/', run(c.list))
router.post('/', write, validate(jobInput), run(c.create))
router.get('/:jobId', run(c.get))
router.put('/:jobId', write, validate(jobInput), run(c.edit))
router.patch('/:jobId/status', write, validate(jobStatusInput), run(c.status))
router.delete('/:jobId', write, validate(empty), run(c.remove))
router.post('/:jobId/run', write, validate(empty), run(c.run))
router.post('/:jobId/duplicate', write, validate(empty), run(c.duplicate))
router.get('/:jobId/runs', run(c.history))
router.get('/:jobId/metrics', run(c.metrics))
export default router
