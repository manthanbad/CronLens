import { Schema, model } from 'mongoose'
const uid = Schema.Types.ObjectId
export const alertTypes = ['job_failed', 'error_rate_spike']
export const alertStatuses = ['open', 'acknowledged', 'resolved']
export const alertSeverities = ['warning', 'critical']
const ruleSchema = new Schema(
  {
    project: { type: uid, ref: 'Project', required: true },
    type: { type: String, enum: alertTypes, required: true },
    threshold: { type: Number, required: true },
    windowMinutes: { type: Number, required: true },
    enabled: { type: Boolean, default: true },
    spikeSince: Date,
  },
  { timestamps: true },
)
ruleSchema.index({ project: 1, type: 1 }, { unique: true })
ruleSchema.index({ type: 1, enabled: 1 })
export const AlertRule = model('AlertRule', ruleSchema)
const alertSchema = new Schema(
  {
    project: { type: uid, ref: 'Project', required: true },
    rule: { type: uid, ref: 'AlertRule', required: true },
    type: { type: String, enum: alertTypes, required: true },
    severity: { type: String, enum: alertSeverities, required: true },
    title: { type: String, required: true },
    details: { type: String, required: true },
    status: { type: String, enum: alertStatuses, default: 'open' },
    fingerprint: { type: String, required: true },
    relatedJob: { type: uid, ref: 'Job' },
    relatedRun: { type: uid, ref: 'JobRun' },
    measurement: Schema.Types.Mixed,
    acknowledgedAt: Date,
    resolvedAt: Date,
  },
  { timestamps: true },
)
alertSchema.index({ project: 1, fingerprint: 1 }, { unique: true })
alertSchema.index({ project: 1, createdAt: -1, _id: -1 })
alertSchema.index({ project: 1, status: 1, createdAt: -1 })
export const Alert = model('Alert', alertSchema)
const notificationSchema = new Schema(
  {
    project: { type: uid, ref: 'Project', required: true },
    user: { type: uid, ref: 'User', required: true },
    alert: { type: uid, ref: 'Alert', required: true },
    readAt: Date,
  },
  { timestamps: true },
)
notificationSchema.index({ user: 1, alert: 1 }, { unique: true })
notificationSchema.index({ project: 1, user: 1, readAt: 1, createdAt: -1 })
export const Notification = model('Notification', notificationSchema)
