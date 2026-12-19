import { Component, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { QueryCache, MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { AuthProvider } from './context/Auth'
import { useAuth } from './hooks/useAuth'
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingPage,
  ToastProvider,
  useToast,
} from './components/ui'
import './styles/index.css'
import './styles/jobs.css'
import './styles/logs.css'
import './styles/alerts.css'
import './styles/dashboard.css'
const Shell = lazy(() => import('./components/layout/Shell'))
const Landing = lazy(() => import('./pages/Landing'))
const AuthPage = lazy(() => import('./pages/AuthPage'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Settings = lazy(() => import('./pages/Settings'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Jobs = lazy(() => import('./pages/Jobs'))
const JobForm = lazy(() => import('./pages/JobForm'))
const JobDetail = lazy(() => import('./pages/JobDetail'))
const RunDetail = lazy(() => import('./pages/RunDetail'))
const Logs = lazy(() => import('./pages/Logs'))
const Alerts = lazy(() => import('./pages/Alerts'))
class ErrorBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <main className="standalone">
        <EmptyState title="CronLens could not load" description="Reload to reopen the workspace.">
          <Button variant="primary" onClick={() => location.reload()}>
            Reload
          </Button>
        </EmptyState>
      </main>
    ) : (
      this.props.children
    )
  }
}
function Protected() {
  const auth = useAuth()
  const location = useLocation()
  if (auth.loading)
    return (
      <main className="standalone">
        <LoadingPage />
      </main>
    )
  if (auth.error)
    return (
      <main className="standalone">
        <ErrorState message={auth.error} retry={auth.restore} />
      </main>
    )
  return auth.user ? (
    <Outlet />
  ) : (
    <Navigate to="/auth/login" state={{ from: location.pathname + location.search }} replace />
  )
}
let notifyNetwork
const networkError = (error) => {
  if (!error.response && error.isAxiosError)
    notifyNetwork?.('Could not reach CronLens. Check your connection.', 'red')
}
const client = new QueryClient({
  queryCache: new QueryCache({ onError: networkError }),
  mutationCache: new MutationCache({ onError: networkError }),
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: (count, error) => count < 1 && (!error.response || error.response.status >= 500),
    },
  },
})
function App() {
  notifyNetwork = useToast()
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <BrowserRouter>
          <Suspense
            fallback={
              <main className="standalone">
                <LoadingPage />
              </main>
            }
          >
            <Routes>
              <Route index element={<Landing />} />
              <Route path="auth/:kind" element={<AuthPage />} />
              <Route element={<Protected />}>
                <Route path="app" element={<Shell />}>
                  <Route index element={<Dashboard />} />
                  <Route path="jobs" element={<Jobs />} />
                  <Route path="jobs/new" element={<JobForm />} />
                  <Route path="jobs/:jobId" element={<JobDetail />} />
                  <Route path="jobs/:jobId/edit" element={<JobForm />} />
                  <Route path="runs/:runId" element={<RunDetail />} />
                  <Route path="logs" element={<Logs />} />
                  <Route path="alerts" element={<Alerts />} />
                  <Route path="settings" element={<Settings />} />
                </Route>
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  )
}
createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <App />
      </ToastProvider>
    </MotionConfig>
  </ErrorBoundary>,
)
