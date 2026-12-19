import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clock3,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  LogOut,
  Layers,
  FolderOpen,
  Terminal,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { api, dataOf, errorOf } from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { useSocket } from '../../hooks/useSocket'
import { ProjectContext } from '../../context/Project'
import { enter } from '../../lib/motion'
import Brand from './Brand'
import AlertsBell from './AlertsBell'
import { Button, Drawer, EmptyState, ErrorState, Input, LoadingPage, Modal, useToast } from '../ui'

const links = [
  { label: 'Overview', to: '/app', icon: LayoutDashboard },
  { label: 'Jobs', to: '/app/jobs', icon: Clock3 },
  { label: 'Logs', to: '/app/logs', icon: Terminal },
  { label: 'Alerts', to: '/app/alerts', icon: Bell },
  { label: 'Settings', to: '/app/settings', icon: Settings },
]
export default function Shell() {
  const auth = useAuth()
  const canCreate = auth.user.role !== 'viewer'
  const toast = useToast()
  const queryClient = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const reduced = useReducedMotion()
  const [collapsed, setCollapsed] = useState(
    () => localStorage.getItem('cronlens-sidebar') === 'true',
  )
  const [mobile, setMobile] = useState(false)
  const [newProject, setNewProject] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [issue, setIssue] = useState('')
  const [chosen, setChosen] = useState(() =>
    localStorage.getItem('cronlens-project-' + auth.user.id),
  )
  const projectKey = ['projects', auth.user.id]
  const {
    data: projects = [],
    isPending,
    error,
    refetch,
  } = useQuery({ queryKey: projectKey, queryFn: () => dataOf(api.get('/projects')) })
  const linkedProject = searchParams.get('project')
  const project =
    projects.find((p) => p._id === linkedProject) ||
    projects.find((p) => p._id === chosen) ||
    projects[0]
  const { phase, socket } = useSocket(project?._id, auth.user.id)
  useEffect(() => {
    if (project) {
      localStorage.setItem('cronlens-project-' + auth.user.id, project._id)
      setChosen(project._id)
    }
  }, [project, auth.user.id])
  function choose(id) {
    if (id === 'new') {
      setNewProject(true)
      return
    }
    if (id === project?._id) return
    setChosen(id)
    setMobile(false)
    navigate('/app')
  }
  async function create(event) {
    event.preventDefault()
    setSaving(true)
    setIssue('')
    try {
      const added = await dataOf(api.post('/projects', { name }))
      queryClient.setQueryData(projectKey, (previous) => [...(previous || []), added])
      setChosen(added._id)
      setName('')
      setNewProject(false)
      navigate('/app')
      toast('Project created')
    } catch (error) {
      setIssue(errorOf(error))
    } finally {
      setSaving(false)
    }
  }
  const initials = auth.user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
  const active =
    links.findLast?.(
      (item) => item.to === location.pathname || location.pathname.startsWith(item.to + '/'),
    ) || links[0]
  function sidebar(compact, drawer = false) {
    const selectId = drawer ? 'mobile-project-switch' : 'project-switch'
    return (
      <>
        <div className="sidebar-brand">
          <Link to="/app" aria-label="CronLens overview">
            <Brand compact={compact} />
          </Link>
        </div>
        <div className="workspace-control">
          {compact ? (
            <Button
              className="icon-only"
              aria-label="Projects"
              icon={Layers}
              onClick={() => {
                setCollapsed(false)
                localStorage.setItem('cronlens-sidebar', 'false')
              }}
            />
          ) : (
            <>
              <div className="workspace-icon">
                <Layers size={16} />
              </div>
              <label className="sr-only" htmlFor={selectId}>
                Project
              </label>
              <select
                id={selectId}
                value={project?._id || ''}
                onChange={(e) => choose(e.target.value)}
              >
                {!project && <option value="">Select project</option>}
                {projects.map((p) => (
                  <option value={p._id} key={p._id}>
                    {p.name}
                  </option>
                ))}
                {canCreate && <option value="new">+ New project</option>}
              </select>
              <ChevronDown size={14} aria-hidden="true" />
            </>
          )}
        </div>
        <nav className="side-links" aria-label="Workspace">
          {!compact && <div className="nav-label">WORKSPACE</div>}
          {links.map(({ label, to, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/app'}
              title={compact ? label : undefined}
              aria-label={label}
              onClick={() => setMobile(false)}
            >
              <Icon size={18} />
              {!compact && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="side-avatar">{initials}</span>
          {!compact && (
            <div>
              <strong>{auth.user.name}</strong>
              <small>{project?.role || auth.user.role}</small>
            </div>
          )}
        </div>
      </>
    )
  }
  return (
    <ProjectContext.Provider
      value={{
        project,
        projects,
        socket,
        connection: phase,
        canWrite: project?.role !== 'viewer',
        isOwner: project?.role === 'owner',
      }}
    >
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <div className={'shell ' + (collapsed ? 'is-collapsed' : '')}>
        <aside className="sidebar">{sidebar(collapsed)}</aside>
        <div className="app-body">
          <header className="topbar">
            <Button
              className="icon-only desktop-toggle"
              variant="ghost"
              icon={collapsed ? PanelLeftOpen : PanelLeftClose}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => {
                setCollapsed(!collapsed)
                localStorage.setItem('cronlens-sidebar', !collapsed)
              }}
            />
            <Button
              className="icon-only mobile-toggle"
              variant="ghost"
              icon={Menu}
              aria-label="Open navigation"
              onClick={() => setMobile(true)}
            />
            <div className="breadcrumbs">
              <span>{project?.name || 'Workspace'}</span>
              <ChevronRight size={13} />
              <strong>{active.label}</strong>
            </div>
            <div className="top-actions">
              {project && (
                <>
                  <Button
                    className="top-search"
                    variant="ghost"
                    icon={Search}
                    aria-label="Search logs"
                    onClick={() => setSearchOpen(true)}
                  >
                    <span>Search logs</span>
                  </Button>
                  <span className={'connection connection-' + phase} role="status">
                    <i className={'status-dot ' + (phase === 'online' ? 'status-pulse' : '')} />
                    {phase === 'online'
                      ? 'Live'
                      : phase === 'offline'
                        ? 'Reconnecting'
                        : 'Connecting'}
                  </span>
                  <AlertsBell key={project._id} projectId={project._id} />
                </>
              )}
              <details className="user-menu">
                <summary className="side-avatar" aria-label={initials + ' account menu'}>
                  {initials}
                </summary>
                <div className="menu-panel">
                  <div className="menu-profile">
                    <strong>{auth.user.name}</strong>
                    <small>{auth.user.email}</small>
                  </div>
                  <Button
                    variant="ghost"
                    icon={LogOut}
                    onClick={() => auth.logout().catch((e) => toast(errorOf(e), 'red'))}
                  >
                    Sign out
                  </Button>
                </div>
              </details>
            </div>
          </header>
          <main id="main-content" className="content">
            {isPending ? (
              <LoadingPage />
            ) : error ? (
              <ErrorState message={errorOf(error)} retry={refetch} />
            ) : !project ? (
              <EmptyState
                icon={FolderOpen}
                title={canCreate ? 'Create your first project' : 'No project access'}
                description={
                  canCreate
                    ? 'A project keeps your scheduled jobs, service logs, and alerts together.'
                    : 'A project owner can add you using your account email.'
                }
              >
                {canCreate && (
                  <Button icon={Plus} variant="primary" onClick={() => setNewProject(true)}>
                    New project
                  </Button>
                )}
              </EmptyState>
            ) : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={project._id + location.pathname} {...(reduced ? {} : enter)}>
                  <Outlet />
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>
      </div>
      <nav className="bottom-nav" aria-label="Quick navigation">
        {links.map(({ label, to, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/app'}>
            <Icon size={19} />
            {label}
          </NavLink>
        ))}
      </nav>
      <Drawer title="Workspace navigation" open={mobile} onClose={() => setMobile(false)}>
        <div className="mobile-sidebar">{sidebar(false, true)}</div>
      </Drawer>
      <Modal title="Search logs" open={searchOpen} onClose={() => setSearchOpen(false)}>
        <form
          className="form-stack"
          onSubmit={(event) => {
            event.preventDefault()
            const q = String(new FormData(event.currentTarget).get('q')).trim()
            if (q) {
              navigate('/app/logs?' + new URLSearchParams({ q, project: project._id }))
              setSearchOpen(false)
            }
          }}
        >
          <Input
            autoFocus
            label="Search log messages"
            name="q"
            required
            maxLength={160}
            placeholder="Timeout, authorization, upstream…"
          />
          <div className="form-actions">
            <Button type="submit" icon={Search} variant="primary">
              Search
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        title="New project"
        open={newProject}
        onClose={() => {
          if (!saving) {
            setNewProject(false)
            setIssue('')
          }
        }}
      >
        <form className="form-stack" onSubmit={create}>
          <Input
            label="Project name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            required
            autoFocus
            error={issue}
          />
          <div className="form-actions">
            <Button onClick={() => setNewProject(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" busy={saving}>
              Create project
            </Button>
          </div>
        </form>
      </Modal>
    </ProjectContext.Provider>
  )
}
