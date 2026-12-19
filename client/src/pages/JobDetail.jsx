import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import cronstrue from 'cronstrue'
import { useProject } from '../context/Project'
import { useJob } from '../hooks/useJobs'
import { dateTime } from '../lib/format'
import { api, dataOf, errorOf, projectPath } from '../services/api'
import JobActions from '../components/jobs/JobActions'
import RunHistory from '../components/jobs/RunHistory'
import RelatedLogs from '../components/jobs/RelatedLogs'
import {
  Card,
  ErrorState,
  LoadingPage,
  PageHeading,
  SectionHeading,
  Skeleton,
  Status,
  Tabs,
} from '../components/ui'
const Charts = lazy(() =>
  import('../components/jobs/JobCharts').then((m) => ({ default: m.JobMetrics })),
)
const Schedule = lazy(() =>
  import('../components/jobs/JobCharts').then((m) => ({ default: m.ScheduleTimeline })),
)
const tabs = [
  { label: 'Overview', value: 'overview' },
  { label: 'Run history', value: 'runs' },
  { label: 'Related logs', value: 'logs' },
]
export default function JobDetail() {
  const { jobId } = useParams()
  const { project, connection } = useProject()
  const [search, setSearch] = useSearchParams()
  const tab = tabs.find((item) => item.value === search.get('tab'))?.value || 'overview'
  const navigate = useNavigate()
  const job = useJob(project._id, jobId)
  const metrics = useQuery({
    queryKey: ['job-metrics', project._id, jobId],
    queryFn: () => dataOf(api.get(projectPath(project._id, '/jobs/' + jobId + '/metrics'))),
    enabled: tab === 'overview',
  })
  if (job.isPending) return <LoadingPage />
  if (job.error) return <ErrorState message={errorOf(job.error)} retry={job.refetch} />
  const value = job.data
  return (
    <div className="page-stack">
      <Link className="inline-link small" to="/app/jobs">
        Scheduled jobs
      </Link>
      <PageHeading title={value.name} description={value.description}>
        <Status value={value.status} />
      </PageHeading>
      <JobActions job={value} onRemove={() => navigate('/app/jobs')} />
      <div>
        <Tabs
          items={tabs}
          value={tab}
          onChange={(tab) => setSearch(tab === 'overview' ? {} : { tab })}
          label="Job detail sections"
        />
        <div
          role="tabpanel"
          aria-label={tabs.find((item) => item.value === tab).label}
          className="page-stack"
        >
          {tab === 'overview' && (
            <>
              <Card className="section">
                <SectionHeading
                  title="Schedule"
                  description={cronstrue.toString(value.scheduleCron)}
                />
                <dl className="detail-grid">
                  <div>
                    <dt>Expression</dt>
                    <dd>
                      <code>{value.scheduleCron}</code>
                    </dd>
                  </div>
                  <div>
                    <dt>Timezone</dt>
                    <dd>{value.timezone}</dd>
                  </div>
                  <div>
                    <dt>Next run</dt>
                    <dd>{dateTime(value.nextRunAt)}</dd>
                  </div>
                  <div>
                    <dt>Endpoint</dt>
                    <dd>
                      {value.target.method} {value.target.url}
                    </dd>
                  </div>
                </dl>
                <Suspense fallback={<Skeleton className="skeleton-panel short" />}>
                  <Schedule job={value} />
                </Suspense>
              </Card>
              {metrics.isPending ? (
                <Skeleton className="skeleton-panel" />
              ) : metrics.error ? (
                <ErrorState message={errorOf(metrics.error)} retry={metrics.refetch} />
              ) : (
                <Suspense fallback={<Skeleton className="skeleton-panel" />}>
                  <Charts metrics={metrics.data} />
                </Suspense>
              )}
            </>
          )}
          {tab === 'logs' ? (
            <RelatedLogs projectId={project._id} jobId={jobId} />
          ) : (
            <Card className="section">
              <SectionHeading title={tab === 'runs' ? 'Run history' : 'Recent runs'} />
              <RunHistory projectId={project._id} jobId={jobId} phase={connection} />
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
