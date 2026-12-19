import { ZodError } from 'zod'
import { AppError } from '../utils/http.js'
export const notFound = (_req, _res, next) => next(new AppError(404, 'Route not found'))
export function errorHandler(error, _req, res, next) {
  if (res.headersSent) return next(error)
  let issue = error
  if (error instanceof ZodError)
    issue = new AppError(
      400,
      'Check the highlighted fields',
      error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
    )
  if (error.code === 11000)
    issue = new AppError(
      409,
      'This record already exists',
      Object.keys(error.keyPattern ?? {}).map((field) => ({ field, message: 'Already in use' })),
    )
  if (error.type === 'entity.too.large') issue = new AppError(413, 'Payload too large')
  if (error.type === 'entity.parse.failed') issue = new AppError(400, 'Malformed JSON')
  if (error.name === 'CastError' || error.name === 'ValidationError')
    issue = new AppError(400, 'Invalid data')
  if (!(issue instanceof AppError)) {
    console.error(error.message)
    issue = new AppError(500, 'An unexpected error occurred')
  }
  res
    .status(issue.status)
    .json({ success: false, message: issue.message, ...(issue.errors && { errors: issue.errors }) })
}
