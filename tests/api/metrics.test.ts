import { describe, expect, it } from 'vitest'
import { computeMetrics, computeSingleCurrencyMetrics } from '../../api/lib/metrics'

describe('metrics', () => {
  it('returns empty zeroed metrics for no closed trades', () => {
    const metrics = computeMetrics([])
    expect(metrics.totalTrades).toBe(0)
    expect(metrics.winRate).toBeNull()
    expect(metrics.profitFactor).toBeNull()
    expect(metrics.netPnl).toBe('0.00')
    expect(metrics.maxDrawdown.available).toBe(false)
  })

  it('counts wins, losses, breakeven and win rate', () => {
    const metrics = computeSingleCurrencyMetrics(
      [
        { id: 'a', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-01T01:00:00Z' },
        { id: 'b', status: 'CLOSED', net_realized_pnl: '-5', closed_at_utc: '2026-12-01T02:00:00Z' },
        { id: 'c', status: 'CLOSED', net_realized_pnl: '0', closed_at_utc: '2026-12-01T03:00:00Z' },
        { id: 'd', status: 'OPEN', net_realized_pnl: '100', closed_at_utc: null },
      ],
      'USD',
    )
    expect(metrics.totalTrades).toBe(3)
    expect(metrics.winningTrades).toBe(1)
    expect(metrics.losingTrades).toBe(1)
    expect(metrics.breakevenTrades).toBe(1)
    expect(metrics.winRate).toBe('33.33')
    expect(metrics.profitFactor).toBe('2.00')
    expect(metrics.netPnl).toBe('5.00')
    expect(metrics.maxDrawdown.value).toBe('5.00')
  })

  it('returns null profit factor when no losing trades', () => {
    const metrics = computeSingleCurrencyMetrics(
      [
        { id: 'a', status: 'CLOSED', net_realized_pnl: '10', closed_at_utc: '2026-12-01T01:00:00Z' },
        { id: 'b', status: 'CLOSED', net_realized_pnl: '5', closed_at_utc: '2026-12-01T02:00:00Z' },
      ],
      'USD',
    )
    expect(metrics.profitFactor).toBeNull()
    expect(metrics.maxDrawdown.available).toBe(true)
    expect(metrics.maxDrawdown.value).toBe('0.00')
  })

  it('does not combine unlike currencies', () => {
    const metrics = computeMetrics([
      { id: 'a', status: 'CLOSED', net_realized_pnl: '10', currency: 'USD', closed_at_utc: '2026-12-01T01:00:00Z' },
      { id: 'b', status: 'CLOSED', net_realized_pnl: '20', currency: 'EUR', closed_at_utc: '2026-12-01T02:00:00Z' },
    ])
    expect(metrics.mixedCurrency).toBe(true)
    expect(metrics.netPnl).toBeNull()
    expect(metrics.perCurrency).toHaveLength(2)
    expect(metrics.perCurrency?.find((m) => m.currency === 'USD')?.netPnl).toBe('10.00')
    expect(metrics.perCurrency?.find((m) => m.currency === 'EUR')?.netPnl).toBe('20.00')
  })

  it('computes drawdown from cumulative realized PnL', () => {
    const metrics = computeSingleCurrencyMetrics(
      [
        { id: '1', status: 'CLOSED', net_realized_pnl: '100', closed_at_utc: '2026-12-01T01:00:00Z' },
        { id: '2', status: 'CLOSED', net_realized_pnl: '-40', closed_at_utc: '2026-12-01T02:00:00Z' },
        { id: '3', status: 'CLOSED', net_realized_pnl: '-30', closed_at_utc: '2026-12-01T03:00:00Z' },
        { id: '4', status: 'CLOSED', net_realized_pnl: '20', closed_at_utc: '2026-12-01T04:00:00Z' },
      ],
      'USD',
    )
    expect(metrics.maxDrawdown).toEqual({ available: true, value: '70.00', convention: 'cumulative_realized_pnl' })
  })
})
