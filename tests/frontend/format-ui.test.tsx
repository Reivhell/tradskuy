import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  classifyPnl,
  formatCompactPnl,
  formatDecimal,
  formatDuration,
  formatMoney,
  formatSignedMoney,
  formatWitaDateTime,
} from '../../src/lib/format'
import { addMonths, monthBounds, monthGridDays, witaDateString } from '../../src/lib/time'
import { ErrorBlock, JournalPill, PnlValue } from '../../src/components/ui'

describe('decimal-safe formatting', () => {
  it('formats large decimals without float precision loss', () => {
    expect(formatDecimal('12345678901234567890.12', { minDecimals: 2 })).toBe('12,345,678,901,234,567,890.12')
  })

  it('treats negative zero as flat and never prints a minus sign', () => {
    expect(classifyPnl('-0.00')).toBe('flat')
    expect(formatMoney('-0.00', 'USD')).toBe('USD 0.00')
    expect(formatSignedMoney('0', 'USD')).toBe('USD 0.00')
  })

  it('signs money and classifies profit and loss', () => {
    expect(formatSignedMoney('12.5', 'USD')).toBe('+USD 12.50')
    expect(formatSignedMoney('-3.125', 'USD')).toBe('-USD 3.125')
    expect(classifyPnl('12.5')).toBe('profit')
    expect(classifyPnl('-3.1')).toBe('loss')
  })

  it('formats compact pnl and durations', () => {
    expect(formatCompactPnl('1234.5')).toBe('+1.2k')
    expect(formatCompactPnl('-250')).toBe('-250')
    expect(formatCompactPnl('0.00')).toBe('0')
    expect(formatDuration(45)).toBe('45s')
    expect(formatDuration(125)).toBe('2m 5s')
    expect(formatDuration(7200)).toBe('2h')
    expect(formatDuration(90000)).toBe('1d 1h')
  })
})

describe('WITA time helpers', () => {
  it('assigns UTC instants around WITA midnight to the right local date', () => {
    expect(witaDateString('2026-12-24T15:59:00Z')).toBe('2026-12-24')
    expect(witaDateString('2026-12-24T16:00:00Z')).toBe('2026-12-25')
    expect(formatWitaDateTime('2026-12-24T16:00:00Z')).toContain('25 Dec 2026')
    expect(formatWitaDateTime('2026-12-24T16:00:00Z')).toContain('00:00')
  })

  it('handles month arithmetic and leap-year bounds', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(monthBounds('2024-02')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
  })

  it('builds a 42-cell Monday-first month grid', () => {
    const grid = monthGridDays('2026-12')
    expect(grid).toHaveLength(42)
    expect(grid[0]).toEqual({ date: '2026-11-30', inMonth: false })
    expect(grid[41]).toEqual({ date: '2027-01-10', inMonth: false })
    expect(grid.filter((cell) => cell.inMonth)).toHaveLength(31)
    expect(grid[1]).toEqual({ date: '2026-12-01', inMonth: true })
  })
})

describe('shared UI states', () => {
  it('renders PnL with sign, currency and semantic class', () => {
    const { container } = render(<PnlValue value="12.5" currency="USD" />)
    const span = screen.getByText('+USD 12.50')
    expect(span).toHaveClass('profit-text')
    expect(container.textContent).toBe('+USD 12.50')
  })

  it('renders missing and loss PnL', () => {
    render(
      <>
        <PnlValue value={null} currency="USD" />
        <PnlValue value="-4" currency="USD" />
      </>,
    )
    expect(screen.getByText('—')).toHaveClass('flat-text')
    expect(screen.getByText('-USD 4.00')).toHaveClass('loss-text')
  })

  it('labels journal presence as text, not color alone', () => {
    render(
      <>
        <JournalPill status="HAS_JOURNAL" />
        <JournalPill status="MISSING" />
      </>,
    )
    expect(screen.getByText('Journal added')).toBeInTheDocument()
    expect(screen.getByText('No journal')).toBeInTheDocument()
  })

  it('exposes retry action on error block', () => {
    const onRetry = vi.fn()
    render(<ErrorBlock message="Could not load" onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load')
    fireEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})
