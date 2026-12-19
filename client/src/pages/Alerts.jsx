import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Check, CheckCheck, ExternalLink, FileText } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { useProject } from '../context/Project'
import { api, dataOf, errorOf, projectPath } from '../services/api'
import { dateTime } from '../lib/format'
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  PageHeading,
  Skeleton,
  Status,
  useToast,
} from '../components/ui'
const types = { job_failed: 'Job failure', error_rate_spike: 'Error rate spike' }
export function AlertLinks({ alert }) {
  const logFilters = alert.relatedRun
    ? { runId: alert.relatedRun }
    : alert.measurement?.from
      ? {
          levels: 'error,fatal',
          range: 'custom',
          from: alert.measurement.from,
          to: alert.measurement.to,
        }
      : { levels: 'error,fatal' }
  return (
    <div className="inline-actions">
      {alert.relatedJob && (
        <Button to={'/app/jobs/' + alert.relatedJob} icon={ExternalLink}>
          Open job
        </Button>
      )}
      {alert.relatedRun && (
        <Button to={'/app/runs/' + alert.relatedRun} icon={ExternalLink}>
          Open run
        </Button>
      )}
      <Button to={'/app/logs?' + new URLSearchParams(logFilters)} icon={FileText}>
        View logs
      </Button>
    </div>
  )
}
export default function Alerts() {
  const { project, canWrite } = useProject()
  const [params, setParams] = useSearchParams()
  const client = useQueryClient()
  const toast = useToast()
  const id = project._id
  const path = projectPath(id, '/alerts')
  const status = params.get('status') || ''
  const severity = params.get('severity') || ''
  const alertId = params.get('alert')
  const set = (key, value) =>
    setParams((current) => {
      const updated = new URLSearchParams(current)
      if (value) updated.set(key, value)
      else updated.delete(key)
      return updated
    })
  const alerts = useInfiniteQuery({
    queryKey: ['alerts', id, status, severity],
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      const { data } = await api.get(path, {
        signal,
        params: { status: status || undefined, severity: severity || undefined, before: pageParam },
      })
      return { rows: data.data, next: data.meta.nextCursor }
    },
    getNextPageParam: (page) => page.next,
    refetchInterval: 30000,
  })
  const detail = useQuery({
    queryKey: ['alert', id, alertId],
    queryFn: () => dataOf(api.get(path + '/' + alertId)),
    enabled: Boolean(alertId),
  })
  const mutation = useMutation({
    mutationFn: ({ alert, status }) => dataOf(api.patch(path + '/' + alert._id, { status })),
    onSuccess: (data) => {
      client.setQueryData(['alert', id, data._id], data)
      client.invalidateQueries({ queryKey: ['alerts', id] })
      client.invalidateQueries({ queryKey: ['dashboard', id] })
      toast(data.status === 'resolved' ? 'Alert resolved' : 'Alert acknowledged')
    },
    onError: (error) => toast(errorOf(error), 'red'),
  })
  const rows = alerts.data?.pages.flatMap((page) => page.rows) || []
  function actions(alert) {
    if (!canWrite || alert.status === 'resolved') return null
    return (
      <div className="inline-actions">
        {alert.status === 'open' && (
          <Button
            icon={Check}
            busy={
              mutation.isPending &&
              mutation.variables.alert._id === alert._id &&
              mutation.variables.status === 'acknowledged'
            }
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ alert, status: 'acknowledged' })}
          >
            Acknowledge
          </Button>
        )}
        <Button
          icon={CheckCheck}
          disabled={mutation.isPending}
          busy={
            mutation.isPending &&
            mutation.variables.alert._id === alert._id &&
            mutation.variables.status === 'resolved'
          }
          onClick={() => mutation.mutate({ alert, status: 'resolved' })}
        >
          Resolve
        </Button>
      </div>
    )
  }
  return (
    <div className="page-stack">
      <PageHeading
        title="Alerts"
        description="Review scheduled job failures and changes in your services’ error rate."
      />
      <Card className="section">
        <div className="filters-inline">
          <Input
            as="select"
            aria-label="Alert status"
            value={status}
            onChange={(e) => set('status', e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="open">Open</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="resolved">Resolved</option>
          </Input>
          <Input
            as="select"
            aria-label="Alert severity"
            value={severity}
            onChange={(e) => set('severity', e.target.value)}
          >
            <option value="">All severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
          </Input>
        </div>
        {alerts.isPending ? (
          <Skeleton className="skeleton-panel" />
        ) : alerts.error ? (
          <ErrorState message={errorOf(alerts.error)} retry={alerts.refetch} />
        ) : rows.length ? (
          <ul className="alert-list">
            {rows.map((alert) => (
              <li key={alert._id}>
                <span
                  className={
                    'alert-icon ' + (alert.severity === 'critical' ? 'tone-red' : 'tone-amber')
                  }
                >
                  <BellRing size={17} />
                </span>
                <div className="alert-message">
                  <button
                    type="button"
                    className="alert-title"
                    onClick={() => set('alert', alert._id)}
                  >
                    {alert.title}
                  </button>
                  <p className="muted">{alert.details}</p>
                  <div className="inline-actions">
                    <Status value={alert.severity} />
                    <Status value={alert.status} />
                    <span className="muted small">{dateTime(alert.createdAt)}</span>
                  </div>
                </div>
                <div className="alert-list-actions">{actions(alert)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={BellRing}
            title="No matching alerts"
            description="Job failures and elevated error rates appear here when they meet a project rule."
          />
        )}
        {alerts.hasNextPage && (
          <div className="form-actions">
            <Button busy={alerts.isFetchingNextPage} onClick={() => alerts.fetchNextPage()}>
              Load older alerts
            </Button>
          </div>
        )}
      </Card>
      <Drawer title="Alert details" open={Boolean(alertId)} onClose={() => set('alert', null)}>
        {detail.isPending ? (
          <Skeleton className="skeleton-panel" />
        ) : detail.error ? (
          <ErrorState message={errorOf(detail.error)} retry={detail.refetch} />
        ) : (
          detail.data && (
            <div className="form-stack">
              <div className="inline-actions">
                <Status value={detail.data.severity} />
                <Status value={detail.data.status} />
              </div>
              <h3>{detail.data.title}</h3>
              <p className="muted">{detail.data.details}</p>
              <dl className="detail-grid">
                <div>
                  <dt>Rule</dt>
                  <dd>{types[detail.data.type]}</dd>
                </div>
                <div>
                  <dt>Raised</dt>
                  <dd>{dateTime(detail.data.createdAt)}</dd>
                </div>
              </dl>
              <AlertLinks alert={detail.data} />
              {actions(detail.data)}
            </div>
          )
        )}
      </Drawer>
    </div>
  )
}
