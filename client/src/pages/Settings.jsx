import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, Plus, Trash2, UserPlus, UsersRound } from 'lucide-react'
import { useProject } from '../context/Project'
import { api, dataOf, errorOf, fieldsOf, projectPath } from '../services/api'
import { dateTime } from '../lib/format'
import RuleSettings from '../components/layout/RuleSettings'
import {
  Badge,
  Button,
  Card,
  copyText,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  PageHeading,
  SectionHeading,
  Skeleton,
  Table,
  useToast,
} from '../components/ui'
export default function Settings() {
  const { project, isOwner } = useProject()
  const id = project._id
  const client = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState(null)
  const [revealed, setRevealed] = useState('')
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState(null)
  const members = useQuery({
    queryKey: ['members', id],
    queryFn: () => dataOf(api.get(projectPath(id, '/members'))),
  })
  const keys = useQuery({
    queryKey: ['keys', id],
    queryFn: () => dataOf(api.get(projectPath(id, '/keys'))),
    enabled: isOwner,
  })
  function open(value) {
    setDialog(value)
    setIssue(null)
    setRevealed('')
  }
  function close() {
    if (!busy) open(null)
  }
  async function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    const member = dialog === 'member'
    const revoke = typeof dialog === 'object'
    setBusy(true)
    setIssue(null)
    try {
      const result = await dataOf(
        revoke
          ? api.delete(projectPath(id, '/keys/' + dialog._id))
          : api.post(projectPath(id, member ? '/members' : '/keys'), values),
      )
      client.invalidateQueries({ queryKey: [member ? 'members' : 'keys', id] })
      if (member || revoke) {
        open(null)
        toast(member ? 'Member added' : 'API key revoked')
      } else setRevealed(result.key)
    } catch (error) {
      setIssue({ message: errorOf(error), fields: fieldsOf(error) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="page-stack">
      <PageHeading
        title="Project settings"
        description={'Manage access and integrations for ' + project.name + '.'}
      />
      <Card className="section">
        <SectionHeading title="Members" description="Control who can access this project.">
          {isOwner && (
            <Button icon={UserPlus} onClick={() => open('member')}>
              Add member
            </Button>
          )}
        </SectionHeading>
        {members.isPending ? (
          <Skeleton className="skeleton-panel short" />
        ) : members.error ? (
          <ErrorState message={errorOf(members.error)} retry={members.refetch} />
        ) : (
          <Table
            caption="Project members"
            rows={members.data}
            columns={[
              { key: 'name', label: 'Name' },
              { key: 'email', label: 'Email' },
              {
                key: 'role',
                label: 'Role',
                render: (row) => (
                  <Badge tone={row.role === 'owner' ? 'violet' : 'muted'}>{row.role}</Badge>
                ),
              },
            ]}
          />
        )}
      </Card>
      {isOwner && (
        <Card className="section">
          <SectionHeading
            title="API keys"
            description="Authenticate services that write to LogLens."
          >
            <Button icon={Plus} onClick={() => open('key')}>
              Create API key
            </Button>
          </SectionHeading>
          {keys.isPending ? (
            <Skeleton className="skeleton-panel short" />
          ) : keys.error ? (
            <ErrorState message={errorOf(keys.error)} retry={keys.refetch} />
          ) : keys.data.length ? (
            <Table
              caption="API keys"
              rows={keys.data}
              columns={[
                { key: 'name', label: 'Name' },
                { key: 'prefix', label: 'Prefix', render: (k) => <code>{k.prefix}…</code> },
                { key: 'lastUsedAt', label: 'Last used', render: (k) => dateTime(k.lastUsedAt) },
                {
                  key: 'action',
                  label: 'Actions',
                  render: (k) =>
                    k.revokedAt ? (
                      <Badge tone="red">Revoked</Badge>
                    ) : (
                      <Button variant="ghost" icon={Trash2} onClick={() => open(k)}>
                        Revoke
                      </Button>
                    ),
                },
              ]}
            />
          ) : (
            <EmptyState
              icon={KeyRound}
              title="No API keys"
              description="Create a key to start sending service logs."
            />
          )}
        </Card>
      )}
      <RuleSettings projectId={id} canEdit={isOwner} />
      <Modal
        open={Boolean(dialog)}
        title={
          dialog === 'member'
            ? 'Add member'
            : dialog === 'key'
              ? 'Create API key'
              : 'Revoke API key'
        }
        onClose={close}
      >
        {revealed ? (
          <div className="form-stack">
            <p className="muted">Copy this key now. It is shown only once.</p>
            <Input label="API key" readOnly value={revealed} onFocus={(e) => e.target.select()} />
            <div className="form-actions">
              <Button onClick={close}>Done</Button>
              <Button variant="primary" icon={Copy} onClick={() => copyText(revealed, toast)}>
                Copy key
              </Button>
            </div>
          </div>
        ) : (
          <form className="form-stack" onSubmit={submit}>
            {dialog === 'member' ? (
              <>
                <Input
                  label="Email"
                  name="email"
                  type="email"
                  placeholder="teammate@example.com"
                  required
                  error={issue?.fields?.email}
                />
                <Input label="Project role" name="role" as="select" defaultValue="viewer">
                  <option value="viewer">Viewer</option>
                  <option value="member">Member</option>
                </Input>
              </>
            ) : dialog === 'key' ? (
              <Input
                label="Key name"
                name="name"
                required
                maxLength={80}
                error={issue?.fields?.name}
              />
            ) : (
              <p className="muted">
                Services using this key will immediately lose ingestion access.
              </p>
            )}
            {issue && <ErrorState message={issue.message} />}
            <div className="form-actions">
              <Button onClick={close} disabled={busy}>
                Cancel
              </Button>
              <Button
                type="submit"
                busy={busy}
                variant={typeof dialog === 'object' ? 'danger' : 'primary'}
                icon={dialog === 'member' ? UsersRound : undefined}
              >
                {dialog === 'member'
                  ? 'Add member'
                  : dialog === 'key'
                    ? 'Create key'
                    : 'Revoke key'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
