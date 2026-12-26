import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CalendarClock, RefreshCw } from 'lucide-react'
import { useApiQuery } from '../lib/useApiQuery'
import { buildQuery } from '../lib/api'
import {
  classifyPnl,
  formatDuration,
  formatMoney,
  formatPercent,
  formatRatio,
  formatSignedMoney,
  formatWitaDateTime,
  formatWitaShort,
  formatStatus,
} from '../lib/format'
import { monthBounds, weekBounds, witaDateString, witaMonthString } from '../lib/time'
import type { Account, DashboardSummary, Metrics } from '../lib/types'
import {
  Alert,
  EmptyState,
  ErrorBlock,
  JournalPill,
  LoadingBlock,
  PageHeader,
  PnlValue,
  StatCard,
  StatusPill,
} from '../components/ui'

type Period = 'today' | 'week' | 'month' | 'custom'

const periodLabels: Record<Period, string> = {
  today: 'Today',
  week: 'This week',
  month: 'This month',
  custom: 'Custom',
}

function MetricsGrid({ metrics }: { metrics: Metrics }) {
  const currency = metrics.currency
  const netPnl = metrics.netPnl
  const pnlState = classifyPnl(netPnl)
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Net realized PnL"
        accent={pnlState === 'loss' ? 'rust' : pnlState === 'profit' ? 'teal' : 'plum'}
        value={
          netPnl === null ? (
            '—'
          ) : (
            <PnlValue value={netPnl} currency={currency} />
          )
        }
        hint={`Closed positions${currency ? ` · ${currency}` : ''}`}
      />
      <StatCard
        label="Win rate"
        accent="sky"
        value={formatPercent(metrics.winRate)}
        hint={
          metrics.winRate === null
            ? 'No closed trades in scope'
            : `${metrics.winningTrades} wins · ${metrics.breakevenTrades} breakeven · ${metrics.losingTrades} losses`
        }
      />
      <StatCard
        label="Total trades"
        accent="plum"
        value={metrics.totalTrades.toLocaleString('en-US')}
        hint="Closed position lifecycles"
      />
      <StatCard
        label="Profit factor"
        accent="rose"
        value={formatRatio(metrics.profitFactor)}
        hint={metrics.profitFactor === null ? 'No losing trades in scope' : 'Gross winners ÷ gross losers'}
      />
      {metrics.maxDrawdown.available ? (
        <StatCard
          label="Max drawdown"
          accent="rust"
          value={formatMoney(metrics.maxDrawdown.value, currency)}
          hint="Cumulative realized PnL · peak-to-trough"
        />
      ) : null}
    </div>
  )
}

function RecentTradeStatus({ status }: { status: string }) {
  if (status === 'CLOSED') return <span className="pill pill-flat">Closed</span>
  if (status === 'OPEN') return <span className="pill pill-open">Open</span>
  return <span className="pill">{formatStatus(status)}</span>
}

