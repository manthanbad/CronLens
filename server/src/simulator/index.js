import { simulate } from './traffic.js'
const maximumProjects = 20
export function createSimulator({ logs, emit, generate = simulate }) {
  const active = new Map()
  const snapshot = (project) => {
    const entry = active.get(String(project))
    return {
      running: Boolean(entry && !entry.controller.signal.aborted),
      startedAt: entry?.startedAt ?? null,
    }
  }
  async function stop(project) {
    const id = String(project)
    const entry = active.get(id)
    if (entry) {
      entry.controller.abort()
      await entry.done
    }
    return snapshot(id)
  }
  return {
    status: snapshot,
    start(project) {
      const id = String(project)
      if (active.has(id)) return snapshot(id)
      if (active.size >= maximumProjects) return null
      const controller = new AbortController()
      const entry = { controller, startedAt: new Date(), done: null }
      active.set(id, entry)
      entry.done = generate((rows) => logs.write(project, rows, 'api'), controller.signal)
        .catch((error) => {
          console.error('Demo traffic stopped:', error.message)
        })
        .finally(() => {
          active.delete(id)
          emit(project, 'stats:update', { simulator: true })
        })
      emit(project, 'stats:update', { simulator: true })
      return snapshot(id)
    },
    stop,
    async stopAll() {
      await Promise.allSettled(Array.from(active.keys(), stop))
    },
  }
}
