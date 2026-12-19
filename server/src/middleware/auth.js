import { authenticate } from '../services/auth.js'
import { loadProject } from '../services/projects.js'
import { AppError, asyncHandler } from '../utils/http.js'
export const signedIn = asyncHandler(async (req, _res, next) => {
  req.user = await authenticate(req.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1])
  next()
})
export const projectAccess = asyncHandler(async (req, _res, next) => {
  req.project = await loadProject(req.params.projectId, req.user)
  next()
})
export const roles =
  (...allowed) =>
  (req, _res, next) => {
    if (!allowed.includes(req.project.role))
      return next(new AppError(403, 'Your project role cannot perform this action'))
    next()
  }
