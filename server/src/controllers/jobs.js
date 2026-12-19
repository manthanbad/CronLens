import { getJob, getRun, listJobs, listRuns } from '../services/jobs.js'
import { runQuery } from '../validators/jobs.js'
import { success } from '../utils/http.js'
import { jobMetrics } from '../services/job-metrics.js'
export const list = async (req, res) => success(res, await listJobs(req.project._id))
export const get = async (req, res) => success(res, await getJob(req.project._id, req.params.jobId))
export const create = async (req, res) =>
  success(res, await req.app.locals.jobs.create(req.project._id, req.body), 201)
export const edit = async (req, res) =>
  success(res, await req.app.locals.jobs.edit(req.project._id, req.params.jobId, req.body))
export const status = async (req, res) =>
  success(res, await req.app.locals.jobs.status(req.project._id, req.params.jobId, req.body.status))
export const remove = async (req, res) =>
  success(res, await req.app.locals.jobs.remove(req.project._id, req.params.jobId))
export const run = async (req, res) =>
  success(res, await req.app.locals.jobs.run(req.project._id, req.params.jobId), 202)
export const duplicate = async (req, res) =>
  success(res, await req.app.locals.jobs.duplicate(req.project._id, req.params.jobId), 201)
export async function history(req, res) {
  const { rows, nextCursor } = await listRuns(
    req.project._id,
    req.params.jobId,
    runQuery.parse(req.query),
  )
  return success(res, rows, 200, { nextCursor })
}
export const getAttempt = async (req, res) =>
  success(res, await getRun(req.project._id, req.params.runId))
export const metrics = async (req, res) =>
  success(res, await jobMetrics(req.project._id, req.params.jobId))
