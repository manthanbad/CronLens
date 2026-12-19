import { Router } from 'express'
import { z } from 'zod'
import * as c from '../controllers/auth.js'
import { empty, email, name, password, validate } from '../validators/common.js'
import { asyncHandler as run, success } from '../utils/http.js'
import { signedIn } from '../middleware/auth.js'
import { limit } from '../middleware/limits.js'
const router = Router()
router.use(c.trustedOrigin)
const credentials = z.object({ email, password }).strict()
const authLimit = limit(15 * 60 * 1000, 40)
router.post(
  '/register',
  authLimit,
  validate(credentials.extend({ name: name(80) })),
  run(c.register),
)
router.post('/login', authLimit, validate(credentials), run(c.login))
router.post('/refresh', limit(60 * 1000, 120), validate(empty), run(c.refresh))
router.post('/logout', validate(empty), run(c.logout))
router.get('/me', signedIn, (req, res) => success(res, req.user))
export default router
