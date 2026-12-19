import mongoose from 'mongoose'
import { env } from './env.js'
import { LogEntry } from '../models/logs.js'
export const connect = (uri = env.MONGO_URI) =>
  mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, autoIndex: false })
export async function initModels() {
  await LogEntry.createCollection()
  const indexes = await LogEntry.collection.indexes()
  const retention = indexes.find((index) => index.name === 'log_retention')
  const expireAfterSeconds = env.LOG_RETENTION_DAYS * 86_400
  if (retention && retention.expireAfterSeconds !== expireAfterSeconds) {
    await mongoose.connection.db.command({
      collMod: LogEntry.collection.name,
      index: { name: 'log_retention', expireAfterSeconds },
    })
  }
  await Promise.all(Object.values(mongoose.models).map((model) => model.createIndexes()))
}
