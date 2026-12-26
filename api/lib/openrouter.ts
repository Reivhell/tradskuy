import { z } from 'zod'
import { ApiError } from './errors'
import type { MetricsResult } from './metrics'

export const AI_PROMPT_VERSION = 'tradskuy-review-v1'

export const aiReportSchema = z.object({
  overview: z.string().trim().min(1).max(8000),
  whatWorked: z.string().trim().min(1).max(12000),
  whatToReview: z.string().trim().min(1).max(12000),
  dataQuality: z.string().trim().min(1).max(8000),
  reflectionPrompts: z.array(z.string().trim().min(1).max(500)).min(1).max(10),
})

export type AiReport = z.infer<typeof aiReportSchema>

export interface AnalysisContext {
  period: { from: string; to: string; timezone: 'Asia/Makassar' }
  scope: {
    accountIds: string[]
    symbols: string[]
    tags: string[]
    currency: string | null
  }
  metrics: MetricsResult
  coverage: {
    totalClosedTrades: number
    tradesWithReason: number
    tradesMissingReason: number
    tradesWithEvaluation: number
    tradesWithSetupTags: number
    journalIncluded: boolean
  }
  bySymbol: Array<{ symbol: string; tradeCount: number; netPnl: string; winRate: string | null }>
  bySetupTag: Array<{ tag: string; tradeCount: number; netPnl: string; winRate: string | null }>
  bySession: Array<{ session: string; tradeCount: number; netPnl: string; winRate: string | null }>
  journalEntries: Array<{
    positionId: string
    symbol: string
    side: string
    closedAt: string | null
    netPnl: string
    entryReason: string | null
    evaluation: string | null
    sessionLabel: string | null
    tags: string[]
  }>
  groundingNotes: string[]
}

export function buildMessages(context: AnalysisContext) {
  const system = [
    'You are the optional review assistant inside Tradskuy, a private MT5 trading journal.',
    'You explain only the backend-supplied metrics and journal notes. You never calculate or change source metrics.',
    'Never invent an entry reason, setup, emotion, rule violation, market condition, or journal entry.',
    'If journal evidence is missing or a sample is small, say so plainly and mark conclusions as tentative.',
    'Do not present correlation as causation and do not claim a setup is statistically superior from a small sample.',
    'Reference the metric values exactly as supplied. Do not create new setup tags.',
    'Return only valid JSON matching this schema: {"overview": string, "whatWorked": string, "whatToReview": string, "dataQuality": string, "reflectionPrompts": string[]}.',
  ].join(' ')

  const user = [
    'Create an evidence-grounded review for the selected period and scope below.',
    'The JSON object is the complete allowed evidence. Do not add facts beyond it.',
    JSON.stringify(context),
  ].join('\n\n')

  return [
    { role: 'system' as const, content: system },
    { role: 'user' as const, content: user },
  ]
}

export class AiOutputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AiOutputError'
  }
}

export function parseAiReport(content: string): AiReport {
  let text = content.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text)
  if (fence?.[1]) text = fence[1].trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new AiOutputError('Model output was not valid JSON.')
  }
  const result = aiReportSchema.safeParse(parsed)
  if (!result.success) {
    throw new AiOutputError('Model output did not match the required review schema.')
  }
  return result.data
}

export interface ModelsConfig {
  defaultModel: string
  allowedModels: string[]
}

export function getModelsConfig(env: Record<string, string | undefined>): ModelsConfig {
  const defaultModel = env.OPENROUTER_DEFAULT_MODEL?.trim() || 'openrouter/auto'
  const fromEnv = (env.OPENROUTER_ALLOWED_MODELS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  const allowedModels = [...new Set([defaultModel, ...fromEnv])]
  return { defaultModel, allowedModels }
}

export interface OpenRouterResult {
  report: AiReport
  model: string
  usage: Record<string, unknown>
  rawContentLength: number
}

export async function requestOpenRouterReview(options: {
  apiKey: string
  model: string
  context: AnalysisContext
  fetchImpl?: typeof fetch
  timeoutMs?: number
}): Promise<OpenRouterResult> {
  const fetchImpl = options.fetchImpl ?? fetch
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000)
  let response: Response
  try {
    response = await fetchImpl('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://tradskuy.vercel.app',
        'X-Title': 'Tradskuy',
      },
      body: JSON.stringify({
        model: options.model,
        messages: buildMessages(options.context),
        temperature: 0.2,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timeout)
    const aborted = error instanceof Error && error.name === 'AbortError'
    throw new ApiError(503, aborted ? 'AI_TIMEOUT' : 'AI_UNAVAILABLE', aborted ? 'The AI provider timed out.' : 'The AI provider is unavailable.', {
      retryable: true,
    })
  }
  clearTimeout(timeout)

  if (response.status === 429) {
    throw new ApiError(503, 'AI_QUOTA_EXCEEDED', 'The AI provider rate limit or quota was reached. Try again later.', { retryable: true })
  }
  if (!response.ok) {
    throw new ApiError(503, 'AI_UNAVAILABLE', `The AI provider returned an error (${response.status}).`, { retryable: response.status >= 500 })
  }

  let data: any
  try {
    data = await response.json()
  } catch {
    throw new ApiError(502, 'AI_INVALID_OUTPUT', 'The AI provider returned an unreadable response.')
  }
  const content = data?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || content.trim() === '') {
    throw new ApiError(502, 'AI_INVALID_OUTPUT', 'The AI provider returned an empty response.')
  }
  try {
    const report = parseAiReport(content)
    return {
      report,
      model: typeof data?.model === 'string' ? data.model : options.model,
      usage: typeof data?.usage === 'object' && data.usage !== null ? data.usage : {},
      rawContentLength: content.length,
    }
  } catch (error) {
    throw new ApiError(502, 'AI_INVALID_OUTPUT', error instanceof Error ? error.message : 'Invalid AI output.')
  }
}
