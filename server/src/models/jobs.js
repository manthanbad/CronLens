import { Schema, model } from 'mongoose'
export const jobStatuses = ['active', 'paused']
export const runStatuses = ['queued', 'running', 'success', 'failed', 'timeout']
const objectId = Schema.Types.ObjectId
const jobSchema = new Schema(
  {
    project: { type: objectId, ref: 'Project', required: true, index: true },
    name: { type: String, required: true },
    description: String,
    scheduleCron: { type: String, required: true },
    timezone: { type: String, required: true },
    target: { method: String, url: String, headers: Schema.Types.Mixed, body: Schema.Types.Mixed },
    privateHeaders: { type: String, select: false },
    timeoutMs: Number,
    retries: { max: Number, backoffMs: Number },
    status: { type: String, enum: jobStatuses, default: 'active' },
    nextRunAt: Date,
    lastRunAt: Date,
    lastStatus: { type: String, enum: runStatuses },
    tags: [String],
  },
  { timestamps: true },
)
jobSchema.index({ project: 1, name: 1 }, { unique: true })
jobSchema.index({ project: 1, status: 1, nextRunAt: 1 })
export const Job = model('Job', jobSchema)
const runSchema = new Schema(
  {
    job: { type: objectId, ref: 'Job', required: true },
    project: { type: objectId, ref: 'Project', required: true },
    executionId: { type: objectId, required: true },
    trigger: { type: String, enum: ['schedule', 'manual', 'retry'], required: true },
    attempt: { type: Number, required: true },
    status: { type: String, enum: runStatuses, required: true },
    startedAt: Date,
    finishedAt: Date,
    durationMs: Number,
    httpStatus: Number,
    responseSnippet: String,
    error: String,
    final: { type: Boolean, default: false },
  },
  { timestamps: true },
)
runSchema.index({ job: 1, createdAt: -1, _id: -1 })
runSchema.index({ project: 1, createdAt: -1 })
runSchema.index({ job: 1, final: 1, finishedAt: -1 })
runSchema.index({ executionId: 1, attempt: 1 }, { unique: true })
export const JobRun = model('JobRun', runSchema)
