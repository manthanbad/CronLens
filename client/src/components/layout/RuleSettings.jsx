import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Save } from 'lucide-react'
import { api, dataOf, errorOf, fieldsOf, projectPath } from '../../services/api'
import { Badge, Button, Card, ErrorState, Input, SectionHeading, Skeleton, useToast } from '../ui'
const descriptions = {
  job_failed: [
    'Consecutive job failures',
    'Only final outcomes count. Retries belong to the same execution.',
    'Failures',
  ],
  error_rate_spike: [
    'Error rate spike',
    'Compares the current error rate with the four preceding windows.',
    'Rate multiplier',
  ],
}
function Rule({ rule, projectId, canEdit }) {
  const [enabled, setEnabled] = useState(rule.enabled)
  const [issue, setIssue] = useState(null)
  const toast = useToast()
  const client = useQueryClient()
  const [title, description, label] = descriptions[rule.type]
  const mutation = useMutation({
    mutationFn: (values) =>
      dataOf(api.put(projectPath(projectId, '/alert-rules/' + rule.type), values)),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['alert-rules', projectId] })
      toast('Alert rule saved')
    },
    onError: (error) => setIssue({ message: errorOf(error), fields: fieldsOf(error) }),
  })
  function save(event) {
    event.preventDefault()
    setIssue(null)
    const form = Object.fromEntries(new FormData(event.currentTarget))
    mutation.mutate({
      threshold: Number(form.threshold),
      windowMinutes: form.windowMinutes ? Number(form.windowMinutes) : rule.windowMinutes,
      enabled,
    })
  }
  return (
    <form className="rule-settings-form form-stack" onSubmit={save}>
      <SectionHeading title={title} description={description}>
        <Badge tone={rule.enabled ? 'green' : 'muted'} dot>
          {rule.enabled ? 'Enabled' : 'Disabled'}
        </Badge>
      </SectionHeading>
      <div className="form-grid">
        <Input
          type="number"
          name="threshold"
          label={label}
          defaultValue={rule.threshold}
          min={rule.type === 'job_failed' ? 1 : 1.1}
          max={100}
          step={rule.type === 'job_failed' ? 1 : 0.1}
          required
          disabled={!canEdit}
          error={issue?.fields.threshold}
        />
        {rule.type === 'error_rate_spike' && (
          <Input
            type="number"
            name="windowMinutes"
            label="Window (minutes)"
            defaultValue={rule.windowMinutes}
            min={1}
            max={120}
            required
            disabled={!canEdit}
            error={issue?.fields.windowMinutes}
          />
        )}
      </div>
      {issue && <ErrorState message={issue.message} />}
      {canEdit && (
        <div className="rule-actions">
          <label>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />{' '}
            Enable rule
          </label>
          <Button type="submit" icon={Save} busy={mutation.isPending}>
            Save rule
          </Button>
        </div>
      )}
    </form>
  )
}
export default function RuleSettings({ projectId, canEdit }) {
  const rules = useQuery({
    queryKey: ['alert-rules', projectId],
    queryFn: () => dataOf(api.get(projectPath(projectId, '/alert-rules'))),
  })
  const retention = useQuery({
    queryKey: ['retention', projectId],
    queryFn: () => dataOf(api.get(projectPath(projectId, '/retention'))),
  })
  return (
    <>
      <Card className="section">
        <SectionHeading
          title="Alert rules"
          description="Set when CronLens raises an in-app alert."
        />
        {rules.isPending ? (
          <Skeleton className="skeleton-panel" />
        ) : rules.error ? (
          <ErrorState message={errorOf(rules.error)} retry={rules.refetch} />
        ) : (
          <div className="rule-settings-grid">
            {rules.data.map((rule) => (
              <Rule key={rule.type} rule={rule} projectId={projectId} canEdit={canEdit} />
            ))}
          </div>
        )}
      </Card>
      <Card className="section">
        <SectionHeading
          title="Log retention"
          description="The server applies one retention period across projects."
        />
        {retention.isPending ? (
          <Skeleton className="skeleton-panel short" />
        ) : retention.error ? (
          <ErrorState message={errorOf(retention.error)} retry={retention.refetch} />
        ) : (
          <Badge tone="violet">{retention.data.days} days</Badge>
        )}
      </Card>
    </>
  )
}
