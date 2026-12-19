import mongoose from 'mongoose'
const { Schema, model } = mongoose
const ref = (name, required = true) => ({ type: Schema.Types.ObjectId, ref: name, required })
export const User = model(
  'User',
  new Schema(
    {
      name: { type: String, required: true },
      email: { type: String, required: true, unique: true },
      passwordHash: { type: String, required: true, select: false },
      role: { type: String, enum: ['owner', 'member', 'viewer'], default: 'owner' },
    },
    { timestamps: true },
  ),
)
const projectSchema = new Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true },
    owner: ref('User'),
    members: [
      {
        _id: false,
        user: ref('User'),
        role: { type: String, enum: ['member', 'viewer'], required: true },
      },
    ],
  },
  { timestamps: true },
)
projectSchema.index({ owner: 1, slug: 1 }, { unique: true })
projectSchema.index({ 'members.user': 1 })
export const Project = model('Project', projectSchema)
export const ApiKey = model(
  'ApiKey',
  new Schema(
    {
      project: ref('Project'),
      name: { type: String, required: true },
      keyHash: { type: String, required: true, unique: true, select: false },
      prefix: { type: String, required: true },
      lastUsedAt: Date,
      revokedAt: Date,
    },
    { timestamps: true },
  ),
)
export const Session = model(
  'Session',
  new Schema(
    {
      user: ref('User'),
      tokenHash: { type: String, required: true },
      expiresAt: { type: Date, expires: 0, required: true },
    },
    { timestamps: true },
  ),
)
