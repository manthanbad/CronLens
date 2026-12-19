import { env } from '../config/env.js'
import * as auth from '../services/auth.js'
import { AppError, success } from '../utils/http.js'
const session = (res, { refreshToken, ...data }, status) =>
  success(res.cookie(auth.cookieName, refreshToken, auth.cookieOptions), data, status)
export const register = async (req, res) => session(res, await auth.register(req.body), 201)
export const login = async (req, res) => session(res, await auth.login(req.body))
export const refresh = async (req, res) =>
  session(res, await auth.rotate(req.cookies[auth.cookieName]))
export async function logout(req, res) {
  await auth.logout(req.cookies[auth.cookieName])
  const { maxAge: _, ...options } = auth.cookieOptions
  return success(res.clearCookie(auth.cookieName, options), null)
}
export function trustedOrigin(req, _res, next) {
  const origin = req.get('origin')
  const apiOrigin = env.PUBLIC_API_URL && new URL(env.PUBLIC_API_URL).origin
  if (origin && origin !== new URL(env.CLIENT_URL).origin && origin !== apiOrigin)
    return next(new AppError(403, 'Origin is not allowed'))
  next()
}
