import { Schema, model } from 'mongoose'
import { env } from '../config/env.js'
export const levels = ['debug', 'info', 'warn', 'error', 'fatal']
const logSchema = new Schema(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    service: { type: String, required: true },
    level: { type: String, enum: levels, required: true },
    message: { type: String, required: true },
    timestamp: { type: Date, required: true, default: Date.now },
    meta: { type: Schema.Types.Mixed, default: () => ({}) },
    traceId: String,
    source: { type: String, enum: ['api', 'job'], required: true },
    jobRun: { type: Schema.Types.ObjectId, ref: 'JobRun' },
    job: { type: Schema.Types.ObjectId, ref: 'Job' },
  },
  { minimize: false },
)
logSchema.index({ project: 1, timestamp: -1, _id: -1 })
logSchema.index({ project: 1, level: 1, timestamp: -1, _id: -1 })
logSchema.index({ project: 1, service: 1, timestamp: -1, _id: -1 })
logSchema.index(
  { project: 1, jobRun: 1, timestamp: -1 },
  { partialFilterExpression: { jobRun: { $exists: true } } },
)
logSchema.index(
  { project: 1, job: 1, timestamp: -1 },
  { partialFilterExpression: { job: { $exists: true } } },
)
logSchema.index(
  { project: 1, message: 'text' },
  { name: 'project_message_text', default_language: 'english' },
)
logSchema.index(
  { timestamp: 1 },
  { name: 'log_retention', expireAfterSeconds: env.LOG_RETENTION_DAYS * 86_400 },
)
export const LogEntry = model('LogEntry', logSchema)
