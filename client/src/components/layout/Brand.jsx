import { ScanLine } from 'lucide-react'
export default function Brand({ compact = false }) {
  return (
    <span className="brand">
      <span className="brand-mark">
        <ScanLine size={21} strokeWidth={2.2} />
      </span>
      {!compact && (
        <span>
          Cron<span className="brand-accent">Lens</span>
        </span>
      )}
    </span>
  )
}
