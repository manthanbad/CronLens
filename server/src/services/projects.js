import { randomBytes } from 'node:crypto'
import { Project, User, ApiKey } from '../models/index.js'
import { objectId } from '../validators/common.js'
import { AppError } from '../utils/http.js'
import { digest } from './auth.js'
import { ensureRules } from './alerts.js'
export const projectsFor = (user) =>
  Project.find({ $or: [{ owner: user.id }, { 'members.user': user.id }] })
    .sort('name')
    .lean()
export const publicProject = (project, user) => ({
  ...project,
  role:
    project.owner.toString() === user.id
      ? 'owner'
      : project.members.find((m) => m.user.toString() === user.id)?.role,
})
export async function loadProject(id, user) {
  const project = await Project.findById(objectId.parse(id)).lean()
  if (!project) throw new AppError(404, 'Project not found')
  const result = publicProject(project, user)
  if (!result.role) throw new AppError(403, 'You do not have access to this project')
  return result
}
export async function createProject(name, user) {
  const slug =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'project'
  const project = await Project.create({ name, slug, owner: user.id })
  await ensureRules(project._id)
  return publicProject(project.toObject(), user)
}
export const membersFor = async (project) => {
  const ids = [project.owner, ...project.members.map((m) => m.user)]
  const users = await User.find({ _id: { $in: ids } })
    .select('name email')
    .lean()
  return users.map((user) => ({
    ...user,
    role: publicProject(project, { id: String(user._id) }).role,
  }))
}
export async function invite(project, { email, role }) {
  const user = await User.findOne({ email })
  if (!user) throw new AppError(404, 'That user must register before you can add them')
  if (String(project.owner) === user.id)
    throw new AppError(409, 'This user already owns the project')
  const update = await Project.updateOne(
    { _id: project._id, 'members.user': { $ne: user.id } },
    { $push: { members: { user: user.id, role } } },
  )
  if (!update.modifiedCount) throw new AppError(409, 'This user is already a project member')
  return { id: user.id, name: user.name, email: user.email, role }
}
export const listKeys = (project) => ApiKey.find({ project }).sort({ createdAt: -1 }).lean()
export async function createKey(project, name) {
  const key = 'cl_' + randomBytes(32).toString('base64url')
  const saved = await ApiKey.create({
    project,
    name,
    keyHash: digest(key),
    prefix: key.slice(0, 11),
  })
  const { keyHash: _, ...data } = saved.toObject()
  return { ...data, key }
}
export async function revokeKey(project, id) {
  const key = await ApiKey.findOneAndUpdate(
    { _id: objectId.parse(id), project, revokedAt: null },
    { revokedAt: new Date() },
    { returnDocument: 'after' },
  )
  if (!key) throw new AppError(404, 'Active API key not found')
  return key
}
