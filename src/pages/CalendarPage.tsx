import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react'
import { useApiQuery } from '../lib/useApiQuery'
import { buildQuery } from '../lib/api'
import {
  classifyPnl,
  formatCompactPnl,
  formatSignedMoney,
  formatWitaDateOnly,
  formatWitaShort,
  formatDuration,
} from '../lib/format'
import {
  addMonths,
  monthGridDays,
  monthLabel,
  witaDateString,
  witaDayNumber,
  witaMonthString,
} from '../lib/time'
import type { Account, CalendarDayResponse, CalendarMonthResponse } from '../lib/types'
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

const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function CalendarPage() {
  const currentMonth = witaMonthString()
  const today = witaDateString()
  const [month, setMonth] = useState(currentMonth)
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [accountId, setAccountId] = useState('')

  const accountsQuery = useApiQuery<{ accounts: Account[] }>('/api/accounts')
  const accounts = accountsQuery.data?.accounts ?? []
  const selectedAccount = accounts.find((account) => account.id === accountId) ?? null
  const mixedScope = !accountId && new Set(accounts.map((account) => account.currency)).size > 1
  const accountsReady = !accountsQuery.loading && !accountsQuery.error

  const monthQueryPath =
    accountsReady && !mixedScope ? `/api/calendar${buildQuery({ month, accountId: accountId || undefined })}` : null
  const monthQuery = useApiQuery<CalendarMonthResponse>(monthQueryPath)

  const dayQueryPath =
    accountsReady && !mixedScope && selectedDate
      ? `/api/calendar${buildQuery({ date: selectedDate, accountId: accountId || undefined })}`
      : null
  const dayQuery = useApiQuery<CalendarDayResponse>(dayQueryPath)

  const dayMap = useMemo(() => {
    const map = new Map<string, CalendarMonthResponse['days'][number]>()
    for (const day of monthQuery.data?.days ?? []) map.set(day.date, day)
    return map
  }, [monthQuery.data])

  const cells = useMemo(() => monthGridDays(month), [month])

  const changeMonth = (delta: number) => {
    setMonth(addMonths(month, delta))
    setSelectedDate(null)
  }

  const goToCurrentMonth = () => {
    setMonth(currentMonth)
    setSelectedDate(today)
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Calendar"
        lede="Daily realized PnL grouped by the WITA closing date. Select a day to see the positions that closed."
      />

      <section aria-label="Calendar controls" className="patch flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <span className="field-label">Month</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => changeMonth(-1)}
                aria-label="Previous month"
              >
                <ChevronLeft size={17} aria-hidden="true" />
              </button>
              <span className="min-w-[10.5rem] text-center font-[var(--font-display)] text-xl font-semibold" aria-live="polite">
                {monthLabel(month)}
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => changeMonth(1)}
                aria-label="Next month"
              >
                <ChevronRight size={17} aria-hidden="true" />
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={goToCurrentMonth}>
                <CalendarDays size={15} aria-hidden="true" />
                Today
              </button>
            </div>
          </div>

          <div className="w-full sm:w-64">
            <label className="field-label" htmlFor="calendar-account">
              Account scope
            </label>
            <select
              id="calendar-account"
              className="select"
              value={accountId}
              onChange={(event) => {
                setAccountId(event.target.value)
                setSelectedDate(null)
              }}
            >
              <option value="">All accounts</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.alias} · {account.currency}
                </option>
              ))}
            </select>
          </div>
        </div>

        {mixedScope ? (
          <Alert tone="warning">
            Your accounts use more than one currency. Choose one account to view calendar totals without mixing
            currencies.
          </Alert>
        ) : null}
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.8rem] text-[var(--thread-2)]" aria-label="Calendar legend">
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="font-bold text-[var(--profit)]">+</span> Profit
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="font-bold text-[var(--loss)]">−</span> Loss
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="font-bold text-[var(--flat)]">0</span> Breakeven
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm border border-dashed border-[rgba(239,231,214,0.3)]" />
            No closed trades
          </li>
        </ul>
      </section>

      {accountsQuery.error ? <ErrorBlock message={accountsQuery.error} onRetry={accountsQuery.refetch} /> : null}

      {!accountsReady && !accountsQuery.error ? <LoadingBlock label="Loading accounts" /> : null}

      {accountsReady && !mixedScope ? (
        <>
          {monthQuery.loading && !monthQuery.data ? <LoadingBlock label="Loading calendar" /> : null}
          {monthQuery.error ? <ErrorBlock message={monthQuery.error} onRetry={monthQuery.refetch} /> : null}
          {monthQuery.data?.mixedCurrency ? (
            <Alert tone="warning">
              The imported positions in this scope use more than one currency, so no daily total is shown. Choose one
              account to view its calendar.
            </Alert>
          ) : null}
          {monthQuery.data && !monthQuery.data.mixedCurrency ? (
            <section className="patch flex flex-col gap-2 p-3 sm:p-4" aria-label={`${monthLabel(month)} trading calendar`}>
              <div className="calendar-grid" role="grid" aria-label={`${monthLabel(month)} calendar, Monday first`}>
                {weekdayLabels.map((label) => (
                  <div key={label} className="calendar-weekday" role="columnheader" aria-label={label}>
                    {label.slice(0, 1)}
                    <span className="hidden sm:inline">{label.slice(1)}</span>
                  </div>
                ))}
                {cells.map((cell) => {
                  if (!cell.inMonth) {
                    return (
                      <div key={cell.date} className="calendar-cell other-month" aria-hidden="true">
                        <span className="calendar-daynum">{witaDayNumber(cell.date)}</span>
                      </div>
                    )
                  }
                  const day = dayMap.get(cell.date)
                  const state = day ? classifyPnl(day.netPnl) : 'empty'
                  const selected = selectedDate === cell.date
                  const pnlLabel = day
                    ? `${formatSignedMoney(day.netPnl)} ${selectedAccount?.currency ?? ''}`.trim()
                    : 'no closed trades'
                  const countLabel = day ? `${day.tradeCount} closed ${day.tradeCount === 1 ? 'position' : 'positions'}` : ''
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      className={`calendar-cell ${state === 'empty' ? 'empty' : state} ${selected ? 'selected' : ''}`}
                      onClick={() => setSelectedDate(cell.date)}
                      aria-pressed={selected}
                      aria-label={`${formatWitaDateOnly(cell.date)}: ${pnlLabel}${countLabel ? `, ${countLabel}` : ''}`}
                    >
                      <span className="calendar-daynum">{witaDayNumber(cell.date)}</span>
                      {day ? (
                        <>
                          <span className={`calendar-pnl ${state}-text`}>
                            {formatCompactPnl(day.netPnl)}
                          </span>
                          <span className="calendar-count">
                            {day.tradeCount} {day.tradeCount === 1 ? 'trade' : 'trades'}
                          </span>
                        </>
                      ) : (
                        <span className="calendar-count">·</span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          ) : null}
        </>
      ) : null}

      {accountsReady && !mixedScope ? (
        <section aria-labelledby="day-detail-heading" className="flex flex-col gap-3">
          <h2 id="day-detail-heading" className="section-title">
            {selectedDate ? formatWitaDateOnly(selectedDate) : 'Day detail'}
          </h2>
          {!selectedDate ? (
            <EmptyState title="Pick a day">
              Select any date in the calendar to inspect total realized PnL, trade count, symbols, and closed
              positions for that WITA day.
            </EmptyState>
          ) : dayQuery.loading && !dayQuery.data ? (
            <LoadingBlock label="Loading day detail" />
          ) : dayQuery.error ? (
            <ErrorBlock message={dayQuery.error} onRetry={dayQuery.refetch} />
          ) : dayQuery.data ? (
            <>
              {dayQuery.data.mixedCurrency ? (
                <Alert tone="warning">
                  Positions on this date use more than one currency, so no combined total is shown. Inspect each
                  position below.
                </Alert>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="patch patch-teal p-4">
                  <p className="tiny font-bold opacity-85">Net realized PnL</p>
                  <p className="stat-value">
                    {dayQuery.data.mixedCurrency ? (
                      'Mixed currencies'
                    ) : (
                      <PnlValue
                        value={dayQuery.data.netPnl}
                        currency={selectedAccount?.currency ?? dayQuery.data.positions[0]?.currency ?? null}
                      />
                    )}
                  </p>
                </div>
                <div className="patch patch-sky p-4">
                  <p className="tiny font-bold opacity-85">Trade count</p>
                  <p className="stat-value">{dayQuery.data.tradeCount}</p>
                </div>
                <div className="patch patch-plum p-4">
                  <p className="tiny font-bold opacity-85">Symbols</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {dayQuery.data.symbols.length > 0 ? (
                      dayQuery.data.symbols.map((symbol) => (
                        <span key={symbol} className="pill">
                          {symbol}
                        </span>
                      ))
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </div>
                </div>
              </div>

              {dayQuery.data.positions.length === 0 ? (
                <EmptyState title="No closed positions on this day">
                  Calendar PnL is based on close time converted to WITA, so a trade that closed after midnight WITA
                  belongs to the next day.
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
                          <th scope="col">Duration</th>
                          <th scope="col">Journal</th>
                          <th scope="col">Net realized PnL</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dayQuery.data.positions.map((position) => (
                          <tr key={position.id}>
                            <td>
                              <Link
                                to={`/trades/${position.id}`}
                                className="font-bold underline decoration-dashed underline-offset-4"
                              >
                                {position.symbol}
                              </Link>
                              <div className="tiny muted">#{position.sourcePositionId}</div>
                            </td>
                            <td>
                              <StatusPill state={position.side === 'BUY' ? 'profit' : 'loss'}>
                                {position.side}
                              </StatusPill>
                            </td>
                            <td>{formatWitaShort(position.closedAtUtc)}</td>
                            <td>{formatDuration(position.durationSeconds)}</td>
                            <td>
                              <JournalPill status={position.journalStatus} />
                            </td>
                            <td>
                              <PnlValue value={position.netRealizedPnl} currency={position.currency} className="font-bold" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}
