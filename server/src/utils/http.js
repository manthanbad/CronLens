export class AppError extends Error {
  constructor(status, message, errors) {
    super(message)
    this.status = status
    this.errors = errors
  }
}
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next)
export const success = (res, data, status = 200, meta) =>
  res.status(status).json({ success: true, data, ...(meta && { meta }) })
