import axios from 'axios'
const baseURL = import.meta.env.VITE_API_URL || '/api'
const transport = axios.create({ baseURL, withCredentials: true, timeout: 15000 })
export const api = axios.create({ baseURL, withCredentials: true, timeout: 15000 })
let session = null
let refreshing = null
let revision = 0
const listeners = new Set()
export const getSession = () => session
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
function publish(value) {
  session = value
  for (const listener of listeners) listener()
}
export function refreshSession() {
  if (!refreshing) {
    const current = revision
    const refresh = () => transport.post('/auth/refresh', {})
    const response =
      typeof navigator.locks?.request === 'function'
        ? navigator.locks.request('cronlens-session', refresh)
        : refresh()
    refreshing = response
      .then(({ data }) => {
        if (current === revision) publish(data.data)
        return session
      })
      .catch((error) => {
        if (current === revision && error.response?.status === 401) publish(null)
        throw error
      })
      .finally(() => {
        refreshing = null
      })
  }
  return refreshing
}
export async function signIn(kind, values) {
  const { data } = await transport.post('/auth/' + kind, values)
  revision += 1
  publish(data.data)
}
export async function signOut() {
  const logout = () => transport.post('/auth/logout', {})
  if (navigator.locks?.request) await navigator.locks.request('cronlens-session', logout)
  else await logout()
  revision += 1
  publish(null)
}
api.interceptors.request.use((config) => {
  if (session) config.headers.set('Authorization', 'Bearer ' + session.accessToken)
  return config
})
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const config = error.config
    if (error.response?.status !== 401 || !session || !config || config.retried) throw error
    config.retried = true
    if (config.headers.get('Authorization') === 'Bearer ' + session.accessToken)
      await refreshSession()
    return api(config)
  },
)
export const dataOf = (promise) => promise.then((result) => result.data.data)
export const errorOf = (error) =>
  error?.response?.data?.message || error?.message || 'Something went wrong'
export const fieldsOf = (error) =>
  Object.fromEntries((error?.response?.data?.errors || []).map((i) => [i.field, i.message]))
export const projectPath = (id, path = '') => '/projects/' + id + path
