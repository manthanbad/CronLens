import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import http from 'node:http'
import https from 'node:https'
import ipaddr from 'ipaddr.js'
import { AppError } from '../utils/http.js'
import { env } from '../config/env.js'
const maxResponse = 4096
const blocked = () =>
  new AppError(400, 'The target must resolve to a public IP address', [
    { field: 'target.url', message: 'Private and special-purpose destinations are blocked' },
  ])
const invalidTarget = () =>
  new AppError(400, 'Enter an HTTP or HTTPS URL without credentials or a fragment', [
    { field: 'target.url', message: 'Invalid HTTP target' },
  ])
export function parseTarget(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw invalidTarget()
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash)
    throw invalidTarget()
  return url
}
export function publicAddress(address) {
  if (!ipaddr.isValid(address)) return false
  const normalized = ipaddr.process(address)
  if (normalized.range() !== 'unicast') return false
  if (normalized.kind() === 'ipv4') {
    const [a, b, c] = normalized.octets
    return !(
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    )
  }
  return (
    normalized.match(ipaddr.parse('2000::'), 3) &&
    !normalized.match(ipaddr.parse('2001::'), 23) &&
    !normalized.match(ipaddr.parse('3fff::'), 20)
  )
}
export async function resolveTarget(
  value,
  { allowPrivate = env.ALLOW_PRIVATE_TARGETS, resolve = lookup } = {},
) {
  const url = parseTarget(value)
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (!allowPrivate && /(^|\.)(localhost|local|internal|home\.arpa)\.?$/i.test(hostname))
    throw blocked()
  const family = isIP(hostname)
  const addresses = family
    ? [{ address: hostname, family }]
    : await resolve(hostname, { all: true })
  if (!addresses.length) throw new Error('No target addresses')
  if (!allowPrivate && addresses.some(({ address }) => !publicAddress(address))) throw blocked()
  return { url, ...addresses[0] }
}
export async function validateTarget(value) {
  try {
    await Promise.race([
      resolveTarget(value),
      new Promise((_, reject) => {
        const signal = AbortSignal.timeout(3000)
        signal.addEventListener('abort', () => reject(new Error('DNS timeout')), { once: true })
      }),
    ])
  } catch (error) {
    if (error instanceof AppError) throw error
    throw new AppError(400, 'The target hostname could not be resolved', [
      { field: 'target.url', message: 'Check the hostname and try again' },
    ])
  }
}
function perform({ url, address, family }, target, signal) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http
    const headers = { ...target.headers }
    const body = target.body == null ? undefined : JSON.stringify(target.body)
    if (body !== undefined) {
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type'))
        headers['Content-Type'] = 'application/json'
      headers['Content-Length'] = Buffer.byteLength(body)
    }
    const req = transport.request(
      url,
      {
        method: target.method,
        headers,
        agent: false,
        signal,
        lookup: (_host, options, callback) =>
          options.all ? callback(null, [{ address, family }]) : callback(null, address, family),
      },
      (res) => {
        const chunks = []
        let bytes = 0
        const finish = () =>
          resolve({
            httpStatus: res.statusCode,
            responseSnippet: Buffer.concat(chunks, bytes).toString('utf8'),
          })
        res.on('error', reject)
        res.on('end', finish)
        res.on('data', (chunk) => {
          const retained = chunk.subarray(0, maxResponse - bytes)
          chunks.push(retained)
          bytes += retained.length
          if (bytes >= maxResponse) {
            finish()
            res.destroy()
          }
        })
      },
    )
    req.on('error', reject)
    req.end(body)
  })
}
export async function requestTarget(target, timeoutMs, signal) {
  const deadline = AbortSignal.timeout(timeoutMs)
  const combined = signal ? AbortSignal.any([deadline, signal]) : deadline
  const abort = new Promise((_, reject) =>
    combined.addEventListener('abort', () => reject(combined.reason), { once: true }),
  )
  try {
    return await Promise.race([
      abort,
      (async () => {
        const pinned = await resolveTarget(target.url)
        combined.throwIfAborted()
        return perform(pinned, target, combined)
      })(),
    ])
  } catch (error) {
    if (deadline.aborted) throw new AppError(408, 'Target request timed out')
    if (signal?.aborted) throw new AppError(503, 'Execution was interrupted')
    if (error instanceof AppError) throw error
    throw new AppError(502, 'Could not complete the HTTP request')
  }
}
