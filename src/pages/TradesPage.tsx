import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpDown, RotateCcw } from 'lucide-react'
import { apiGet, buildQuery, errorMessage } from '../lib/api'
import { useApiQuery } from '../lib/useApiQuery'
import { formatDuration, formatVolume, formatWitaShort } from '../lib/format'
import type { Account, Position, TradesResponse } from '../lib/types'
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

type SortKey = 'closedAt' | 'netPnl' | 'symbol' | 'duration'
type Direction = 'asc' | 'desc'

interface TradeFilters {
  accountId: string
  symbol: string
  side: string
  result: string
  journalStatus: string
  tag: string
  from: string
  to: string
  sort: SortKey
  direction: Direction
}

const emptyFilters: TradeFilters = {
  accountId: '',
  symbol: '',
  side: '',
  result: '',
  journalStatus: '',
  tag: '',
  from: '',
  to: '',
  sort: 'closedAt',
  direction: 'desc',
}

function buildTradeQuery(filters: TradeFilters, cursor?: string): string {
  return buildQuery({
    accountId: filters.accountId || undefined,
    symbol: filters.symbol.trim().toUpperCase() || undefined,
    side: filters.side || undefined,
    result: filters.result || undefined,
    journalStatus: filters.journalStatus || undefined,
    tag: filters.tag.trim() || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    sort: filters.sort,
    direction: filters.direction,
    limit: 25,
    cursor,
  })
}

function PositionRow({ position }: { position: Position }) {
  const isClosed = position.status === 'CLOSED'
  return (
    <tr>
      <td>
        <Link
          to={`/trades/${position.id}`}
          className="font-bold underline decoration-dashed underline-offset-4"
        >
          {position.symbol}
        </Link>
        <div className="mt-1 flex items-center gap-1.5">
          <StatusPill state={position.side === 'BUY' ? 'profit' : 'loss'}>{position.side}</StatusPill>
          <span className="tiny muted">#{position.sourcePositionId}</span>
        </div>
      </td>
      <td>
        <span className={isClosed ? 'muted' : 'font-bold'}>{formatWitaShort(position.openedAtUtc)}</span>
      </td>
      <td>
        {position.closedAtUtc ? (
          <>
            <span className={isClosed ? 'font-bold' : 'muted'}>{formatWitaShort(position.closedAtUtc)}</span>
            {position.durationSeconds !== null ? (
              <div className="tiny muted">{formatDuration(position.durationSeconds)}</div>
            ) : null}
          </>
        ) : (
          <span className="pill pill-open">Still open</span>
        )}
      </td>
      <td>
        <span>{formatVolume(position.initialVolume ?? position.closedVolume)}</span>
        {position.initialVolume !== null && position.closedVolume !== position.initialVolume ? (
          <div className="tiny muted">closed {formatVolume(position.closedVolume)}</div>
        ) : null}
      </td>
      <td>
        {isClosed ? (
          <span className="pill">Closed</span>
        ) : (
          <StatusPill state="open">{position.status === 'OPEN' ? 'Open' : position.status}</StatusPill>
        )}
      </td>
      <td>
        <JournalPill status={position.journalStatus} />
      </td>
      <td>
        {isClosed ? (
          <PnlValue value={position.netRealizedPnl} currency={position.currency} className="font-bold" />
        ) : (
          <span className="muted small">Floating · see snapshot</span>
        )}
      </td>
    </tr>
  )
}

interface TradeQueryResult {
  key: string
  items: Position[]
  nextCursor: string | null
  loading: boolean
  error: string | null
}

