import {
  createContext,
  useContext,
  useId,
  useRef,
  useLayoutEffect,
  useState,
  useCallback,
} from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { AlertCircle, Check, ChevronDown, LoaderCircle, Search, X } from 'lucide-react'
import { fade, spring } from '../../lib/motion'
export function Button({
  children,
  variant = 'secondary',
  icon: Icon,
  busy = false,
  disabled,
  to,
  className = '',
  ...props
}) {
  const cls = 'button button-' + variant + ' ' + className
  const contents = (
    <>
      {busy ? (
        <LoaderCircle className="spin" size={16} />
      ) : (
        Icon && <Icon size={16} aria-hidden="true" />
      )}
      {children}
    </>
  )
  if (to && !disabled && !busy)
    return (
      <Link to={to} className={cls} {...props}>
        {contents}
      </Link>
    )
  return (
    <button
      type="button"
      className={cls}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...props}
    >
      {contents}
    </button>
  )
}
export const Card = ({ children, className = '', ...props }) => (
  <section className={'card ' + className} {...props}>
    {children}
  </section>
)
export const Badge = ({ children, tone = 'muted', dot = false }) => (
  <span className={'badge tone-' + tone}>
    {dot && <i aria-hidden="true" />}
    {children}
  </span>
)
export const statusTone = {
  active: 'green',
  paused: 'amber',
  success: 'green',
  failed: 'red',
  timeout: 'amber',
  running: 'blue',
  queued: 'muted',
  open: 'red',
  acknowledged: 'amber',
  resolved: 'green',
  debug: 'muted',
  info: 'blue',
  warn: 'amber',
  error: 'red',
  fatal: 'violet',
  critical: 'red',
  warning: 'amber',
}
export const Status = ({ value }) => (
  <Badge tone={statusTone[value]} dot>
    {value || '—'}
  </Badge>
)
export function Input({
  label,
  error,
  as = 'input',
  children,
  className = '',
  id: explicitId,
  ...props
}) {
  const generated = useId()
  const id = explicitId || generated
  const Component = as
  return (
    <div className={'field ' + className}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className={'input-wrap ' + (as === 'select' ? 'has-chevron' : '')}>
        <Component
          id={id}
          className="input"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? id + '-error' : undefined}
          {...props}
        >
          {children}
        </Component>
        {as === 'select' && <ChevronDown aria-hidden="true" size={15} />}
      </div>
      {error && (
        <span id={id + '-error'} className="field-error">
          {error}
        </span>
      )}
    </div>
  )
}
export function PageHeading({ title, description, children }) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </header>
  )
}
export function SectionHeading({ title, description, children }) {
  return (
    <div className="section-heading">
      <div>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  )
}
export function Skeleton({ className = '' }) {
  return <div className={'skeleton ' + className} aria-hidden="true" />
}
export function LoadingPage() {
  return (
    <div className="page-stack" role="status" aria-label="Loading">
      <Skeleton className="skeleton-title" />
      <Skeleton className="skeleton-panel" />
      <Skeleton className="skeleton-panel" />
    </div>
  )
}
export function EmptyState({ icon: Icon = Search, title, description, children }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={25} />
      </span>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {children}
    </div>
  )
}
export function ErrorState({ message, retry }) {
  return (
    <div role="alert" className="error-state">
      <AlertCircle size={17} />
      <span>{message}</span>
      {retry && <Button onClick={retry}>Retry</Button>}
    </div>
  )
}
export function Tabs({ items, value, onChange, label = 'Sections' }) {
  const refs = useRef([])
  function handleKey(event, index) {
    const offsets = { ArrowLeft: -1, ArrowRight: 1 }
    let next = index
    if (event.key in offsets) next = (index + offsets[event.key] + items.length) % items.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = items.length - 1
    else return
    event.preventDefault()
    onChange(items[next].value)
    refs.current[next]?.focus()
  }
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {items.map((item, i) => (
        <button
          ref={(el) => {
            refs.current[i] = el
          }}
          onKeyDown={(event) => handleKey(event, i)}
          key={item.value}
          type="button"
          role="tab"
          aria-selected={value === item.value}
          tabIndex={value === item.value ? 0 : -1}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
export function Table({ columns, rows, rowKey = (row) => row._id, caption }) {
  return (
    <div className="table-wrap">
      <table aria-label={caption}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th scope="col" key={c.key}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.key}>
                  <span className="mobile-cell-label" aria-hidden="true">
                    {c.label}
                  </span>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
export function Tooltip({ label, children }) {
  const id = useId()
  return (
    <span className="tooltip-anchor">
      <span className="tooltip-trigger" aria-describedby={id}>
        {children}
      </span>
      <span className="tooltip-content" role="tooltip" id={id}>
        {label}
      </span>
    </span>
  )
}
export function Modal({ open, onClose, title, children, drawer = false }) {
  if (!open) return null
  return createPortal(
    <Dialog onClose={onClose} title={title} drawer={drawer}>
      {children}
    </Dialog>,
    document.body,
  )
}
function Dialog({ onClose, title, children, drawer }) {
  const ref = useRef(null)
  const titleId = useId()
  const reduced = useReducedMotion()
  useLayoutEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement
    if (!dialog?.open) dialog?.showModal()
    return () => {
      if (dialog?.open) dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus()
    }
  }, [])
  return (
    <motion.dialog
      ref={ref}
      className={'overlay-dialog ' + (drawer ? 'drawer' : 'modal')}
      aria-labelledby={titleId}
      initial={reduced ? false : { opacity: 0, ...(drawer ? { x: '100%' } : { y: 8 }) }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={reduced ? { duration: 0 } : spring}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const b = event.currentTarget.getBoundingClientRect()
          if (
            event.clientX < b.left ||
            event.clientX > b.right ||
            event.clientY < b.top ||
            event.clientY > b.bottom
          )
            onClose()
        }
      }}
    >
      <div className="dialog-content">
        <div className="dialog-heading">
          <h2 id={titleId}>{title}</h2>
          <Button
            variant="ghost"
            icon={X}
            className="icon-only"
            aria-label="Close"
            onClick={onClose}
          />
        </div>
        {children}
      </div>
    </motion.dialog>
  )
}
export const Drawer = (props) => <Modal {...props} drawer />
const ToastContext = createContext(null)
let toastId = 0
export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const add = useCallback((message, tone = 'green') => {
    const id = ++toastId
    setItems((items) => [...items.slice(-3), { id, message, tone }])
    window.setTimeout(() => setItems((items) => items.filter((item) => item.id !== id)), 4500)
  }, [])
  return (
    <ToastContext.Provider value={add}>
      {children}
      <div className="toasts" aria-live="polite">
        <AnimatePresence>
          {items.map((item) => (
            <motion.div
              key={item.id}
              className={'toast tone-' + item.tone}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={fade}
            >
              {item.tone === 'red' ? <AlertCircle size={17} /> : <Check size={17} />}
              <span>{item.message}</span>
              <button
                type="button"
                onClick={() => setItems((items) => items.filter((i) => i.id !== item.id))}
                aria-label="Dismiss notification"
              >
                <X size={15} />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}
export const useToast = () => useContext(ToastContext)
export async function copyText(value, toast) {
  try {
    await navigator.clipboard.writeText(value)
    toast('Copied to clipboard')
  } catch {
    toast('Clipboard unavailable. Select the text to copy it.', 'red')
  }
}
