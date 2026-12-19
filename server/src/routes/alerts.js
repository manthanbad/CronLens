import { Router } from 'express'
import { roles } from '../middleware/auth.js'
import { asyncHandler as run } from '../utils/http.js'
import { validate, empty } from '../validators/common.js'
import { changeAlert, changeRule } from '../validators/alerts.js'
import * as c from '../controllers/alerts.js'
export const alerts = Router()
alerts.get('/', run(c.list))
alerts.get('/:alertId', run(c.get))
alerts.patch('/:alertId', roles('owner', 'member'), validate(changeAlert), run(c.change))
export const rules = Router()
rules.get('/', run(c.rules))
rules.put('/:type', roles('owner'), validate(changeRule), run(c.editRule))
export const inbox = Router()
inbox.get('/', run(c.inbox))
inbox.patch('/read', validate(empty), run(c.read))
inbox.patch('/:notificationId/read', validate(empty), run(c.read))
