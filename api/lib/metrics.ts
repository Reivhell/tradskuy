import { Decimal, dec, money } from './money'

export interface MetricPosition {
  id?: string
  account_id?: string
  currency?: string | null
  status: string
  net_realized_pnl: string | number
  closed_at_utc?: string | null
}

export interface MaxDrawdown {
  available: boolean
  value: string | null
  convention: 'cumulative_realized_pnl'
}

export interface MetricsResult {
  currency: string | null
  mixedCurrency: boolean
  totalTrades: number
  winningTrades: number
  losingTrades: number
  breakevenTrades: number
  winRate: string | null
  winRatePolicy: 'wins / all closed trades (breakeven included in denominator)'
  profitFactor: string | null
  netPnl: string | null
  maxDrawdown: MaxDrawdown
  perCurrency?: MetricsResult[]
}

const EPSILON = new Decimal('0.00000001')

export function computeSingleCurrencyMetrics(closed: MetricPosition[], currency: string | null): MetricsResult {
  const sorted = closed
    .filter((position) => position.status === 'CLOSED')
    .sort((a, b) => {
    const ta = a.closed_at_utc ? Date.parse(a.closed_at_utc) : 0
    const tb = b.closed_at_utc ? Date.parse(b.closed_at_utc) : 0
    if (ta !== tb) return ta - tb
    return String(a.id ?? '').localeCompare(String(b.id ?? ''))
  })

  let total = 0
  let wins = 0
  let losses = 0
  let breakeven = 0
  let net = new Decimal(0)
  let positive = new Decimal(0)
  let negative = new Decimal(0)

  for (const position of sorted) {
    const pnl = dec(position.net_realized_pnl)
    total += 1
    net = net.plus(pnl)
    if (pnl.gt(EPSILON)) {
      wins += 1
      positive = positive.plus(pnl)
    } else if (pnl.lt(EPSILON.negated())) {
      losses += 1
      negative = negative.plus(pnl.abs())
    } else {
      breakeven += 1
    }
  }

  let maxDrawdown: MaxDrawdown = { available: false, value: null, convention: 'cumulative_realized_pnl' }
  if (sorted.length >= 2) {
    let cumulative = new Decimal(0)
    let peak = new Decimal(0)
    let maxDd = new Decimal(0)
    for (const position of sorted) {
      cumulative = cumulative.plus(dec(position.net_realized_pnl))
      if (cumulative.gt(peak)) peak = cumulative
      const dd = peak.minus(cumulative)
      if (dd.gt(maxDd)) maxDd = dd
    }
    maxDrawdown = { available: true, value: money(maxDd), convention: 'cumulative_realized_pnl' }
  }

  return {
    currency,
    mixedCurrency: false,
    totalTrades: total,
    winningTrades: wins,
    losingTrades: losses,
    breakevenTrades: breakeven,
    winRate: total > 0 ? new Decimal(wins).dividedBy(total).times(100).toFixed(2) : null,
    winRatePolicy: 'wins / all closed trades (breakeven included in denominator)',
    profitFactor: negative.gt(0) ? positive.dividedBy(negative).toFixed(2) : null,
    netPnl: money(net),
    maxDrawdown,
  }
}

export function computeMetrics(positions: MetricPosition[]): MetricsResult {
  const closed = positions.filter((p) => p.status === 'CLOSED')
  const currencies = new Set(closed.map((p) => p.currency ?? 'UNKNOWN'))
  if (currencies.size > 1) {
    const groups = [...currencies]
      .sort()
      .map((currency) => computeSingleCurrencyMetrics(closed.filter((p) => (p.currency ?? 'UNKNOWN') === currency), currency))
    return {
      currency: null,
      mixedCurrency: true,
      totalTrades: closed.length,
      winningTrades: 0,
      losingTrades: 0,
      breakevenTrades: 0,
      winRate: null,
      winRatePolicy: 'wins / all closed trades (breakeven included in denominator)',
      profitFactor: null,
      netPnl: null,
      maxDrawdown: { available: false, value: null, convention: 'cumulative_realized_pnl' },
      perCurrency: groups,
    }
  }
  return computeSingleCurrencyMetrics(closed, currencies.size === 1 ? [...currencies][0]! : null)
}
