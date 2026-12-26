import { describe, expect, it } from 'vitest'
import { reconstructPosition, reconstructPositions, extractBalanceEvents, type SourceDeal } from '../../api/lib/reconciliation'

function deal(partial: Partial<SourceDeal>): SourceDeal {
  return {
    source_ticket: '1',
    position_identifier: '100',
    time_utc: '2026-12-01T01:00:00Z',
    symbol: 'XAUUSD',
    deal_type: 'BUY',
    entry_type: 'IN',
    volume: '1',
    price: '2000',
    profit: '0',
    commission: '0',
    swap: '0',
    fee: '0',
    currency: 'USD',
    ...partial,
  }
}

describe('reconstructPosition', () => {
  it('handles simple buy entry and close', () => {
    const result = reconstructPosition('100', [
      deal({ source_ticket: '1', entry_type: 'IN', volume: '1', price: '2000', commission: '-5' }),
      deal({ source_ticket: '2', entry_type: 'OUT', deal_type: 'SELL', volume: '1', price: '2010', profit: '10', commission: '-5', swap: '-1', time_utc: '2026-12-01T02:00:00Z' }),
    ])
    expect(result.status).toBe('CLOSED')
    expect(result.side).toBe('BUY')
    expect(result.initial_volume).toBe('1')
    expect(result.remaining_volume).toBe('0')
    expect(result.average_entry_price).toBe('2000')
    expect(result.average_exit_price).toBe('2010')
    expect(result.gross_profit).toBe('10')
    expect(result.commission).toBe('-10')
    expect(result.swap).toBe('-1')
    expect(result.net_realized_pnl).toBe('-1')
    expect(result.duration_seconds).toBe(3600)
  })

  it('handles partial close then final close', () => {
    const result = reconstructPosition('101', [
      deal({ source_ticket: '1', position_identifier: '101', volume: '2', price: '100', commission: '-2' }),
      deal({ source_ticket: '2', position_identifier: '101', entry_type: 'OUT', deal_type: 'SELL', volume: '1', price: '110', profit: '10', commission: '-1', time_utc: '2026-12-01T01:30:00Z' }),
      deal({ source_ticket: '3', position_identifier: '101', entry_type: 'OUT', deal_type: 'SELL', volume: '1', price: '120', profit: '20', commission: '-1', time_utc: '2026-12-01T02:00:00Z' }),
    ])
    expect(result.status).toBe('CLOSED')
    expect(result.initial_volume).toBe('2')
    expect(result.closed_volume).toBe('2')
    expect(result.remaining_volume).toBe('0')
    expect(result.average_entry_price).toBe('100')
    expect(result.average_exit_price).toBe('115')
    expect(result.net_realized_pnl).toBe('26')
    expect(result.closed_at_utc).toBe('2026-12-01T02:00:00Z')
  })

  it('stays OPEN when only part closed', () => {
    const result = reconstructPosition('102', [
      deal({ source_ticket: '1', position_identifier: '102', volume: '1', price: '100' }),
      deal({ source_ticket: '2', position_identifier: '102', entry_type: 'OUT', deal_type: 'SELL', volume: '0.4', price: '105', profit: '2', time_utc: '2026-12-01T01:30:00Z' }),
    ])
    expect(result.status).toBe('OPEN')
    expect(result.closed_at_utc).toBeNull()
    expect(result.remaining_volume).toBe('0.6')
    expect(result.closed_volume).toBe('0.4')
  })

  it('supports multiple entries and sell-side position', () => {
    const result = reconstructPositions([
      deal({ source_ticket: '10', position_identifier: '200', deal_type: 'SELL', volume: '1', price: '2000', commission: '-3' }),
      deal({ source_ticket: '11', position_identifier: '200', deal_type: 'SELL', volume: '1', price: '2020', commission: '-3', time_utc: '2026-12-01T01:10:00Z' }),
      deal({ source_ticket: '12', position_identifier: '200', entry_type: 'OUT', deal_type: 'BUY', volume: '2', price: '1990', profit: '30', commission: '-6', time_utc: '2026-12-01T03:00:00Z' }),
    ])
    expect(result).toHaveLength(1)
    expect(result[0]!.side).toBe('SELL')
    expect(result[0]!.status).toBe('CLOSED')
    expect(result[0]!.initial_volume).toBe('2')
    expect(result[0]!.average_entry_price).toBe('2010')
    expect(result[0]!.average_exit_price).toBe('1990')
    expect(result[0]!.net_realized_pnl).toBe('18')
  })

  it('handles INOUT reversal and OUT_BY', () => {
    const result = reconstructPosition('300', [
      deal({ source_ticket: '1', position_identifier: '300', volume: '1', price: '100', commission: '0' }),
      deal({ source_ticket: '2', position_identifier: '300', entry_type: 'INOUT', deal_type: 'SELL', volume: '2', price: '105', profit: '5', commission: '0', time_utc: '2026-12-01T02:00:00Z' }),
      deal({ source_ticket: '3', position_identifier: '300', entry_type: 'OUT_BY', deal_type: 'BUY', volume: '1', price: '102', profit: '3', commission: '0', time_utc: '2026-12-01T03:00:00Z' }),
    ])
    expect(result.status).toBe('CLOSED')
    expect(result.initial_volume).toBe('2')
    expect(result.closed_volume).toBe('2')
    expect(result.remaining_volume).toBe('0')
    expect(result.net_realized_pnl).toBe('8')
  })

  it('excludes balance and credit deals from positions', () => {
    const deals: SourceDeal[] = [
      deal({ source_ticket: '1', position_identifier: null, deal_type: 'BALANCE', entry_type: 'IN', volume: null, price: null, profit: '1000' }),
      deal({ source_ticket: '2', position_identifier: '400', volume: '1', price: '100' }),
      deal({ source_ticket: '3', position_identifier: '400', entry_type: 'OUT', deal_type: 'SELL', volume: '1', price: '110', profit: '10', time_utc: '2026-12-01T02:00:00Z' }),
      deal({ source_ticket: '4', position_identifier: null, deal_type: 'CREDIT', entry_type: 'IN', volume: null, price: null, profit: '-20' }),
    ]
    const positions = reconstructPositions(deals)
    expect(positions).toHaveLength(1)
    expect(positions[0]!.net_realized_pnl).toBe('10')
    const events = extractBalanceEvents(deals)
    expect(events).toHaveLength(2)
    expect(events[0]!.amount).toBe('1000')
    expect(events[1]!.amount).toBe('-20')
  })
})
