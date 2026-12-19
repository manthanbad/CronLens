import { z } from 'zod'
import { dashboard } from '../services/dashboard.js'
import { AppError, success } from '../utils/http.js'
const range = z.enum(['1', '24', '168']).default('24')
export const overview = async (req, res) =>
  success(res, await dashboard(req.project._id, Number(range.parse(req.query.hours))))
export const simulatorStatus = (req, res) =>
  success(res, req.app.locals.simulator.status(req.project._id))
export function simulatorStart(req, res) {
  const state = req.app.locals.simulator.start(req.project._id)
  if (!state) throw new AppError(429, 'The demo simulator is at capacity')
  return success(res, state, 202)
}
export const simulatorStop = async (req, res) =>
  success(res, await req.app.locals.simulator.stop(req.project._id))
