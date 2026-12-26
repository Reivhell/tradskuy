import type { ReactNode } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { classifyPnl, formatMoney, formatSignedMoney } from '../lib/format'

export function Alert({
  tone = 'info',
  children,
  role = tone === 'error' ? 'alert' : 'status',
}: {
  tone?: 'info' | 'error' | 'warning' | 'success'
  children: ReactNode
  role?: 'alert' | 'status'
}) {
  const toneClass = tone === 'info' ? '' : `alert-${tone}`
  return (
    <div className={`alert ${toneClass}`} role={role}>
      {children}
    </div>
  )
}

export function PageHeader({
  title,
  lede,
  actions,
}: {
  title: string
  lede?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {lede ? <p className="lede mt-2 max-w-2xl">{lede}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex flex-col gap-3" role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      <div className="skeleton h-9 w-48" />
      <div className="skeleton h-28 w-full" />
      <div className="skeleton h-28 w-full" />
    </div>
  )
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Alert tone="error">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="inline-flex items-start gap-2">
          <AlertTriangle className="mt-1 shrink-0" size={18} aria-hidden="true" />
          <span>{message}</span>
        </span>
        {onRetry ? (
          <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={onRetry}>
            <RefreshCw size={15} aria-hidden="true" />
            Try again
          </button>
        ) : null}
      </div>
    </Alert>
  )
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="patch p-5 sm:p-6">
      <h2 className="text-xl">{title}</h2>
      {children ? <div className="muted mt-2 max-w-xl text-[0.97rem]">{children}</div> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function StatCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  accent?: 'gold' | 'teal' | 'plum' | 'rust' | 'sky' | 'rose'
}) {
  const accentClass = accent ? `patch-${accent}` : ''
  return (
    <div className={`patch ${accentClass} flex min-w-0 flex-col gap-1 p-4 sm:p-5`}>
      <p className="text-[0.82rem] font-bold tracking-[0.02em] opacity-85">{label}</p>
      <p className="stat-value">{value}</p>
      {hint ? <p className="mt-1 text-[0.78rem] leading-snug opacity-75">{hint}</p> : null}
    </div>
  )
}

export function PnlValue({
  value,
  currency,
  signed = true,
  className = '',
}: {
  value: string | null | undefined
  currency?: string | null
  signed?: boolean
  className?: string
}) {
  const state = classifyPnl(value)
  const text = signed ? formatSignedMoney(value, currency) : formatMoney(value, currency)
  return <span className={`${state}-text ${className}`}>{text}</span>
}

export function StatusPill({ state, children }: { state: 'profit' | 'loss' | 'flat' | 'open' | 'gold'; children: ReactNode }) {
  const cls = state === 'open' ? 'pill-open' : state === 'gold' ? 'pill-gold' : `pill-${state}`
  return <span className={`pill ${cls}`}>{children}</span>
}

export function JournalPill({ status }: { status: string }) {
  const hasJournal = status === 'HAS_JOURNAL'
  return <span className={`pill ${hasJournal ? 'pill-profit' : ''}`}>{hasJournal ? 'Journal added' : 'No journal'}</span>
}
