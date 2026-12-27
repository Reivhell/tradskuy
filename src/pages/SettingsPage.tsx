import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Copy,
  Download,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react'
import { apiDelete, apiPatch, apiPost, downloadExport, errorMessage } from '../lib/api'
import { useApiQuery } from '../lib/useApiQuery'
import { useAuth } from '../lib/auth'
import { formatStatus, formatWitaDateTime } from '../lib/format'
import type {
  Account,
  ConnectorToken,
  MeResponse,
  SyncRun,
  SyncStatusResponse,
} from '../lib/types'
import {
  Alert,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageHeader,
  StatusPill,
} from '../components/ui'

function ProfileForm({ me, onSaved }: { me: MeResponse; onSaved: () => void }) {
  const [displayName, setDisplayName] = useState(me.profile.displayName ?? '')
  const [defaultModel, setDefaultModel] = useState(me.profile.defaultAiModel ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const handleSave = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setMessage(null)
    const fallbackModel = me.aiModels.defaultModel
    const model = defaultModel || fallbackModel
    try {
      await apiPatch('/api/me', {
        displayName: displayName.trim() || null,
        ...(model ? { defaultAiModel: model } : {}),
      })
      setMessage('Profile and AI default saved.')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const allowedModels = me.aiModels.allowedModels
  const effectiveModel = defaultModel || me.aiModels.defaultModel
  const selectedModel = allowedModels.includes(effectiveModel)
    ? effectiveModel
    : me.aiModels.defaultModel

  return (
    <section aria-labelledby="profile-heading" className="patch flex flex-col gap-4 p-4 sm:p-5">
      <div>
        <h2 id="profile-heading" className="section-title">
          Profile & AI defaults
        </h2>
        <p className="muted small mt-1">Signed in as {me.user.email ?? '—'}. Timezone display is fixed to WITA (Asia/Makassar).</p>
      </div>
      {error ? <Alert tone="error">{error}</Alert> : null}
      {message ? <Alert tone="success">{message}</Alert> : null}
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSave}>
        <div>
          <label className="field-label" htmlFor="settings-display-name">
            Display name
          </label>
          <input
            id="settings-display-name"
            className="input"
            maxLength={100}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder="Owner"
          />
        </div>
        <div>
          <label className="field-label" htmlFor="settings-default-model">
            Default AI review model
          </label>
          <select
            id="settings-default-model"
            className="select"
            value={selectedModel}
            onChange={(event) => setDefaultModel(event.target.value)}
            disabled={allowedModels.length === 0}
          >
            {allowedModels.map((model) => (
              <option key={model} value={model}>
                {model}
              </option>
            ))}
          </select>
          <p className="tiny muted mt-1">Models are configured server-side via OpenRouter environment variables.</p>
        </div>
        <div className="sm:col-span-2">
          <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
            {saving ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>
    </section>
  )
}

function ProfileSection() {
  const meQuery = useApiQuery<MeResponse>('/api/me')

  if (meQuery.loading && !meQuery.data) return <LoadingBlock label="Loading profile" />
  if (meQuery.error && !meQuery.data) return <ErrorBlock message={meQuery.error} onRetry={meQuery.refetch} />
  if (!meQuery.data) return null

  return <ProfileForm me={meQuery.data} onSaved={meQuery.refetch} />
}

function AccountCard({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const [editing, setEditing] = useState(false)
  const [alias, setAlias] = useState(account.alias)
  const [broker, setBroker] = useState(account.broker ?? '')
  const [server, setServer] = useState(account.server ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [issuedToken, setIssuedToken] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const startEditing = () => {
    setAlias(account.alias)
    setBroker(account.broker ?? '')
    setServer(account.server ?? '')
    setEditing(true)
  }

  const saveAccount = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await apiPatch(`/api/accounts/${account.id}`, {
        alias: alias.trim(),
        broker: broker.trim() || null,
        server: server.trim() || null,
      })
      setMessage('Account details saved.')
      setEditing(false)
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const toggleEnabled = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await apiPatch(`/api/accounts/${account.id}`, { isEnabled: !account.isEnabled })
      setMessage(account.isEnabled ? 'Account disabled for connector sync.' : 'Account enabled for connector sync.')
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const rotateToken = async () => {
    setBusy(true)
    setError(null)
    setMessage(null)
    setIssuedToken(null)
    setCopied(false)
    try {
      const response = await apiPost<{ token: string; connectorToken: ConnectorToken }>(
        `/api/accounts/${account.id}/connector-token`,
        { label: 'Windows connector' },
      )
      setIssuedToken(response.token)
      setMessage('New connector token created. The previous active token was revoked.')
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const revokeToken = async () => {
    if (!window.confirm('Revoke the active connector token for this account? The Windows connector will stop syncing until a new token is configured.')) {
      return
    }
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      await apiDelete(`/api/accounts/${account.id}/connector-token`)
      setIssuedToken(null)
      setMessage('Connector token revoked.')
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const copyToken = async () => {
    if (!issuedToken) return
    try {
      await navigator.clipboard.writeText(issuedToken)
      setCopied(true)
    } catch {
      setError('Copy failed. Select the token text and copy it manually.')
    }
  }

  const token = account.connectorToken ?? null

  return (
    <article className="flex flex-col gap-3 rounded-2xl border-2 border-dashed border-[rgba(239,231,214,0.22)] bg-[rgba(10,18,48,0.35)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-xl break-words">{account.alias}</h3>
          <p className="tiny muted">
            {account.broker ?? 'Broker not set'} · {account.server ?? 'Server not set'} · {account.loginMasked ? `login ${account.loginMasked}` : 'login not set'}
          </p>
          <p className="tiny muted">
            {account.currency} · {account.platform} · last sync {account.lastSyncAt ? formatWitaDateTime(account.lastSyncAt) : 'never'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill state={account.isEnabled ? 'profit' : 'flat'}>{account.isEnabled ? 'Enabled' : 'Disabled'}</StatusPill>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => (editing ? setEditing(false) : startEditing())}
          >
            <Pencil size={14} aria-hidden="true" />
            {editing ? 'Close' : 'Edit'}
          </button>
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {message ? <Alert tone="success">{message}</Alert> : null}

      {issuedToken ? (
        <div className="rounded-xl border-2 border-dashed border-[rgba(242,193,78,0.65)] bg-[rgba(10,18,48,0.65)] p-3">
          <p className="text-[0.9rem] font-bold text-[var(--gold)]">Copy this connector token now. It will not be shown again.</p>
          <code className="mt-2 block max-h-40 overflow-auto break-all rounded-lg bg-[rgba(0,0,0,0.25)] p-2 text-[0.82rem]">{issuedToken}</code>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyToken}>
              <Copy size={14} aria-hidden="true" />
              {copied ? 'Copied' : 'Copy token'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setIssuedToken(null)
                setCopied(false)
              }}
            >
              <X size={14} aria-hidden="true" />
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={saveAccount}>
          <div>
            <label className="field-label" htmlFor={`alias-${account.id}`}>Alias</label>
            <input id={`alias-${account.id}`} className="input" required maxLength={80} value={alias} onChange={(event) => setAlias(event.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor={`broker-${account.id}`}>Broker</label>
            <input id={`broker-${account.id}`} className="input" maxLength={80} value={broker} onChange={(event) => setBroker(event.target.value)} />
          </div>
          <div>
            <label className="field-label" htmlFor={`server-${account.id}`}>Server</label>
            <input id={`server-${account.id}`} className="input" maxLength={120} value={server} onChange={(event) => setServer(event.target.value)} />
          </div>
          <div className="sm:col-span-3">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              Save account
            </button>
          </div>
        </form>
      ) : null}

      <div className="seam my-1" />

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-[1.02rem] font-bold">Connector token</h4>
            {token && token.isActive ? (
              <p className="tiny muted">
                Active · prefix <code>{token.tokenPrefix}</code>
                {token.label ? ` · ${token.label}` : ''} · created {formatWitaDateTime(token.createdAt)} · last used {token.lastUsedAt ? formatWitaDateTime(token.lastUsedAt) : 'never'}
              </p>
            ) : (
              <p className="tiny muted">No active connector token. Create one before configuring the Windows connector.</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-secondary btn-sm" onClick={rotateToken} disabled={busy}>
              <KeyRound size={14} aria-hidden="true" />
              {token ? 'Rotate token' : 'Create token'}
            </button>
            {token && token.isActive ? (
              <button type="button" className="btn btn-danger btn-sm" onClick={revokeToken} disabled={busy}>
                <Trash2 size={14} aria-hidden="true" />
                Revoke
              </button>
            ) : null}
            <button type="button" className="btn btn-ghost btn-sm" onClick={toggleEnabled} disabled={busy}>
              {account.isEnabled ? 'Disable account' : 'Enable account'}
            </button>
          </div>
        </div>
        <p className="tiny muted">
          Store the token in the Windows connector's token file or environment variable. Only the prefix is shown after
          creation; the full secret cannot be recovered.
        </p>
      </div>
    </article>
  )
}

function AccountsSection() {
  const accountsQuery = useApiQuery<{ accounts: Account[] }>('/api/accounts')
  const [alias, setAlias] = useState('')
  const [broker, setBroker] = useState('')
  const [server, setServer] = useState('')
  const [sourceLogin, setSourceLogin] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    const login = sourceLogin.trim()
    if (login && !/^\d{2,20}$/.test(login)) {
      setError('MT5 login must contain 2 to 20 digits.')
      return
    }
    if (!/^[A-Za-z]{3}$/.test(currency.trim())) {
      setError('Currency must be a three-letter code such as USD.')
      return
    }
    setBusy(true)
    try {
      await apiPost('/api/accounts', {
        alias: alias.trim(),
        broker: broker.trim() || null,
        server: server.trim() || null,
        currency: currency.trim().toUpperCase(),
        ...(login ? { sourceLogin: login } : {}),
      })
      setAlias('')
      setBroker('')
      setServer('')
      setSourceLogin('')
      setCurrency('USD')
      setMessage('Account added. Create a connector token for it below.')
      accountsQuery.refetch()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const accounts = accountsQuery.data?.accounts ?? []

  return (
    <section aria-labelledby="accounts-heading" className="flex flex-col gap-4">
      <div>
        <h2 id="accounts-heading" className="section-title">
          MT5 accounts
        </h2>
        <p className="lede mt-1">
          Each account can have multiple connector tokens rotated over time. Login identifiers are masked in normal
          views.
        </p>
      </div>

      <div className="patch p-4 sm:p-5">
        <h3 className="text-xl">Add account</h3>
        {error ? <div className="mt-3"><Alert tone="error">{error}</Alert></div> : null}
        {message ? <div className="mt-3"><Alert tone="success">{message}</Alert></div> : null}
        <form className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" onSubmit={handleAdd}>
          <div>
            <label className="field-label" htmlFor="account-alias">Alias</label>
            <input id="account-alias" className="input" required maxLength={80} value={alias} onChange={(event) => setAlias(event.target.value)} placeholder="Exness Main" />
          </div>
          <div>
            <label className="field-label" htmlFor="account-broker">Broker (optional)</label>
            <input id="account-broker" className="input" maxLength={80} value={broker} onChange={(event) => setBroker(event.target.value)} placeholder="Exness" />
          </div>
          <div>
            <label className="field-label" htmlFor="account-server">Server (optional)</label>
            <input id="account-server" className="input" maxLength={120} value={server} onChange={(event) => setServer(event.target.value)} placeholder="Exness-Real" />
          </div>
          <div>
            <label className="field-label" htmlFor="account-login">MT5 login (optional)</label>
            <input id="account-login" className="input" inputMode="numeric" maxLength={20} value={sourceLogin} onChange={(event) => setSourceLogin(event.target.value.replace(/\D/g, ''))} placeholder="12345678" />
            <p className="tiny muted mt-1">Used only to derive masked login metadata.</p>
          </div>
          <div>
            <label className="field-label" htmlFor="account-currency">Account currency</label>
            <input id="account-currency" className="input" required maxLength={3} value={currency} onChange={(event) => setCurrency(event.target.value.toUpperCase())} placeholder="USD" />
          </div>
          <div className="sm:col-span-2 xl:col-span-5">
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              <Plus size={15} aria-hidden="true" />
              {busy ? 'Adding…' : 'Add account'}
            </button>
          </div>
        </form>
      </div>

      {accountsQuery.loading && !accountsQuery.data ? <LoadingBlock label="Loading accounts" /> : null}
      {accountsQuery.error ? <ErrorBlock message={accountsQuery.error} onRetry={accountsQuery.refetch} /> : null}
      {accountsQuery.data && accounts.length === 0 ? (
        <EmptyState title="No MT5 accounts yet">
          Add an account above, then create a connector token and configure the read-only Windows connector.
        </EmptyState>
      ) : null}
      {accounts.length > 0 ? (
        <div className="grid gap-3">
          {accounts.map((account) => (
            <AccountCard key={account.id} account={account} onChanged={() => accountsQuery.refetch()} />
          ))}
        </div>
      ) : null}
    </section>
  )
}

function SyncSection() {
  const syncQuery = useApiQuery<SyncStatusResponse>('/api/sync/status')
  const accountsQuery = useApiQuery<{ accounts: Account[] }>('/api/accounts')
  const [accountId, setAccountId] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const accounts = accountsQuery.data?.accounts ?? []
  const runs: SyncRun[] = syncQuery.data?.recentRuns ?? []

  const requestBackfill = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    if (!accountId || !from || !to) {
      setError('Choose an account and both dates.')
      return
    }
    if (to < from) {
      setError('The end date cannot be earlier than the start date.')
      return
    }
    setBusy(true)
    try {
      const response = await apiPost<{ message: string }>('/api/sync/backfill', { accountId, from, to })
      setMessage(response.message)
      syncQuery.refetch()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="sync-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sync-heading" className="section-title">
            Sync status
          </h2>
          <p className="lede mt-1">
            Read-only connector runs are scheduled on the Windows machine. This page shows received runs and can queue
            a backfill for the connector to pick up.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={syncQuery.refetch}>
          <RefreshCw size={15} aria-hidden="true" />
          Refresh status
        </button>
      </div>

      {syncQuery.loading && !syncQuery.data ? <LoadingBlock label="Loading sync status" /> : null}
      {syncQuery.error ? <ErrorBlock message={syncQuery.error} onRetry={syncQuery.refetch} /> : null}

      {syncQuery.data ? (
        <div className="patch flex flex-col gap-4 p-4 sm:p-5">
          <div className="grid gap-3 md:grid-cols-2">
            {syncQuery.data.accounts.length === 0 ? (
              <p className="muted small">No accounts have been configured yet.</p>
            ) : (
              syncQuery.data.accounts.map((account) => (
                <div key={account.id} className="rounded-xl border border-dashed border-[rgba(239,231,214,0.25)] p-3">
                  <h3 className="text-lg">{account.alias}</h3>
                  <p className="tiny muted">
                    Last successful sync: {account.lastSuccessfulSyncAt ? formatWitaDateTime(account.lastSuccessfulSyncAt) : 'Never'}
                  </p>
                  <p className="tiny muted break-all">Cursor: {account.cursor ?? 'not set'}</p>
                </div>
              ))
            )}
          </div>

          <div className="seam" />

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <div>
              <h3 className="text-xl">Queue backfill</h3>
              <p className="tiny muted mt-1">
                The queue does not connect to MT5. Run the Windows connector with <code>--backfill</code> to process
                queued requests, or pass explicit <code>--from</code>/<code>--to</code> dates.
              </p>
              {error ? <div className="mt-3"><Alert tone="error">{error}</Alert></div> : null}
              {message ? <div className="mt-3"><Alert tone="success">{message}</Alert></div> : null}
              <form className="mt-3 flex flex-col gap-3" onSubmit={requestBackfill} noValidate>
                <div>
                  <label className="field-label" htmlFor="backfill-account">Account</label>
                  <select id="backfill-account" className="select" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                    <option value="">Choose an account</option>
                    {accounts.map((account) => (
                      <option key={account.id} value={account.id}>
                        {account.alias} · {account.currency}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="field-label" htmlFor="backfill-from">From (WITA)</label>
                    <input id="backfill-from" className="input" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
                  </div>
                  <div>
                    <label className="field-label" htmlFor="backfill-to">To (WITA, inclusive)</label>
                    <input id="backfill-to" className="input" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />
                  </div>
                </div>
                <button type="submit" className="btn btn-secondary btn-sm w-fit" disabled={busy}>
                  {busy ? 'Queuing…' : 'Queue backfill request'}
                </button>
              </form>
            </div>

            <div>
              <h3 className="text-xl">Recent sync runs</h3>
              {runs.length === 0 ? (
                <p className="muted small mt-2">No sync runs recorded yet.</p>
              ) : (
                <div className="table-wrap mt-2">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Started (WITA)</th>
                        <th scope="col">Status</th>
                        <th scope="col">Mode</th>
                        <th scope="col">Counts</th>
                        <th scope="col">Range</th>
                      </tr>
                    </thead>
                    <tbody>
                      {runs.map((run) => (
                        <tr key={run.id}>
                          <td className="whitespace-nowrap">{formatWitaDateTime(run.startedAt)}</td>
                          <td>
                            <StatusPill state={run.status === 'COMPLETED' ? 'profit' : run.status === 'FAILED' ? 'loss' : 'open'}>
                              {formatStatus(run.status)}
                            </StatusPill>
                            {run.errorSummary ? <div className="tiny loss-text mt-1">{run.errorSummary}</div> : null}
                          </td>
                          <td>{formatStatus(run.syncMode)}</td>
                          <td className="tiny">
                            {run.receivedCount} received
                            <br />
                            {run.insertedCount} inserted · {run.updatedCount} updated
                            <br />
                            {run.ignoredCount} ignored · {run.errorCount} errors
                          </td>
                          <td className="tiny whitespace-nowrap">
                            {formatWitaDateTime(run.rangeFromUtc)}
                            <br />
                            → {formatWitaDateTime(run.rangeToUtc)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function SecurityAndBackupSection() {
  const { email, requestPasswordReset, signOut } = useAuth()
  const navigate = useNavigate()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [exportMessage, setExportMessage] = useState<string | null>(null)
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null)
  const [recoveryError, setRecoveryError] = useState<string | null>(null)
  const [busyRecovery, setBusyRecovery] = useState(false)

  const handleExport = async () => {
    setExporting(true)
    setExportError(null)
    setExportMessage(null)
    try {
      await downloadExport()
      setExportMessage('Export downloaded. Keep the file private; it contains your trades and journal.')
    } catch (err) {
      setExportError(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  const sendRecovery = async () => {
    setRecoveryError(null)
    setRecoveryMessage(null)
    if (!email) {
      setRecoveryError('No email is available for this session.')
      return
    }
    setBusyRecovery(true)
    try {
      await requestPasswordReset(email)
      setRecoveryMessage(`Password recovery email sent to ${email}.`)
    } catch (err) {
      setRecoveryError(errorMessage(err))
    } finally {
      setBusyRecovery(false)
    }
  }

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  return (
    <section aria-labelledby="security-heading" className="grid gap-4 lg:grid-cols-2">
      <div className="patch flex flex-col gap-3 p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="text-[var(--gold)]" size={19} aria-hidden="true" />
          <h2 id="security-heading" className="section-title">
            Data export & backup
          </h2>
        </div>
        <p className="muted small">
          Download a JSON archive of your accounts, reconstructed positions, deals, orders, journals, tags, AI reports,
          snapshots, balance events, and sync history.
        </p>
        {exportError ? <Alert tone="error">{exportError}</Alert> : null}
        {exportMessage ? <Alert tone="success">{exportMessage}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary btn-sm" onClick={handleExport} disabled={exporting}>
            <Download size={15} aria-hidden="true" />
            {exporting ? 'Preparing export…' : 'Export my data'}
          </button>
        </div>
        <div className="seam" />
        <h3 className="text-lg">Backup notes</h3>
        <ul className="list-disc space-y-1.5 pl-5 text-[0.92rem] text-[var(--thread-2)]">
          <li>Keep exports private; they contain broker history and personal journal notes.</li>
          <li>Supabase database backups and point-in-time recovery depend on your project plan. Check the Supabase dashboard for backup settings.</li>
          <li>The Windows connector is a read-only process and stores its token separately from broker credentials. Back up its configuration securely.</li>
          <li>MT5 source history remains the factual reference. Re-sync adds or updates imported records without erasing journal notes.</li>
        </ul>
      </div>

      <div className="patch flex flex-col gap-3 p-4 sm:p-5">
        <h2 className="section-title">Account & security</h2>
        <p className="muted small">
          Signed in as <strong>{email ?? '—'}</strong>. Public self-registration is not part of this private app.
        </p>
        {recoveryError ? <Alert tone="error">{recoveryError}</Alert> : null}
        {recoveryMessage ? <Alert tone="success">{recoveryMessage}</Alert> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={sendRecovery} disabled={busyRecovery}>
            <KeyRound size={15} aria-hidden="true" />
            {busyRecovery ? 'Sending…' : 'Send password recovery email'}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
        <div className="seam" />
        <h3 className="text-lg">AI provider security</h3>
        <p className="small text-[var(--thread-2)]">
          The OpenRouter API key is server-only and is never sent to the browser. Change or rotate it in Vercel
          environment variables, not in this settings page. Model choice and allowed models are configured by
          server-side environment variables; the default review model is controlled above.
        </p>
        <h3 className="text-lg">Connector pairing</h3>
        <p className="small text-[var(--thread-2)]">
          Add an account, create a connector token, then save that token in the Windows connector configuration.
          Tokens are hashed at rest and can be rotated or revoked per account above.
        </p>
      </div>
    </section>
  )
}

export function SettingsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Settings"
        lede="Manage MT5 accounts, read-only connector pairing, sync status, AI defaults, and private exports."
      />
      <ProfileSection />
      <AccountsSection />
      <SyncSection />
      <SecurityAndBackupSection />
    </div>
  )
}
