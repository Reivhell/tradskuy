import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from './errors'

export function serializeAccount(row: any) {
  return {
    id: row.id,
    alias: row.alias,
    broker: row.broker,
    server: row.server,
    loginMasked: row.login_masked,
    currency: row.currency,
    platform: row.platform,
    isEnabled: row.is_enabled,
    lastSyncAt: row.last_sync_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function serializeToken(row: any) {
  return {
    id: row.id,
    accountId: row.account_id,
    tokenPrefix: row.token_prefix,
    label: row.label,
    isActive: row.is_active,
    lastUsedAt: row.last_used_at,
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
  }
}

export function serializeJournal(row: any) {
  if (!row) return null
  const links = Array.isArray(row.journal_tag_links) ? row.journal_tag_links : []
  const tags = links
    .map((link: any) => link.journal_tags)
    .filter(Boolean)
    .map((tag: any) => ({ id: tag.id, name: tag.name }))
    .sort((a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name))
  return {
    id: row.id,
    positionId: row.position_id,
    entryReason: row.entry_reason,
    evaluation: row.evaluation,
    sessionLabel: row.session_label,
    mistakeNotes: row.mistake_notes,
    tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function serializePosition(row: any, journal: any = null) {
  return {
    id: row.id,
    accountId: row.account_id,
    sourcePositionId: String(row.source_position_id),
    symbol: row.symbol,
    side: row.side,
    openedAtUtc: row.opened_at_utc,
    closedAtUtc: row.closed_at_utc,
    status: row.status,
    initialVolume: row.initial_volume,
    closedVolume: row.closed_volume,
    remainingVolume: row.remaining_volume,
    averageEntryPrice: row.average_entry_price,
    averageExitPrice: row.average_exit_price,
    grossProfit: row.gross_profit,
    commission: row.commission,
    swap: row.swap,
    fee: row.fee,
    netRealizedPnl: row.net_realized_pnl,
    currency: row.currency,
    durationSeconds: row.duration_seconds,
    sourceUpdatedAt: row.source_updated_at,
    journalStatus: journal ? 'HAS_JOURNAL' : 'MISSING',
    journal: journal ? serializeJournal(journal) : null,
  }
}

export function serializeDeal(row: any) {
  return {
    id: row.id,
    sourceTicket: String(row.source_ticket),
    positionIdentifier: row.position_identifier !== null ? String(row.position_identifier) : null,
    orderTicket: row.order_ticket !== null ? String(row.order_ticket) : null,
    timeUtc: row.time_utc,
    symbol: row.symbol,
    dealType: row.deal_type,
    entryType: row.entry_type,
    volume: row.volume,
    price: row.price,
    profit: row.profit,
    commission: row.commission,
    swap: row.swap,
    fee: row.fee,
    currency: row.currency,
  }
}

export function serializeSnapshot(row: any) {
  if (!row) return null
  return {
    id: row.id,
    accountId: row.account_id,
    capturedAtUtc: row.captured_at_utc,
    currency: row.currency,
    balance: row.balance,
    equity: row.equity,
    margin: row.margin,
    freeMargin: row.free_margin,
    floatingPnl: row.floating_pnl,
  }
}

export function serializeSyncRun(row: any) {
  return {
    id: row.id,
    accountId: row.account_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status,
    syncMode: row.sync_mode,
    rangeFromUtc: row.range_from_utc,
    rangeToUtc: row.range_to_utc,
    receivedCount: row.received_count,
    insertedCount: row.inserted_count,
    updatedCount: row.updated_count,
    ignoredCount: row.ignored_count,
    errorCount: row.error_count,
    lastCursor: row.last_cursor,
    errorSummary: row.error_summary,
  }
}

export function serializeAiReport(row: any) {
  return {
    id: row.id,
    accountIds: row.account_ids ?? [],
    periodFrom: row.period_from,
    periodTo: row.period_to,
    filters: row.filters ?? {},
    modelId: row.model_id,
    promptVersion: row.prompt_version,
    report: row.report,
    coverage: row.coverage ?? {},
    usage: row.usage ?? {},
    status: row.status,
    errorMessage: row.error_message,
    createdAt: row.created_at,
  }
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export async function fetchJournalsByPositionIds(
  supabase: SupabaseClient,
  userId: string,
  positionIds: string[],
): Promise<Map<string, any>> {
  const result = new Map<string, any>()
  if (positionIds.length === 0) return result
  const unique = [...new Set(positionIds)]
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100)
    const { data, error } = await supabase
      .from('journals')
      .select('id, position_id, entry_reason, evaluation, session_label, mistake_notes, created_at, updated_at, journal_tag_links(journal_tags(id, name))')
      .eq('user_id', userId)
      .in('position_id', chunk)
    if (error) {
      console.error('Journal lookup failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not load journal entries.')
    }
    for (const row of data ?? []) result.set(row.position_id, row)
  }
  return result
}

export async function fetchAccountForUser(supabase: SupabaseClient, userId: string, accountId: string) {
  if (!isUuid(accountId)) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid account id.')
  const { data, error } = await supabase
    .from('accounts')
    .select('id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled, last_sync_at, created_at, updated_at')
    .eq('id', accountId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    console.error('Account lookup failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load account.')
  }
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Account not found.')
  return data
}

export function normalizePositionId(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value)
  return isUuid(text) ? text.toLowerCase() : null
}
