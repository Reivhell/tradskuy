export const WITA_TIMEZONE = 'Asia/Makassar'
const WITA_OFFSET_MS = 8 * 60 * 60 * 1000

export function witaDate(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid timestamp: ${String(value)}`)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WITA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function isValidDateString(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
}

export function isValidMonthString(value: string): boolean {
  return /^\d{4}-\d{2}$/.test(value)
}

function dateUtcMs(date: string): number {
  const ms = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(ms)) throw new Error(`Invalid date: ${date}`)
  return ms
}

export function witaDateRange(date: string): { startUtc: string; endUtc: string } {
  if (!isValidDateString(date)) throw new Error(`Invalid date: ${date}`)
  const start = dateUtcMs(date) - WITA_OFFSET_MS
  return {
    startUtc: new Date(start).toISOString(),
    endUtc: new Date(start + 24 * 60 * 60 * 1000).toISOString(),
  }
}

export function witaMonthRange(month: string): { startUtc: string; endUtc: string } {
  if (!isValidMonthString(month)) throw new Error(`Invalid month: ${month}`)
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const start = Date.UTC(year, monthNumber - 1, 1) - WITA_OFFSET_MS
  const end = Date.UTC(year, monthNumber, 1) - WITA_OFFSET_MS
  return {
    startUtc: new Date(start).toISOString(),
    endUtc: new Date(end).toISOString(),
  }
}

export function addDaysToDateString(date: string, days: number): string {
  const next = new Date(dateUtcMs(date) + days * 24 * 60 * 60 * 1000)
  return next.toISOString().slice(0, 10)
}

export function addMonthsToMonthString(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`
}

export function currentWitaDate(now = new Date()): string {
  return witaDate(now)
}

export function currentWitaMonth(now = new Date()): string {
  return witaDate(now).slice(0, 7)
}

/**
 * Accepts either WITA calendar dates (YYYY-MM-DD, inclusive) or explicit ISO
 * timestamps. Date-only "to" bounds are expanded to the next WITA midnight.
 */
export function resolveRange(from?: string | null, to?: string | null): { fromUtc: string | null; toUtc: string | null } {
  const fromUtc = from ? boundaryToUtc(from, false) : null
  const toUtc = to ? boundaryToUtc(to, true) : null
  return { fromUtc, toUtc }
}

function boundaryToUtc(value: string, isEnd: boolean): string {
  if (isValidDateString(value)) {
    const range = witaDateRange(value)
    return isEnd ? range.endUtc : range.startUtc
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid range bound: ${value}`)
  return date.toISOString()
}

export function witaPeriodRange(period: 'today' | 'week' | 'month' | 'custom', now = new Date(), custom?: { from?: string; to?: string }) {
  const today = currentWitaDate(now)
  if (period === 'today') return witaDateRange(today)
  if (period === 'month') return witaMonthRange(today.slice(0, 7))
  if (period === 'week') {
    const [year, month, day] = today.split('-').map(Number) as [number, number, number]
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
    const mondayOffset = weekday === 0 ? -6 : 1 - weekday
    const monday = addDaysToDateString(today, mondayOffset)
    const start = witaDateRange(monday).startUtc
    const end = witaDateRange(addDaysToDateString(monday, 7)).startUtc
    return { startUtc: start, endUtc: end }
  }
  const from = custom?.from ?? today
  const to = custom?.to ?? from
  return { startUtc: witaDateRange(from).startUtc, endUtc: witaDateRange(to).endUtc }
}
