import * as projects from '../services/projects.js'
import { success } from '../utils/http.js'
import { env } from '../config/env.js'
export const list = async (req, res) =>
  success(
    res,
    (await projects.projectsFor(req.user)).map((p) => projects.publicProject(p, req.user)),
  )
export const create = async (req, res) =>
  success(res, await projects.createProject(req.body.name, req.user), 201)
export const get = (req, res) => success(res, req.project)
export const members = async (req, res) => success(res, await projects.membersFor(req.project))
export const invite = async (req, res) =>
  success(res, await projects.invite(req.project, req.body), 201)
export const keys = async (req, res) => success(res, await projects.listKeys(req.project._id))
export const createKey = async (req, res) =>
  success(res, await projects.createKey(req.project._id, req.body.name), 201)
export const revokeKey = async (req, res) =>
  success(res, await projects.revokeKey(req.project._id, req.params.keyId))
export const retention = (_req, res) => success(res, { days: env.LOG_RETENTION_DAYS })
