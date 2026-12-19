import { useState } from 'react'
import { Copy, Pause, Play, RotateCw, SquarePen, Trash2 } from 'lucide-react'
import { useJobAction } from '../../hooks/useJobs'
import { useProject } from '../../context/Project'
import { Button, Modal, Tooltip } from '../ui'
export default function JobActions({ job, compact = false, onRemove }) {
  const { project, canWrite } = useProject()
  const action = useJobAction(project._id)
  const [confirm, setConfirm] = useState(false)
  if (!canWrite) return null
  const busy = action.isPending
  const buttons = [
    ['Run now', Play, 'run', 'primary'],
    [
      job.status === 'active' ? 'Pause' : 'Resume',
      job.status === 'active' ? Pause : RotateCw,
      'toggle',
    ],
    ['Duplicate', Copy, 'duplicate'],
    ['Delete', Trash2, 'remove'],
  ]
  const edit = (
    <Button
      title="Edit job"
      aria-label="Edit job"
      className={compact ? 'icon-only' : ''}
      variant={compact ? 'ghost' : 'secondary'}
      icon={SquarePen}
      to={'/app/jobs/' + job._id + '/edit'}
    >
      {!compact && 'Edit job'}
    </Button>
  )
  return (
    <>
      <div className="inline-actions">
        {buttons.slice(0, 1).map(([label, Icon, key, variant]) => (
          <Button
            key={key}
            title={label}
            aria-label={label}
            className={compact ? 'icon-only' : ''}
            variant={compact ? 'ghost' : variant}
            icon={Icon}
            busy={busy && action.variables.action === key}
            disabled={busy}
            onClick={() => action.mutate({ job, action: key })}
          >
            {!compact && label}
          </Button>
        ))}
        {compact ? <Tooltip label="Edit job">{edit}</Tooltip> : edit}
        {buttons.slice(1).map(([label, Icon, key]) => (
          <Button
            key={key}
            title={label}
            aria-label={label}
            className={compact ? 'icon-only' : ''}
            variant={compact ? 'ghost' : 'secondary'}
            icon={Icon}
            busy={busy && action.variables.action === key}
            disabled={busy}
            onClick={() =>
              key === 'remove' ? setConfirm(true) : action.mutate({ job, action: key })
            }
          >
            {!compact && label}
          </Button>
        ))}
      </div>
      <Modal
        title="Delete job?"
        open={confirm}
        onClose={() => {
          if (!busy) setConfirm(false)
        }}
      >
        <div className="form-stack">
          <p className="muted">
            CronLens will stop scheduling {job.name}. Existing logs and runs remain available by
            direct link.
          </p>
          <div className="form-actions">
            <Button disabled={busy} onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              busy={busy}
              onClick={() =>
                action.mutate(
                  { job, action: 'remove' },
                  {
                    onSuccess: () => {
                      setConfirm(false)
                      onRemove?.()
                    },
                  },
                )
              }
            >
              Delete job
            </Button>
          </div>
        </div>
      </Modal>
    </>
  )
}
