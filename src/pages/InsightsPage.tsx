import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { apiPost, errorMessage } from '../lib/api'
import { useApiQuery } from '../lib/useApiQuery'
import { formatWitaDateTime } from '../lib/format'
import { monthBounds, witaMonthString } from '../lib/time'
import type { Account, AiReport, MeResponse, ModelsConfig } from '../lib/types'
import {
  Alert,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
} from '../components/ui'

function ReportView({ report }: { report: AiReport }) {
  const completed = report.status === 'COMPLETED' && report.report !== null
  return (
    <article className="paper flex flex-col gap-5 p-4 sm:p-6">
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`pill ${completed ? 'pill-profit' : 'pill-loss'}`}>{report.status === 'COMPLETED' ? 'Completed' : 'Failed'}</span>
          <span className="tiny text-[var(--ink-2)]">Model: {report.modelId}</span>
        </div>
        <h3 className="text-2xl text-[var(--ink)]">Review · {report.periodFrom} to {report.periodTo}</h3>
        <p className="tiny text-[var(--ink-2)]">
          Generated {formatWitaDateTime(report.createdAt)} · prompt {report.promptVersion}
          {Array.isArray(report.accountIds) && report.accountIds.length > 0
            ? ` · ${report.accountIds.length} account${report.accountIds.length === 1 ? '' : 's'}`
            : ' · all accounts'}
        </p>
        {report.filters.symbols?.length ? (
          <p className="tiny text-[var(--ink-2)]">Symbols: {report.filters.symbols.join(', ')}</p>
        ) : null}
        {report.filters.tags?.length ? (
          <p className="tiny text-[var(--ink-2)]">Setup tags: {report.filters.tags.join(', ')}</p>
        ) : null}
        <p className="tiny text-[var(--ink-2)]">
          {report.filters.includeJournal ? 'Journal notes included where present.' : 'Journal notes excluded.'}
        </p>
      </header>

      {!completed ? (
        <div
          role="alert"
          className="rounded-xl border-2 border-dashed border-[rgba(168,75,51,0.6)] px-3 py-2 text-[0.95rem] text-[var(--rust)]"
        >
          {report.errorMessage ?? 'This review did not complete. Your trading data is unchanged.'}
        </div>
      ) : (
        <>
          <section>
            <h4 className="font-[var(--font-display)] text-xl text-[var(--ink)]">Overview</h4>
            <p className="mt-1 whitespace-pre-wrap text-[var(--ink)]">{report.report?.overview}</p>
          </section>
          <section>
            <h4 className="font-[var(--font-display)] text-xl text-[var(--ink)]">What worked</h4>
            <p className="mt-1 whitespace-pre-wrap text-[var(--ink)]">{report.report?.whatWorked}</p>
          </section>
          <section>
            <h4 className="font-[var(--font-display)] text-xl text-[var(--ink)]">What to review</h4>
            <p className="mt-1 whitespace-pre-wrap text-[var(--ink)]">{report.report?.whatToReview}</p>
          </section>
          <section>
            <h4 className="font-[var(--font-display)] text-xl text-[var(--ink)]">Data quality</h4>
            <p className="mt-1 whitespace-pre-wrap text-[var(--ink)]">{report.report?.dataQuality}</p>
          </section>
          <section>
            <h4 className="font-[var(--font-display)] text-xl text-[var(--ink)]">Suggested reflection</h4>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-[var(--ink)]">
              {(report.report?.reflectionPrompts ?? []).map((prompt, index) => (
                <li key={`${index}-${prompt}`}>{prompt}</li>
              ))}
            </ul>
          </section>
          <p className="tiny text-[var(--ink-2)]">
            AI output is advisory narrative only. Metrics in Dashboard, Calendar, and Trades remain authoritative.
          </p>
        </>
      )}
    </article>
  )
}

