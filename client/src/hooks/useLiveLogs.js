import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
const cap = 10_000
const sorter = (a, b) => b.timestamp.localeCompare(a.timestamp) || b._id.localeCompare(a._id)
function unique(rows, limit = Infinity) {
  return Array.from(new Map(rows.map((row) => [row._id, row])).values())
    .sort(sorter)
    .slice(0, limit)
}
function within(row, filters) {
  if (filters.runId && row.jobRun !== filters.runId) return false
  if (filters.jobId && row.job !== filters.jobId) return false
  if (filters.levels && !filters.levels.split(',').includes(row.level)) return false
  if (filters.service && row.service !== filters.service) return false
  if ((filters.from && row.timestamp < filters.from) || (filters.to && row.timestamp > filters.to))
    return false
  if (filters.meta) {
    const [key, ...value] = filters.meta.split(':')
    const actual = row.meta?.[key]
    if (actual == null || typeof actual === 'object' || String(actual) !== value.join(':').trim())
      return false
  }
  return true
}
export function useLiveLogs({ socket, filters, persisted, refetch }) {
  const [paused, setPaused] = useState(false)
  const [head, setHead] = useState([])
  const [pending, setPending] = useState(0)
  const buffer = useRef([])
  const scrolled = useRef(false)
  const pausedRef = useRef(false)
  const refetchTimer = useRef(null)
  const push = useCallback((rows) => setHead((previous) => unique([...previous, ...rows], cap)), [])
  const complex = Boolean(filters.q || filters.meta)
  const load = useCallback(() => {
    if (complex) refetch()
    else push(buffer.current)
    buffer.current = []
    setPending(0)
  }, [complex, push, refetch])
  useEffect(() => {
    if (!socket) return
    function receive(entries) {
      const matching = entries
        .filter((row) => within(row, filters))
        .map((row) => ({ ...row, receivedAt: Date.now() }))
      if (!matching.length) return
      if (pausedRef.current || scrolled.current) {
        buffer.current = unique([...buffer.current, ...matching], cap)
        setPending(buffer.current.length)
        return
      }
      if (complex) {
        if (!refetchTimer.current)
          refetchTimer.current = setTimeout(() => {
            refetchTimer.current = null
            if (!pausedRef.current && !scrolled.current) refetch()
          }, 600)
      } else push(matching)
    }
    socket.on('log:new', receive)
    return () => {
      socket.off('log:new', receive)
      clearTimeout(refetchTimer.current)
      refetchTimer.current = null
    }
  }, [socket, filters, complex, push, refetch])
  const changePaused = () => {
    pausedRef.current = !pausedRef.current
    setPaused(pausedRef.current)
    if (!pausedRef.current && !scrolled.current) load()
  }
  const onScroll = useCallback(
    ({ scrollOffset }) => {
      const before = scrolled.current
      scrolled.current = scrollOffset > 60
      if (before && !scrolled.current && !pausedRef.current) load()
    },
    [load],
  )
  const rows = useMemo(() => unique([...persisted, ...head]), [persisted, head])
  return { rows, paused, pending, changePaused, onScroll, load }
}
