import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import Brand from '../components/layout/Brand'
import { Button } from '../components/ui'
import { Preview } from './AuthPage'
export default function Landing() {
  return (
    <main className="auth-layout landing">
      <div className="auth-side">
        <Link to="/" aria-label="CronLens home">
          <Brand />
        </Link>
        <div className="auth-form-wrap">
          <h1>Understand what your services are doing.</h1>
          <p>
            Schedule HTTP jobs, search service logs, and investigate failures from one workspace.
          </p>
          <div className="heading-actions">
            <Button to="/auth/register" variant="primary">
              Create an account <ArrowRight size={16} />
            </Button>
            <Button to="/auth/login">Sign in</Button>
          </div>
        </div>
      </div>
      <Preview />
    </main>
  )
}
