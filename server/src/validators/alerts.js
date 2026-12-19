import { z } from 'zod'
import { alertStatuses, alertSeverities, alertTypes } from '../models/alerts.js'
import { objectId } from './common.js'
export const alertQuery = z.object({
  status: z.enum(alertStatuses).optional(),
  severity: z.enum(alertSeverities).optional(),
  type: z.enum(alertTypes).optional(),
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
})
export const changeAlert = z.object({ status: z.enum(['acknowledged', 'resolved']) }).strict()
export const changeRule = z
  .object({
    threshold: z.number().min(1).max(100),
    windowMinutes: z.number().int().min(1).max(120),
    enabled: z.boolean(),
  })
  .strict()
