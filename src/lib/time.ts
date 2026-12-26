function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function witaDateString(value: string | Date = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Makassar',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function witaMonthString(value: string | Date = new Date()): string {
  return witaDateString(value).slice(0, 7)
}

function dateUtcMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`)
}

export function addDays(date: string, days: number): string {
  return new Date(dateUtcMs(date) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export function addMonths(month: string, delta: number): string {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1))
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}`
}

export function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, monthNumber - 1, 1)),
  )
}

export function monthBounds(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${pad(lastDay)}` }
}

export function todayBounds(): { from: string; to: string } {
  const today = witaDateString()
  return { from: today, to: today }
}

export function weekBounds(): { from: string; to: string } {
  const today = witaDateString()
  const [year, month, day] = today.split('-').map(Number) as [number, number, number]
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday
  const from = addDays(today, mondayOffset)
  return { from, to: addDays(from, 6) }
}

export function monthGridDays(month: string): { date: string; inMonth: boolean }[] {
  const [year, monthNumber] = month.split('-').map(Number) as [number, number]
  const first = `${month}-01`
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay()
  const leading = firstWeekday === 0 ? 6 : firstWeekday - 1
  const start = addDays(first, -leading)
  const cells: { date: string; inMonth: boolean }[] = []
  for (let index = 0; index < 42; index += 1) {
    const date = addDays(start, index)
    cells.push({ date, inMonth: date.slice(0, 7) === month })
  }
  return cells
}

export function witaDayNumber(date: string): string {
  return String(Number(date.slice(8, 10)))
}
