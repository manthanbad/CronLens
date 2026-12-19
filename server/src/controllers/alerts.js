import {
  alertRules,
  getAlert,
  listAlerts,
  notifications,
  readNotifications,
  setAlertStatus,
  updateRule,
} from '../services/alerts.js'
import { alertQuery } from '../validators/alerts.js'
import { success } from '../utils/http.js'
export async function list(req, res) {
  const { rows, nextCursor } = await listAlerts(req.project._id, alertQuery.parse(req.query))
  return success(res, rows, 200, { nextCursor })
}
export const get = async (req, res) =>
  success(res, await getAlert(req.project._id, req.params.alertId))
export async function change(req, res) {
  const updated = await setAlertStatus(req.project._id, req.params.alertId, req.body.status)
  req.app.locals.emit(req.project._id, 'alert:update', updated)
  req.app.locals.emit(req.project._id, 'stats:update', {})
  return success(res, updated)
}
export const rules = async (req, res) => success(res, await alertRules(req.project._id))
export const editRule = async (req, res) =>
  success(res, await updateRule(req.project._id, req.params.type, req.body))
export const inbox = async (req, res) =>
  success(res, await notifications(req.project._id, req.user.id))
export const read = async (req, res) =>
  success(res, await readNotifications(req.project._id, req.user.id, req.params.notificationId))
