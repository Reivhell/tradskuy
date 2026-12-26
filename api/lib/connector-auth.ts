import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './errors'
import { bearerToken } from './http'
import { hashConnectorToken } from './tokens'

export interface ConnectorIdentity {
  tokenId: string
  userId: string
  accountId: string
}

export async function authenticateConnector(
  req: { headers: { authorization?: string } },
  supabase: SupabaseClient,
): Promise<ConnectorIdentity> {
  const token = bearerToken(req as Parameters<typeof bearerToken>[0])
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'A connector token is required.')
  const pepper = process.env.CONNECTOR_TOKEN_PEPPER
  if (!pepper) throw new ApiError(500, 'SERVER_NOT_CONFIGURED', 'Connector token validation is not configured.')

  const tokenHash = hashConnectorToken(token, pepper)
  const { data, error } = await supabase
    .from('connector_tokens')
    .select('id, user_id, account_id, is_active')
    .eq('token_hash', tokenHash)
    .maybeSingle()
  if (error) {
    console.error('Connector token lookup failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not validate the connector token.')
  }
  if (!data || !data.is_active) {
    throw new ApiError(401, 'UNAUTHENTICATED', 'The connector token is invalid or revoked.')
  }

  await supabase
    .from('connector_tokens')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', data.id)

  return { tokenId: data.id, userId: data.user_id, accountId: data.account_id }
}
