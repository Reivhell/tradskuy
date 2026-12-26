import { Decimal, decimalString, dec } from './money'

export type PositionSide = 'BUY' | 'SELL'
export type PositionStatus = 'OPEN' | 'CLOSED' | 'UNKNOWN'

export interface SourceDeal {
  source_ticket: string | number
  position_identifier: string | number | null
  order_ticket?: string | number | null
  time_utc: string
  symbol: string | null
  deal_type: string
  entry_type: string
  volume: string | number | null
  price: string | number | null
  profit?: string | number | null
  commission?: string | number | null
  swap?: string | number | null
  fee?: string | number | null
  currency?: string | null
}

export interface ReconstructedPosition {
  source_position_id: string
  symbol: string
  side: PositionSide
  opened_at_utc: string
  closed_at_utc: string | null
  status: PositionStatus
  initial_volume: string | null
  closed_volume: string
  remaining_volume: string
  average_entry_price: string | null
  average_exit_price: string | null
  gross_profit: string
  commission: string
  swap: string
  fee: string
  net_realized_pnl: string
  currency: string | null
  duration_seconds: number | null
  source_updated_at: string
  deal_tickets: string[]
}

const TRADE_TYPES = new Set(['BUY', 'SELL'])

export function isTradeDeal(deal: SourceDeal): boolean {
  return TRADE_TYPES.has(deal.deal_type) && deal.position_identifier !== null && deal.position_identifier !== undefined && String(deal.position_identifier) !== ''
}

function ticketCompare(a: string | number, b: string | number): number {
  const sa = String(a)
  const sb = String(b)
  try {
    const ba = BigInt(sa)
    const bb = BigInt(sb)
    return ba < bb ? -1 : ba > bb ? 1 : 0
  } catch {
    return sa.localeCompare(sb)
  }
}

export function sortDeals(deals: SourceDeal[]): SourceDeal[] {
  return [...deals].sort((a, b) => {
    const ta = Date.parse(a.time_utc)
    const tb = Date.parse(b.time_utc)
    if (ta !== tb) return ta - tb
    return ticketCompare(a.source_ticket, b.source_ticket)
  })
}