export function DashboardPage() {
  const [accountId, setAccountId] = useState('')
  const [period, setPeriod] = useState<Period>('month')
  const [customFrom, setCustomFrom] = useState(witaDateString())
  const [customTo, setCustomTo] = useState(witaDateString())

  const accountsQuery = useApiQuery<{ accounts: Account[] }>('/api/accounts')

  const { from, to, invalidRange } = useMemo(() => {
    if (period === 'today') {
      const today = witaDateString()
      return { from: today, to: today, invalidRange: false }
    }
    if (period === 'week') {
      const bounds = weekBounds()
      return { from: bounds.from, to: bounds.to, invalidRange: false }
    }
    if (period === 'month') {
      const bounds = monthBounds(witaMonthString())
      return { from: bounds.from, to: bounds.to, invalidRange: false }
    }
    return {
      from: customFrom,
      to: customTo,
      invalidRange: !customFrom || !customTo || customTo < customFrom,
    }
  }, [period, customFrom, customTo])

  const queryPath = invalidRange
    ? null
    : `/api/dashboard/summary${buildQuery({ accountId: accountId || undefined, from, to })}`
  const summaryQuery = useApiQuery<DashboardSummary>(queryPath)
  const accounts = accountsQuery.data?.accounts ?? summaryQuery.data?.accounts ?? []
  const mixedCurrencyScope =
    !accountId && new Set(accounts.map((account) => account.currency)).size > 1

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        lede="A clear read on realized performance, account snapshots, and recent closed positions. All times shown in WITA."
        actions={
          <Link to="/settings" className="btn btn-secondary btn-sm">
            Manage accounts
          </Link>
        }
      />

      <section aria-label="Scope and period" className="patch flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="dashboard-account">
                Account scope
              </label>
              <select
                id="dashboard-account"
                className="select"
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">All accounts</option>
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.alias} · {account.currency}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="field-label" htmlFor="dashboard-period">
                Period
              </label>
              <select
                id="dashboard-period"
                className="select"
                value={period}
                onChange={(event) => setPeriod(event.target.value as Period)}
              >
                {Object.entries(periodLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(periodLabels) as Period[]).map((value) => (
              <button
                key={value}
                type="button"
                className={`btn btn-sm ${period === value ? 'btn-primary' : 'btn-secondary'}`}
                aria-pressed={period === value}
                onClick={() => setPeriod(value)}
              >
                {periodLabels[value]}
              </button>
            ))}
          </div>
        </div>

        {period === 'custom' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="dashboard-from">
                From (WITA calendar date)
              </label>
              <input
                id="dashboard-from"
                className="input"
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(event) => setCustomFrom(event.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="dashboard-to">
                To (WITA calendar date, inclusive)
              </label>
              <input
                id="dashboard-to"
                className="input"
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(event) => setCustomTo(event.target.value)}
              />
            </div>
          </div>
        ) : null}

        {invalidRange ? (
          <Alert tone="warning">Choose a valid custom date range before loading the summary.</Alert>
        ) : null}
        {mixedCurrencyScope ? (
          <Alert tone="warning">
            Your accounts use more than one currency. Select one account to see combined metrics without mixing
            currencies.
          </Alert>
        ) : null}
      </section>

      {!invalidRange && summaryQuery.loading && !summaryQuery.data ? (
        <LoadingBlock label="Loading dashboard summary" />
      ) : null}
      {summaryQuery.error ? <ErrorBlock message={summaryQuery.error} onRetry={summaryQuery.refetch} /> : null}

      {summaryQuery.data ? (
        <>
          <section className="flex flex-col gap-3" aria-labelledby="performance-heading">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="performance-heading" className="section-title">
                Performance
              </h2>
              <p className="tiny muted">
                {from} to {to} · WITA · closed positions only
              </p>
            </div>
            {summaryQuery.data.metrics.mixedCurrency ? (
              <Alert tone="warning">
                Mixed currencies cannot be added together. Choose one account above, or review each currency
                separately below.
              </Alert>
            ) : null}
            {summaryQuery.data.metrics.mixedCurrency && summaryQuery.data.metrics.perCurrency?.length ? (
              <div className="flex flex-col gap-4">
                {summaryQuery.data.metrics.perCurrency.map((group) => (
                  <div key={group.currency ?? 'unknown'} className="flex flex-col gap-2">
                    <h3 className="text-xl">{group.currency ?? 'Unknown currency'}</h3>
                    <MetricsGrid metrics={group} />
                  </div>
                ))}
              </div>
            ) : (
              <MetricsGrid metrics={summaryQuery.data.metrics} />
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="snapshot-heading">
            <h2 id="snapshot-heading" className="section-title">
              Account snapshot
            </h2>
            {summaryQuery.data.snapshots.length === 0 ? (
              <EmptyState title="No accounts yet">
                Add your first MT5 account in Settings and connect the Windows connector to begin importing
                read-only history.
              </EmptyState>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {summaryQuery.data.snapshots.map((entry) => (
                  <article key={entry.accountId} className="patch flex flex-col gap-3 p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-xl">{entry.alias}</h3>
                        <p className="tiny muted">{entry.currency} · latest imported snapshot</p>
                      </div>
                      <StatusPill state={entry.snapshot ? 'flat' : 'gold'}>
                        {entry.snapshot ? 'Snapshot' : 'Not synced'}
                      </StatusPill>
                    </div>
                    {entry.snapshot ? (
                      <>
                        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                          <div>
                            <dt className="tiny muted">Balance</dt>
                            <dd className="stat-value !text-[1.25rem]">{formatMoney(entry.snapshot.balance, entry.snapshot.currency)}</dd>
                          </div>
                          <div>
                            <dt className="tiny muted">Equity</dt>
                            <dd className="stat-value !text-[1.25rem]">{formatMoney(entry.snapshot.equity, entry.snapshot.currency)}</dd>
                          </div>
                          <div>
                            <dt className="tiny muted">Floating PnL</dt>
                            <dd className={`stat-value !text-[1.25rem] ${classifyPnl(entry.snapshot.floatingPnl)}-text`}>
                              {formatSignedMoney(entry.snapshot.floatingPnl, entry.snapshot.currency)}
                            </dd>
                          </div>
                        </dl>
                        <p className="tiny muted">Captured {formatWitaDateTime(entry.snapshot.capturedAtUtc)}</p>
                      </>
                    ) : (
                      <p className="muted text-[0.95rem]">
                        No account snapshot received yet. Run the read-only Windows connector to populate balance and
                        equity.
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="recent-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="recent-heading" className="section-title">
                Recent trades
              </h2>
              <Link to="/trades" className="btn btn-ghost btn-sm">
                All trades
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
            {summaryQuery.data.recentTrades.length === 0 ? (
              <EmptyState title="No positions imported yet">
                Once the connector completes a sync, reconstructed positions will appear here. Sync status is shown
                below.
              </EmptyState>
            ) : (
              <div className="patch overflow-hidden p-1 sm:p-2">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Symbol</th>
                        <th scope="col">Side</th>
                        <th scope="col">Close time (WITA)</th>
                        <th scope="col">Status</th>
                        <th scope="col">Journal</th>
                        <th scope="col">Net realized PnL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryQuery.data.recentTrades.map((trade) => (
                        <tr key={trade.id}>
                          <td>
                            <Link to={`/trades/${trade.id}`} className="font-bold underline decoration-dashed underline-offset-4">
                              {trade.symbol}
                            </Link>
                            <div className="tiny muted">#{trade.sourcePositionId}</div>
                          </td>
                          <td>
                            <span className={`pill ${trade.side === 'BUY' ? 'pill-profit' : 'pill-loss'}`}>
                              {trade.side}
                            </span>
                          </td>
                          <td>{trade.closedAtUtc ? formatWitaShort(trade.closedAtUtc) : formatWitaShort(trade.openedAtUtc)}</td>
                          <td>
                            <RecentTradeStatus status={trade.status} />
                            {trade.durationSeconds !== null ? (
                              <div className="tiny muted">{formatDuration(trade.durationSeconds)}</div>
                            ) : null}
                          </td>
                          <td>
                            <JournalPill status={trade.journalStatus} />
                          </td>
                          <td>
                            {trade.status === 'CLOSED' ? (
                              <PnlValue value={trade.netRealizedPnl} currency={trade.currency} className="font-bold" />
                            ) : (
                              <span className="muted">Open position</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <section className="flex flex-col gap-3" aria-labelledby="sync-heading">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="sync-heading" className="section-title">
                Sync status
              </h2>
              <div className="flex items-center gap-2">
                <button type="button" className="btn btn-secondary btn-sm" onClick={summaryQuery.refetch}>
                  <RefreshCw size={15} aria-hidden="true" />
                  Refresh
                </button>
                <Link to="/settings" className="btn btn-ghost btn-sm">
                  Sync settings
                </Link>
              </div>
            </div>
            {summaryQuery.data.sync.accounts.length === 0 ? (
              <EmptyState title="No sync history">
                Add an account and create a connector token in Settings before running the Windows connector.
              </EmptyState>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {summaryQuery.data.sync.accounts.map((state) => {
                  const run = state.lastRun
                  const failed = run?.status === 'FAILED'
                  return (
                    <article key={state.accountId} className="patch flex flex-col gap-2 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xl">{state.alias}</h3>
                        <StatusPill state={failed ? 'loss' : state.lastSuccessfulSyncAt ? 'profit' : 'gold'}>
                          {failed ? 'Last run failed' : state.lastSuccessfulSyncAt ? 'Synced' : 'Not synced'}
                        </StatusPill>
                      </div>
                      <p className="small">
                        Last successful sync:{' '}
                        <strong>{state.lastSuccessfulSyncAt ? formatWitaDateTime(state.lastSuccessfulSyncAt) : 'Never'}</strong>
                      </p>
                      {run ? (
                        <p className="tiny muted">
                          Last attempt: {formatStatus(run.status)} · {run.syncMode} · {formatWitaDateTime(run.startedAt)} ·
                          {' '}
                          {run.receivedCount} received, {run.errorCount} errors
                        </p>
                      ) : (
                        <p className="tiny muted">No connector run recorded yet.</p>
                      )}
                      {run?.errorSummary ? (
                        <p className="small loss-text" role="alert">
                          {run.errorSummary}
                        </p>
                      ) : null}
                    </article>
                  )
                })}
              </div>
            )}
            <p className="tiny muted flex items-center gap-1.5">
              <CalendarClock size={14} aria-hidden="true" />
              Timestamps are stored in UTC and displayed in Asia/Makassar (WITA).
            </p>
          </section>
        </>
      ) : null}
    </div>
  )
}
