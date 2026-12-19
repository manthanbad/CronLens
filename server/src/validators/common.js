import { z } from 'zod'
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ID')
export const empty = z.object({}).strict()
export const email = z
  .string()
  .trim()
  .email()
  .max(254)
  .transform((s) => s.toLowerCase())
export const password = z
  .string()
  .min(8)
  .refine((v) => Buffer.byteLength(v) <= 72, 'Use at most 72 bytes')
export const name = (max) => z.string().trim().min(1).max(max)
export const projectRole = z.enum(['member', 'viewer'])
export const validate = (schema) => (req, _res, next) => {
  try {
    req.body = schema.parse(req.body ?? {})
    next()
  } catch (error) {
    next(error)
  }
}
