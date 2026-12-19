import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Clock3, Plus } from 'lucide-react'
import cronstrue from 'cronstrue'
import { useProject } from '../context/Project'
import { useJobs } from '../hooks/useJobs'
import { dateTime } from '../lib/format'
import { errorOf } from '../services/api'
import JobActions from '../components/jobs/JobActions'
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  LoadingPage,
  PageHeading,
  Status,
  Table,
} from '../components/ui'
export default function Jobs() {
  const { project, canWrite } = useProject()
  const { data = [], isPending, error, refetch } = useJobs(project._id)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const rows = data.filter(
    (job) =>
      (!status || job.status === status) &&
      [job.name, job.description, ...job.tags].some((value) =>
        value?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  )
  const isEmpty = !data.length
  return (
    <div className="page-stack">
      <PageHeading
        title="Scheduled jobs"
        description="Manage HTTP tasks, schedules, and recent results."
      >
        {canWrite && (
          <Button variant="primary" icon={Plus} to="/app/jobs/new">
            New job
          </Button>
        )}
      </PageHeading>
      {isPending ? (
        <LoadingPage />
      ) : error ? (
        <ErrorState message={errorOf(error)} retry={refetch} />
      ) : (
        <Card className="section">
          {!isEmpty && (
            <div className="filters-inline">
              <Input
                aria-label="Search jobs"
                placeholder="Search jobs or tags…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <Input
                as="select"
                aria-label="Job status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
              </Input>
            </div>
          )}
          {!rows.length ? (
            <EmptyState
              icon={Clock3}
              title={isEmpty ? 'No scheduled jobs' : 'No matching jobs'}
              description={
                isEmpty
                  ? 'Create an HTTP job to see its schedule and execution history here.'
                  : 'Try another name or status.'
              }
            >
              {isEmpty && canWrite && (
                <Button variant="primary" icon={Plus} to="/app/jobs/new">
                  Create job
                </Button>
              )}
            </EmptyState>
          ) : (
            <Table
              caption="Scheduled jobs"
              rows={rows}
              columns={[
                {
                  key: 'name',
                  label: 'Job',
                  render: (job) => (
                    <div className="table-name">
                      <Link to={'/app/jobs/' + job._id}>{job.name}</Link>
                      <small>
                        {job.target.method} {new URL(job.target.url).host}
                      </small>
                    </div>
                  ),
                },
                {
                  key: 'scheduleCron',
                  label: 'Schedule',
                  render: (job) => (
                    <div className="table-name">
                      <span>
                        {cronstrue.toString(job.scheduleCron, {
                          throwExceptionOnParseError: false,
                        })}
                      </span>
                      <small>{job.timezone}</small>
                    </div>
                  ),
                },
                { key: 'status', label: 'Status', render: (job) => <Status value={job.status} /> },
                { key: 'nextRunAt', label: 'Next run', render: (job) => dateTime(job.nextRunAt) },
                {
                  key: 'lastStatus',
                  label: 'Last result',
                  render: (job) => (job.lastStatus ? <Status value={job.lastStatus} /> : '—'),
                },
                ...(canWrite
                  ? [
                      {
                        key: 'actions',
                        label: 'Actions',
                        render: (job) => <JobActions compact job={job} />,
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </Card>
      )}
    </div>
  )
}
