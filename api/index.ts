import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { ZodType } from 'zod'
import { aggregateCalendar, positionsOnWitaDate, summarizeCalendarDay } from './lib/calendar'
import { authenticateConnector } from './lib/connector-auth'
import { assertOwned, createServiceClient, fetchAllRows, requireUser } from './lib/db'
import { ApiError, toErrorResponse } from './lib/errors'
import { queryInt, queryValue, readJsonBody, requestUrl, sendJson } from './lib/http'
import { completeSync, ingestBatch } from './lib/ingestion'
import { computeMetrics, computeSingleCurrencyMetrics } from './lib/metrics'
import { money } from './lib/money'
import { AI_PROMPT_VERSION, getModelsConfig, requestOpenRouterReview, type AnalysisContext } from './lib/openrouter'
import {
  fetchAccountForUser,
  fetchJournalsByPositionIds,
  isUuid,
  serializeAccount,
  serializeAiReport,
  serializeDeal,
  serializeJournal,
  serializePosition,
  serializeSnapshot,
  serializeSyncRun,
  serializeToken,
} from './lib/serializers'
import {
  currentWitaMonth,
  currentWitaDate,
  isValidDateString,
  isValidMonthString,
  resolveRange,
  witaDateRange,
  witaMonthRange,
} from './lib/time'
import { generateConnectorToken, hashConnectorToken, maskLogin, normalizeTag, tagDisplayName } from './lib/tokens'
import {
  ValidationError,
  accountCreateSchema,
  accountPatchSchema,
  backfillSchema,
  connectorTokenSchema,
  insightRequestSchema,
  journalPutSchema,
  parseWithSchema,
  profilePatchSchema,
  syncBatchSchema,
  syncCompleteSchema,
} from './lib/validation'

async function parseBody<T>(schema: ZodType<T>, req: IncomingMessage, maxBytes = 1_000_000): Promise<T> {
  const raw = await readJsonBody(req, maxBytes)
  try {
    return parseWithSchema(schema, raw)
  } catch (error) {
    if (error instanceof ValidationError) {
      throw new ApiError(400, 'VALIDATION_ERROR', error.message, { details: error.details })
    }
    throw error
  }
}

function requireMethod(method: string, allowed: string[]) {
  if (!allowed.includes(method)) {
    throw new ApiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed for this route.')
  }
}

async function listAccountRows(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('accounts')
    .select('id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled, last_sync_at, created_at, updated_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) {
    console.error('Account list failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load accounts.')
  }
  return data ?? []
}

async function listActiveTokens(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('connector_tokens')
    .select('id, account_id, token_prefix, label, is_active, last_used_at, created_at, revoked_at')
    .eq('user_id', userId)
    .eq('is_active', true)
  if (error) {
    console.error('Connector token lookup failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load connector tokens.')
  }
  const map = new Map<string, any>()
  for (const row of data ?? []) map.set(row.account_id, row)
  return map
}

async function resolveScopedAccountId(supabase: SupabaseClient, userId: string, rawAccountId: string | undefined): Promise<string | null> {
  if (!rawAccountId) return null
  const account = await fetchAccountForUser(supabase, userId, rawAccountId)
  return account.id
}

async function loadClosedPositions(
  supabase: SupabaseClient,
  userId: string,
  filters: { accountId?: string | null; fromUtc?: string | null; toUtc?: string | null; symbols?: string[] },
) {
  const build = () => {
    let query = supabase
      .from('positions')
      .select('id, user_id, account_id, source_position_id, symbol, side, opened_at_utc, closed_at_utc, status, initial_volume, closed_volume, remaining_volume, average_entry_price, average_exit_price, gross_profit, commission, swap, fee, net_realized_pnl, currency, duration_seconds, source_updated_at')
      .eq('user_id', userId)
      .eq('status', 'CLOSED')
    if (filters.accountId) query = query.eq('account_id', filters.accountId)
    if (filters.fromUtc) query = query.gte('closed_at_utc', filters.fromUtc)
    if (filters.toUtc) query = query.lt('closed_at_utc', filters.toUtc)
    if (filters.symbols && filters.symbols.length > 0) query = query.in('symbol', filters.symbols)
    return query
  }
  return fetchAllRows<any>((from, to) => build().order('closed_at_utc', { ascending: true }).order('id', { ascending: true }).range(from, to))
}

function aggregateGroup(rows: any[]) {
  if (rows.length === 0) {
    return { tradeCount: 0, netPnl: money(0), winRate: null as string | null }
  }
  const metrics = computeSingleCurrencyMetrics(rows, rows[0]?.currency ?? null)
  return { tradeCount: metrics.totalTrades, netPnl: metrics.netPnl ?? money(0), winRate: metrics.winRate }
}

function parseTradeCursor(raw: string | undefined): number {
  if (!raw) return 0
  try {
    const decoded = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { offset?: unknown }
    if (typeof decoded.offset === 'number' && Number.isInteger(decoded.offset) && decoded.offset >= 0) return decoded.offset
  } catch {
    // Fall through to a stable validation error.
  }
  throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid pagination cursor.')
}

function encodeTradeCursor(offset: number): string {
  return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url')
}