export function TradesPage() {
  const [filters, setFilters] = useState<TradeFilters>(emptyFilters)
  const [loadingMore, setLoadingMore] = useState(false)
  const [retryNonce, setRetryNonce] = useState(0)

  const accountsQuery = useApiQuery<{ accounts: Account[] }>('/api/accounts')
  const accounts = accountsQuery.data?.accounts ?? []
  const rangeInvalid = Boolean(filters.from && filters.to && filters.to < filters.from)
  const queryString = rangeInvalid ? '' : buildTradeQuery(filters)
  const queryPath = rangeInvalid ? null : `/api/trades${queryString}`
  const requestKey = `${queryPath ?? ''}:${retryNonce}`
  const [result, setResult] = useState<TradeQueryResult>(() => ({
    key: requestKey,
    items: [],
    nextCursor: null,
    loading: Boolean(queryPath),
    error: null,
  }))

  if (result.key !== requestKey) {
    setResult({
      key: requestKey,
      items: [],
      nextCursor: null,
      loading: Boolean(queryPath),
      error: null,
    })
  }

  useEffect(() => {
    if (!queryPath) return
    let active = true
    const key = requestKey
    apiGet<TradesResponse>(queryPath)
      .then((response) => {
        if (!active) return
        setResult((previous) =>
          previous.key === key
            ? { ...previous, items: response.items, nextCursor: response.nextCursor, loading: false, error: null }
            : previous,
        )
      })
      .catch((err: unknown) => {
        if (!active) return
        setResult((previous) =>
          previous.key === key ? { ...previous, loading: false, error: errorMessage(err) } : previous,
        )
      })
    return () => {
      active = false
    }
  }, [queryPath, requestKey])

  const updateFilter = <K extends keyof TradeFilters>(key: K, value: TradeFilters[K]) => {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  const resetFilters = () => setFilters(emptyFilters)

  const loadMore = async () => {
    if (!queryPath || !result.nextCursor || loadingMore) return
    const key = result.key
    setLoadingMore(true)
    try {
      const response = await apiGet<TradesResponse>(`/api/trades${buildTradeQuery(filters, result.nextCursor)}`)
      setResult((previous) =>
        previous.key === key
          ? {
              ...previous,
              items: [...previous.items, ...response.items],
              nextCursor: response.nextCursor,
            }
          : previous,
      )
    } catch (err) {
      setResult((previous) =>
        previous.key === key ? { ...previous, error: errorMessage(err) } : previous,
      )
    } finally {
      setLoadingMore(false)
    }
  }

  const items = result.items
  const nextCursor = result.nextCursor
  const loading = result.loading
  const error = result.error

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Trades"
        lede="Reconstructed positions, not individual deals. Filter and sort the history, then open a position to read its executions and write the journal."
      />

      <section aria-label="Trade filters" className="patch flex flex-col gap-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl">Filter history</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
            <RotateCcw size={15} aria-hidden="true" />
            Reset filters
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <label className="field-label" htmlFor="trades-account">
              Account
            </label>
            <select
              id="trades-account"
              className="select"
              value={filters.accountId}
              onChange={(event) => updateFilter('accountId', event.target.value)}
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
            <label className="field-label" htmlFor="trades-symbol">
              Symbol
            </label>
            <input
              id="trades-symbol"
              className="input"
              value={filters.symbol}
              placeholder="e.g. XAUUSD"
              onChange={(event) => updateFilter('symbol', event.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="trades-side">
              Side
            </label>
            <select
              id="trades-side"
              className="select"
              value={filters.side}
              onChange={(event) => updateFilter('side', event.target.value)}
            >
              <option value="">Any side</option>
              <option value="BUY">BUY</option>
              <option value="SELL">SELL</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="trades-result">
              Result
            </label>
            <select
              id="trades-result"
              className="select"
              value={filters.result}
              onChange={(event) => updateFilter('result', event.target.value)}
            >
              <option value="">Any result</option>
              <option value="win">Win</option>
              <option value="loss">Loss</option>
              <option value="breakeven">Breakeven</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="trades-journal">
              Journal status
            </label>
            <select
              id="trades-journal"
              className="select"
              value={filters.journalStatus}
              onChange={(event) => updateFilter('journalStatus', event.target.value)}
            >
              <option value="">Any journal status</option>
              <option value="has">Has journal</option>
              <option value="missing">Missing journal</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="trades-tag">
              Setup tag
            </label>
            <input
              id="trades-tag"
              className="input"
              value={filters.tag}
              placeholder="Tag name"
              onChange={(event) => updateFilter('tag', event.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="trades-from">
              Closed from (WITA)
            </label>
            <input
              id="trades-from"
              className="input"
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(event) => updateFilter('from', event.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="trades-to">
              Closed to (WITA, inclusive)
            </label>
            <input
              id="trades-to"
              className="input"
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(event) => updateFilter('to', event.target.value)}
            />
          </div>
          <div>
            <label className="field-label" htmlFor="trades-sort">
              Sort by
            </label>
            <select
              id="trades-sort"
              className="select"
              value={filters.sort}
              onChange={(event) => updateFilter('sort', event.target.value as SortKey)}
            >
              <option value="closedAt">Close time</option>
              <option value="netPnl">Net realized PnL</option>
              <option value="symbol">Symbol</option>
              <option value="duration">Duration</option>
            </select>
          </div>
          <div>
            <label className="field-label" htmlFor="trades-direction">
              Direction
            </label>
            <div className="flex gap-2">
              <select
                id="trades-direction"
                className="select"
                value={filters.direction}
                onChange={(event) => updateFilter('direction', event.target.value as Direction)}
              >
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>
              <button
                type="button"
                className="btn btn-secondary shrink-0"
                aria-label={`Sort direction is ${filters.direction === 'asc' ? 'ascending' : 'descending'}; switch direction`}
                onClick={() => updateFilter('direction', filters.direction === 'asc' ? 'desc' : 'asc')}
              >
                <ArrowUpDown size={17} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
        {accountsQuery.error ? <ErrorBlock message={accountsQuery.error} onRetry={accountsQuery.refetch} /> : null}
        {rangeInvalid ? (
          <Alert tone="warning">The end date cannot be earlier than the start date.</Alert>
        ) : null}
        <p className="tiny muted">
          Date filters apply to the WITA calendar date of the closing time. Open positions are shown only when no
          close-date or closed-result filter is active.
        </p>
      </section>

      {!rangeInvalid && loading ? <LoadingBlock label="Loading trades" /> : null}
      {!rangeInvalid && error ? <ErrorBlock message={error} onRetry={() => setRetryNonce((value) => value + 1)} /> : null}

      {!rangeInvalid && !loading && !error && items.length === 0 ? (
        <EmptyState
          title="No trades match these filters"
          action={
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>
              Clear filters
            </button>
          }
        >
          Try a wider date range or a different account. If you have not synced yet, add an account and run the
          read-only connector from Settings.
        </EmptyState>
      ) : null}

      {!rangeInvalid && !loading && items.length > 0 ? (
        <section className="patch overflow-hidden p-1 sm:p-2" aria-label="Trade results">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Symbol / side</th>
                  <th scope="col">Opened (WITA)</th>
                  <th scope="col">Closed (WITA)</th>
                  <th scope="col">Volume</th>
                  <th scope="col">Status</th>
                  <th scope="col">Journal</th>
                  <th scope="col">Net realized PnL</th>
                </tr>
              </thead>
              <tbody>
                {items.map((position) => (
                  <PositionRow key={position.id} position={position} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-3">
            <p className="tiny muted">
              Showing {items.length} position{items.length === 1 ? '' : 's'}
              {nextCursor ? ' · more available' : ''}
            </p>
            {nextCursor ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}
    </div>
  )
}
