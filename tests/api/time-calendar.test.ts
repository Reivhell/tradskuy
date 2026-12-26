import { describe, expect, it } from 'vitest'
import { aggregateCalendar, positionsOnWitaDate, summarizeCalendarDay } from '../../api/lib/calendar'
import { addDaysToDateString, addMonthsToMonthString, resolveRange, witaDate, witaDateRange, witaMonthRange } from '../../api/lib/time'

describe('WITA time handling', () => {
  it('uses Asia/Makassar date boundaries', () => {
    expect(witaDate('2026-12-24T16:30:00Z')).toBe('2026-12-25')
    expect(witaDate('2026-12-24T15:59:59Z')).toBe('2026-12-24')
    expect(witaDateRange('2026-12-25')).toEqual({
      startUtc: '2026-12-24T16:00:00.000Z',
      endUtc: '2026-12-25T16:00:00.000Z',
    })
    expect(witaMonthRange('2026-12')).toEqual({
      startUtc: '2026-11-30T16:00:00.000Z',
      endUtc: '2026-12-31T16:00:00.000Z',
    })
  })

  it('resolves date-only range inclusive and ISO instants precisely', () => {
    expect(resolveRange('2026-12-24', '2026-12-24')).toEqual({
      fromUtc: '2026-12-23T16:00:00.000Z',
      toUtc: '2026-12-24T16:00:00.000Z',
    })
    expect(resolveRange('2026-12-01T00:00:00Z', '2026-12-02T00:00:00Z')).toEqual({
      fromUtc: '2026-12-01T00:00:00.000Z',
      toUtc: '2026-12-02T00:00:00.000Z',
    })
  })

  it('does date arithmetic', () => {
    expect(addDaysToDateString('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonthsToMonthString('2026-12', 1)).toBe('2027-01')
    expect(addMonthsToMonthString('2026-01', -1)).toBe('2025-12')
  })
})

describe('calendar aggregation', () => {
  const positions = [
    { id: '1', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-24T16:30:00Z', symbol: 'XAUUSD', currency: 'USD' },
    { id: '2', status: 'CLOSED', net_realized_pnl: '-5', closed_at_utc: '2026-12-25T03:00:00Z', symbol: 'BTCUSD', currency: 'USD' },
    { id: '3', status: 'CLOSED', net_realized_pnl: '20', closed_at_utc: '2026-12-24T15:00:00Z', symbol: 'EURUSD', currency: 'USD' },
    { id: '4', status: 'OPEN', net_realized_pnl: '99', closed_at_utc: null, symbol: 'XAUUSD', currency: 'USD' },
    { id: '5', status: 'CLOSED', net_realized_pnl: '7', closed_at_utc: '2026-11-30T16:30:00Z', symbol: 'XAUUSD', currency: 'USD' },
  ]

  it('groups by WITA close date and excludes open positions', () => {
    const result = aggregateCalendar(positions, '2026-12', 'USD')
    expect(result.timezone).toBe('Asia/Makassar')
    expect(result.days).toEqual([
      { date: '2026-12-01', netPnl: '7.00', tradeCount: 1, symbols: ['XAUUSD'] },
      { date: '2026-12-24', netPnl: '20.00', tradeCount: 1, symbols: ['EURUSD'] },
      { date: '2026-12-25', netPnl: '5.00', tradeCount: 2, symbols: ['BTCUSD', 'XAUUSD'] },
    ])
  })

  it('drill-down uses exact same date grouping', () => {
    const day = positionsOnWitaDate(positions, '2026-12-25')
    expect(day.map((p) => p.id).sort()).toEqual(['1', '2'])
  })

  it('returns empty days on mixed currencies', () => {
    const result = aggregateCalendar(
      [
        { id: '1', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-24T17:00:00Z', currency: 'USD' },
        { id: '2', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-25T17:00:00Z', currency: 'EUR' },
      ],
      '2026-12',
      'USD',
    )
    expect(result.mixedCurrency).toBe(true)
    expect(result.days).toEqual([])
  })

  it('returns mixedCurrency with no currency scope supplied', () => {
    const result = aggregateCalendar(
      [
        { id: '1', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-24T17:00:00Z', currency: 'USD' },
        { id: '2', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-25T17:00:00Z', currency: 'EUR' },
      ],
      '2026-12',
    )
    expect(result.mixedCurrency).toBe(true)
    expect(result.days).toEqual([])
  })
})

describe('calendar day summary', () => {
  it('sums one currency and reports symbols and count', () => {
    const result = summarizeCalendarDay([
      { status: 'CLOSED', net_realized_pnl: '10.10', closed_at_utc: '2026-12-24T17:00:00Z', currency: 'USD', symbol: 'XAUUSD' },
      { status: 'CLOSED', net_realized_pnl: '-2.05', closed_at_utc: '2026-12-24T18:00:00Z', currency: 'USD', symbol: 'EURUSD' },
    ])
    expect(result).toEqual({ netPnl: '8.05', mixedCurrency: false, tradeCount: 2, symbols: ['EURUSD', 'XAUUSD'] })
  })

  it('does not sum mixed currencies', () => {
    const result = summarizeCalendarDay([
      { status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-24T17:00:00Z', currency: 'USD', symbol: 'XAUUSD' },
      { status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-24T18:00:00Z', currency: 'EUR', symbol: 'EURUSD' },
    ])
    expect(result.netPnl).toBeNull()
    expect(result.mixedCurrency).toBe(true)
  })
})
