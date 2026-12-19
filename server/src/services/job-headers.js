import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'
import { hiddenHeader } from '../validators/jobs.js'
const key = Buffer.from(
  hkdfSync(
    'sha256',
    env.JOB_HEADER_SECRET || env.JWT_REFRESH_SECRET,
    'cronlens',
    'job target headers',
    32,
  ),
)
const sensitive = /authorization|cookie|token|api[-_]?key|secret|password|credential|signature/i
export function decryptHeaders(stored) {
  if (!stored) return {}
  const [iv, tag, data] = stored.split('.').map((v) => Buffer.from(v, 'base64url'))
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'))
}
function encrypt(headers) {
  if (!Object.keys(headers).length) return undefined
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(headers), 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map((value) => value.toString('base64url')).join('.')
}
export function protectHeaders(headers, stored) {
  const previous = decryptHeaders(stored),
    visible = {},
    secret = {}
  for (const [key, value] of Object.entries(headers)) {
    const normalized = key.toLowerCase()
    if (sensitive.test(key)) {
      if (value !== hiddenHeader || normalized in previous) {
        visible[normalized] = hiddenHeader
        secret[normalized] = value === hiddenHeader ? previous[normalized] : value
      }
    } else visible[normalized] = value
  }
  return { headers: visible, privateHeaders: encrypt(secret) }
}
export function redactSnippet(snippet = '', values = []) {
  for (const value of values) if (value) snippet = snippet.split(value).join(hiddenHeader)
  return snippet
}