async function getProfile(supabase: SupabaseClient, user: User) {
  const existing = await supabase
    .from('profiles')
    .select('id, display_name, default_ai_model, created_at, updated_at')
    .eq('id', user.id)
    .maybeSingle()
  if (existing.error) {
    console.error('Profile lookup failed:', existing.error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load profile.')
  }
  let data = existing.data
  if (!data) {
    const inserted = await supabase
      .from('profiles')
      .upsert({ id: user.id, display_name: user.email?.split('@')[0] ?? null }, { onConflict: 'id' })
      .select('id, display_name, default_ai_model, created_at, updated_at')
      .single()
    if (inserted.error) {
      console.error('Profile create failed:', inserted.error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not initialize profile.')
    }
    data = inserted.data
  }
  return data
}

async function handleConnector(req: IncomingMessage, res: ServerResponse, supabase: SupabaseClient, path: string, method: string) {
  const identity = await authenticateConnector(req, supabase)
  if (path === '/api/connector/sync/batch') {
    requireMethod(method, ['POST'])
    const payload = await parseBody(syncBatchSchema, req, 2_000_000)
    const result = await ingestBatch(supabase, identity, payload)
    return sendJson(res, 200, result)
  }
  if (path === '/api/connector/sync/complete') {
    requireMethod(method, ['POST'])
    const payload = await parseBody(syncCompleteSchema, req, 100_000)
    const result = await completeSync(supabase, identity, payload)
    return sendJson(res, 200, result)
  }
  if (path === '/api/connector/sync/requests') {
    requireMethod(method, ['GET'])
    const { data, error } = await supabase
      .from('sync_requests')
      .select('id, account_id, range_from_utc, range_to_utc, status, created_at')
      .eq('user_id', identity.userId)
      .eq('account_id', identity.accountId)
      .eq('status', 'QUEUED')
      .order('created_at', { ascending: true })
      .limit(20)
    if (error) {
      console.error('Connector backfill request lookup failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not load backfill requests.')
    }
    return sendJson(res, 200, {
      requests: (data ?? []).map((row: any) => ({
        id: row.id,
        accountId: row.account_id,
        rangeFromUtc: row.range_from_utc,
        rangeToUtc: row.range_to_utc,
        status: row.status,
        createdAt: row.created_at,
      })),
    })
  }
  const requestCompleteMatch = /^\/api\/connector\/sync\/requests\/([^/]+)\/complete$/.exec(path)
  if (requestCompleteMatch) {
    requireMethod(method, ['POST'])
    const requestId = requestCompleteMatch[1]!
    if (!isUuid(requestId)) throw new ApiError(404, 'NOT_FOUND', 'Backfill request not found.')
    const { data, error } = await supabase
      .from('sync_requests')
      .update({ status: 'DONE' })
      .eq('id', requestId)
      .eq('user_id', identity.userId)
      .eq('account_id', identity.accountId)
      .in('status', ['QUEUED', 'CLAIMED'])
      .select('id, status')
      .maybeSingle()
    if (error) {
      console.error('Backfill request completion failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not complete the backfill request.')
    }
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'Backfill request not found.')
    return sendJson(res, 200, { requestId: data.id, status: data.status })
  }
  throw new ApiError(404, 'NOT_FOUND', 'Connector route not found.')
}

async function handleDashboardSummary(req: IncomingMessage, res: ServerResponse, supabase: SupabaseClient, user: User, url: URL) {
  const accountId = await resolveScopedAccountId(supabase, user.id, queryValue(url, 'accountId'))
  const from = queryValue(url, 'from')
  const to = queryValue(url, 'to')
  const resolved = resolveRange(from, to)
  const month = witaMonthRange(currentWitaMonth())
  const fromUtc = resolved.fromUtc ?? month.startUtc
  const toUtc = resolved.toUtc ?? month.endUtc
  if (Date.parse(toUtc) <= Date.parse(fromUtc)) throw new ApiError(400, 'VALIDATION_ERROR', 'Date range is invalid.')

  const allAccounts = await listAccountRows(supabase, user.id)
  const scopedAccounts = accountId ? allAccounts.filter((a: any) => a.id === accountId) : allAccounts
  const positions = await loadClosedPositions(supabase, user.id, { accountId, fromUtc, toUtc })
  const metrics = computeMetrics(positions)

  const recentBuild = () => {
    let query = supabase
      .from('positions')
      .select('id, account_id, source_position_id, symbol, side, opened_at_utc, closed_at_utc, status, initial_volume, closed_volume, remaining_volume, average_entry_price, average_exit_price, gross_profit, commission, swap, fee, net_realized_pnl, currency, duration_seconds, source_updated_at')
      .eq('user_id', user.id)
    if (accountId) query = query.eq('account_id', accountId)
    return query
  }
  const { data: recentRows, error: recentError } = await recentBuild()
    .order('closed_at_utc', { ascending: false, nullsFirst: false })
    .order('opened_at_utc', { ascending: false })
    .limit(10)
  if (recentError) {
    console.error('Recent positions lookup failed:', recentError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load recent trades.')
  }
  const recentJournals = await fetchJournalsByPositionIds(supabase, user.id, (recentRows ?? []).map((r: any) => r.id))

  const accountIds = scopedAccounts.map((a: any) => a.id)
  const { data: snapshots, error: snapshotError } = accountIds.length
    ? await supabase
        .from('account_snapshots')
        .select('id, account_id, captured_at_utc, currency, balance, equity, margin, free_margin, floating_pnl')
        .in('account_id', accountIds)
        .order('captured_at_utc', { ascending: false })
        .limit(200)
    : { data: [], error: null }
  if (snapshotError) {
    console.error('Snapshot lookup failed:', snapshotError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load account snapshots.')
  }
  const latestSnapshots = new Map<string, any>()
  for (const row of snapshots ?? []) if (!latestSnapshots.has(row.account_id)) latestSnapshots.set(row.account_id, row)

  const { data: cursorRows, error: cursorError } = accountIds.length
    ? await supabase.from('sync_cursors').select('account_id, cursor, last_successful_sync_at, updated_at').in('account_id', accountIds)
    : { data: [], error: null }
  if (cursorError) {
    console.error('Sync cursor lookup failed:', cursorError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load sync status.')
  }
  const cursorMap = new Map<string, any>((cursorRows ?? []).map((row: any) => [row.account_id, row]))
  const { data: runs, error: runsError } = await supabase
    .from('sync_runs')
    .select('id, account_id, started_at, finished_at, status, sync_mode, range_from_utc, range_to_utc, received_count, inserted_count, updated_count, ignored_count, error_count, last_cursor, error_summary')
    .eq('user_id', user.id)
    .order('started_at', { ascending: false })
    .limit(10)
  if (runsError) {
    console.error('Sync runs lookup failed:', runsError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load sync runs.')
  }
  const latestRunByAccount = new Map<string, any>()
  for (const run of runs ?? []) {
    if (accountId && run.account_id !== accountId) continue
    if (!latestRunByAccount.has(run.account_id)) latestRunByAccount.set(run.account_id, run)
  }

  sendJson(res, 200, {
    scope: { accountId, fromUtc, toUtc, timezone: 'Asia/Makassar' },
    metrics,
    accounts: scopedAccounts.map(serializeAccount),
    snapshots: scopedAccounts.map((account: any) => ({
      accountId: account.id,
      alias: account.alias,
      currency: account.currency,
      snapshot: serializeSnapshot(latestSnapshots.get(account.id)),
    })),
    recentTrades: (recentRows ?? []).map((row: any) => serializePosition(row, recentJournals.get(row.id) ?? null)),
    sync: {
      accounts: scopedAccounts.map((account: any) => ({
        accountId: account.id,
        alias: account.alias,
        lastSyncAt: account.last_sync_at,
        cursor: cursorMap.get(account.id)?.cursor ?? null,
        lastSuccessfulSyncAt: cursorMap.get(account.id)?.last_successful_sync_at ?? null,
        lastRun: latestRunByAccount.get(account.id) ? serializeSyncRun(latestRunByAccount.get(account.id)) : null,
      })),
      recentRuns: (runs ?? []).map(serializeSyncRun),
    },
  })
}

async function handleCalendar(res: ServerResponse, supabase: SupabaseClient, user: User, url: URL) {
  const accountId = await resolveScopedAccountId(supabase, user.id, queryValue(url, 'accountId'))
  const date = queryValue(url, 'date')
  if (date) {
    if (!isValidDateString(date)) throw new ApiError(400, 'VALIDATION_ERROR', 'date must be YYYY-MM-DD.')
    const range = witaDateRange(date)
    const rows = await loadClosedPositions(supabase, user.id, { accountId, fromUtc: range.startUtc, toUtc: range.endUtc })
    const onDate = positionsOnWitaDate(rows, date)
    const journals = await fetchJournalsByPositionIds(supabase, user.id, onDate.map((p: any) => p.id))
    return sendJson(res, 200, {
      date,
      timezone: 'Asia/Makassar',
      ...summarizeCalendarDay(onDate),
      positions: onDate.map((row: any) => serializePosition(row, journals.get(row.id) ?? null)),
    })
  }

  const month = queryValue(url, 'month') ?? currentWitaMonth()
  if (!isValidMonthString(month)) throw new ApiError(400, 'VALIDATION_ERROR', 'month must be YYYY-MM.')
  const range = witaMonthRange(month)
  const rows = await loadClosedPositions(supabase, user.id, { accountId, fromUtc: range.startUtc, toUtc: range.endUtc })
  const account = accountId ? await fetchAccountForUser(supabase, user.id, accountId) : null
  const aggregated = aggregateCalendar(rows, month, account?.currency ?? null)
  sendJson(res, 200, { ...aggregated, month, timezone: 'Asia/Makassar' })
}

async function handleTradesList(res: ServerResponse, supabase: SupabaseClient, user: User, url: URL) {
  const accountId = await resolveScopedAccountId(supabase, user.id, queryValue(url, 'accountId'))
  const symbol = queryValue(url, 'symbol')?.trim().toUpperCase()
  const side = queryValue(url, 'side')?.toUpperCase()
  const status = queryValue(url, 'status')?.toUpperCase()
  const result = queryValue(url, 'result')?.toLowerCase()
  const journalStatus = queryValue(url, 'journalStatus')?.toLowerCase()
  const tag = queryValue(url, 'tag')
  const from = queryValue(url, 'from')
  const to = queryValue(url, 'to')
  const sort = queryValue(url, 'sort') ?? 'closedAt'
  const direction = (queryValue(url, 'direction') ?? (sort === 'symbol' ? 'asc' : 'desc')).toLowerCase()
  const limit = queryInt(url, 'limit', 25, 1, 100)
  const offset = parseTradeCursor(queryValue(url, 'cursor'))

  if (side && !['BUY', 'SELL'].includes(side)) throw new ApiError(400, 'VALIDATION_ERROR', 'side must be BUY or SELL.')
  if (status && !['OPEN', 'CLOSED', 'UNKNOWN'].includes(status)) throw new ApiError(400, 'VALIDATION_ERROR', 'status must be OPEN, CLOSED, or UNKNOWN.')
  if (result && !['win', 'loss', 'breakeven'].includes(result)) throw new ApiError(400, 'VALIDATION_ERROR', 'result must be win, loss, or breakeven.')
  if (journalStatus && !['has', 'missing'].includes(journalStatus)) throw new ApiError(400, 'VALIDATION_ERROR', 'journalStatus must be has or missing.')
  if (!['closedAt', 'netPnl', 'symbol', 'duration'].includes(sort)) throw new ApiError(400, 'VALIDATION_ERROR', 'Unsupported sort field.')
  if (!['asc', 'desc'].includes(direction)) throw new ApiError(400, 'VALIDATION_ERROR', 'direction must be asc or desc.')

  const range = resolveRange(from, to)
  const build = () => {
    let query = supabase
      .from('positions')
      .select('id, account_id, source_position_id, symbol, side, opened_at_utc, closed_at_utc, status, initial_volume, closed_volume, remaining_volume, average_entry_price, average_exit_price, gross_profit, commission, swap, fee, net_realized_pnl, currency, duration_seconds, source_updated_at')
      .eq('user_id', user.id)
    if (accountId) query = query.eq('account_id', accountId)
    if (symbol) query = query.eq('symbol', symbol)
    if (side) query = query.eq('side', side)
    if (status) query = query.eq('status', status)
    if (result) {
      query = query.eq('status', 'CLOSED')
      if (result === 'win') query = query.gt('net_realized_pnl', 0)
      if (result === 'loss') query = query.lt('net_realized_pnl', 0)
      if (result === 'breakeven') query = query.gte('net_realized_pnl', -0.00000001).lte('net_realized_pnl', 0.00000001)
    }
    if (range.fromUtc || range.toUtc) query = query.not('closed_at_utc', 'is', null)
    if (range.fromUtc) query = query.gte('closed_at_utc', range.fromUtc)
    if (range.toUtc) query = query.lt('closed_at_utc', range.toUtc)
    return query
  }
  const columnMap: Record<string, string> = { closedAt: 'closed_at_utc', netPnl: 'net_realized_pnl', symbol: 'symbol', duration: 'duration_seconds' }
  const sortColumn = columnMap[sort]!
  const ascending = direction === 'asc'
  const orderQuery = (query: any) => query.order(sortColumn, { ascending, nullsFirst: false }).order('id', { ascending })

  const needsPostFilter = Boolean(journalStatus || tag)
  let pageRows: any[]
  let hasMore: boolean

  if (needsPostFilter) {
    const allRows = await fetchAllRows<any>((fromRow, toRow) => orderQuery(build()).range(fromRow, toRow))
    const journals = await fetchJournalsByPositionIds(supabase, user.id, allRows.map((r) => r.id))
    const normalizedTag = tag ? normalizeTag(tag) : null
    const filtered = allRows.filter((row) => {
      const journal = journals.get(row.id)
      if (journalStatus === 'has' && !journal) return false
      if (journalStatus === 'missing' && journal) return false
      if (normalizedTag) {
        if (!journal) return false
        const links = Array.isArray(journal.journal_tag_links) ? journal.journal_tag_links : []
        const names = links.map((link: any) => link.journal_tags?.name).filter(Boolean).map((name: string) => normalizeTag(name))
        if (!names.includes(normalizedTag)) return false
      }
      return true
    })
    pageRows = filtered.slice(offset, offset + limit)
    hasMore = filtered.length > offset + limit
    sendJson(res, 200, {
      items: pageRows.map((row) => serializePosition(row, journals.get(row.id) ?? null)),
      nextCursor: hasMore ? encodeTradeCursor(offset + limit) : null,
    })
    return
  }

  const rows = await fetchAllRows<any>((fromRow, toRow) => orderQuery(build()).range(fromRow, toRow))
  const journals = await fetchJournalsByPositionIds(supabase, user.id, rows.slice(offset, offset + limit + 1).map((r) => r.id))
  const page = rows.slice(offset, offset + limit)
  hasMore = rows.length > offset + limit
  pageRows = page
  sendJson(res, 200, {
    items: pageRows.map((row) => serializePosition(row, journals.get(row.id) ?? null)),
    nextCursor: hasMore ? encodeTradeCursor(offset + limit) : null,
  })
}

async function handleTradeDetail(res: ServerResponse, supabase: SupabaseClient, user: User, positionId: string) {
  if (!isUuid(positionId)) throw new ApiError(404, 'NOT_FOUND', 'Trade not found.')
  const { data: position, error } = await supabase
    .from('positions')
    .select('id, user_id, account_id, source_position_id, symbol, side, opened_at_utc, closed_at_utc, status, initial_volume, closed_volume, remaining_volume, average_entry_price, average_exit_price, gross_profit, commission, swap, fee, net_realized_pnl, currency, duration_seconds, source_updated_at')
    .eq('id', positionId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (error) {
    console.error('Position detail lookup failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load trade detail.')
  }
  if (!position) throw new ApiError(404, 'NOT_FOUND', 'Trade not found.')

  const executions = await fetchAllRows<any>((from, to) =>
    supabase
      .from('deals')
      .select('id, source_ticket, position_identifier, order_ticket, time_utc, symbol, deal_type, entry_type, volume, price, profit, commission, swap, fee, currency')
      .eq('user_id', user.id)
      .eq('account_id', position.account_id)
      .eq('position_identifier', position.source_position_id)
      .order('time_utc', { ascending: true })
      .order('source_ticket', { ascending: true })
      .range(from, to),
  )

  const [journals, tagsResult, accountResult] = await Promise.all([
    fetchJournalsByPositionIds(supabase, user.id, [position.id]),
    supabase.from('journal_tags').select('id, name, category, is_suggested').eq('user_id', user.id).order('name', { ascending: true }),
    supabase.from('accounts').select('id, alias, currency, login_masked, server').eq('id', position.account_id).eq('user_id', user.id).maybeSingle(),
  ])
  if (tagsResult.error) {
    console.error('Tag list failed:', tagsResult.error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load available tags.')
  }
  const journal = journals.get(position.id) ?? null
  sendJson(res, 200, {
    position: serializePosition(position, journal),
    executions: executions.map(serializeDeal),
    journal: serializeJournal(journal),
    availableTags: tagsResult.data ?? [],
    account: accountResult.data ? { id: accountResult.data.id, alias: accountResult.data.alias, currency: accountResult.data.currency, loginMasked: accountResult.data.login_masked, server: accountResult.data.server } : null,
  })
}

async function handleJournalPut(req: IncomingMessage, res: ServerResponse, supabase: SupabaseClient, user: User, positionId: string) {
  if (!isUuid(positionId)) throw new ApiError(404, 'NOT_FOUND', 'Trade not found.')
  const body = await parseBody(journalPutSchema, req)
  const { data: position, error: positionError } = await supabase
    .from('positions')
    .select('id, user_id')
    .eq('id', positionId)
    .eq('user_id', user.id)
    .maybeSingle()
  if (positionError) {
    console.error('Journal position lookup failed:', positionError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load trade.')
  }
  assertOwned(position, user.id, 'Trade not found.')

  const { data: saved, error: journalError } = await supabase
    .from('journals')
    .upsert(
      {
        user_id: user.id,
        position_id: positionId,
        entry_reason: body.entryReason ?? null,
        evaluation: body.evaluation ?? null,
        session_label: body.sessionLabel ?? null,
        mistake_notes: body.mistakeNotes ?? null,
      },
      { onConflict: 'position_id' },
    )
    .select('id, position_id, entry_reason, evaluation, session_label, mistake_notes, created_at, updated_at')
    .single()
  if (journalError || !saved) {
    console.error('Journal save failed:', journalError?.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not save journal.')
  }

  if (body.tags !== undefined) {
    const uniqueTags = new Map<string, string>()
    for (const rawTag of body.tags) {
      const normalized = normalizeTag(rawTag)
      if (normalized && !uniqueTags.has(normalized)) uniqueTags.set(normalized, tagDisplayName(rawTag))
    }
    let tagRows: any[] = []
    if (uniqueTags.size > 0) {
      const upsertTags = [...uniqueTags.entries()].map(([normalized_name, name]) => ({
        user_id: user.id,
        name,
        normalized_name,
      }))
      const { error: tagUpsertError } = await supabase
        .from('journal_tags')
        .upsert(upsertTags, { onConflict: 'user_id,normalized_name', ignoreDuplicates: true })
      if (tagUpsertError) {
        console.error('Tag upsert failed:', tagUpsertError.message)
        throw new ApiError(500, 'DATABASE_ERROR', 'Could not create tags.')
      }
      const { data: tags, error: tagFetchError } = await supabase
        .from('journal_tags')
        .select('id, name')
        .eq('user_id', user.id)
        .in('normalized_name', [...uniqueTags.keys()])
      if (tagFetchError) {
        console.error('Tag lookup failed:', tagFetchError.message)
        throw new ApiError(500, 'DATABASE_ERROR', 'Could not load tags.')
      }
      tagRows = tags ?? []
    }
    const { error: deleteError } = await supabase.from('journal_tag_links').delete().eq('journal_id', saved.id).eq('user_id', user.id)
    if (deleteError) {
      console.error('Tag link delete failed:', deleteError.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not update journal tags.')
    }
    if (tagRows.length > 0) {
      const { error: linkError } = await supabase.from('journal_tag_links').insert(
        tagRows.map((tag) => ({ journal_id: saved.id, tag_id: tag.id, user_id: user.id })),
      )
      if (linkError) {
        console.error('Tag link insert failed:', linkError.message)
        throw new ApiError(500, 'DATABASE_ERROR', 'Could not update journal tags.')
      }
    }
  }

  const journals = await fetchJournalsByPositionIds(supabase, user.id, [positionId])
  sendJson(res, 200, { journal: serializeJournal(journals.get(positionId) ?? null) })
}

async function handleInsightsModels(res: ServerResponse) {
  sendJson(res, 200, getModelsConfig(process.env))
}

async function handleInsightsList(res: ServerResponse, supabase: SupabaseClient, user: User, url: URL) {
  const limit = queryInt(url, 'limit', 50, 1, 100)
  const { data, error } = await supabase
    .from('ai_reports')
    .select('id, account_ids, period_from, period_to, filters, model_id, prompt_version, report, coverage, usage, status, error_message, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) {
    console.error('AI report list failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load AI reports.')
  }
  sendJson(res, 200, { reports: (data ?? []).map(serializeAiReport) })
}

async function buildingInsightsContext(
  supabase: SupabaseClient,
  user: User,
  body: ReturnType<typeof insightRequestSchema.parse>,
): Promise<{ context: AnalysisContext; accountIds: string[] }> {
  const scopedAccountIds = body.accountIds ?? []
  if (scopedAccountIds.length > 0) {
    const { data: owned, error } = await supabase.from('accounts').select('id').eq('user_id', user.id).in('id', scopedAccountIds)
    if (error) {
      console.error('Insights account lookup failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not validate account scope.')
    }
    if ((owned ?? []).length !== new Set(scopedAccountIds).size) throw new ApiError(404, 'NOT_FOUND', 'One or more accounts were not found.')
  }
  const range = resolveRange(body.from, body.to)
  let positions: any[]
  if (scopedAccountIds.length > 0) {
    const chunks = await Promise.all(
      scopedAccountIds.map((accountId) =>
        loadClosedPositions(supabase, user.id, { accountId, fromUtc: range.fromUtc, toUtc: range.toUtc, symbols: body.symbols }),
      ),
    )
    positions = chunks.flat()
  } else {
    positions = await loadClosedPositions(supabase, user.id, { fromUtc: range.fromUtc, toUtc: range.toUtc, symbols: body.symbols })
  }
  const journals = await fetchJournalsByPositionIds(supabase, user.id, positions.map((p) => p.id))
  const normalizedSelectedTags = new Set((body.tags ?? []).map(normalizeTag))
  const tagNames = (journal: any): string[] => {
    const links = Array.isArray(journal?.journal_tag_links) ? journal.journal_tag_links : []
    return links.map((link: any) => link.journal_tags?.name).filter(Boolean)
  }
  if (normalizedSelectedTags.size > 0) {
    positions = positions.filter((position) => {
      const journal = journals.get(position.id)
      return tagNames(journal).some((name: string) => normalizedSelectedTags.has(normalizeTag(name)))
    })
  }

  const metrics = computeMetrics(positions)
  if (metrics.mixedCurrency) {
    throw new ApiError(400, 'MIXED_CURRENCY', 'AI reviews require a single account currency. Select one account or compatible accounts.')
  }

  const bySymbolMap = new Map<string, any[]>()
  for (const p of positions) {
    const list = bySymbolMap.get(p.symbol) ?? []
    list.push(p)
    bySymbolMap.set(p.symbol, list)
  }
  const byTagMap = new Map<string, any[]>()
  const bySessionMap = new Map<string, any[]>()
  let withReason = 0
  let withEvaluation = 0
  let withSetupTags = 0
  const entries: AnalysisContext['journalEntries'] = []
  for (const position of positions) {
    const journal = journals.get(position.id)
    const tags = tagNames(journal)
    const entryReason = journal?.entry_reason?.trim() || null
    const evaluation = journal?.evaluation?.trim() || null
    const sessionLabel = journal?.session_label?.trim() || null
    if (entryReason) withReason += 1
    if (evaluation) withEvaluation += 1
    if (tags.length > 0) withSetupTags += 1
    for (const tag of tags) {
      const list = byTagMap.get(tag) ?? []
      list.push(position)
      byTagMap.set(tag, list)
    }
    if (sessionLabel) {
      const list = bySessionMap.get(sessionLabel) ?? []
      list.push(position)
      bySessionMap.set(sessionLabel, list)
    }
    if (body.includeJournal && (entryReason || evaluation || sessionLabel || tags.length > 0)) {
      entries.push({
        positionId: position.id,
        symbol: position.symbol,
        side: position.side,
        closedAt: position.closed_at_utc,
        netPnl: String(position.net_realized_pnl),
        entryReason,
        evaluation,
        sessionLabel,
        tags,
      })
    }
  }

  const groundingNotes = [
    'Use backend-supplied metrics verbatim; never recalculate or replace them.',
    'Closed trades only. Deposits, withdrawals, credits, and balance corrections are excluded.',
  ]
  if (positions.length === 0) groundingNotes.push('No closed trades matched the selected scope and period.')
  else if (positions.length < 10) groundingNotes.push('The closed-trade sample is small; label conclusions as tentative.')
  if (withReason < positions.length) groundingNotes.push(`${positions.length - withReason} of ${positions.length} closed trades have no entry reason; do not invent reasons or setup quality for them.`)
  if (!body.includeJournal) groundingNotes.push('Journal notes were not selected or sent for this review.')
  if (normalizedSelectedTags.size > 0) groundingNotes.push('Only trades matching the selected setup tags were included.')

  return {
    accountIds: scopedAccountIds,
    context: {
      period: { from: body.from, to: body.to, timezone: 'Asia/Makassar' },
      scope: {
        accountIds: scopedAccountIds,
        symbols: body.symbols ?? [],
        tags: body.tags ?? [],
        currency: metrics.currency,
      },
      metrics,
      coverage: {
        totalClosedTrades: positions.length,
        tradesWithReason: withReason,
        tradesMissingReason: positions.length - withReason,
        tradesWithEvaluation: withEvaluation,
        tradesWithSetupTags: withSetupTags,
        journalIncluded: body.includeJournal,
      },
      bySymbol: [...bySymbolMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([symbol, rows]) => ({ symbol, ...aggregateGroup(rows) })),
      bySetupTag: [...byTagMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([tag, rows]) => ({ tag, ...aggregateGroup(rows) })),
      bySession: [...bySessionMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([session, rows]) => ({ session, ...aggregateGroup(rows) })),
      journalEntries: entries,
      groundingNotes,
    },
  }
}

async function handleInsightsCreate(req: IncomingMessage, res: ServerResponse, supabase: SupabaseClient, user: User) {
  const body = await parseBody(insightRequestSchema, req)
  const profile = await getProfile(supabase, user)
  const modelsConfig = getModelsConfig(process.env)
  const requestedModel = body.model ?? profile.default_ai_model ?? modelsConfig.defaultModel
  if (!modelsConfig.allowedModels.includes(requestedModel)) {
    throw new ApiError(400, 'MODEL_NOT_ALLOWED', 'The requested AI model is not in the allowed model list.')
  }

  const { count, error: countError } = await supabase
    .from('ai_reports')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .gte('created_at', new Date(Date.now() - 60 * 60 * 1000).toISOString())
  if (countError) {
    console.error('AI rate-limit lookup failed:', countError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not check AI usage limits.')
  }
  if ((count ?? 0) >= 10) {
    throw new ApiError(429, 'AI_RATE_LIMITED', 'AI review limit reached for this hour. Try again later.', { retryable: true })
  }

  const { context, accountIds } = await buildingInsightsContext(supabase, user, body)
  const apiKey = process.env.OPENROUTER_API_KEY
  if (!apiKey) {
    throw new ApiError(503, 'AI_NOT_CONFIGURED', 'AI reviews are not configured on this server.', { retryable: false })
  }

  const filters = { symbols: body.symbols ?? [], tags: body.tags ?? [], includeJournal: body.includeJournal }
  try {
    const result = await requestOpenRouterReview({ apiKey, model: requestedModel, context })
    const { data: saved, error: saveError } = await supabase
      .from('ai_reports')
      .insert({
        user_id: user.id,
        account_ids: accountIds,
        period_from: body.from,
        period_to: body.to,
        filters,
        model_id: result.model,
        prompt_version: AI_PROMPT_VERSION,
        report: result.report,
        coverage: context.coverage,
        usage: result.usage,
        status: 'COMPLETED',
      })
      .select('id, account_ids, period_from, period_to, filters, model_id, prompt_version, report, coverage, usage, status, error_message, created_at')
      .single()
    if (saveError || !saved) {
      console.error('AI report save failed:', saveError?.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not save the AI review.')
    }
    return sendJson(res, 201, { report: serializeAiReport(saved) })
  } catch (error) {
    const apiError = error instanceof ApiError ? error : new ApiError(502, 'AI_INVALID_OUTPUT', 'The AI provider returned an invalid review.')
    await supabase.from('ai_reports').insert({
      user_id: user.id,
      account_ids: accountIds,
      period_from: body.from,
      period_to: body.to,
      filters,
      model_id: requestedModel,
      prompt_version: AI_PROMPT_VERSION,
      report: null,
      coverage: context.coverage,
      usage: {},
      status: 'FAILED',
      error_message: apiError.message,
    })
    throw apiError
  }
}

async function handleSyncStatus(res: ServerResponse, supabase: SupabaseClient, user: User) {
  const accounts = await listAccountRows(supabase, user.id)
  const { data: runs, error: runsError } = await supabase
    .from('sync_runs')
    .select('id, account_id, started_at, finished_at, status, sync_mode, range_from_utc, range_to_utc, received_count, inserted_count, updated_count, ignored_count, error_count, last_cursor, error_summary')
    .eq('user_id', user.id)
    .order('started_at', { ascending: false })
    .limit(30)
  if (runsError) {
    console.error('Sync status lookup failed:', runsError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load sync status.')
  }
  const ids = accounts.map((a: any) => a.id)
  const { data: cursors, error: cursorError } = ids.length
    ? await supabase.from('sync_cursors').select('account_id, cursor, last_successful_sync_at, updated_at').in('account_id', ids)
    : { data: [], error: null }
  if (cursorError) {
    console.error('Sync cursor list failed:', cursorError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load sync cursors.')
  }
  const cursorMap = new Map<string, any>((cursors ?? []).map((c: any) => [c.account_id, c]))
  sendJson(res, 200, {
    accounts: accounts.map((account: any) => ({
      ...serializeAccount(account),
      cursor: cursorMap.get(account.id)?.cursor ?? null,
      lastSuccessfulSyncAt: cursorMap.get(account.id)?.last_successful_sync_at ?? null,
    })),
    recentRuns: (runs ?? []).map(serializeSyncRun),
  })
}

async function handleExport(res: ServerResponse, supabase: SupabaseClient, user: User) {
  const accounts = await listAccountRows(supabase, user.id)
  const exportAll = (table: string, columns: string, orderColumn = 'created_at') =>
    fetchAllRows<any>((from, to) =>
      supabase.from(table).select(columns).eq('user_id', user.id).order(orderColumn, { ascending: true }).range(from, to),
    )
  const [positions, deals, orders, journals, tags, reports, snaps, events, runs, cursors] = await Promise.all([
    exportAll('positions', 'id, account_id, source_position_id, symbol, side, opened_at_utc, closed_at_utc, status, initial_volume, closed_volume, remaining_volume, average_entry_price, average_exit_price, gross_profit, commission, swap, fee, net_realized_pnl, currency, duration_seconds, source_updated_at'),
    exportAll('deals', 'id, account_id, source_ticket, position_identifier, order_ticket, time_utc, symbol, deal_type, entry_type, volume, price, profit, commission, swap, fee, currency', 'time_utc'),
    exportAll('orders', 'id, account_id, source_ticket, position_identifier, order_type, state, symbol, volume_initial, volume_current, price_open, sl, tp, time_setup_utc, time_done_utc', 'time_setup_utc'),
    exportAll('journals', 'id, position_id, entry_reason, evaluation, session_label, mistake_notes, created_at, updated_at'),
    exportAll('journal_tags', 'id, name, normalized_name, category, is_suggested, created_at'),
    exportAll('ai_reports', 'id, account_ids, period_from, period_to, filters, model_id, prompt_version, report, coverage, usage, status, created_at'),
    exportAll('account_snapshots', 'id, account_id, captured_at_utc, currency, balance, equity, margin, free_margin, floating_pnl', 'captured_at_utc'),
    exportAll('account_events', 'id, account_id, source_ticket, event_type, amount, time_utc, currency', 'time_utc'),
    exportAll('sync_runs', 'id, account_id, started_at, finished_at, status, sync_mode, range_from_utc, range_to_utc, received_count, inserted_count, updated_count, ignored_count, error_count, last_cursor, error_summary', 'started_at'),
    exportAll('sync_cursors', 'account_id, cursor, last_successful_sync_at, updated_at', 'updated_at'),
  ])
  const filename = `tradskuy-export-${currentWitaDate()}.json`
  sendJson(
    res,
    200,
    {
      exportedAt: new Date().toISOString(),
      user: { id: user.id, email: user.email ?? null },
      accounts: accounts.map(serializeAccount),
      positions,
      deals,
      orders,
      journals,
      tags,
      aiReports: reports,
      accountSnapshots: snaps,
      accountEvents: events,
      syncRuns: runs,
      syncCursors: cursors,
    },
    { 'Content-Disposition': `attachment; filename="${filename}"` },
  )
}

async function handleUserRoute(req: IncomingMessage, res: ServerResponse, supabase: SupabaseClient, user: User, path: string, method: string, url: URL) {
  if (path === '/api/me') {
    requireMethod(method, ['GET', 'PATCH'])
    if (method === 'GET') {
      const profile = await getProfile(supabase, user)
      return sendJson(res, 200, {
        user: { id: user.id, email: user.email ?? null },
        profile: { id: profile.id, displayName: profile.display_name, defaultAiModel: profile.default_ai_model },
        aiModels: getModelsConfig(process.env),
      })
    }
    const body = await parseBody(profilePatchSchema, req)
    if (body.defaultAiModel) {
      const config = getModelsConfig(process.env)
      if (!config.allowedModels.includes(body.defaultAiModel)) throw new ApiError(400, 'MODEL_NOT_ALLOWED', 'The requested AI model is not in the allowed model list.')
    }
    await getProfile(supabase, user)
    const { data, error } = await supabase
      .from('profiles')
      .update({
        ...(body.displayName !== undefined ? { display_name: body.displayName } : {}),
        ...(body.defaultAiModel !== undefined ? { default_ai_model: body.defaultAiModel } : {}),
      })
      .eq('id', user.id)
      .select('id, display_name, default_ai_model')
      .single()
    if (error) {
      console.error('Profile update failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not update profile.')
    }
    return sendJson(res, 200, { profile: { id: data.id, displayName: data.display_name, defaultAiModel: data.default_ai_model } })
  }

  if (path === '/api/accounts') {
    requireMethod(method, ['GET', 'POST'])
    if (method === 'GET') {
      const accounts = await listAccountRows(supabase, user.id)
      const tokens = await listActiveTokens(supabase, user.id)
      return sendJson(res, 200, {
        accounts: accounts.map((row: any) => ({ ...serializeAccount(row), connectorToken: tokens.get(row.id) ? serializeToken(tokens.get(row.id)) : null })),
      })
    }
    const body = await parseBody(accountCreateSchema, req)
    const loginMasked = body.loginMasked || (body.sourceLogin ? maskLogin(body.sourceLogin) : null)
    const { data, error } = await supabase
      .from('accounts')
      .insert({
        user_id: user.id,
        alias: body.alias,
        broker: body.broker ?? null,
        server: body.server ?? null,
        login_masked: loginMasked,
        source_login: body.sourceLogin ?? null,
        currency: body.currency,
      })
      .select('id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled, last_sync_at, created_at, updated_at')
      .single()
    if (error) {
      if ((error as any).code === '23505') throw new ApiError(409, 'DUPLICATE_ACCOUNT', 'An account with this server and login already exists.')
      console.error('Account create failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not create account.')
    }
    return sendJson(res, 201, { account: serializeAccount(data) })
  }

  const tokenMatch = /^\/api\/accounts\/([^/]+)\/connector-token$/.exec(path)
  if (tokenMatch) {
    requireMethod(method, ['POST', 'DELETE'])
    const accountId = tokenMatch[1]!
    const account = await fetchAccountForUser(supabase, user.id, accountId)
    const now = new Date().toISOString()
    if (method === 'DELETE') {
      const { data, error } = await supabase
        .from('connector_tokens')
        .update({ is_active: false, revoked_at: now })
        .eq('account_id', account.id)
        .eq('user_id', user.id)
        .eq('is_active', true)
        .select('id')
      if (error) {
        console.error('Connector token revoke failed:', error.message)
        throw new ApiError(500, 'DATABASE_ERROR', 'Could not revoke connector token.')
      }
      return sendJson(res, 200, { revoked: data?.length ?? 0 })
    }
    const body = await parseBody(connectorTokenSchema, req)
    const pepper = process.env.CONNECTOR_TOKEN_PEPPER
    if (!pepper) throw new ApiError(500, 'SERVER_NOT_CONFIGURED', 'Connector token hashing is not configured.')
    const { error: revokeError } = await supabase
      .from('connector_tokens')
      .update({ is_active: false, revoked_at: now })
      .eq('account_id', account.id)
      .eq('user_id', user.id)
      .eq('is_active', true)
    if (revokeError) {
      console.error('Previous token revoke failed:', revokeError.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not rotate connector token.')
    }
    const { token, prefix } = generateConnectorToken()
    const { data, error } = await supabase
      .from('connector_tokens')
      .insert({
        user_id: user.id,
        account_id: account.id,
        token_prefix: prefix,
        token_hash: hashConnectorToken(token, pepper),
        label: body.label ?? null,
      })
      .select('id, account_id, token_prefix, label, is_active, last_used_at, created_at, revoked_at')
      .single()
    if (error || !data) {
      console.error('Connector token insert failed:', error?.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not create connector token.')
    }
    return sendJson(res, 201, { token, connectorToken: serializeToken(data) })
  }

  const accountMatch = /^\/api\/accounts\/([^/]+)$/.exec(path)
  if (accountMatch) {
    requireMethod(method, ['PATCH'])
    const accountId = accountMatch[1]!
    await fetchAccountForUser(supabase, user.id, accountId)
    const body = await parseBody(accountPatchSchema, req)
    const { data, error } = await supabase
      .from('accounts')
      .update({
        ...(body.alias !== undefined ? { alias: body.alias } : {}),
        ...(body.broker !== undefined ? { broker: body.broker } : {}),
        ...(body.server !== undefined ? { server: body.server } : {}),
        ...(body.isEnabled !== undefined ? { is_enabled: body.isEnabled } : {}),
      })
      .eq('id', accountId)
      .eq('user_id', user.id)
      .select('id, user_id, alias, broker, server, login_masked, currency, platform, is_enabled, last_sync_at, created_at, updated_at')
      .single()
    if (error) {
      console.error('Account update failed:', error.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not update account.')
    }
    return sendJson(res, 200, { account: serializeAccount(data) })
  }

  if (path === '/api/dashboard/summary') {
    requireMethod(method, ['GET'])
    return handleDashboardSummary(req, res, supabase, user, url)
  }
  if (path === '/api/calendar') {
    requireMethod(method, ['GET'])
    return handleCalendar(res, supabase, user, url)
  }
  if (path === '/api/trades') {
    requireMethod(method, ['GET'])
    return handleTradesList(res, supabase, user, url)
  }
  const journalMatch = /^\/api\/trades\/([^/]+)\/journal$/.exec(path)
  if (journalMatch) {
    requireMethod(method, ['GET', 'PUT'])
    const positionId = journalMatch[1]!
    if (method === 'GET') {
      if (!isUuid(positionId)) throw new ApiError(404, 'NOT_FOUND', 'Trade not found.')
      const { data: position, error } = await supabase.from('positions').select('id, user_id').eq('id', positionId).eq('user_id', user.id).maybeSingle()
      if (error) throw new ApiError(500, 'DATABASE_ERROR', 'Could not load trade.')
      if (!position) throw new ApiError(404, 'NOT_FOUND', 'Trade not found.')
      const journals = await fetchJournalsByPositionIds(supabase, user.id, [positionId])
      return sendJson(res, 200, { journal: serializeJournal(journals.get(positionId) ?? null) })
    }
    return handleJournalPut(req, res, supabase, user, positionId)
  }
  const tradeMatch = /^\/api\/trades\/([^/]+)$/.exec(path)
  if (tradeMatch) {
    requireMethod(method, ['GET'])
    return handleTradeDetail(res, supabase, user, tradeMatch[1]!)
  }

  if (path === '/api/insights/models') {
    requireMethod(method, ['GET'])
    return handleInsightsModels(res)
  }
  if (path === '/api/insights/reports') {
    requireMethod(method, ['GET', 'POST'])
    if (method === 'GET') return handleInsightsList(res, supabase, user, url)
    return handleInsightsCreate(req, res, supabase, user)
  }
  const reportMatch = /^\/api\/insights\/reports\/([^/]+)$/.exec(path)
  if (reportMatch) {
    requireMethod(method, ['GET'])
    const reportId = reportMatch[1]!
    if (!isUuid(reportId)) throw new ApiError(404, 'NOT_FOUND', 'Report not found.')
    const { data, error } = await supabase
      .from('ai_reports')
      .select('id, account_ids, period_from, period_to, filters, model_id, prompt_version, report, coverage, usage, status, error_message, created_at')
      .eq('id', reportId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw new ApiError(500, 'DATABASE_ERROR', 'Could not load report.')
    if (!data) throw new ApiError(404, 'NOT_FOUND', 'Report not found.')
    return sendJson(res, 200, { report: serializeAiReport(data) })
  }

  if (path === '/api/sync/status') {
    requireMethod(method, ['GET'])
    return handleSyncStatus(res, supabase, user)
  }
  if (path === '/api/sync/backfill') {
    requireMethod(method, ['POST'])
    const body = await parseBody(backfillSchema, req)
    const account = await fetchAccountForUser(supabase, user.id, body.accountId)
    const range = resolveRange(body.from, body.to)
    if (!range.fromUtc || !range.toUtc || Date.parse(range.toUtc) <= Date.parse(range.fromUtc)) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Backfill range is invalid.')
    }
    const { data, error } = await supabase
      .from('sync_requests')
      .insert({
        user_id: user.id,
        account_id: account.id,
        range_from_utc: range.fromUtc,
        range_to_utc: range.toUtc,
      })
      .select('id, account_id, range_from_utc, range_to_utc, status, created_at')
      .single()
    if (error || !data) {
      console.error('Backfill request failed:', error?.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not create backfill request.')
    }
    return sendJson(res, 202, {
      request: {
        id: data.id,
        accountId: data.account_id,
        rangeFromUtc: data.range_from_utc,
        rangeToUtc: data.range_to_utc,
        status: data.status,
        createdAt: data.created_at,
      },
      message: 'Run the Windows connector with --backfill to process queued requests, or pass --from/--to for a manual range.',
    })
  }

  if (path === '/api/export') {
    requireMethod(method, ['GET'])
    return handleExport(res, supabase, user)
  }

  throw new ApiError(404, 'NOT_FOUND', 'API route not found.')
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    const url = requestUrl(req)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    const method = (req.method ?? 'GET').toUpperCase()

    if (path === '/api/health') {
      requireMethod(method, ['GET'])
      return sendJson(res, 200, { status: 'ok', service: 'tradskuy', time: new Date().toISOString() })
    }
    if (method === 'OPTIONS') return sendJson(res, 204, {})

    const supabase = createServiceClient()
    if (path.startsWith('/api/connector/')) {
      return await handleConnector(req, res, supabase, path, method)
    }
    const user = await requireUser(req, supabase)
    return await handleUserRoute(req, res, supabase, user, path, method, url)
  } catch (error) {
    const { status, body } = toErrorResponse(error)
    sendJson(res, status, body)
  }
}
