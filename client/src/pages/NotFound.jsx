import { MapPinOff } from 'lucide-react'
import { Button, EmptyState } from '../components/ui'
export default function NotFound() {
  return (
    <main className="standalone">
      <EmptyState
        icon={MapPinOff}
        title="Page not found"
        description="This address does not match a CronLens page."
      >
        <Button variant="primary" to="/app">
          Go to overview
        </Button>
      </EmptyState>
    </main>
  )
}
