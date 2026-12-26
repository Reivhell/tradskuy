import { createHmac, randomBytes } from 'node:crypto'

export function generateConnectorToken(): { token: string; prefix: string } {
  const token = `tsk_${randomBytes(32).toString('base64url')}`
  return { token, prefix: token.slice(0, 12) }
}

export function hashConnectorToken(token: string, pepper: string): string {
  if (!pepper) throw new Error('CONNECTOR_TOKEN_PEPPER is required')
  return createHmac('sha256', pepper).update(token, 'utf8').digest('hex')
}

export function normalizeTag(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function maskLogin(login: string): string {
  const digits = login.replace(/\s+/g, '')
  if (digits.length <= 2) return '*'.repeat(digits.length)
  return `${'*'.repeat(digits.length - 2)}${digits.slice(-2)}`
}

export function tagDisplayName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}
