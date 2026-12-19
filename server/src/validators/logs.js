import { z } from 'zod'
import { levels } from '../models/logs.js'
import { name, objectId } from './common.js'
const iso = z.iso.datetime({ offset: true })
const maxFuture = 5 * 60_000
const metaKey = /^[a-zA-Z_][\w-]{0,63}$/
function safeMeta(value, depth = 0) {
  if (depth > 8) return false
  if (Array.isArray(value)) return value.length <= 100 && value.every((v) => safeMeta(v, depth + 1))
  if (value && typeof value === 'object') {
    return (
      Object.keys(value).length <= 100 &&
      Object.entries(value).every(
        ([key, v]) =>
          metaKey.test(key) &&
          !['__proto__', 'prototype', 'constructor'].includes(key) &&
          safeMeta(v, depth + 1),
      )
    )
  }
  return true
}
const metadata = z
  .record(z.string(), z.json())
  .refine(
    (value) => Buffer.byteLength(JSON.stringify(value)) <= 8192,
    'Metadata must be at most 8 KB',
  )
  .refine(
    (value) => safeMeta(value),
    'Metadata uses simple field names and at most eight nested levels',
  )
export const logInput = z
  .object({
    service: name(100),
    level: z.enum(levels),
    message: name(4096),
    timestamp: iso
      .refine((v) => Date.parse(v) <= Date.now() + maxFuture, 'Timestamp is too far in the future')
      .optional(),
    meta: metadata.optional(),
    traceId: name(128).optional(),
  })
  .strict()
export const batchInput = z.object({ entries: z.array(logInput).min(1).max(500) }).strict()
const shared = z.object({
  levels: z
    .string()
    .max(40)
    .transform((v) => Array.from(new Set(v.split(',').filter(Boolean))))
    .pipe(z.array(z.enum(levels)))
    .optional(),
  service: name(100).optional(),
  from: iso.optional(),
  to: iso.optional(),
  q: name(160).optional(),
  meta: z
    .string()
    .trim()
    .min(3)
    .max(200)
    .refine(
      (v) =>
        metaKey.test(v.split(':')[0]) &&
        v.includes(':') &&
        v.split(':').slice(1).join(':').trim().length > 0,
      'Use key:value',
    )
    .optional(),
  runId: objectId.optional(),
  jobId: objectId.optional(),
})
const order = (v) => !v.from || !v.to || Date.parse(v.from) <= Date.parse(v.to)
export const logQuery = shared
  .extend({
    limit: z.coerce.number().int().min(1).max(200).default(100),
    cursor: z
      .string()
      .regex(/^[\w-]{10,160}$/)
      .optional(),
  })
  .refine(order, { path: ['to'], message: 'End date must follow start date' })
export const logStatsQuery = shared.refine(order, {
  path: ['to'],
  message: 'End date must follow start date',
})
