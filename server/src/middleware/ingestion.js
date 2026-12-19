import { ApiKey } from '../models/index.js'
import { digest } from '../services/auth.js'
import { AppError, asyncHandler } from '../utils/http.js'
export const ingestKey = asyncHandler(async (req, _res, next) => {
  const raw = req.get('x-api-key')
  if (!raw || !/^cl_[A-Za-z0-9_-]{43}$/.test(raw))
    throw new AppError(401, 'API key is invalid or revoked')
  const key = await ApiKey.findOne({ keyHash: digest(raw), revokedAt: null }).lean()
  if (!key) throw new AppError(401, 'API key is invalid or revoked')
  req.apiKey = key
  next()
})
