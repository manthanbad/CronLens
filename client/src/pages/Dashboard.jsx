import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowRight,
  Bell,
  CalendarClock,
  ChartNoAxesColumnIncreasing,
  CheckCircle2,
  Clock3,
  Play,
  Radio,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { useProject } from '../context/Project'
import { countdown, useNow } from '../hooks/useNow'
import { api, dataOf, errorOf, projectPath } from '../services/api'
import { dateTime, number, relative } from '../lib/format'
import { enter } from '../lib/motion'
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingPage,
  PageHeading,
  SectionHeading,
  Skeleton,
  Status,
  useToast,
} from '../components/ui'
const Sparkline = lazy(() => import('../components/charts/Sparkline'))
const Volume = lazy(() => import('../components/charts/LogVolume'))
const Legend = lazy(() =>
  import('../components/charts/LogVolume').then((m) => ({ default: m.VolumeLegend })),
)
const metrics = [
  {
    key: 'active',
    label: 'Active jobs',
    note: 'Currently scheduled',
    icon: CalendarClock,
    tone: 'violet',
    to: '/app/jobs',
  },
  {
    key: 'success',
    label: 'Success rate',
    note: 'Last 24 hours',
    icon: CheckCircle2,
    tone: 'green',
    to: '/app/jobs',
    suffix: '%',
  },
  {
    key: 'today',
    label: 'Runs today',
    note: 'Final executions · UTC',
    icon: Activity,
    tone: 'blue',
    to: '/app/jobs',
  },
  {
    key: 'errors',
    label: 'Error logs',
    note: 'Last hour',
    icon: TriangleAlert,
    tone: 'red',
    to: '/app/logs?levels=error,fatal',
  },
  {
    key: 'alerts',
    label: 'Open alerts',
    note: 'Awaiting review',
    icon: Bell,
    tone: 'amber',
    to: '/app/alerts?status=open',
  },
]
function Count({ value, suffix = '' }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(value == null ? null : 0)
  const last = useRef(0)
  useEffect(() => {
    if (value == null || reduced) {
      last.current = value ?? 0
      setShown(value)
      return
    }
    const origin = last.current
    let frame
    const start = performance.now()
    function animate(at) {
      const progress = Math.min((at - start) / 270, 1)
      last.current = Math.round(origin + (value - origin) * (1 - (1 - progress) ** 3))
      setShown(last.current)
      if (progress < 1) frame = requestAnimationFrame(animate)
    }
    frame = requestAnimationFrame(animate)
    return () => cancelAnimationFrame(frame)
  }, [value, reduced])
  return (
    <>
      <span aria-hidden="true">{shown == null ? '—' : number(shown) + suffix}</span>
      <span className="sr-only">{value == null ? 'No executions' : number(value) + suffix}</span>
    </>
  )
}
function Kpis({ data }) {
  const reduced = useReducedMotion()
  return (
    <div className="kpi-grid">
      {metrics.map(({ key, label, note, icon: Icon, tone, to, suffix }, i) => (
        <motion.div
          key={key}
          {...(reduced ? {} : { ...enter, transition: { ...enter.transition, delay: 0.028 * i } })}
        >
          <Link className={'card kpi-card tone-' + tone} to={to}>
            <div className="kpi-heading">
              <span className="kpi-icon">
                <Icon size={15} />
              </span>
              <span>{label}</span>
              <ArrowRight className="kpi-arrow" size={13} />
            </div>
            <div className="kpi-value">
              <Count value={data[key].value} suffix={suffix} />
            </div>
            <div className="kpi-trend">
              <span>{note}</span>
              <Suspense fallback={<span />}>
                <Sparkline
                  points={data[key].points}
                  color={'var(--' + tone + ')'}
                  height={29}
                  showEmpty
                />
              </Suspense>
            </div>
          </Link>
        </motion.div>
      ))}
    </div>
  )
}
function Upcoming({ jobs }) {
  const now = useNow(jobs.length > 0)
  return (
    <Card className="section dashboard-panel">
      <SectionHeading title="Upcoming runs" description="Scheduled HTTP executions">
        <Button variant="ghost" icon={ArrowRight} to="/app/jobs">
          Jobs
        </Button>
      </SectionHeading>
      {jobs.length ? (
        <ol className="upcoming-list">
          {jobs.map((job) => (
            <li key={job._id}>
              <span className="list-icon tone-violet">
                <Clock3 size={15} />
              </span>
              <div className="dashboard-list-title">
                <Link to={'/app/jobs/' + job._id}>{job.name}</Link>
                <small>{dateTime(job.nextRunAt)}</small>
              </div>
              <span className="countdown" title={'Starts ' + relative(job.nextRunAt, now)}>
                {countdown(job.nextRunAt, now)}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState
          icon={CalendarClock}
          title="No upcoming runs"
          description="Create or resume a job to schedule its next execution."
        />
      )}
    </Card>
  )
}
function Failures({ runs }) {
  return (
    <Card className="section dashboard-panel">
      <SectionHeading title="Recent failures" description="Latest final failures over seven days" />
      {runs.length ? (
        <ul className="failure-list">
          {runs.map((run) => (
            <li key={run._id}>
              <span className="list-icon tone-red">
                <TriangleAlert size={15} />
              </span>
              <div className="dashboard-list-title">
                <Link to={'/app/runs/' + run._id}>{run.job?.name || 'Deleted job'}</Link>
                <small>
                  {run.error || run.status} · {relative(run.finishedAt)}
                </small>
              </div>
              <Status value={run.status} />
              <Link
                className="failure-logs"
                to={'/app/logs?runId=' + run._id}
                aria-label={'View logs for ' + (run.job?.name || 'failed run')}
              >
                <span>Logs</span>
                <ArrowRight size={13} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={CheckCircle2}
          title="No recent failures"
          description="Failed or timed-out executions will appear here."
        />
      )}
    </Card>
  )
}
function Services({ services }) {
  return (
    <Card className="section dashboard-panel">
      <SectionHeading
        title="Service health"
        description="Based on error levels in the selected period"
      >
        <Button variant="ghost" icon={ArrowRight} to="/app/logs">
          Logs
        </Button>
      </SectionHeading>
      {services.length ? (
        <div className="health-grid">
          {services.map((item) => {
            const tone = { healthy: 'green', watch: 'amber', degraded: 'red' }[item.health]
            return (
              <Link
                className={'health-card tone-' + tone}
                key={item.service}
                to={'/app/logs?' + new URLSearchParams({ service: item.service })}
              >
                <div>
                  <i className="status-dot status-pulse" />
                  <strong>{item.service}</strong>
                </div>
                <span>{number(item.count)} events</span>
                <small>{((item.errors / item.count) * 100).toFixed(1)}% errors</small>
              </Link>
            )
          })}
        </div>
      ) : (
        <EmptyState
          icon={Radio}
          title="No service activity"
          description="Start demo traffic or send logs with a project API key."
        />
      )}
    </Card>
  )
}
export default function Dashboard() {
  const { project, isOwner } = useProject()
  const [search, setSearch] = useSearchParams()
  const hours = ['1', '24', '168'].includes(search.get('hours')) ? search.get('hours') : '24'
  const id = project._id
  const key = ['dashboard', id, hours]
  const client = useQueryClient()
  const toast = useToast()
  const results = useQuery({
    queryKey: key,
    queryFn: ({ signal }) =>
      dataOf(api.get(projectPath(id, '/dashboard'), { params: { hours }, signal })),
    refetchInterval: 30000,
    placeholderData: (previous) => previous,
  })
  const simKey = ['simulator', id]
  const simulator = useQuery({
    queryKey: simKey,
    queryFn: () => dataOf(api.get(projectPath(id, '/simulator'))),
    enabled: isOwner,
    refetchInterval: 12000,
  })
  const toggle = useMutation({
    mutationFn: (running) =>
      dataOf(api.post(projectPath(id, '/simulator/' + (running ? 'stop' : 'start')), {})),
    onSuccess: (state) => {
      client.setQueryData(simKey, state)
      client.invalidateQueries({ queryKey: key })
      toast(state.running ? 'Demo traffic started' : 'Demo traffic stopped')
    },
    onError: (error) => toast(errorOf(error), 'red'),
  })
  const data = results.data
  const running = simulator.data?.running
  return (
    <div className="dashboard page-stack">
      <PageHeading
        title="Overview"
        description={'Scheduled jobs and service activity for ' + project.name + '.'}
      >
        {isOwner && (
          <Button
            variant={running ? 'secondary' : 'primary'}
            icon={running ? Square : Play}
            disabled={simulator.isPending || Boolean(simulator.error)}
            busy={toggle.isPending}
            onClick={() => toggle.mutate(running)}
          >
            {running ? 'Stop demo traffic' : 'Start demo traffic'}
          </Button>
        )}
      </PageHeading>
      {simulator.error && isOwner && (
        <ErrorState message={errorOf(simulator.error)} retry={simulator.refetch} />
      )}
      {results.isPending ? (
        <LoadingPage />
      ) : results.error ? (
        <ErrorState message={errorOf(results.error)} retry={results.refetch} />
      ) : (
        <>
          <Kpis data={data.metrics} />
          <div className="dashboard-grid">
            <Card className="section dashboard-panel log-volume-panel">
              <SectionHeading
                title="Log volume"
                description={number(data.volume.total) + ' events in the selected period'}
              >
                <Input
                  as="select"
                  aria-label="Dashboard time range"
                  value={hours}
                  onChange={(e) => {
                    const value = e.target.value
                    setSearch((params) => {
                      const next = new URLSearchParams(params)
                      next.set('hours', value)
                      return next
                    })
                  }}
                >
                  <option value="1">Last hour</option>
                  <option value="24">Last 24 hours</option>
                  <option value="168">Last 7 days</option>
                </Input>
              </SectionHeading>
              {data.volume.total ? (
                <Suspense fallback={<Skeleton className="skeleton-panel" />}>
                  <Legend />
                  <Volume
                    series={data.volume.series}
                    interval={data.volume.interval}
                    spikes={data.volume.spikes}
                    compact
                  />
                </Suspense>
              ) : (
                <EmptyState
                  icon={ChartNoAxesColumnIncreasing}
                  title="No logs in this period"
                  description="New events will appear after ingestion."
                />
              )}
            </Card>
            <Upcoming jobs={data.upcoming} />
            <Failures runs={data.failures} />
            <Services services={data.services} />
          </div>
        </>
      )}
    </div>
  )
}
