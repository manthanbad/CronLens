import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Bell, CheckCheck } from 'lucide-react'
import { api, dataOf, errorOf, projectPath } from '../../services/api'
import { relative } from '../../lib/format'
import { enter } from '../../lib/motion'
import { Button, ErrorState, Skeleton, Status, useToast } from '../ui'
export default function AlertsBell({ projectId }) {
  const key = ['notifications', projectId]
  const client = useQueryClient()
  const toast = useToast()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const trigger = useRef(null)
  const reduced = useReducedMotion()
  const path = projectPath(projectId, '/notifications')
  const inbox = useQuery({
    queryKey: key,
    queryFn: () => dataOf(api.get(path)),
    refetchInterval: 30000,
  })
  const read = useMutation({
    mutationFn: (id) => dataOf(api.patch(path + (id ? '/' + id : '') + '/read', {})),
    onSuccess: (value) => client.setQueryData(key, value),
    onError: (error) => toast(errorOf(error), 'red'),
  })
  useEffect(() => {
    if (!open) return
    const outside = (e) => {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    const escape = (e) => {
      if (e.key === 'Escape') {
        setOpen(false)
        trigger.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  const count = inbox.data?.unread || 0
  return (
    <div className="alerts-control" ref={ref}>
      <span ref={trigger}>
        <Button
          className="icon-only"
          variant="ghost"
          icon={Bell}
          aria-label={count ? 'Notifications, ' + count + ' unread' : 'Notifications'}
          aria-expanded={open}
          aria-controls="alerts-dropdown"
          onClick={() => setOpen((v) => !v)}
        />
      </span>
      {count > 0 && (
        <span aria-hidden="true" className="unread-counter">
          {count > 99 ? '99+' : count}
        </span>
      )}
      <AnimatePresence>
        {open && (
          <motion.section
            {...(reduced ? {} : enter)}
            className="alerts-dropdown"
            id="alerts-dropdown"
            aria-label="Notifications inbox"
          >
            <div className="inbox-header">
              <h2>Notifications</h2>
              <Button
                variant="ghost"
                icon={CheckCheck}
                className="icon-only"
                aria-label="Mark all as read"
                disabled={!count}
                busy={read.isPending}
                onClick={() => read.mutate()}
              />
            </div>
            {inbox.isPending ? (
              <Skeleton className="skeleton-panel short" />
            ) : inbox.error ? (
              <ErrorState message={errorOf(inbox.error)} retry={inbox.refetch} />
            ) : inbox.data.items.length ? (
              <ul>
                {inbox.data.items.map((item) => (
                  <li key={item._id}>
                    <button
                      type="button"
                      className={'inbox-item ' + (item.readAt ? '' : 'unread')}
                      onClick={() => {
                        if (!item.readAt) read.mutate(item._id)
                        setOpen(false)
                        navigate('/app/alerts?alert=' + item.alert._id)
                      }}
                    >
                      <Status value={item.alert.severity} />
                      <span>
                        <strong>{item.alert.title}</strong>
                        <small>{relative(item.createdAt)}</small>
                      </span>
                      {!item.readAt && <i className="status-dot" />}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted inbox-empty">No notifications yet.</p>
            )}
            <Link className="inbox-footer" to="/app/alerts" onClick={() => setOpen(false)}>
              View all alerts
            </Link>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  )
}
