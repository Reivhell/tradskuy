export interface JournalTag {
  id?: string
  name: string
}

export interface Journal {
  id: string
  positionId: string
  entryReason: string | null
  evaluation: string | null
  sessionLabel: string | null
  mistakeNotes: string | null
  tags: JournalTag[]
  createdAt: string
  updatedAt: string
}

export interface JournalTagOption {
  id: string
  name: string
  category?: string | null
  is_suggested?: boolean
}

export interface Position {
  id: string
  accountId: string
  sourcePositionId: string
  symbol: string
  side: 'BUY' | 'SELL' | string
  openedAtUtc: string
  closedAtUtc: string | null
  status: 'OPEN' | 'CLOSED' | 'UNKNOWN' | string
  initialVolume: string | null
  closedVolume: string
  remainingVolume: string
  averageEntryPrice: string | null
  averageExitPrice: string | null
  grossProfit: string
  commission: string
  swap: string
  fee: string
  netRealizedPnl: string
  currency: string | null
  durationSeconds: number | null
  sourceUpdatedAt: string
  journalStatus: 'HAS_JOURNAL' | 'MISSING' | string
  journal: Journal | null
}

export interface Account {
  id: string
  alias: string
  broker: string | null
  server: string | null
  loginMasked: string | null
  currency: string
  platform: string
  isEnabled: boolean
  lastSyncAt: string | null
  createdAt: string
  updatedAt: string
  connectorToken?: ConnectorToken | null
}

export interface ConnectorToken {
  id: string
  accountId: string
  tokenPrefix: string
  label: string | null
  isActive: boolean
  lastUsedAt: string | null
  createdAt: string
  revokedAt: string | null
}

export interface AccountSnapshot {
  id: string
  accountId: string
  capturedAtUtc: string
  currency: string
  balance: string
  equity: string
  margin: string
  freeMargin: string
  floatingPnl: string
}

export interface SnapshotSummary {
  accountId: string
  alias: string
  currency: string
  snapshot: AccountSnapshot | null
}

export interface SyncRun {
  id: string
  accountId: string
  startedAt: string
  finishedAt: string | null
  status: string
  syncMode: string
  rangeFromUtc: string
  rangeToUtc: string
  receivedCount: number
  insertedCount: number
  updatedCount: number
  ignoredCount: number
  errorCount: number
  lastCursor: string | null
  errorSummary: string | null
}

export interface SyncAccountState {
  accountId: string
  alias: string
  lastSyncAt: string | null
  cursor: string | null
  lastSuccessfulSyncAt: string | null
  lastRun: SyncRun | null
}

export interface MaxDrawdown {
  available: boolean
  value: string | null
  convention: string
}

export interface Metrics {
  currency: string | null
  mixedCurrency: boolean
  totalTrades: number
  winningTrades: number
  losingTrades: number
  breakevenTrades: number
  winRate: string | null
  winRatePolicy: string
  profitFactor: string | null
  netPnl: string | null
  maxDrawdown: MaxDrawdown
  perCurrency?: Metrics[]
}

export interface DashboardSummary {
  scope: { accountId: string | null; fromUtc: string; toUtc: string; timezone: string }
  metrics: Metrics
  accounts: Account[]
  snapshots: SnapshotSummary[]
  recentTrades: Position[]
  sync: {
    accounts: SyncAccountState[]
    recentRuns: SyncRun[]
  }
}

export interface CalendarDay {
  date: string
  netPnl: string
  tradeCount: number
  symbols: string[]
}

export interface CalendarMonthResponse {
  month: string
  timezone: string
  days: CalendarDay[]
  mixedCurrency?: boolean
}

export interface CalendarDayResponse {
  date: string
  timezone: string
  netPnl: string | null
  mixedCurrency?: boolean
  tradeCount: number
  symbols: string[]
  positions: Position[]
}

export interface TradesResponse {
  items: Position[]
  nextCursor: string | null
}

export interface Execution {
  id: string
  sourceTicket: string
  positionIdentifier: string | null
  orderTicket: string | null
  timeUtc: string
  symbol: string | null
  dealType: string
  entryType: string
  volume: string | null
  price: string | null
  profit: string
  commission: string
  swap: string
  fee: string
  currency: string | null
}

export interface TradeDetailResponse {
  position: Position
  executions: Execution[]
  journal: Journal | null
  availableTags: JournalTagOption[]
  account: { id: string; alias: string; currency: string; loginMasked: string | null; server: string | null } | null
}

export interface MeResponse {
  user: { id: string; email: string | null }
  profile: { id: string; displayName: string | null; defaultAiModel: string | null }
  aiModels: ModelsConfig
}

export interface ModelsConfig {
  defaultModel: string
  allowedModels: string[]
}

export interface AiReportBody {
  overview: string
  whatWorked: string
  whatToReview: string
  dataQuality: string
  reflectionPrompts: string[]
}

export interface AiReport {
  id: string
  accountIds: string[]
  periodFrom: string
  periodTo: string
  filters: {
    symbols?: string[]
    tags?: string[]
    includeJournal?: boolean
  }
  modelId: string
  promptVersion: string
  report: AiReportBody | null
  coverage: Record<string, unknown>
  usage: Record<string, unknown>
  status: string
  errorMessage: string | null
  createdAt: string
}

export interface SyncStatusResponse {
  accounts: (Account & { cursor: string | null; lastSuccessfulSyncAt: string | null })[]
  recentRuns: SyncRun[]
}
