import { getLog, logStats, searchLogs } from '../services/logs.js'
import { logQuery, logStatsQuery } from '../validators/logs.js'
import { success } from '../utils/http.js'
export async function ingest(req, res) {
  const [entry] = await req.app.locals.logs.ingest(req.apiKey, [req.body])
  return success(res, entry, 201)
}
export async function ingestBatch(req, res) {
  const entries = await req.app.locals.logs.ingest(req.apiKey, req.body.entries)
  return success(res, { accepted: entries.length }, 201)
}
export async function list(req, res) {
  const { entries, nextCursor } = await searchLogs(req.project._id, logQuery.parse(req.query))
  return success(res, entries, 200, { nextCursor })
}
export const get = async (req, res) => success(res, await getLog(req.project._id, req.params.logId))
export const stats = async (req, res) =>
  success(res, await logStats(req.project._id, logStatsQuery.parse(req.query)))
