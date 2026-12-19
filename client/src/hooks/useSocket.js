import { useEffect, useState } from 'react'
import { io } from 'socket.io-client'
import { useQueryClient } from '@tanstack/react-query'
import { getSession, refreshSession } from '../services/api'
import { useToast } from '../components/ui'
export function useSocket(projectId, userId) {
  const queryClient = useQueryClient()
  const toast = useToast()
  const [state, setState] = useState({ phase: 'connecting', socket: null })
  useEffect(() => {
    if (!projectId || !userId) return
    const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
      autoConnect: false,
      auth: (callback) => callback({ token: getSession()?.accessToken, projectId }),
      reconnectionDelay: 500,
      reconnectionDelayMax: 8000,
    })
    let current = true
    let timer
    let retries = 0
    const invalidate = (key) => queryClient.invalidateQueries({ queryKey: key })
    function connected() {
      retries = 0
      setState({ phase: 'online', socket, projectId })
      for (const key of [
        'jobs',
        'job',
        'runs',
        'run',
        'job-metrics',
        'dashboard',
        'logs',
        'log-stats',
        'alerts',
        'notifications',
      ])
        invalidate([key, projectId])
    }
    function disconnected(reason) {
      if (current) setState({ phase: 'offline', socket, projectId })
      if (reason === 'io server disconnect') retry()
    }
    function retry() {
      disconnected()
      if (!current || socket.active || timer) return
      timer = window.setTimeout(
        async () => {
          timer = undefined
          if (retries < 2) {
            retries += 1
            try {
              await refreshSession()
            } catch {
              return
            }
          }
          if (current && getSession()) socket.connect()
        },
        Math.min(1000 * 2 ** retries, 8000),
      )
    }
    function jobChanged(job) {
      if (job.deleted) queryClient.removeQueries({ queryKey: ['job', projectId, job._id] })
      else
        queryClient.setQueryData(['job', projectId, job._id], (previous) =>
          previous ? { ...previous, ...job } : previous,
        )
      invalidate(['jobs', projectId])
    }
    function runChanged(run) {
      queryClient.setQueryData(['run', projectId, run._id], run)
      invalidate(['runs', projectId, run.job])
      if (run.final) invalidate(['job-metrics', projectId, run.job])
      if (run.finishedAt) invalidate(['job-logs', projectId, run.job])
    }
    socket.on('connect', connected)
    socket.on('disconnect', disconnected)
    socket.on('connect_error', retry)
    socket.on('job:update', jobChanged)
    socket.on('run:update', runChanged)
    socket.on('alert:new', (alert) => {
      invalidate(['alerts', projectId])
      invalidate(['notifications', projectId])
      invalidate(['log-stats', projectId])
      toast(alert.title, alert.severity === 'critical' ? 'red' : 'amber')
    })
    socket.on('alert:update', (alert) => {
      queryClient.setQueryData(['alert', projectId, alert._id], alert)
      invalidate(['alerts', projectId])
      invalidate(['notifications', projectId])
    })
    socket.on('stats:update', (event) => {
      invalidate(['dashboard', projectId])
      invalidate(['log-stats', projectId])
      if (event.simulator) invalidate(['simulator', projectId])
    })
    socket.connect()
    return () => {
      current = false
      clearTimeout(timer)
      socket.disconnect()
      socket.removeAllListeners()
    }
  }, [projectId, userId, queryClient, toast])
  return state.projectId === projectId ? state : { phase: 'connecting', socket: null }
}
