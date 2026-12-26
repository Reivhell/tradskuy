import { dec, money } from './money'
import { WITA_TIMEZONE, witaDate } from './time'

export interface CalendarPosition {
  id?: string
  status: string
  net_realized_pnl: string | number
  closed_at_utc?: string | null
  symbol?: string | null
  currency?: string | null
}

export interface CalendarDay {
  date: string
  netPnl: string
  tradeCount: number
  symbols: string[]
}

export function aggregateCalendar(positions: CalendarPosition[], month: string, currency?: string | null) {
  const closed = positions.filter(
    (p) => p.status === 'CLOSED' && p.closed_at_utc && witaDate(p.closed_at_utc).startsWith(`${month}-`),
  )
  const currencies = new Set(closed.map((p) => p.currency ?? 'UNKNOWN'))
  if (currencies.size > 1) {
    return { month, timezone: WITA_TIMEZONE, days: [] as CalendarDay[], mixedCurrency: true }
  }
  if (currency && currencies.size === 1 && !currencies.has(currency)) {
    return { month, timezone: WITA_TIMEZONE, days: [] as CalendarDay[], mixedCurrency: false }
  }

  const groups = new Map<string, { net: ReturnType<typeof dec>; count: number; symbols: Set<string> }>()
  for (const position of closed) {
    const date = witaDate(position.closed_at_utc!)
    const group = groups.get(date) ?? { net: dec(0), count: 0, symbols: new Set<string>() }
    group.net = group.net.plus(dec(position.net_realized_pnl))
    group.count += 1
    if (position.symbol) group.symbols.add(position.symbol)
    groups.set(date, group)
  }

  const days: CalendarDay[] = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, group]) => ({
      date,
      netPnl: money(group.net),
      tradeCount: group.count,
      symbols: [...group.symbols].sort(),
    }))

  return { month, timezone: WITA_TIMEZONE, days, mixedCurrency: false }
}

export function positionsOnWitaDate<T extends CalendarPosition>(positions: T[], date: string): T[] {
  return positions.filter(
    (p) => p.status === 'CLOSED' && p.closed_at_utc && witaDate(p.closed_at_utc) === date,
  )
}

export function summarizeCalendarDay(positions: CalendarPosition[]) {
  const currencies = new Set(positions.map((p) => p.currency ?? 'UNKNOWN'))
  const mixedCurrency = currencies.size > 1
  const net = positions.reduce((sum, row) => sum.plus(dec(row.net_realized_pnl)), dec(0))
  const symbols = [...new Set(positions.map((row) => row.symbol).filter(Boolean))].sort() as string[]
  return {
    netPnl: mixedCurrency ? null : money(net),
    mixedCurrency,
    tradeCount: positions.length,
    symbols,
  }
}
