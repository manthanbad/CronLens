import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Save } from 'lucide-react'
import { useProject } from '../context/Project'
import { useJob } from '../hooks/useJobs'
import { api, dataOf, errorOf, fieldsOf, projectPath } from '../services/api'
import CronInput, { parseCron } from '../components/jobs/CronInput'
import {
  Button,
  Card,
  ErrorState,
  Input,
  LoadingPage,
  PageHeading,
  SectionHeading,
  useToast,
} from '../components/ui'
const methods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']
const commonZones = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
]
const timezones = Array.from(
  new Set([...commonZones, ...(Intl.supportedValuesOf?.('timeZone') || [])]),
)
const initial = {
  name: '',
  description: '',
  scheduleCron: '*/5 * * * *',
  timezone: 'UTC',
  target: { method: 'GET', url: '', headers: {} },
  timeoutMs: 5000,
  retries: { max: 1, backoffMs: 500 },
  tags: [],
  status: 'active',
}
export default function JobForm() {
  const { jobId } = useParams()
  const { project, canWrite } = useProject()
  const job = useJob(project._id, jobId)
  if (!canWrite) return <Navigate to="/app/jobs" replace />
  if (jobId && job.isPending) return <LoadingPage />
  if (jobId && job.error) return <ErrorState message={errorOf(job.error)} retry={job.refetch} />
  return (
    <Editor key={jobId || 'new'} job={job.data || initial} jobId={jobId} projectId={project._id} />
  )
}
function Editor({ job, jobId, projectId }) {
  const [cronValue, setCron] = useState(job.scheduleCron)
  const [timezone, setTimezone] = useState(job.timezone)
  const [method, setMethod] = useState(job.target.method)
  const [issue, setIssue] = useState(null)
  const [busy, setBusy] = useState(false)
  const toast = useToast()
  const navigate = useNavigate()
  const client = useQueryClient()
  const back = jobId ? '/app/jobs/' + jobId : '/app/jobs'
  const bodyAllowed = !['GET', 'HEAD'].includes(method)
  const errors = issue?.fields || {}
  const zones = timezones.includes(timezone) ? timezones : [timezone, ...timezones]
  async function submit(event) {
    event.preventDefault()
    const form = Object.fromEntries(new FormData(event.currentTarget))
    const fields = {}
    let headers = {}
    let body
    try {
      parseCron(cronValue, timezone)
    } catch {
      fields.scheduleCron = 'Enter a valid five-field cron expression.'
    }
    try {
      headers = JSON.parse(form.headers || '{}')
      if (
        !headers ||
        Array.isArray(headers) ||
        typeof headers !== 'object' ||
        Object.values(headers).some((v) => typeof v !== 'string')
      )
        throw new Error()
    } catch {
      fields['target.headers'] = 'Enter a JSON object of header names and string values.'
    }
    if (bodyAllowed && form.body?.trim()) {
      try {
        body = JSON.parse(form.body)
      } catch {
        fields['target.body'] = 'Enter valid JSON.'
      }
    }
    try {
      const url = new URL(form.url)
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash)
        throw new Error()
    } catch {
      fields['target.url'] = 'Enter an HTTP or HTTPS URL without credentials or a fragment.'
    }
    const tags = form.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    if (tags.length > 8 || tags.some((t) => t.length > 30))
      fields.tags = 'Use up to eight tags of 30 characters each.'
    if (Object.keys(fields).length) {
      setIssue({ fields, message: 'Check the highlighted fields.' })
      return
    }
    const values = {
      name: form.name,
      description: form.description,
      scheduleCron: cronValue,
      timezone,
      target: { method, url: form.url, headers, ...(body !== undefined && { body }) },
      timeoutMs: Number(form.timeoutMs),
      retries: { max: Number(form.max), backoffMs: Number(form.backoffMs) },
      tags,
      status: job.status,
    }
    setBusy(true)
    setIssue(null)
    try {
      const path = projectPath(projectId, '/jobs' + (jobId ? '/' + jobId : ''))
      const saved = await dataOf(jobId ? api.put(path, values) : api.post(path, values))
      client.setQueryData(['job', projectId, saved._id], saved)
      client.invalidateQueries({ queryKey: ['jobs', projectId] })
      toast(jobId ? 'Job updated' : 'Job created')
      navigate('/app/jobs/' + saved._id)
    } catch (error) {
      setIssue({ message: errorOf(error), fields: fieldsOf(error) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="page-stack">
      <PageHeading
        title={jobId ? 'Edit job' : 'Create job'}
        description="Set when CronLens should call your endpoint."
      >
        <Button to={back} icon={ArrowLeft}>
          Back
        </Button>
      </PageHeading>
      <form className="page-stack" onSubmit={submit}>
        <div className="job-form-columns">
          <Card className="section form-stack">
            <SectionHeading title="Job details" />
            <Input
              name="name"
              label="Job name"
              defaultValue={job.name}
              placeholder="payments-sync"
              maxLength={100}
              required
              error={errors.name}
            />
            <Input
              as="textarea"
              name="description"
              label="Description"
              maxLength={600}
              defaultValue={job.description}
              error={errors.description}
            />
            <Input
              name="tags"
              label="Tags"
              placeholder="production, payments"
              defaultValue={job.tags.join(', ')}
              error={errors.tags}
            />
          </Card>
          <Card className="section form-stack">
            <SectionHeading title="Schedule" />
            <Input
              as="select"
              label="Timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              error={errors.timezone}
            >
              {zones.map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </Input>
            <CronInput
              cronValue={cronValue}
              timezone={timezone}
              onChange={setCron}
              error={errors.scheduleCron}
            />
          </Card>
        </div>
        <Card className="section form-stack">
          <SectionHeading
            title="HTTP target"
            description="Only HTTP and HTTPS endpoints are supported."
          />
          <div className="target-fields">
            <Input
              as="select"
              label="Method"
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {methods.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </Input>
            <Input
              type="url"
              name="url"
              label="Endpoint URL"
              placeholder="https://example.com/tasks/sync"
              defaultValue={job.target.url}
              maxLength={2048}
              required
              error={errors['target.url']}
            />
          </div>
          <div className="form-grid">
            <Input
              as="textarea"
              name="headers"
              label="Headers (JSON)"
              placeholder={'{"Authorization":"Bearer …"}'}
              defaultValue={JSON.stringify(job.target.headers, null, 2)}
              error={
                errors['target.headers'] ||
                Object.entries(errors).find(([key]) => key.startsWith('target.headers.'))?.[1]
              }
              spellCheck={false}
            />
            {bodyAllowed && (
              <Input
                as="textarea"
                name="body"
                label="Request body (JSON)"
                defaultValue={
                  job.target.body == null ? '' : JSON.stringify(job.target.body, null, 2)
                }
                error={errors['target.body']}
                spellCheck={false}
              />
            )}
          </div>
          <div className="form-grid retry-fields">
            <Input
              name="timeoutMs"
              label="Timeout (ms)"
              type="number"
              min={100}
              max={30000}
              defaultValue={job.timeoutMs}
              required
              error={errors.timeoutMs}
            />
            <Input
              name="max"
              label="Retry attempts"
              type="number"
              min={0}
              max={5}
              defaultValue={job.retries.max}
              required
              error={errors['retries.max']}
            />
            <Input
              name="backoffMs"
              label="Initial backoff (ms)"
              type="number"
              min={100}
              max={10000}
              defaultValue={job.retries.backoffMs}
              required
              error={errors['retries.backoffMs']}
            />
          </div>
        </Card>
        {issue?.message && <ErrorState message={issue.message} />}
        <div className="form-actions">
          <Button to={back} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" icon={Save} busy={busy}>
            {jobId ? 'Save changes' : 'Create job'}
          </Button>
        </div>
      </form>
    </div>
  )
}
