import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { ApiError } from './errors'
import { bearerToken } from './http'

export function createServiceClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new ApiError(500, 'SERVER_NOT_CONFIGURED', 'Supabase server environment variables are not configured.')
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

export async function requireUser(req: { headers: Record<string, unknown> | { authorization?: string } }, supabase: SupabaseClient): Promise<User> {
  const token = bearerToken(req as Parameters<typeof bearerToken>[0])
  if (!token) throw new ApiError(401, 'UNAUTHENTICATED', 'A valid user session is required.')
  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) throw new ApiError(401, 'UNAUTHENTICATED', 'A valid user session is required.')
  return data.user
}

export async function fetchAllRows<T>(
  queryFactory: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  for (;;) {
    const { data, error } = await queryFactory(from, from + pageSize - 1)
    if (error) {
      console.error('Database query failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'A database operation failed.')
    }
    const chunk = data ?? []
    rows.push(...chunk)
    if (chunk.length < pageSize) break
    from += pageSize
  }
  return rows
}

export function assertOwned<T extends { user_id?: string | null }>(row: T | null, userId: string, notFoundMessage = 'Resource not found.'): T {
  if (!row || row.user_id !== userId) {
    throw new ApiError(404, 'NOT_FOUND', notFoundMessage)
  }
  return row
}
