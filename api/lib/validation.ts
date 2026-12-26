import { z } from 'zod'

const timestamp = z.string().refine((value) => !Number.isNaN(Date.parse(value)), 'Invalid timestamp')

const numericLike = z
  .union([z.string().regex(/^-?\d+(\.\d+)?$/, 'Must be a decimal number'), z.number().finite()])
  .transform((value) => String(value))

const ticketLike = z
  .union([z.string().regex(/^\d+$/, 'Ticket must contain digits'), z.number().int().nonnegative()])
  .transform((value) => String(value))

const optionalTicket = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative(), z.null()])
  .optional()
  .transform((value) => (value === null || value === undefined ? null : String(value)))

export const accountCreateSchema = z.object({
  alias: z.string().trim().min(1).max(80),
  broker: z.string().trim().max(80).optional().nullable(),
  server: z.string().trim().max(120).optional().nullable(),
  currency: z.string().trim().length(3).transform((v) => v.toUpperCase()),
  sourceLogin: z.string().trim().regex(/^\d{2,20}$/).optional().nullable(),
  loginMasked: z.string().trim().max(40).optional().nullable(),
})

export const accountPatchSchema = z
  .object({
    alias: z.string().trim().min(1).max(80).optional(),
    broker: z.string().trim().max(80).optional().nullable(),
    server: z.string().trim().max(120).optional().nullable(),
    isEnabled: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required')

export const profilePatchSchema = z
  .object({
    displayName: z.string().trim().max(100).optional().nullable(),
    defaultAiModel: z.string().trim().min(1).max(120).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, 'At least one field is required')

export const connectorTokenSchema = z.object({
  label: z.string().trim().max(80).optional(),
})

export const journalPutSchema = z.object({
  entryReason: z.string().max(20000).optional().nullable(),
  evaluation: z.string().max(20000).optional().nullable(),
  sessionLabel: z.string().max(80).optional().nullable(),
  mistakeNotes: z.string().max(20000).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
})

export const dealSchema = z.object({
  sourceTicket: ticketLike,
  positionIdentifier: optionalTicket,
  orderTicket: optionalTicket,
  timeUtc: timestamp,
  symbol: z.string().max(40).optional().nullable(),
  dealType: z.string().min(1).max(40),
  entryType: z.string().min(1).max(20),
  volume: numericLike.optional().nullable(),
  price: numericLike.optional().nullable(),
  profit: numericLike.optional().default('0'),
  commission: numericLike.optional().default('0'),
  swap: numericLike.optional().default('0'),
  fee: numericLike.optional().default('0'),
  currency: z.string().max(10).optional().nullable(),
  rawPayload: z.record(z.string(), z.unknown()).optional().default({}),
})

export const orderSchema = z.object({
  sourceTicket: ticketLike,
  positionIdentifier: optionalTicket,
  orderType: z.string().max(40).optional().nullable(),
  state: z.string().max(40).optional().nullable(),
  symbol: z.string().max(40).optional().nullable(),
  volumeInitial: numericLike.optional().nullable(),
  volumeCurrent: numericLike.optional().nullable(),
  priceOpen: numericLike.optional().nullable(),
  sl: numericLike.optional().nullable(),
  tp: numericLike.optional().nullable(),
  timeSetupUtc: timestamp.optional().nullable(),
  timeDoneUtc: timestamp.optional().nullable(),
  rawPayload: z.record(z.string(), z.unknown()).optional().default({}),
})

export const openPositionSchema = z
  .object({
    sourceTicket: ticketLike,
    symbol: z.string().max(40).optional().nullable(),
    side: z.string().max(10).optional().nullable(),
    volume: numericLike.optional().nullable(),
    priceOpen: numericLike.optional().nullable(),
    priceCurrent: numericLike.optional().nullable(),
    sl: numericLike.optional().nullable(),
    tp: numericLike.optional().nullable(),
    timeUtc: timestamp.optional().nullable(),
    profit: numericLike.optional().nullable(),
    swap: numericLike.optional().nullable(),
  })
  .passthrough()

export const accountSnapshotSchema = z.object({
  capturedAtUtc: timestamp,
  currency: z.string().max(10),
  balance: numericLike,
  equity: numericLike,
  margin: numericLike,
  freeMargin: numericLike,
  floatingPnl: numericLike,
})

export const syncBatchSchema = z
  .object({
    syncRunId: z.string().uuid(),
    batchId: z.string().min(1).max(200),
    accountExternalKey: z.string().min(1).max(100),
    range: z.object({ fromUtc: timestamp, toUtc: timestamp }),
    cursorCandidate: z.string().max(500).optional().nullable(),
    syncMode: z.enum(['INITIAL', 'INCREMENTAL', 'BACKFILL']).optional().default('INCREMENTAL'),
    accountSnapshot: accountSnapshotSchema.optional().nullable(),
    orders: z.array(orderSchema).max(500).default([]),
    deals: z.array(dealSchema).max(2000).default([]),
    openPositions: z.array(openPositionSchema).max(500).default([]),
  })
  .refine((value) => Date.parse(value.range.toUtc) >= Date.parse(value.range.fromUtc), {
    message: 'range.toUtc must not be earlier than range.fromUtc',
    path: ['range'],
  })

export const syncCompleteSchema = z.object({
  syncRunId: z.string().uuid(),
  status: z.enum(['COMPLETED', 'FAILED']),
  finalCursor: z.string().max(500).optional().nullable(),
  errorSummary: z.string().max(4000).optional().nullable(),
  receivedCount: z.number().int().nonnegative().optional(),
  insertedCount: z.number().int().nonnegative().optional(),
  updatedCount: z.number().int().nonnegative().optional(),
  ignoredCount: z.number().int().nonnegative().optional(),
  errorCount: z.number().int().nonnegative().optional(),
})

export const backfillSchema = z
  .object({
    accountId: z.string().uuid(),
    from: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid from date'),
    to: z.string().refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid to date'),
  })
  .refine((value) => Date.parse(value.to) >= Date.parse(value.from), 'to must not be earlier than from')

export const insightRequestSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    accountIds: z.array(z.string().uuid()).max(20).optional().default([]),
    symbols: z.array(z.string().trim().min(1).max(40)).max(50).optional().default([]),
    tags: z.array(z.string().trim().min(1).max(50)).max(30).optional().default([]),
    includeJournal: z.boolean().optional().default(true),
    model: z.string().trim().min(1).max(120).optional(),
  })
  .refine((value) => value.to >= value.from, 'to must not be earlier than from')

export function formatZodError(error: z.ZodError) {
  return error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }))
}

export function parseWithSchema<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new ValidationError(formatZodError(result.error))
  }
  return result.data
}

export class ValidationError extends Error {
  details: unknown
  constructor(details: unknown) {
    super('The request payload is invalid.')
    this.name = 'ValidationError'
    this.details = details
  }
}
