import 'dotenv/config'
import { z } from 'zod'

export const env = z
  .object({
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MONGO_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//)
      .default('mongodb://127.0.0.1:27017/cronlens'),
    JWT_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JOB_HEADER_SECRET: z.string().min(32).optional(),
    CLIENT_URL: z.string().url().default('http://localhost:5173'),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(14),
    ALLOW_PRIVATE_TARGETS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((v) => v === 'true'),
    PUBLIC_API_URL: z.string().url().optional(),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    COOKIE_SAME_SITE: z.enum(['lax', 'none']).default('lax'),
  })
  .refine((v) => v.JWT_SECRET !== v.JWT_REFRESH_SECRET, { message: 'Use distinct JWT secrets' })
  .refine((v) => v.NODE_ENV === 'production' || v.COOKIE_SAME_SITE === 'lax', {
    message: 'SameSite=None requires production HTTPS',
  })
  .refine((v) => v.NODE_ENV !== 'production' || !v.ALLOW_PRIVATE_TARGETS, {
    message: 'Private targets are disabled in production',
  })
  .parse(process.env)
