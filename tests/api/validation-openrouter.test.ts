import { describe, expect, it } from 'vitest'
import {
  accountCreateSchema,
  dealSchema,
  insightRequestSchema,
  journalPutSchema,
  parseWithSchema,
  syncBatchSchema,
  ValidationError,
} from '../../api/lib/validation'
import { parseAiReport, getModelsConfig, requestOpenRouterReview, type AnalysisContext } from '../../api/lib/openrouter'
import { generateConnectorToken, hashConnectorToken, maskLogin, normalizeTag, tagDisplayName } from '../../api/lib/tokens'

describe('validation', () => {
  it('normalizes deal numeric fields to strings', () => {
    const parsed = parseWithSchema(dealSchema, {
      sourceTicket: 123,
      positionIdentifier: 456,
      timeUtc: '2026-12-01T00:00:00Z',
      dealType: 'BUY',
      entryType: 'IN',
      volume: 0.5,
      price: '2000.50',
      profit: 12.5,
    })
    expect(parsed.sourceTicket).toBe('123')
    expect(parsed.positionIdentifier).toBe('456')
    expect(parsed.volume).toBe('0.5')
    expect(parsed.profit).toBe('12.5')
    expect(parsed.commission).toBe('0')
  })

  it('rejects invalid input with details', () => {
    try {
      parseWithSchema(accountCreateSchema, { alias: '', currency: 'US' })
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError)
      expect((error as ValidationError).details).toBeTruthy()
    }
  })

  it('validates journal payload limits', () => {
    expect(parseWithSchema(journalPutSchema, { entryReason: 'plan', tags: ['MSNR'] }).tags).toEqual(['MSNR'])
    expect(() => parseWithSchema(journalPutSchema, { tags: Array.from({ length: 31 }, (_, i) => `t${i}`) })).toThrow()
  })

  it('rejects reversed insight and sync ranges', () => {
    expect(() => parseWithSchema(insightRequestSchema, { from: '2026-12-10', to: '2026-12-01' })).toThrow()
    expect(() =>
      parseWithSchema(syncBatchSchema, {
        syncRunId: '00000000-0000-4000-8000-000000000000',
        batchId: 'b1',
        accountExternalKey: 'acc',
        range: { fromUtc: '2026-12-02T00:00:00Z', toUtc: '2026-12-01T00:00:00Z' },
      }),
    ).toThrow()
  })
})

describe('openrouter review', () => {
  const context: AnalysisContext = {
    period: { from: '2026-12-01', to: '2026-12-24', timezone: 'Asia/Makassar' },
    scope: { accountIds: [], symbols: [], tags: [], currency: 'USD' },
    metrics: {
      currency: 'USD',
      mixedCurrency: false,
      totalTrades: 1,
      winningTrades: 1,
      losingTrades: 0,
      breakevenTrades: 0,
      winRate: '100.00',
      winRatePolicy: 'wins / all closed trades (breakeven included in denominator)',
      profitFactor: null,
      netPnl: '10.00',
      maxDrawdown: { available: false, value: null, convention: 'cumulative_realized_pnl' },
    },
    coverage: {
      totalClosedTrades: 1,
      tradesWithReason: 0,
      tradesMissingReason: 1,
      tradesWithEvaluation: 0,
      tradesWithSetupTags: 0,
      journalIncluded: true,
    },
    bySymbol: [],
    bySetupTag: [],
    bySession: [],
    journalEntries: [],
    groundingNotes: ['Missing reasons.'],
  }

  it('parses valid JSON and fenced JSON', () => {
    const raw = JSON.stringify({
      overview: 'One trade.',
      whatWorked: 'Followed plan.',
      whatToReview: 'No notes.',
      dataQuality: 'Missing context.',
      reflectionPrompts: ['What was the exit plan?'],
    })
    expect(parseAiReport(raw).overview).toBe('One trade.')
    expect(parseAiReport('```json\n' + raw + '\n```').overview).toBe('One trade.')
  })

  it('rejects malformed or missing sections', () => {
    expect(() => parseAiReport('not json')).toThrow()
    expect(() => parseAiReport(JSON.stringify({ overview: 'x' }))).toThrow()
  })

  it('builds allowed model list with default included', () => {
    expect(getModelsConfig({ OPENROUTER_DEFAULT_MODEL: 'a/b', OPENROUTER_ALLOWED_MODELS: 'c/d, a/b' })).toEqual({
      defaultModel: 'a/b',
      allowedModels: ['a/b', 'c/d'],
    })
  })

  it('calls provider and validates output', async () => {
    let capturedBody = ''
    const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      capturedBody = String(init?.body)
      return new Response(
        JSON.stringify({
          model: 'test/model',
          usage: { total_tokens: 100 },
          choices: [
            {
              message: {
                content: JSON.stringify({
                  overview: 'Overview',
                  whatWorked: 'Worked',
                  whatToReview: 'Review',
                  dataQuality: 'Data',
                  reflectionPrompts: ['Prompt'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }) as typeof fetch

    const result = await requestOpenRouterReview({ apiKey: 'secret', model: 'test/model', context, fetchImpl: fakeFetch })
    expect(result.report.overview).toBe('Overview')
    expect(result.model).toBe('test/model')
    expect(result.usage).toEqual({ total_tokens: 100 })
    expect(JSON.parse(capturedBody).model).toBe('test/model')
  })

  it('maps 429 to retryable quota error', async () => {
    const fakeFetch = (async () => new Response('{}', { status: 429 })) as typeof fetch
    await expect(requestOpenRouterReview({ apiKey: 'k', model: 'm', context, fetchImpl: fakeFetch })).rejects.toMatchObject({
      status: 503,
      code: 'AI_QUOTA_EXCEEDED',
      retryable: true,
    })
  })
})

describe('token helpers', () => {
  it('hashes tokens deterministically and requires pepper', () => {
    const { token, prefix } = generateConnectorToken()
    expect(token.startsWith('tsk_')).toBe(true)
    expect(prefix).toHaveLength(12)
    expect(hashConnectorToken(token, 'p')).toBe(hashConnectorToken(token, 'p'))
    expect(hashConnectorToken(token, 'p')).not.toBe(hashConnectorToken(token, 'q'))
    expect(() => hashConnectorToken(token, '')).toThrow()
  })

  it('masks logins and normalizes tags', () => {
    expect(maskLogin('12345678')).toBe('******78')
    expect(maskLogin('12')).toBe('**')
    expect(normalizeTag('  Supply   Zone ')).toBe('supply zone')
    expect(tagDisplayName('  Supply   Zone ')).toBe('Supply Zone')
  })
})
