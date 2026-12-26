export type PnlState = 'profit' | 'loss' | 'flat'

function normalize(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (!text) return null
  return text
}

export function isZeroDecimal(value: string | null | undefined): boolean {
  const text = normalize(value)
  if (!text) return true
  return !/[1-9]/.test(text.replace(/^[+-]/, '').split('.')[0] ?? '') && !/[1-9]/.test(text.split('.')[1] ?? '')
}

export function classifyPnl(value: string | null | undefined): PnlState {
  const text = normalize(value)
  if (!text || isZeroDecimal(text)) return 'flat'
  return text.startsWith('-') ? 'loss' : 'profit'
}

interface DecimalFormatOptions {
  currency?: string | null
  minDecimals?: number
  maxDecimals?: number
  signed?: boolean
}

export function formatDecimal(value: string | number | null | undefined, options: DecimalFormatOptions = {}): string {
  const text = normalize(value)
  if (text === null) return '—'
  const negative = text.startsWith('-') && !isZeroDecimal(text)
  const digits = text.replace(/^[+-]/, '')
  const [rawInteger = '0', rawFraction = ''] = digits.split('.')
  const integer = rawInteger.replace(/^0+(?=\d)/, '') || '0'
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const minDecimals = options.minDecimals ?? 0
  let fraction = rawFraction
  if (fraction.length < minDecimals) fraction = fraction.padEnd(minDecimals, '0')
  if (options.maxDecimals !== undefined && fraction.length > options.maxDecimals) {
    fraction = fraction.slice(0, options.maxDecimals)
  }
  const number = fraction ? `${grouped}.${fraction}` : grouped
  const currency = options.currency ? `${options.currency} ` : ''
  const sign = negative ? '-' : options.signed && !isZeroDecimal(text) ? '+' : ''
  return `${sign}${currency}${number}`
}

export function formatMoney(value: string | number | null | undefined, currency?: string | null): string {
  return formatDecimal(value, { currency, minDecimals: 2 })
}

export function formatSignedMoney(value: string | number | null | undefined, currency?: string | null): string {
  return formatDecimal(value, { currency, minDecimals: 2, signed: true })
}

export function formatPrice(value: string | number | null | undefined): string {
  return formatDecimal(value, { maxDecimals: 8 })
}

export function formatVolume(value: string | number | null | undefined): string {
  return value === null || value === undefined ? '—' : formatDecimal(value)
}

export function formatPercent(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${value}%`
}

export function formatRatio(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return formatDecimal(value, { minDecimals: 2 })
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—'
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60)
    const rest = seconds % 60
    return rest ? `${minutes}m ${rest}s` : `${minutes}m`
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    return minutes ? `${hours}h ${minutes}m` : `${hours}h`
  }
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor((seconds % 86400) / 3600)
  return hours ? `${days}d ${hours}h` : `${days}d`
}

export function formatCompactPnl(value: string | number | null | undefined): string {
  const text = normalize(value)
  if (text === null) return '—'
  const state = classifyPnl(text)
  if (state === 'flat') return '0'
  const negative = state === 'loss'
  const abs = Number(text.replace(/^[+-]/, ''))
  const sign = negative ? '-' : '+'
  if (!Number.isFinite(abs)) return `${sign}${text}`
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)}m`
  if (abs >= 1_000) return `${sign}${(abs / 1_000).toFixed(1)}k`
  const rounded = abs >= 100 ? abs.toFixed(0) : abs.toFixed(1)
  return `${sign}${rounded}`
}

function intlDateTime(value: string, options: Intl.DateTimeFormatOptions): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Makassar', ...options }).format(date)
}

export function formatWitaDateTime(value: string | null | undefined): string {
  if (!value) return '—'
  return `${intlDateTime(value, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })} WITA`
}

export function formatWitaShort(value: string | null | undefined): string {
  if (!value) return '—'
  return intlDateTime(value, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatWitaDate(value: string | null | undefined): string {
  if (!value) return '—'
  return intlDateTime(value, { day: '2-digit', month: 'short', year: 'numeric' })
}

export function formatWitaDateOnly(value: string | null | undefined): string {
  if (!value) return '—'
  return intlDateTime(value, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
}

export function formatStatus(value: string | null | undefined): string {
  if (!value) return '—'
  return value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase())
}

export function formatEntryType(value: string): string {
  const map: Record<string, string> = {
    IN: 'Entry',
    OUT: 'Close',
    INOUT: 'Reverse',
    OUT_BY: 'Close by',
  }
  return map[value] ?? formatStatus(value)
}