export function InsightsPage() {
  const initialMonth = monthBounds(witaMonthString())
  const [from, setFrom] = useState(initialMonth.from)
  const [to, setTo] = useState(initialMonth.to)
  const [accountIds, setAccountIds] = useState<string[]>([])
  const [symbolsText, setSymbolsText] = useState('')
  const [tagsText, setTagsText] = useState('')
  const [includeJournal, setIncludeJournal] = useState(true)
  const [modelOverride, setModelOverride] = useState('')
  const [selectedReportId, setSelectedReportId] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [generateMessage, setGenerateMessage] = useState<string | null>(null)

  const accountsQuery = useApiQuery<{ accounts: Account[] }>('/api/accounts')
  const modelsQuery = useApiQuery<ModelsConfig>('/api/insights/models')
  const meQuery = useApiQuery<MeResponse>('/api/me')
  const reportsQuery = useApiQuery<{ reports: AiReport[] }>('/api/insights/reports')

  const accounts = accountsQuery.data?.accounts ?? []
  const allowedModels = modelsQuery.data?.allowedModels ?? []
  const preferredModel =
    meQuery.data?.profile.defaultAiModel ?? modelsQuery.data?.defaultModel ?? ''
  const effectiveModel = modelOverride || preferredModel
  const rangeInvalid = Boolean(!from || !to || to < from)
  const reports = useMemo(() => reportsQuery.data?.reports ?? [], [reportsQuery.data])
  const selectedReport =
    reports.find((report) => report.id === selectedReportId) ?? reports[0] ?? null
  const selectedAccounts = accounts.filter((account) => accountIds.includes(account.id))
  const selectedCurrencies = new Set(selectedAccounts.map((account) => account.currency))
  const mixedCurrencies = selectedCurrencies.size > 1

  const toggleAccount = (id: string) => {
    setAccountIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  const handleGenerate = async (event: FormEvent) => {
    event.preventDefault()
    setGenerateError(null)
    setGenerateMessage(null)
    if (rangeInvalid) {
      setGenerateError('The end date cannot be earlier than the start date.')
      return
    }
    if (mixedCurrencies) {
      setGenerateError('AI reviews require a single account currency. Choose accounts with the same currency.')
      return
    }
    const symbols = Array.from(
      new Set(
        symbolsText
          .split(/[,\s]+/)
          .map((item) => item.trim().toUpperCase())
          .filter(Boolean),
      ),
    )
    const tags = Array.from(
      new Set(
        tagsText
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
      ),
    )
    if (symbols.length > 50) {
      setGenerateError('Use at most 50 symbols.')
      return
    }
    if (tags.length > 30) {
      setGenerateError('Use at most 30 setup tags.')
      return
    }
    setGenerating(true)
    try {
      const response = await apiPost<{ report: AiReport }>('/api/insights/reports', {
        from,
        to,
        accountIds,
        symbols,
        tags,
        includeJournal,
        ...(effectiveModel ? { model: effectiveModel } : {}),
      })
      setSelectedReportId(response.report.id)
      setGenerateMessage('Review generated and saved to history.')
      reportsQuery.refetch()
    } catch (err) {
      setGenerateError(errorMessage(err))
      reportsQuery.refetch()
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="AI Insights"
        lede="Optional, evidence-grounded reviews built from validated metrics and only the journal data you choose to include. AI never changes imported facts or calculates authoritative PnL."
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <section aria-labelledby="generate-heading" className="patch flex flex-col gap-4 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="patch patch-mustard flex h-10 w-10 shrink-0 items-center justify-center rounded-xl p-0" aria-hidden="true">
              <Sparkles size={19} />
            </span>
            <div>
              <h2 id="generate-heading" className="section-title">
                Generate a review
              </h2>
              <p className="muted small mt-1">
                AI runs only when you press the button. Missing entry reasons are reported as missing data, not
                invented.
              </p>
            </div>
          </div>

          {generateError ? (
            <Alert tone="error">{generateError}</Alert>
          ) : null}
          {generateMessage ? (
            <Alert tone="success">{generateMessage}</Alert>
          ) : null}

          <form className="flex flex-col gap-4" onSubmit={handleGenerate}>
            <fieldset className="grid gap-3 sm:grid-cols-2">
              <legend className="field-label">Period (WITA calendar dates)</legend>
              <div>
                <label className="field-label" htmlFor="insights-from">
                  From
                </label>
                <input
                  id="insights-from"
                  className="input"
                  type="date"
                  required
                  value={from}
                  max={to || undefined}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="insights-to">
                  To (inclusive)
                </label>
                <input
                  id="insights-to"
                  className="input"
                  type="date"
                  required
                  value={to}
                  min={from || undefined}
                  onChange={(event) => setTo(event.target.value)}
                />
              </div>
            </fieldset>

            {rangeInvalid ? (
              <Alert tone="warning">The end date cannot be earlier than the start date.</Alert>
            ) : null}

            <fieldset>
              <legend className="field-label">Account scope</legend>
              <p className="tiny muted mb-2">Leave all unchecked to include every account.</p>
              {accountsQuery.error ? (
                <ErrorBlock message={accountsQuery.error} onRetry={accountsQuery.refetch} />
              ) : accounts.length === 0 ? (
                <p className="small muted">
                  No accounts yet. <Link to="/settings" className="underline decoration-dashed underline-offset-4">Add one in Settings</Link>.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {accounts.map((account) => (
                    <label
                      key={account.id}
                      className="flex items-start gap-2 rounded-xl border border-dashed border-[rgba(239,231,214,0.28)] px-3 py-2 text-[0.92rem]"
                    >
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 accent-[var(--gold)]"
                        checked={accountIds.includes(account.id)}
                        onChange={() => toggleAccount(account.id)}
                      />
                      <span>
                        {account.alias}
                        <span className="tiny muted block">{account.currency} · {account.isEnabled ? 'Active' : 'Disabled'}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {mixedCurrencies ? (
                <p className="mt-2 text-[0.88rem] text-[var(--loss)]" role="alert">
                  Selected accounts use more than one currency. Choose one currency for a review.
                </p>
              ) : null}
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="insights-symbols">
                  Symbols (optional)
                </label>
                <input
                  id="insights-symbols"
                  className="input"
                  placeholder="XAUUSD, EURUSD"
                  value={symbolsText}
                  onChange={(event) => setSymbolsText(event.target.value)}
                />
                <p className="tiny muted mt-1">Comma or space separated. Leave blank for all symbols.</p>
              </div>
              <div>
                <label className="field-label" htmlFor="insights-tags">
                  Setup tags (optional)
                </label>
                <input
                  id="insights-tags"
                  className="input"
                  placeholder="breakout, pullback"
                  value={tagsText}
                  onChange={(event) => setTagsText(event.target.value)}
                />
                <p className="tiny muted mt-1">Comma separated tag names. Leave blank for all setups.</p>
              </div>
            </div>

            <div>
              <label className="field-label" htmlFor="insights-model">
                Model
              </label>
              <select
                id="insights-model"
                className="select"
                value={allowedModels.includes(effectiveModel) ? effectiveModel : ''}
                onChange={(event) => setModelOverride(event.target.value)}
                disabled={allowedModels.length === 0}
              >
                {allowedModels.length === 0 ? <option value="">Default model</option> : null}
                {allowedModels.map((model) => (
                  <option key={model} value={model}>
                    {model}
                    {model === preferredModel ? ' (default)' : ''}
                  </option>
                ))}
              </select>
              <p className="tiny muted mt-1">
                The server-side OpenRouter key is never exposed to the browser. Model availability and quotas can
                change; a provider failure is reported without affecting your data.
              </p>
            </div>

            <label className="flex items-start gap-2.5 rounded-xl border border-dashed border-[rgba(239,231,214,0.28)] px-3 py-2.5 text-[0.92rem]">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--gold)]"
                checked={includeJournal}
                onChange={(event) => setIncludeJournal(event.target.checked)}
              />
              <span>
                Include selected journal notes
                <span className="tiny muted block">
                  Entry reasons, evaluation, session label, mistake notes, and setup tags for closed positions in
                  scope. Leave unchecked to send metrics only.
                </span>
              </span>
            </label>

            <button type="submit" className="btn btn-primary w-full sm:w-fit" disabled={generating || rangeInvalid}>
              <Sparkles size={17} aria-hidden="true" />
              {generating ? 'Generating review…' : 'Generate Review'}
            </button>
            <p className="tiny muted">
              Reviews are limited to 10 per hour per user. Reports are stored in your private account.
            </p>
          </form>
        </section>

        <section aria-labelledby="history-heading" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="history-heading" className="section-title">
              Review history
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={reportsQuery.refetch}
              disabled={reportsQuery.loading}
            >
              Refresh
            </button>
          </div>

          {reportsQuery.loading && !reportsQuery.data ? <LoadingBlock label="Loading review history" /> : null}
          {reportsQuery.error ? <ErrorBlock message={reportsQuery.error} onRetry={reportsQuery.refetch} /> : null}

          {reportsQuery.data && reports.length === 0 ? (
            <EmptyState title="No reviews yet">
              Choose a period and scope, then press Generate Review. Nothing is sent to the AI provider until you do.
            </EmptyState>
          ) : null}

          {reports.length > 0 ? (
            <>
              <div className="patch p-4">
                <label className="field-label" htmlFor="insights-history">
                  Stored reviews
                </label>
                <select
                  id="insights-history"
                  className="select"
                  value={selectedReport?.id ?? ''}
                  onChange={(event) => setSelectedReportId(event.target.value)}
                >
                  {reports.map((report) => (
                    <option key={report.id} value={report.id}>
                      {formatWitaDateTime(report.createdAt)} · {report.periodFrom} → {report.periodTo} · {report.status}
                    </option>
                  ))}
                </select>
              </div>
              {selectedReport ? <ReportView report={selectedReport} /> : null}
            </>
          ) : null}
        </section>
      </div>
    </div>
  )
}
