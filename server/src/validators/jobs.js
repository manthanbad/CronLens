import { z } from 'zod'
import { name, objectId } from './common.js'
import { nextRun } from '../scheduler/cron.js'
import { jobStatuses, runStatuses } from '../models/jobs.js'
export const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']
export const hiddenHeader = '[redacted]'
const isTimezone = (timezone) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone })
    return true
  } catch {
    return false
  }
}
const reservedHeader =
  /^(host|connection|content-length|transfer-encoding|upgrade|te|trailer|expect|proxy-.*)$/i
const headers = z
  .record(
    z.string().regex(/^[!#$%&'*+.^_`|~\da-z-]+$/i),
    z
      .string()
      .regex(/^[\x20-\x7e\x80-\xff\t]*$/)
      .max(2048),
  )
  .refine(
    (h) => Object.keys(h).length <= 24 && Object.keys(h).every((k) => !reservedHeader.test(k)),
    'Use up to 24 headers and omit connection-level headers',
  )
  .refine(
    (h) => new Set(Object.keys(h).map((k) => k.toLowerCase())).size === Object.keys(h).length,
    'Header names must be unique',
  )
const target = z
  .object({
    method: z.enum(methods),
    url: z.string().trim().max(2048).url(),
    headers: headers.default({}),
    body: z
      .json()
      .optional()
      .refine(
        (v) => v === undefined || Buffer.byteLength(JSON.stringify(v)) <= 16384,
        'Body must be at most 16 KB',
      ),
  })
  .strict()
  .refine((t) => !['GET', 'HEAD'].includes(t.method) || t.body == null, {
    path: ['body'],
    message: 'GET and HEAD cannot have a body',
  })
export const jobInput = z
  .object({
    name: name(100),
    description: z.string().trim().max(600).default(''),
    scheduleCron: z.string().trim().min(1).max(160),
    timezone: z.string().max(100).refine(isTimezone, 'Choose a valid IANA timezone'),
    target,
    timeoutMs: z.number().int().min(100).max(30000).default(5000),
    retries: z
      .object({
        max: z.number().int().min(0).max(5),
        backoffMs: z.number().int().min(100).max(10000),
      })
      .strict()
      .default({ max: 0, backoffMs: 500 }),
    status: z.enum(jobStatuses).default('active'),
    tags: z.array(name(30)).max(8).default([]),
  })
  .strict()
  .superRefine((data, ctx) => {
    try {
      nextRun(data.scheduleCron, data.timezone)
    } catch {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduleCron'],
        message: 'Enter a valid five-field cron expression with a future occurrence',
      })
    }
  })
export const jobStatusInput = z.object({ status: z.enum(jobStatuses) }).strict()
export const runQuery = z
  .object({
    status: z.enum(runStatuses).optional(),
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    before: objectId.optional(),
  })
  .refine((v) => !v.from || !v.to || Date.parse(v.from) <= Date.parse(v.to), {
    path: ['to'],
    message: 'End date must follow start date',
  })
