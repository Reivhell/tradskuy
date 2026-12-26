import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Check, Plus, Save } from 'lucide-react'
import { apiPut, errorMessage } from '../lib/api'
import { useApiQuery } from '../lib/useApiQuery'
import {
  classifyPnl,
  formatDecimal,
  formatDuration,
  formatEntryType,
  formatPrice,
  formatSignedMoney,
  formatStatus,
  formatVolume,
  formatWitaDateTime,
} from '../lib/format'
import type { Journal, TradeDetailResponse } from '../lib/types'
import {
  Alert,
  EmptyState,
  ErrorBlock,
  JournalPill,
  LoadingBlock,
  PageHeader,
  PnlValue,
  StatusPill,
} from '../components/ui'

const standardSessions = ['Asia', 'London', 'New York', 'Other']

function Field({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  return (
    <div className="min-w-0">
      <dt className="tiny muted font-bold">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
      {hint ? <p className="tiny muted mt-0.5">{hint}</p> : null}
    </div>
  )
}

function JournalForm({
  positionId,
  journal,
  availableTags,
  onSaved,
}: {
  positionId: string
  journal: Journal | null
  availableTags: TradeDetailResponse['availableTags']
  onSaved: (journal: Journal | null) => void
}) {
  const [entryReason, setEntryReason] = useState(journal?.entryReason ?? '')
  const [evaluation, setEvaluation] = useState(journal?.evaluation ?? '')
  const [sessionLabel, setSessionLabel] = useState(journal?.sessionLabel ?? '')
  const [mistakeNotes, setMistakeNotes] = useState(journal?.mistakeNotes ?? '')
  const [selectedTags, setSelectedTags] = useState<string[]>(() => journal?.tags.map((tag) => tag.name) ?? [])
  const [customTag, setCustomTag] = useState('')
  const [tagError, setTagError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState<string | null>(null)

  const sessionOptions = Array.from(new Set(['', ...standardSessions, ...(sessionLabel ? [sessionLabel] : [])]))
  const tagNames = Array.from(
    new Set([...availableTags.map((tag) => tag.name), ...selectedTags]),
  ).sort((a, b) => a.localeCompare(b))

  const toggleTag = (name: string) => {
    setSavedMessage(null)
    setTagError(null)
    const normalized = name.toLowerCase()
    setSelectedTags((current) => {
      if (current.some((tag) => tag.toLowerCase() === normalized)) {
        return current.filter((tag) => tag.toLowerCase() !== normalized)
      }
      if (current.length >= 30) {
        setTagError('You can select up to 30 tags.')
        return current
      }
      return [...current, name]
    })
  }

  const addCustomTag = () => {
    setSavedMessage(null)
    setTagError(null)
    const trimmed = customTag.trim()
    if (!trimmed) {
      setTagError('Type a tag name first.')
      return
    }
    if (trimmed.length > 50) {
      setTagError('Tags can be at most 50 characters.')
      return
    }
    if (selectedTags.length >= 30 && !selectedTags.some((tag) => tag.toLowerCase() === trimmed.toLowerCase())) {
      setTagError('You can select up to 30 tags.')
      return
    }
    if (!selectedTags.some((tag) => tag.toLowerCase() === trimmed.toLowerCase())) {
      setSelectedTags((current) => [...current, trimmed])
    }
    setCustomTag('')
  }

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setSaveError(null)
    setSavedMessage(null)
    setTagError(null)
    try {
      const response = await apiPut<{ journal: Journal | null }>(`/api/trades/${encodeURIComponent(positionId)}/journal`, {
        entryReason: entryReason.trim() || null,
        evaluation: evaluation.trim() || null,
        sessionLabel: sessionLabel.trim() || null,
        mistakeNotes: mistakeNotes.trim() || null,
        tags: selectedTags,
      })
      onSaved(response.journal)
      setSavedMessage('Journal saved. Imported broker records were not changed.')
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="paper flex flex-col gap-4 p-4 sm:p-6" onSubmit={handleSave}>
      {savedMessage ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border-2 border-dashed border-[rgba(23,101,90,0.55)] px-3 py-2 text-[0.92rem] text-[var(--teal)]"
        >
          <Check size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{savedMessage}</span>
        </div>
      ) : null}
      {saveError ? (
        <div
          role="alert"
          className="rounded-xl border-2 border-dashed border-[rgba(168,75,51,0.6)] px-3 py-2 text-[0.92rem] text-[var(--rust)]"
        >
          {saveError}
        </div>
      ) : null}

      <div>
        <label className="field-label" htmlFor="journal-entry-reason">
          Entry reason
        </label>
        <textarea
          id="journal-entry-reason"
          className="textarea"
          maxLength={20000}
          placeholder="What was the setup or reason for entering? Write only what you actually remember."
          value={entryReason}
          onChange={(event) => {
            setEntryReason(event.target.value)
            setSavedMessage(null)
          }}
        />
      </div>

      <fieldset>
        <legend className="field-label">Setup tags</legend>
        <p className="tiny mb-2 text-[var(--ink-2)]">
          Select an existing tag or add your own. Tags help you review setups without inventing missing context.
        </p>
        <div className="flex flex-wrap gap-2">
          {tagNames.length > 0 ? (
            tagNames.map((name) => {
              const selected = selectedTags.some((tag) => tag.toLowerCase() === name.toLowerCase())
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => toggleTag(name)}
                  className={`rounded-full border-2 border-dashed px-3 py-1 text-[0.86rem] font-bold transition-colors ${
                    selected
                      ? 'border-[var(--navy)] bg-[var(--navy)] text-[var(--thread)]'
                      : 'border-[rgba(42,39,51,0.35)] text-[var(--ink)] hover:border-[var(--navy)]'
                  }`}
                >
                  {selected ? '✓ ' : '+ '}
                  {name}
                </button>
              )
            })
          ) : (
            <p className="tiny text-[var(--ink-2)]">No tags yet. Add the first one below.</p>
          )}
        </div>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <div className="min-w-0 flex-1">
            <label className="sr-only" htmlFor="journal-custom-tag">
              New setup tag
            </label>
            <input
              id="journal-custom-tag"
              className="input"
              maxLength={50}
              placeholder="Add a custom tag"
              value={customTag}
              onChange={(event) => {
                setCustomTag(event.target.value)
                setTagError(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  addCustomTag()
                }
              }}
            />
          </div>
          <button type="button" className="btn btn-secondary shrink-0" onClick={addCustomTag}>
            <Plus size={16} aria-hidden="true" />
            Add tag
          </button>
        </div>
        {tagError ? (
          <p className="mt-2 text-[0.88rem] font-bold text-[var(--rust)]" role="alert">
            {tagError}
          </p>
        ) : null}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="field-label" htmlFor="journal-session">
            Session / context
          </label>
          <select
            id="journal-session"
            className="select"
            value={sessionLabel}
            onChange={(event) => {
              setSessionLabel(event.target.value)
              setSavedMessage(null)
            }}
          >
            {sessionOptions.map((session) => (
              <option key={session} value={session}>
                {session || 'Not recorded'}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label" htmlFor="journal-mistakes">
            Mistake / discipline notes
          </label>
          <textarea
            id="journal-mistakes"
            className="textarea"
            maxLength={20000}
            placeholder="Optional: what would you repeat or avoid next time?"
            value={mistakeNotes}
            onChange={(event) => {
              setMistakeNotes(event.target.value)
              setSavedMessage(null)
            }}
          />
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="journal-evaluation">
          Evaluation
        </label>
        <textarea
          id="journal-evaluation"
          className="textarea"
          maxLength={20000}
          placeholder="Review the trade after execution: process, execution, patience, risk."
          value={evaluation}
          onChange={(event) => {
            setEvaluation(event.target.value)
            setSavedMessage(null)
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Save size={16} aria-hidden="true" />
          {saving ? 'Saving…' : 'Save journal'}
        </button>
        <p className="tiny text-[var(--ink-2)]">
          Only your notes and tags are saved here. Imported deal, order, and PnL fields stay untouched.
        </p>
      </div>
    </form>
  )
}

export function TradeDetailPage() {
  const { id } = useParams()
  const detailQuery = useApiQuery<TradeDetailResponse>(id ? `/api/trades/${encodeURIComponent(id)}` : null)
  const detail = detailQuery.data

  if (!id) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorBlock message="Trade identifier is missing." />
        <Link to="/trades" className="btn btn-secondary w-fit">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to trades
        </Link>
      </div>
    )
  }

  if (detailQuery.loading && !detail) {
    return (
      <div className="flex flex-col gap-5">
        <LoadingBlock label="Loading trade detail" />
      </div>
    )
  }

  if (detailQuery.error && !detail) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorBlock message={detailQuery.error} onRetry={detailQuery.refetch} />
        <Link to="/trades" className="btn btn-secondary w-fit">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to trades
        </Link>
      </div>
    )
  }

  if (!detail) return null

  const { position, executions, account, availableTags } = detail
  const isClosed = position.status === 'CLOSED'
  const currency = position.currency ?? account?.currency ?? null
  const pnlState = classifyPnl(position.netRealizedPnl)

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link to="/trades" className="btn btn-ghost btn-sm -ml-2">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to trades
        </Link>
      </div>

      <PageHeader
        title={`${position.symbol} · ${position.side}`}
        lede={
          <span className="flex flex-wrap items-center gap-2">
            <span>Position #{position.sourcePositionId}</span>
            <span aria-hidden="true">·</span>
            <span>{account?.alias ?? 'Account'}</span>
            <span aria-hidden="true">·</span>
            <span>All times WITA</span>
          </span>
        }
        actions={
          <>
            <StatusPill state={isClosed ? 'flat' : 'open'}>{isClosed ? 'Closed' : formatStatus(position.status)}</StatusPill>
            <JournalPill status={position.journalStatus} />
          </>
        }
      />

      {!isClosed ? (
        <Alert tone="warning">
          This position is still open. Floating PnL is shown in the latest account snapshot and is not the same as
          finalized realized PnL. The execution list and realized components below reflect imported deal records
          only.
        </Alert>
      ) : null}

      <section aria-labelledby="facts-heading" className="patch flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="facts-heading" className="section-title">
            Imported record
          </h2>
          <span className="pill">Read-only from MT5</span>
        </div>
        <dl className="grid gap-x-5 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Account">
            {account?.alias ?? '—'}
            {account?.loginMasked ? <span className="tiny muted"> · login {account.loginMasked}</span> : null}
            {account?.server ? <div className="tiny muted">{account.server}</div> : null}
          </Field>
          <Field label="Symbol / side">
            {position.symbol} · {position.side}
          </Field>
          <Field label="Position identifier">{position.sourcePositionId}</Field>
          <Field label="First entry (WITA)">{formatWitaDateTime(position.openedAtUtc)}</Field>
          <Field label="Final close (WITA)">
            {position.closedAtUtc ? formatWitaDateTime(position.closedAtUtc) : 'Still open'}
          </Field>
          <Field label="Duration">{formatDuration(position.durationSeconds)}</Field>
          <Field label="Initial volume">{formatVolume(position.initialVolume)}</Field>
          <Field label="Closed volume">{formatVolume(position.closedVolume)}</Field>
          <Field label="Remaining volume">{formatVolume(position.remainingVolume)}</Field>
          <Field label="Average entry price">{formatPrice(position.averageEntryPrice)}</Field>
          <Field label="Average exit price">{formatPrice(position.averageExitPrice)}</Field>
          <Field label="Source updated (WITA)">{formatWitaDateTime(position.sourceUpdatedAt)}</Field>
        </dl>

        <div className="seam" />

        <div>
          <h3 className="text-xl">Realized components</h3>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Field label="Gross profit">
              <span className={classifyPnl(position.grossProfit)}>{formatSignedMoney(position.grossProfit, currency)}</span>
            </Field>
            <Field label="Commission">{formatSignedMoney(position.commission, currency)}</Field>
            <Field label="Swap">{formatSignedMoney(position.swap, currency)}</Field>
            <Field label="Fee">{formatSignedMoney(position.fee, currency)}</Field>
            <Field label="Net realized PnL">
              <PnlValue value={position.netRealizedPnl} currency={currency} className={`stat-value !text-[1.5rem] ${pnlState}-text`} />
            </Field>
          </dl>
          <p className="tiny muted mt-3">
            Net realized PnL = gross profit + commission + swap + fee. Deposits, withdrawals, credits, and balance
            corrections are not trade PnL.
          </p>
        </div>
      </section>

      <section aria-labelledby="executions-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="executions-heading" className="section-title">
            Execution timeline
          </h2>
          <span className="tiny muted">{executions.length} source deals</span>
        </div>
        {executions.length === 0 ? (
          <EmptyState title="No deal records attached">
            The position was reconstructed from source records, but no matching deal rows are available to display.
          </EmptyState>
        ) : (
          <div className="patch overflow-hidden p-1 sm:p-2">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Time (WITA)</th>
                    <th scope="col">Entry type</th>
                    <th scope="col">Deal type</th>
                    <th scope="col">Volume</th>
                    <th scope="col">Price</th>
                    <th scope="col">Profit</th>
                    <th scope="col">Commission</th>
                    <th scope="col">Swap</th>
                    <th scope="col">Fee</th>
                    <th scope="col">Ticket / order</th>
                  </tr>
                </thead>
                <tbody>
                  {executions.map((execution) => (
                    <tr key={execution.id}>
                      <td className="whitespace-nowrap">{formatWitaDateTime(execution.timeUtc)}</td>
                      <td>
                        <span className={`pill ${execution.entryType === 'IN' ? 'pill-open' : ''}`}>
                          {formatEntryType(execution.entryType)}
                        </span>
                      </td>
                      <td>{formatStatus(execution.dealType)}</td>
                      <td>{formatVolume(execution.volume)}</td>
                      <td className="whitespace-nowrap">{formatPrice(execution.price)}</td>
                      <td className="whitespace-nowrap">
                        {formatDecimal(execution.profit, { maxDecimals: 8, signed: true })}
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDecimal(execution.commission, { maxDecimals: 8, signed: true })}
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDecimal(execution.swap, { maxDecimals: 8, signed: true })}
                      </td>
                      <td className="whitespace-nowrap">
                        {formatDecimal(execution.fee, { maxDecimals: 8, signed: true })}
                      </td>
                      <td>
                        <div className="tiny">Deal #{execution.sourceTicket}</div>
                        {execution.orderTicket ? <div className="tiny muted">Order #{execution.orderTicket}</div> : null}
                        {execution.positionIdentifier ? (
                          <div className="tiny muted">Position #{execution.positionIdentifier}</div>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="journal-heading" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="journal-heading" className="section-title">
              Journal
            </h2>
            <p className="lede mt-1 max-w-2xl">
              Your own notes live separately from imported MT5 records. Re-syncing never erases or replaces them.
            </p>
          </div>
          <JournalPill status={detail.journal ? 'HAS_JOURNAL' : 'MISSING'} />
        </div>

        <JournalForm
          key={position.id}
          positionId={position.id}
          journal={detail.journal}
          availableTags={availableTags}
          onSaved={(savedJournal) =>
            detailQuery.setData({
              ...detail,
              journal: savedJournal,
              position: {
                ...position,
                journalStatus: savedJournal ? 'HAS_JOURNAL' : 'MISSING',
                journal: savedJournal,
              },
            })
          }
        />
      </section>
    </div>
  )
}
