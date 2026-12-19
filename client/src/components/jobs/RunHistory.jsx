import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, List, Rows3 } from 'lucide-react'
import { api, errorOf, projectPath } from '../../services/api'
import { dateTime, duration } from '../../lib/format'
import { Button, EmptyState, ErrorState, Input, Skeleton, Status, Table } from '../ui'
const rangeDate = (value, end) =>
  value ? new Date(value + (end ? 'T23:59:59.999' : 'T00:00:00')).toISOString() : undefined
export default function RunHistory({ projectId, jobId, phase }) {
  const [filters, setFilters] = useState({ status: '', from: '', to: '' })
  const [timeline, setTimeline] = useState(false)
  const invalid = Boolean(filters.from && filters.to && filters.from > filters.to)
  const change = (key) => (event) => setFilters((v) => ({ ...v, [key]: event.target.value }))
  const history = useInfiniteQuery({
    queryKey: ['runs', projectId, jobId, filters],
    initialPageParam: null,
    enabled: !invalid,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await api.get(projectPath(projectId, '/jobs/' + jobId + '/runs'), {
        signal,
        params: {
          status: filters.status || undefined,
          from: rangeDate(filters.from),
          to: rangeDate(filters.to, true),
          before: pageParam,
        },
      })
      return { items: data.data, next: data.meta.nextCursor }
    },
    getNextPageParam: (page) => page.next,
    refetchInterval: phase === 'online' ? false : 7500,
  })
  const rows = history.data?.pages.flatMap((page) => page.items) || []
  const view = (run) => (
    <div className="inline-actions">
      <Link className="inline-link" to={'/app/runs/' + run._id}>
        View run
      </Link>
      {['failed', 'timeout'].includes(run.status) && (
        <Link className="inline-link" to={'/app/logs?runId=' + run._id}>
          View logs
        </Link>
      )}
    </div>
  )
  return (
    <div className="form-stack">
      <div className="run-filters">
        <Input as="select" label="Status" value={filters.status} onChange={change('status')}>
          <option value="">All statuses</option>
          {['queued', 'running', 'success', 'failed', 'timeout'].map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </Input>
        <Input type="date" label="From" value={filters.from} onChange={change('from')} />
        <Input
          type="date"
          label="To"
          value={filters.to}
          onChange={change('to')}
          error={invalid ? 'Choose an end date after the start date.' : undefined}
        />
        <Button icon={timeline ? Rows3 : List} onClick={() => setTimeline((v) => !v)}>
          {timeline ? 'Table view' : 'Timeline view'}
        </Button>
      </div>
      {invalid ? null : history.isPending ? (
        <Skeleton className="skeleton-panel" />
      ) : history.error ? (
        <ErrorState message={errorOf(history.error)} retry={history.refetch} />
      ) : !rows.length ? (
        <EmptyState
          icon={CalendarClock}
          title="No matching runs"
          description="Runs appear here after a manual or scheduled execution."
        />
      ) : timeline ? (
        <ol className="run-timeline">
          {rows.map((run) => (
            <li key={run._id}>
              <Status value={run.status} />
              <div>
                <strong>Attempt {run.attempt}</strong>
                <p className="muted small">
                  {dateTime(run.startedAt || run.createdAt)} · {duration(run.durationMs)} ·{' '}
                  {run.trigger}
                </p>
              </div>
              {view(run)}
            </li>
          ))}
        </ol>
      ) : (
        <Table
          caption="Job run history"
          columns={[
            {
              key: 'createdAt',
              label: 'Started',
              render: (r) => dateTime(r.startedAt || r.createdAt),
            },
            { key: 'status', label: 'Status', render: (r) => <Status value={r.status} /> },
            { key: 'trigger', label: 'Trigger' },
            { key: 'attempt', label: 'Attempt' },
            { key: 'httpStatus', label: 'HTTP', render: (r) => r.httpStatus ?? '—' },
            { key: 'durationMs', label: 'Duration', render: (r) => duration(r.durationMs) },
            { key: 'actions', label: 'Details', render: view },
          ]}
          rows={rows}
        />
      )}
      {history.hasNextPage && (
        <div>
          <Button busy={history.isFetchingNextPage} onClick={() => history.fetchNextPage()}>
            Load older runs
          </Button>
        </div>
      )}
    </div>
  )
}
