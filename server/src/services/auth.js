import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { randomUUID, createHash } from 'node:crypto'
import { Types } from 'mongoose'
import { env } from '../config/env.js'
import { Session, User } from '../models/index.js'
import { AppError } from '../utils/http.js'
const refreshMs = 7 * 24 * 60 * 60 * 1000
export const digest = (value) => createHash('sha256').update(value).digest('hex')
const publicUser = (user) => ({ id: user.id, name: user.name, email: user.email, role: user.role })
const access = (user) =>
  jwt.sign({ type: 'access' }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: user.id,
    expiresIn: '15m',
    audience: 'cronlens',
  })
const refresh = (userId, sessionId) =>
  jwt.sign({ type: 'refresh', sid: String(sessionId) }, env.JWT_REFRESH_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: '7d',
    jwtid: randomUUID(),
    audience: 'cronlens',
  })
function claims(token, type) {
  try {
    const data = jwt.verify(token, type === 'access' ? env.JWT_SECRET : env.JWT_REFRESH_SECRET, {
      algorithms: ['HS256'],
      audience: 'cronlens',
    })
    if (
      data.type !== type ||
      !Types.ObjectId.isValid(data.sub) ||
      (type === 'refresh' && !Types.ObjectId.isValid(data.sid))
    )
      throw new Error()
    return data
  } catch {
    throw new AppError(401, 'Session expired. Please sign in.')
  }
}
export async function authenticate(token) {
  const user = await User.findById(claims(token, 'access').sub)
  if (!user) throw new AppError(401, 'Session expired. Please sign in.')
  return publicUser(user)
}
export const cookieName = 'cronlens_refresh'
export const cookieOptions = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: env.COOKIE_SAME_SITE,
  path: '/api/auth',
  maxAge: refreshMs,
}
export async function register({ name, email, password }) {
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) })
  return openSession(user)
}
export async function login({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash')
  const hash = user?.passwordHash ?? '$2b$12$HXtYQ9EVcQBFy6sTBLlZ/ewI6g4Eq3/eAdj1CTAg1hQpQCNjRMf86'
  const valid = await bcrypt.compare(password, hash)
  if (!user || !valid) throw new AppError(401, 'Email or password is incorrect')
  return openSession(user)
}
async function openSession(user) {
  const sid = new Types.ObjectId()
  const token = refresh(user.id, sid)
  await Session.create({
    _id: sid,
    user: user.id,
    tokenHash: digest(token),
    expiresAt: new Date(Date.now() + refreshMs),
  })
  return { user: publicUser(user), accessToken: access(user), refreshToken: token }
}
export async function rotate(token) {
  const { sub, sid } = claims(token, 'refresh')
  const user = await User.findById(sub)
  if (!user) throw new AppError(401, 'Session expired. Please sign in.')
  const refreshToken = refresh(sub, sid)
  const session = await Session.findOneAndUpdate(
    { _id: sid, user: sub, tokenHash: digest(token), expiresAt: { $gt: new Date() } },
    {
      tokenHash: digest(refreshToken),
      expiresAt: new Date(Date.now() + refreshMs),
    },
  )
  if (!session) throw new AppError(401, 'Session expired. Please sign in.')
  return { user: publicUser(user), accessToken: access(user), refreshToken }
}
export async function logout(token) {
  if (!token) return
  let decoded
  try {
    decoded = claims(token, 'refresh')
  } catch {
    return
  }
  await Session.deleteOne({ _id: decoded.sid, user: decoded.sub, tokenHash: digest(token) })
}
