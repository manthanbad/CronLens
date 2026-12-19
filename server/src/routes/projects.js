import { Router } from 'express'
import { z } from 'zod'
import * as c from '../controllers/projects.js'
import { email, empty, name, projectRole, validate } from '../validators/common.js'
import { AppError, asyncHandler as run } from '../utils/http.js'
import { signedIn, projectAccess, roles } from '../middleware/auth.js'
import jobs from './jobs.js'
import { getAttempt } from '../controllers/jobs.js'
import { logRoutes } from './logs.js'
import { alerts, rules, inbox } from './alerts.js'
import {
  overview,
  simulatorStatus,
  simulatorStart,
  simulatorStop,
} from '../controllers/dashboard.js'
const router = Router()
router.use(signedIn)
router.get('/', run(c.list))
router.post(
  '/',
  (req, _res, next) =>
    next(
      req.user.role === 'viewer'
        ? new AppError(403, 'Viewer accounts cannot create projects')
        : undefined,
    ),
  validate(z.object({ name: name(80) }).strict()),
  run(c.create),
)
router.use('/:projectId', projectAccess)
router.use('/:projectId/jobs', jobs)
router.use('/:projectId/logs', logRoutes)
router.use('/:projectId/alerts', alerts)
router.use('/:projectId/alert-rules', rules)
router.use('/:projectId/notifications', inbox)
router.get('/:projectId/retention', c.retention)
router.get('/:projectId/dashboard', run(overview))
router.get('/:projectId/simulator', roles('owner'), simulatorStatus)
router.post('/:projectId/simulator/start', roles('owner'), validate(empty), simulatorStart)
router.post('/:projectId/simulator/stop', roles('owner'), validate(empty), run(simulatorStop))
router.get('/:projectId/runs/:runId', run(getAttempt))
router.get('/:projectId', c.get)
router.get('/:projectId/members', run(c.members))
router.post(
  '/:projectId/members',
  roles('owner'),
  validate(z.object({ email, role: projectRole }).strict()),
  run(c.invite),
)
router.get('/:projectId/keys', roles('owner'), run(c.keys))
router.post(
  '/:projectId/keys',
  roles('owner'),
  validate(z.object({ name: name(80) }).strict()),
  run(c.createKey),
)
router.delete('/:projectId/keys/:keyId', roles('owner'), validate(empty), run(c.revokeKey))
export default router
