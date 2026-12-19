import { useQuery } from '@tanstack/react-query'
import { Terminal } from 'lucide-react'
import { api, dataOf, errorOf, projectPath } from '../../services/api'
import { dateTime } from '../../lib/format'
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  SectionHeading,
  Skeleton,
  Status,
  Table,
} from '../ui'
export default function RelatedLogs({ projectId, jobId }) {
  const logs = useQuery({
    queryKey: ['job-logs', projectId, jobId],
    queryFn: () =>
      dataOf(api.get(projectPath(projectId, '/logs'), { params: { jobId, limit: 12 } })),
    refetchInterval: 10000,
  })
  return (
    <Card className="section">
      <SectionHeading
        title="Related logs"
        description="Structured events from this job’s recent attempts."
      >
        <Button to={'/app/logs?jobId=' + jobId} icon={Terminal}>
          Open LogLens
        </Button>
      </SectionHeading>
      {logs.isPending ? (
        <Skeleton className="skeleton-panel" />
      ) : logs.error ? (
        <ErrorState message={errorOf(logs.error)} retry={logs.refetch} />
      ) : logs.data.length ? (
        <Table
          caption="Related job logs"
          rows={logs.data}
          columns={[
            { key: 'timestamp', label: 'Time', render: (row) => dateTime(row.timestamp) },
            { key: 'level', label: 'Level', render: (row) => <Status value={row.level} /> },
            { key: 'message', label: 'Message' },
            {
              key: 'details',
              label: 'Details',
              render: (row) => (
                <Button to={'/app/logs?jobId=' + jobId + '&entry=' + row._id}>View entry</Button>
              ),
            },
          ]}
        />
      ) : (
        <EmptyState
          icon={Terminal}
          title="No job logs yet"
          description="An execution writes job events into LogLens."
        />
      )}
    </Card>
  )
}
