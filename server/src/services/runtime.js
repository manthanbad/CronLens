import { createRunner } from './runner.js'
import { createScheduler } from '../scheduler/index.js'
import { makeJobs } from './jobs.js'
import { createLogStream, makeLogs } from './logs.js'
import { alertEngine, makeRunLogger } from './alerts.js'
import { createSimulator } from '../simulator/index.js'
export function createRuntime({
  emit = () => {},
  runnerOptions = {},
  schedulerOptions = {},
  checkTarget,
} = {}) {
  const stream = createLogStream(emit)
  const logs = makeLogs(stream)
  const engine = alertEngine(emit)
  const recoverLog = makeRunLogger(logs)
  const runner = createRunner({
    emit,
    onRun: recoverLog,
    onFinal: engine.jobFailure,
    ...runnerOptions,
  })
  const scheduler = createScheduler({ runner, emit, ...schedulerOptions })
  const simulator = createSimulator({ logs, emit })
  return {
    runner,
    scheduler,
    stream,
    logs,
    engine,
    emit,
    simulator,
    recoverLog,
    jobs: makeJobs({ runner, scheduler, emit, checkTarget }),
  }
}
