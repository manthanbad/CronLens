import rateLimit from 'express-rate-limit'
import { AppError } from '../utils/http.js'
export const limit = (windowMs, limit) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError(429, 'Too many requests. Try again shortly.')),
  })
