import { useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { ArrowRight, Activity, Clock3, Radio } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { useAuth } from '../hooks/useAuth'
import { errorOf, fieldsOf } from '../services/api'
import { enter } from '../lib/motion'
import Brand from '../components/layout/Brand'
import { Button, ErrorState, Input } from '../components/ui'
export default function AuthPage() {
  const { kind = 'login' } = useParams()
  const joining = kind === 'register'
  const auth = useAuth()
  const location = useLocation()
  const reduced = useReducedMotion()
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState(null)
  if (!['login', 'register'].includes(kind)) return <Navigate to="/404" replace />
  if (auth.session) return <Navigate replace to={location.state?.from || '/app'} />
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setIssue(null)
    const form = Object.fromEntries(new FormData(event.currentTarget))
    if (new TextEncoder().encode(form.password).length > 72) {
      setIssue({ fields: { password: 'Use at most 72 bytes' } })
      setBusy(false)
      return
    }
    try {
      await auth.signIn(joining ? 'register' : 'login', form)
    } catch (error) {
      setIssue({ message: errorOf(error), fields: fieldsOf(error) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="auth-layout">
      <div className="auth-side">
        <Link to="/" aria-label="CronLens home">
          <Brand />
        </Link>
        <motion.div className="auth-form-wrap" {...(reduced ? {} : enter)} key={kind}>
          <h1>{joining ? 'Create your account' : 'Sign in to CronLens'}</h1>
          <p>
            {joining
              ? 'Set up a workspace for your jobs and service logs.'
              : 'Open your observability workspace.'}
          </p>
          <form className="form-stack" onSubmit={submit}>
            {joining && (
              <Input
                label="Full name"
                name="name"
                autoComplete="name"
                required
                maxLength={80}
                error={issue?.fields?.name}
              />
            )}
            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              required
              error={issue?.fields?.email}
              placeholder="you@example.com"
            />
            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete={joining ? 'new-password' : 'current-password'}
              minLength={8}
              required
              error={issue?.fields?.password}
            />
            {issue?.message && <ErrorState message={issue.message} />}
            <Button type="submit" variant="primary" busy={busy}>
              {joining ? 'Create account' : 'Sign in'} <ArrowRight size={16} />
            </Button>
          </form>
          <p className="auth-switch">
            {joining ? 'Already have an account?' : 'New to CronLens?'}{' '}
            <Link to={joining ? '/auth/login' : '/auth/register'} onClick={() => setIssue(null)}>
              {joining ? 'Sign in' : 'Create an account'}
            </Link>
          </p>
        </motion.div>
      </div>
      <Preview />
    </main>
  )
}
export function Preview() {
  return (
    <section className="auth-preview" aria-label="CronLens product preview">
      <div className="preview-copy">
        <span className="preview-symbol">
          <Activity size={24} />
        </span>
        <h2>Scheduled jobs and the logs behind them.</h2>
        <p>See what ran, what failed, and what your services reported.</p>
      </div>
      <div className="preview-panel">
        <div className="preview-heading">
          <Clock3 size={16} /> Scheduled activity{' '}
          <span>
            <Radio size={13} /> Live
          </span>
        </div>
        {[
          ['payments-sync', 'Success', '12:00:00'],
          ['inventory-refresh', 'Success', '12:00:04'],
          ['report-delivery', 'Failed', '12:00:12'],
        ].map(([name, status, time]) => (
          <div className="preview-row" key={name}>
            <span>
              <i className={status === 'Failed' ? 'preview-error' : ''} />
              {name}
            </span>
            <span>{status}</span>
            <code>{time}</code>
          </div>
        ))}
        <div className="preview-bars" aria-hidden="true">
          {[
            22, 39, 28, 64, 42, 77, 59, 49, 68, 81, 61, 37, 73, 59, 93, 74, 59, 80, 97, 65, 56, 74,
            41, 66, 58, 82, 71, 49, 70, 90,
          ].map((v, i) => (
            <i key={i} style={{ height: v + '%' }} />
          ))}
        </div>
      </div>
    </section>
  )
}