export function reconstructPosition(positionId: string, deals: SourceDeal[]): ReconstructedPosition {
  const ordered = sortDeals(deals)
  const first = ordered[0]
  if (!first) throw new Error(`No deals for position ${positionId}`)

  const firstOpen = ordered.find((d) => d.entry_type === 'IN' || d.entry_type === 'INOUT')
  let initialSide: PositionSide
  if (firstOpen) {
    initialSide = firstOpen.deal_type === 'SELL' ? 'SELL' : 'BUY'
  } else {
    initialSide = first.deal_type === 'BUY' ? 'SELL' : 'BUY'
  }

  let openSide: PositionSide = initialSide
  let remaining = new Decimal(0)
  let initialVolume = new Decimal(0)
  let closedVolume = new Decimal(0)
  let entryNotional = new Decimal(0)
  let exitNotional = new Decimal(0)
  let gross = new Decimal(0)
  let commission = new Decimal(0)
  let swap = new Decimal(0)
  let fee = new Decimal(0)
  let currency: string | null = null
  let hadEntry = false
  let hadExit = false
  let closedAt: string | null = null
  let sourceUpdatedAt = first.time_utc
  const tickets: string[] = []

  for (const deal of ordered) {
    tickets.push(String(deal.source_ticket))
    if (Date.parse(deal.time_utc) > Date.parse(sourceUpdatedAt)) sourceUpdatedAt = deal.time_utc
    currency = currency ?? deal.currency ?? null

    gross = gross.plus(dec(deal.profit))
    commission = commission.plus(dec(deal.commission))
    swap = swap.plus(dec(deal.swap))
    fee = fee.plus(dec(deal.fee))

    const volume = dec(deal.volume).abs()
    const price = dec(deal.price)
    const dealSide: PositionSide = deal.deal_type === 'SELL' ? 'SELL' : 'BUY'

    if (deal.entry_type === 'IN') {
      if (!hadEntry) openSide = dealSide
      initialVolume = initialVolume.plus(volume)
      remaining = remaining.plus(volume)
      entryNotional = entryNotional.plus(price.times(volume))
      hadEntry = true
      closedAt = null
      continue
    }

    if (deal.entry_type === 'OUT' || deal.entry_type === 'OUT_BY') {
      const closeVolume = remaining.gt(0) ? Decimal.min(remaining, volume) : volume
      if (closeVolume.lte(0)) continue
      closedVolume = closedVolume.plus(closeVolume)
      remaining = Decimal.max(remaining.minus(closeVolume), 0)
      exitNotional = exitNotional.plus(price.times(closeVolume))
      hadExit = true
      if (remaining.isZero()) closedAt = deal.time_utc
      continue
    }

    if (deal.entry_type === 'INOUT') {
      const closeVolume = remaining.gt(0) ? Decimal.min(remaining, volume) : new Decimal(0)
      if (closeVolume.gt(0)) {
        closedVolume = closedVolume.plus(closeVolume)
        remaining = remaining.minus(closeVolume)
        exitNotional = exitNotional.plus(price.times(closeVolume))
        hadExit = true
      }
      const excess = volume.minus(closeVolume)
      if (excess.gt(0)) {
        openSide = dealSide
        initialVolume = initialVolume.plus(excess)
        remaining = remaining.plus(excess)
        entryNotional = entryNotional.plus(price.times(excess))
        hadEntry = true
        closedAt = null
      } else if (remaining.isZero()) {
        closedAt = deal.time_utc
      }
    }
    // Unknown entry types still contribute their financial components and stay traceable.
  }

  if (!hadEntry && closedVolume.gt(0)) initialVolume = closedVolume

  const status: PositionStatus =
    remaining.gt(0) ? 'OPEN' : hadEntry || hadExit ? 'CLOSED' : 'UNKNOWN'

  const resultSide: PositionSide = remaining.gt(0) ? openSide : initialSide
  const openedAt = first.time_utc
  const durationSeconds =
    closedAt !== null
      ? Math.max(0, Math.floor((Date.parse(closedAt) - Date.parse(openedAt)) / 1000))
      : null

  const averageEntry = initialVolume.gt(0) ? entryNotional.dividedBy(initialVolume) : null
  const averageExit = closedVolume.gt(0) ? exitNotional.dividedBy(closedVolume) : null

  return {
    source_position_id: positionId,
    symbol: first.symbol ?? '',
    side: resultSide,
    opened_at_utc: openedAt,
    closed_at_utc: status === 'CLOSED' ? closedAt : null,
    status,
    initial_volume: hadEntry ? decimalString(initialVolume) : null,
    closed_volume: decimalString(closedVolume),
    remaining_volume: decimalString(remaining),
    average_entry_price: averageEntry ? decimalString(averageEntry) : null,
    average_exit_price: averageExit ? decimalString(averageExit) : null,
    gross_profit: decimalString(gross),
    commission: decimalString(commission),
    swap: decimalString(swap),
    fee: decimalString(fee),
    net_realized_pnl: decimalString(gross.plus(commission).plus(swap).plus(fee)),
    currency,
    duration_seconds: durationSeconds,
    source_updated_at: sourceUpdatedAt,
    deal_tickets: tickets,
  }
}

export function reconstructPositions(deals: SourceDeal[]): ReconstructedPosition[] {
  const groups = new Map<string, SourceDeal[]>()
  for (const deal of deals) {
    if (!isTradeDeal(deal)) continue
    const key = String(deal.position_identifier)
    const group = groups.get(key)
    if (group) group.push(deal)
    else groups.set(key, [deal])
  }
  return [...groups.entries()]
    .map(([positionId, group]) => reconstructPosition(positionId, group))
    .sort((a, b) => ticketCompare(a.source_position_id, b.source_position_id))
}

export function extractBalanceEvents(deals: SourceDeal[]) {
  return deals
    .filter((deal) => !isTradeDeal(deal))
    .map((deal) => ({
      source_ticket: String(deal.source_ticket),
      event_type: deal.deal_type,
      amount: decimalString(dec(deal.profit).plus(dec(deal.commission)).plus(dec(deal.swap)).plus(dec(deal.fee))),
      time_utc: deal.time_utc,
      currency: deal.currency ?? null,
    }))
}
