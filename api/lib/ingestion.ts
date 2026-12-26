import type { SupabaseClient } from '@supabase/supabase-js'
import type { z } from 'zod'
import { ApiError } from './errors'
import { fetchAllRows } from './db'
import { decimalString, dec } from './money'
import { isTradeDeal, reconstructPositions, type SourceDeal } from './reconciliation'
import { syncBatchSchema, type syncCompleteSchema } from './validation'

type BatchInput = z.infer<typeof syncBatchSchema>
type CompleteInput = z.infer<typeof syncCompleteSchema>

export interface BatchResult {
  batchId: string
  syncRunId: string
  status: 'COMPLETED'
  received: number
  inserted: number
  updated: number
  ignored: number
  rejected: number
  positionsReconciled: number
  idempotent?: boolean
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

function dedupeBy<T extends { sourceTicket: string }>(items: T[]): { rows: T[]; duplicates: number } {
  const map = new Map<string, T>()
  let duplicates = 0
  for (const item of items) {
    if (map.has(item.sourceTicket)) duplicates += 1
    map.set(item.sourceTicket, item)
  }
  return { rows: [...map.values()], duplicates }
}

async function existingTickets(supabase: SupabaseClient, table: 'deals' | 'orders', accountId: string, tickets: string[]): Promise<Set<string>> {
  const found = new Set<string>()
  for (const chunk of chunks(tickets, 100)) {
    const { data, error } = await supabase
      .from(table)
      .select('source_ticket')
      .eq('account_id', accountId)
      .in('source_ticket', chunk)
    if (error) {
      console.error(`Existing ${table} lookup failed:`, error.message)
      throw new ApiError(500, 'DATABASE_ERROR', `Could not inspect existing ${table}.`)
    }
    for (const row of data ?? []) found.add(String((row as any).source_ticket))
  }
  return found
}

export async function ingestBatch(
  supabase: SupabaseClient,
  identity: { userId: string; accountId: string },
  payload: BatchInput,
): Promise<BatchResult> {
  if (payload.accountExternalKey.toLowerCase() !== identity.accountId.toLowerCase()) {
    throw new ApiError(403, 'CONNECTOR_SCOPE_DENIED', 'Connector token is not scoped to this account.')
  }
  if (Date.parse(payload.range.toUtc) < Date.parse(payload.range.fromUtc)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Sync range is invalid.')
  }

  const { data: account, error: accountError } = await supabase
    .from('accounts')
    .select('id, user_id, currency')
    .eq('id', identity.accountId)
    .maybeSingle()
  if (accountError) {
    console.error('Account lookup failed during ingestion:', accountError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not resolve the connector account.')
  }
  if (!account || account.user_id !== identity.userId) {
    throw new ApiError(403, 'CONNECTOR_SCOPE_DENIED', 'Connector account is not available.')
  }

  const { data: existingBatch, error: batchLookupError } = await supabase
    .from('sync_batches')
    .select('status, result')
    .eq('account_id', identity.accountId)
    .eq('batch_id', payload.batchId)
    .maybeSingle()
  if (batchLookupError) {
    console.error('Batch lookup failed:', batchLookupError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not inspect sync batch state.')
  }
  if (existingBatch?.status === 'COMPLETED' && existingBatch.result) {
    return { ...(existingBatch.result as BatchResult), idempotent: true }
  }

  const now = new Date().toISOString()
  const { data: existingRun, error: runLookupError } = await supabase
    .from('sync_runs')
    .select('id, user_id, account_id, received_count, inserted_count, updated_count, ignored_count, error_count')
    .eq('id', payload.syncRunId)
    .maybeSingle()
  if (runLookupError) {
    console.error('Sync run lookup failed:', runLookupError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not inspect the sync run.')
  }
  if (existingRun && (existingRun.user_id !== identity.userId || existingRun.account_id !== identity.accountId)) {
    throw new ApiError(403, 'CONNECTOR_SCOPE_DENIED', 'Sync run belongs to a different account.')
  }
  if (!existingRun) {
    const { error: runInsertError } = await supabase.from('sync_runs').insert({
      id: payload.syncRunId,
      user_id: identity.userId,
      account_id: identity.accountId,
      started_at: now,
      status: 'RUNNING',
      sync_mode: payload.syncMode,
      range_from_utc: payload.range.fromUtc,
      range_to_utc: payload.range.toUtc,
    })
    if (runInsertError && (runInsertError as any).code !== '23505') {
      console.error('Sync run insert failed:', runInsertError.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not create the sync run.')
    }
  }

  const { error: batchUpsertError } = await supabase.from('sync_batches').upsert(
    {
      user_id: identity.userId,
      account_id: identity.accountId,
      sync_run_id: payload.syncRunId,
      batch_id: payload.batchId,
      status: 'RUNNING',
      updated_at: now,
    },
    { onConflict: 'account_id,batch_id' },
  )
  if (batchUpsertError) {
    console.error('Batch upsert failed:', batchUpsertError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not record the sync batch.')
  }

  try {
    const dedupedDeals = dedupeBy(payload.deals)
    const dedupedOrders = dedupeBy(payload.orders)
    const ignored = dedupedDeals.duplicates + dedupedOrders.duplicates
    const received =
      payload.deals.length + payload.orders.length + payload.openPositions.length + (payload.accountSnapshot ? 1 : 0)

    const existingDealTickets = await existingTickets(supabase, 'deals', identity.accountId, dedupedDeals.rows.map((d) => d.sourceTicket))
    const existingOrderTickets = await existingTickets(supabase, 'orders', identity.accountId, dedupedOrders.rows.map((o) => o.sourceTicket))
    const inserted = dedupedDeals.rows.filter((d) => !existingDealTickets.has(d.sourceTicket)).length +
      dedupedOrders.rows.filter((o) => !existingOrderTickets.has(o.sourceTicket)).length
    const updated = dedupedDeals.rows.filter((d) => existingDealTickets.has(d.sourceTicket)).length +
      dedupedOrders.rows.filter((o) => existingOrderTickets.has(o.sourceTicket)).length

    const dealRows = dedupedDeals.rows.map((deal) => ({
      user_id: identity.userId,
      account_id: identity.accountId,
      source_ticket: deal.sourceTicket,
      position_identifier: deal.positionIdentifier,
      order_ticket: deal.orderTicket,
      time_utc: deal.timeUtc,
      symbol: deal.symbol ?? null,
      deal_type: deal.dealType,
      entry_type: deal.entryType,
      volume: deal.volume ?? null,
      price: deal.price ?? null,
      profit: deal.profit,
      commission: deal.commission,
      swap: deal.swap,
      fee: deal.fee,
      currency: deal.currency ?? account.currency ?? null,
      raw_payload: deal.rawPayload ?? {},
    }))
    for (const chunk of chunks(dealRows, 500)) {
      const { error } = await supabase.from('deals').upsert(chunk, { onConflict: 'account_id,source_ticket' })
      if (error) throw new Error(`Deal upsert failed: ${error.message}`)
    }

    const orderRows = dedupedOrders.rows.map((order) => ({
      user_id: identity.userId,
      account_id: identity.accountId,
      source_ticket: order.sourceTicket,
      position_identifier: order.positionIdentifier,
      order_type: order.orderType ?? null,
      state: order.state ?? null,
      symbol: order.symbol ?? null,
      volume_initial: order.volumeInitial ?? null,
      volume_current: order.volumeCurrent ?? null,
      price_open: order.priceOpen ?? null,
      sl: order.sl ?? null,
      tp: order.tp ?? null,
      time_setup_utc: order.timeSetupUtc ?? null,
      time_done_utc: order.timeDoneUtc ?? null,
      raw_payload: order.rawPayload ?? {},
    }))
    for (const chunk of chunks(orderRows, 500)) {
      const { error } = await supabase.from('orders').upsert(chunk, { onConflict: 'account_id,source_ticket' })
      if (error) throw new Error(`Order upsert failed: ${error.message}`)
    }

    const toSourceDeal = (deal: BatchInput['deals'][number]): SourceDeal => ({
      source_ticket: deal.sourceTicket,
      position_identifier: deal.positionIdentifier,
      order_ticket: deal.orderTicket,
      time_utc: deal.timeUtc,
      symbol: deal.symbol ?? null,
      deal_type: deal.dealType,
      entry_type: deal.entryType,
      volume: deal.volume ?? null,
      price: deal.price ?? null,
      profit: deal.profit,
      commission: deal.commission,
      swap: deal.swap,
      fee: deal.fee,
      currency: deal.currency ?? null,
    })

    const balanceEventRows = dedupedDeals.rows
      .filter((deal) => !isTradeDeal(toSourceDeal(deal)))
      .map((deal) => ({
        user_id: identity.userId,
        account_id: identity.accountId,
        source_ticket: deal.sourceTicket,
        event_type: deal.dealType,
        amount: decimalString(dec(deal.profit).plus(dec(deal.commission)).plus(dec(deal.swap)).plus(dec(deal.fee))),
        time_utc: deal.timeUtc,
        currency: deal.currency ?? account.currency ?? null,
        raw_payload: deal.rawPayload ?? {},
      }))
    for (const chunk of chunks(balanceEventRows, 500)) {
      const { error } = await supabase.from('account_events').upsert(chunk, { onConflict: 'account_id,source_ticket' })
      if (error) throw new Error(`Account event upsert failed: ${error.message}`)
    }

    if (payload.accountSnapshot) {
      const snapshot = payload.accountSnapshot
      const { error } = await supabase.from('account_snapshots').insert({
        user_id: identity.userId,
        account_id: identity.accountId,
        captured_at_utc: snapshot.capturedAtUtc,
        currency: snapshot.currency,
        balance: snapshot.balance,
        equity: snapshot.equity,
        margin: snapshot.margin,
        free_margin: snapshot.freeMargin,
        floating_pnl: snapshot.floatingPnl,
        raw_payload: { openPositions: payload.openPositions },
      })
      if (error) throw new Error(`Account snapshot insert failed: ${error.message}`)
    }

    const touched = [
      ...new Set(
        dedupedDeals.rows
          .filter((deal) => isTradeDeal(toSourceDeal(deal)))
          .map((deal) => String(deal.positionIdentifier)),
      ),
    ]

    let positionsReconciled = 0
    if (touched.length > 0) {
      const allDeals: SourceDeal[] = []
      for (const idChunk of chunks(touched, 100)) {
        const rows = await fetchAllRows<any>((from, to) =>
          supabase
            .from('deals')
            .select('source_ticket, position_identifier, time_utc, symbol, deal_type, entry_type, volume, price, profit, commission, swap, fee, currency')
            .eq('account_id', identity.accountId)
            .in('position_identifier', idChunk)
            .order('time_utc', { ascending: true })
            .order('source_ticket', { ascending: true })
            .range(from, to),
        )
        for (const row of rows) {
          allDeals.push({
            source_ticket: String(row.source_ticket),
            position_identifier: row.position_identifier !== null ? String(row.position_identifier) : null,
            time_utc: row.time_utc,
            symbol: row.symbol,
            deal_type: row.deal_type ?? '',
            entry_type: row.entry_type ?? '',
            volume: row.volume,
            price: row.price,
            profit: row.profit,
            commission: row.commission,
            swap: row.swap,
            fee: row.fee,
            currency: row.currency,
          })
        }
      }

      const touchedSet = new Set(touched)
      const reconstructed = reconstructPositions(allDeals).filter((p) => touchedSet.has(p.source_position_id))
      const positionRows = reconstructed.map((p) => ({
        user_id: identity.userId,
        account_id: identity.accountId,
        source_position_id: p.source_position_id,
        symbol: p.symbol,
        side: p.side,
        opened_at_utc: p.opened_at_utc,
        closed_at_utc: p.closed_at_utc,
        status: p.status,
        initial_volume: p.initial_volume,
        closed_volume: p.closed_volume,
        remaining_volume: p.remaining_volume,
        average_entry_price: p.average_entry_price,
        average_exit_price: p.average_exit_price,
        gross_profit: p.gross_profit,
        commission: p.commission,
        swap: p.swap,
        fee: p.fee,
        net_realized_pnl: p.net_realized_pnl,
        currency: p.currency ?? account.currency ?? null,
        duration_seconds: p.duration_seconds,
        source_updated_at: p.source_updated_at,
      }))
      for (const chunk of chunks(positionRows, 500)) {
        const { error } = await supabase.from('positions').upsert(chunk, { onConflict: 'account_id,source_position_id' })
        if (error) throw new Error(`Position upsert failed: ${error.message}`)
      }
      positionsReconciled = reconstructed.length

      if (reconstructed.length > 0) {
        const { data: savedPositions, error: savedPositionsError } = await supabase
          .from('positions')
          .select('id, source_position_id')
          .eq('account_id', identity.accountId)
          .in('source_position_id', reconstructed.map((p) => p.source_position_id))
        if (savedPositionsError) throw new Error(`Saved position lookup failed: ${savedPositionsError.message}`)
        const positionIdBySource = new Map<string, string>()
        for (const row of savedPositions ?? []) positionIdBySource.set(String(row.source_position_id), row.id)

        const linkedDealIdsByPosition = new Map<string, string[]>()
        for (const idChunk of chunks(touched, 100)) {
          const { data: dealIds, error: dealIdError } = await supabase
            .from('deals')
            .select('id, position_identifier')
            .eq('account_id', identity.accountId)
            .in('position_identifier', idChunk)
          if (dealIdError) throw new Error(`Deal id lookup failed: ${dealIdError.message}`)
          for (const row of dealIds ?? []) {
            const key = String(row.position_identifier)
            const list = linkedDealIdsByPosition.get(key) ?? []
            list.push(row.id)
            linkedDealIdsByPosition.set(key, list)
          }
        }
        const links = savedPositions.flatMap((row: any) => {
          const sourceId = String(row.source_position_id)
          return (linkedDealIdsByPosition.get(sourceId) ?? []).map((dealId) => ({
            position_id: row.id,
            deal_id: dealId,
            user_id: identity.userId,
          }))
        })
        for (const chunk of chunks(links, 500)) {
          const { error } = await supabase.from('position_deals').upsert(chunk, { onConflict: 'position_id,deal_id', ignoreDuplicates: true })
          if (error) throw new Error(`Position deal link failed: ${error.message}`)
        }
      }
    }

    const result: BatchResult = {
      batchId: payload.batchId,
      syncRunId: payload.syncRunId,
      status: 'COMPLETED',
      received,
      inserted,
      updated,
      ignored,
      rejected: 0,
      positionsReconciled,
    }

    const { error: batchCompleteError } = await supabase
      .from('sync_batches')
      .update({ status: 'COMPLETED', result, error_summary: null })
      .eq('account_id', identity.accountId)
      .eq('batch_id', payload.batchId)
    if (batchCompleteError) throw new Error(`Batch completion update failed: ${batchCompleteError.message}`)

    const runCounts = existingRun
      ? {
          received_count: existingRun.received_count + received,
          inserted_count: existingRun.inserted_count + inserted,
          updated_count: existingRun.updated_count + updated,
          ignored_count: existingRun.ignored_count + ignored,
        }
      : {
          received_count: received,
          inserted_count: inserted,
          updated_count: updated,
          ignored_count: ignored,
        }
    // Counts only advance when this batch first completes; retries return the cached result above.
    const { error: runUpdateError } = await supabase
      .from('sync_runs')
      .update(runCounts)
      .eq('id', payload.syncRunId)
      .eq('user_id', identity.userId)
    if (runUpdateError) throw new Error(`Sync run count update failed: ${runUpdateError.message}`)

    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown ingestion failure'
    await supabase
      .from('sync_batches')
      .update({ status: 'FAILED', error_summary: message.slice(0, 4000) })
      .eq('account_id', identity.accountId)
      .eq('batch_id', payload.batchId)
    console.error('Sync batch failed:', message)
    throw new ApiError(500, 'INGESTION_FAILED', 'The sync batch could not be committed.', { retryable: true })
  }
}

export async function completeSync(
  supabase: SupabaseClient,
  identity: { userId: string; accountId: string },
  payload: CompleteInput,
) {
  const { data: run, error } = await supabase
    .from('sync_runs')
    .select('id, user_id, account_id')
    .eq('id', payload.syncRunId)
    .maybeSingle()
  if (error) {
    console.error('Sync run lookup failed:', error.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not load the sync run.')
  }
  if (!run || run.user_id !== identity.userId || run.account_id !== identity.accountId) {
    throw new ApiError(404, 'NOT_FOUND', 'Sync run not found.')
  }

  const now = new Date().toISOString()
  const update: Record<string, unknown> = {
    status: payload.status,
    finished_at: now,
    error_summary: payload.errorSummary ?? null,
    last_cursor: payload.finalCursor ?? null,
  }
  if (payload.receivedCount !== undefined) update.received_count = payload.receivedCount
  if (payload.insertedCount !== undefined) update.inserted_count = payload.insertedCount
  if (payload.updatedCount !== undefined) update.updated_count = payload.updatedCount
  if (payload.ignoredCount !== undefined) update.ignored_count = payload.ignoredCount
  if (payload.errorCount !== undefined) update.error_count = payload.errorCount

  const { error: runError } = await supabase.from('sync_runs').update(update).eq('id', payload.syncRunId)
  if (runError) {
    console.error('Sync run completion failed:', runError.message)
    throw new ApiError(500, 'DATABASE_ERROR', 'Could not complete the sync run.')
  }

  if (payload.status === 'COMPLETED') {
    if (payload.finalCursor) {
      const { error: cursorError } = await supabase.from('sync_cursors').upsert(
        {
          account_id: identity.accountId,
          user_id: identity.userId,
          cursor: payload.finalCursor,
          last_successful_sync_at: now,
          updated_at: now,
        },
        { onConflict: 'account_id' },
      )
      if (cursorError) {
        console.error('Sync cursor update failed:', cursorError.message)
        throw new ApiError(500, 'DATABASE_ERROR', 'Could not advance the sync cursor.')
      }
    } else {
      const { error: cursorLookupError } = await supabase
        .from('sync_cursors')
        .select('account_id')
        .eq('account_id', identity.accountId)
        .maybeSingle()
      if (cursorLookupError) {
        console.error('Sync cursor lookup failed:', cursorLookupError.message)
        throw new ApiError(500, 'DATABASE_ERROR', 'Could not inspect the sync cursor.')
      }
      if (!cursorLookupError) {
        const { error: ensureError } = await supabase
          .from('sync_cursors')
          .upsert(
            {
              account_id: identity.accountId,
              user_id: identity.userId,
              cursor: null,
              last_successful_sync_at: null,
              updated_at: now,
            },
            { onConflict: 'account_id', ignoreDuplicates: true },
          )
        if (ensureError) {
          console.error('Sync cursor ensure failed:', ensureError.message)
          throw new ApiError(500, 'DATABASE_ERROR', 'Could not initialize the sync cursor.')
        }
      }
    }
    const { error: accountError } = await supabase
      .from('accounts')
      .update({ last_sync_at: now })
      .eq('id', identity.accountId)
      .eq('user_id', identity.userId)
    if (accountError) {
      console.error('Account sync timestamp update failed:', accountError.message)
      throw new ApiError(500, 'DATABASE_ERROR', 'Could not update account sync status.')
    }
  }

  return { syncRunId: payload.syncRunId, status: payload.status, cursorAdvanced: payload.status === 'COMPLETED' && Boolean(payload.finalCursor) }
}
