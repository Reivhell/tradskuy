import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP })

export { Decimal }

export function dec(value: string | number | Decimal | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0)
  if (value instanceof Decimal) return value
  return new Decimal(value)
}

export function money(value: string | number | Decimal | null | undefined, places = 2): string {
  return dec(value).toFixed(places)
}

export function decimalString(value: string | number | Decimal | null | undefined, maxPlaces = 8): string {
  const fixed = dec(value).toFixed(maxPlaces)
  if (!fixed.includes('.')) return fixed
  return fixed.replace(/0+$/, '').replace(/\.$/, '') || '0'
}
