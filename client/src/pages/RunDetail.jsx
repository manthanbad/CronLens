import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { ArrowLeft, Copy, Terminal } from 'lucide-react'
import { useProject } from '../context/Project'
import { useJob } from '../hooks/useJobs'
import { api, dataOf, errorOf, projectPath } from '../services/api'
import { dateTime, duration } from '../lib/format'
import {
  Button,
  Card,
  copyText,
  ErrorState,
  LoadingPage,
  PageHeading,
  SectionHeading,
  Status,
  useToast,
} from '../components/ui'
export default function RunDetail() {
  const { runId } = useParams()
  const { project, connection } = useProject()
  const toast = useToast()
  const run = useQuery({
    queryKey: ['run', project._id, runId],
    queryFn: () => dataOf(api.get(projectPath(project._id, '/runs/' + runId))),
    refetchInterval: (query) =>
      connection !== 'online' && !query.state.data?.finishedAt ? 2500 : false,
  })
  const job = useJob(project._id, run.data?.job)
  if (run.isPending) return <LoadingPage />
  if (run.error) return <ErrorState message={errorOf(run.error)} retry={run.refetch} />
  const data = run.data
  return (
    <div className="page-stack">
      <div>
        <Button icon={ArrowLeft} to={job.data ? '/app/jobs/' + data.job : '/app/jobs'}>
          {job.data?.name || 'Scheduled jobs'}
        </Button>
      </div>
      <PageHeading
        title={'Run attempt ' + data.attempt}
        description={dateTime(data.startedAt || data.createdAt)}
      >
        <Status value={data.status} />
        <Button icon={Terminal} to={'/app/logs?runId=' + data._id}>
          View logs
        </Button>
      </PageHeading>
      <Card className="section">
        <SectionHeading title="Execution details" />
        <dl className="detail-grid">
          <div>
            <dt>Trigger</dt>
            <dd>{data.trigger}</dd>
          </div>
          <div>
            <dt>Duration</dt>
            <dd>{duration(data.durationMs)}</dd>
          </div>
          <div>
            <dt>HTTP status</dt>
            <dd>{data.httpStatus ?? '—'}</dd>
          </div>
          <div>
            <dt>Finished</dt>
            <dd>{dateTime(data.finishedAt)}</dd>
          </div>
        </dl>
        {data.error && <ErrorState message={data.error} />}
      </Card>
      <Card className="section">
        <SectionHeading
          title="Response snippet"
          description="Up to the first 4 KB of the response."
        >
          {data.responseSnippet && (
            <Button icon={Copy} onClick={() => copyText(data.responseSnippet, toast)}>
              Copy
            </Button>
          )}
        </SectionHeading>
        {data.responseSnippet ? (
          <pre className="code-block">{data.responseSnippet}</pre>
        ) : (
          <p className="muted">No response body recorded.</p>
        )}
      </Card>
    </div>
  )
}
