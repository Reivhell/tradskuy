import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { Alert } from '../components/ui'

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M17.64 9.2045c0-.6381-.0573-1.2518-.1636-1.8409H9v3.4814h4.8436c-.2086 1.125-.8427 2.0782-1.7959 2.7164v2.2581h2.9087c1.7018-1.5668 2.6836-3.874 2.6836-6.615z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.4673-.806 5.9564-2.1805l-2.9087-2.2581c-.8059.54-1.8368.8591-3.0477.8591-2.3445 0-4.3282-1.5831-5.036-3.7104H.9574v2.3318C2.4382 15.9832 5.4818 18 9 18z"
      />
      <path
        fill="#FBBC05"
        d="M3.964 10.71c-.18-.54-.2822-1.1168-.2822-1.71s.1023-1.17.2823-1.71V4.9582H.9573A8.9965 8.9965 0 0 0 0 9c0 1.4523.3477 2.8268.9573 4.0418L3.964 10.71z"
      />
      <path
        fill="#EA4335"
        d="M9 3.5795c1.3214 0 2.5077.4541 3.4405 1.346l2.5813-2.5814C13.4632.8918 11.4259 0 9 0 5.4818 0 2.4382 2.0168.9573 4.9582L3.964 7.29C4.6718 5.1627 6.6555 3.5795 9 3.5795z"
      />
    </svg>
  )
}

function readRedirectError(): string | null {
  const query = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const code = query.get('error') ?? hash.get('error')
  const description = query.get('error_description') ?? hash.get('error_description')
  if (!code && !description) return null
  if (description) return description
  return code === 'access_denied' ? 'Google sign-in was cancelled.' : 'Sign-in could not be completed.'
}

export function AuthPage() {
  const { configured, signIn, signInWithGoogle, requestPasswordReset } = useAuth()
  const [mode, setMode] = useState<'sign-in' | 'forgot'>('sign-in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(() => readRedirectError())
  const [message, setMessage] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [googleSubmitting, setGoogleSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    setMessage(null)
    setSubmitting(true)
    try {
      if (mode === 'sign-in') {
        await signIn(email, password)
      } else {
        await requestPasswordReset(email)
        setMessage('If that email belongs to an account, a password reset link has been sent.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setError(null)
    setMessage(null)
    setGoogleSubmitting(true)
    try {
      await signInWithGoogle()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Google sign-in.')
      setGoogleSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center px-4 py-10 sm:px-6">
      <div className="grid items-center gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <section aria-labelledby="auth-heading" className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <span className="patch patch-mustard flex h-12 w-12 items-center justify-center rounded-2xl p-0 font-[var(--font-display)] text-2xl font-semibold">
              T
            </span>
            <span className="font-[var(--font-display)] text-[1.9rem] font-semibold">Tradskuy</span>
          </div>
          <h1 id="auth-heading" className="page-title max-w-xl">
            A quiet place to review your trading.
          </h1>
          <p className="lede max-w-xl">
            Your MT5 history is imported read-only. You add the reasoning and reflection the broker record cannot know.
          </p>
          <ul className="mt-2 flex flex-col gap-3 text-[0.97rem]">
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 shrink-0 text-[var(--gold)]" size={19} aria-hidden="true" />
              <span>Private account. Trading history is never shared or made public.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Lock className="mt-0.5 shrink-0 text-[var(--gold)]" size={19} aria-hidden="true" />
              <span>Read-only connector. Tradskuy cannot place, modify, or close trades.</span>
            </li>
            <li className="flex items-start gap-2.5">
              <KeyRound className="mt-0.5 shrink-0 text-[var(--gold)]" size={19} aria-hidden="true" />
              <span>AI reviews are optional and run only when you ask for one.</span>
            </li>
          </ul>
        </section>

        <section className="paper p-5 sm:p-7" aria-label="Sign in">
          {!configured ? (
            <div className="flex flex-col gap-3">
              <h2 className="text-2xl text-[var(--ink)]">Supabase setup needed</h2>
              <p className="text-[0.95rem] text-[var(--ink-2)]">
                Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> in your local
                environment or Vercel project, then reload. Never place server secrets in <code>VITE_</code> variables.
              </p>
              <p className="text-[0.95rem] text-[var(--ink-2)]">
                Server-only values such as the Supabase secret key, connector pepper, and OpenRouter API key belong in
                Vercel environment variables.
              </p>
            </div>
          ) : (
            <>
              <h2 className="text-2xl text-[var(--ink)]">
                {mode === 'sign-in' ? 'Sign in' : 'Recover access'}
              </h2>
              <p className="mt-1 text-[0.93rem] text-[var(--ink-2)]">
                {mode === 'sign-in'
                  ? 'Continue with Google, or sign in with the private owner email and password.'
                  : 'Enter the account email to receive a password reset link.'}
              </p>

              {mode === 'sign-in' ? (
                <>
                  <button
                    type="button"
                    className="btn btn-google mt-5 w-full"
                    onClick={handleGoogleSignIn}
                    disabled={googleSubmitting || submitting}
                  >
                    <GoogleMark />
                    {googleSubmitting ? 'Redirecting to Google…' : 'Continue with Google'}
                  </button>
                  <div className="my-4 flex items-center gap-3 text-[0.82rem] text-[var(--ink-2)]" aria-hidden="true">
                    <span className="h-0 flex-1 border-t border-dashed border-[rgba(42,39,51,0.3)]" />
                    <span>or use email</span>
                    <span className="h-0 flex-1 border-t border-dashed border-[rgba(42,39,51,0.3)]" />
                  </div>
                </>
              ) : null}

              <form className={`${mode === 'sign-in' ? '' : 'mt-5 '}flex flex-col gap-4`} onSubmit={handleSubmit}>
                {error ? (
                  <div className="alert alert-error" role="alert">
                    {error}
                  </div>
                ) : null}
                {message ? (
                  <div className="alert alert-success" role="status">
                    {message}
                  </div>
                ) : null}

                <div>
                  <label className="field-label" htmlFor="auth-email">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    className="input"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@example.com"
                  />
                </div>

                {mode === 'sign-in' ? (
                  <div>
                    <label className="field-label" htmlFor="auth-password">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        id="auth-password"
                        className="input pr-12"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                      />
                      <button
                        type="button"
                        className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-2)]"
                        onClick={() => setShowPassword((current) => !current)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                ) : null}

                <button type="submit" className="btn btn-primary w-full" disabled={submitting || googleSubmitting}>
                  {submitting ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : 'Send reset link'}
                </button>
              </form>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-[0.9rem] text-[var(--ink-2)]">
                {mode === 'sign-in' ? (
                  <button type="button" className="underline decoration-dashed underline-offset-2" onClick={() => { setMode('forgot'); setError(null); setMessage(null) }}>
                    Forgot password?
                  </button>
                ) : (
                  <button type="button" className="underline decoration-dashed underline-offset-2" onClick={() => { setMode('sign-in'); setError(null); setMessage(null) }}>
                    Back to sign in
                  </button>
                )}
                <span>Private owner access only</span>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  )
}

export function ResetPasswordPage() {
  const { configured, userId, updatePassword } = useAuth()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setError(null)
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('The passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      await updatePassword(password)
      setSuccess(true)
      setPassword('')
      setConfirm('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the password.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-10 sm:px-6">
      <section className="paper p-5 sm:p-7" aria-labelledby="reset-heading">
        <h1 id="reset-heading" className="text-3xl text-[var(--ink)]">
          Choose a new password
        </h1>

        {!configured || !userId ? (
          <div className="mt-4 flex flex-col gap-4">
            <Alert tone="error">
              {!configured
                ? 'Supabase is not configured for this deployment.'
                : 'This recovery link is invalid or has expired. Request a new one from the sign-in screen.'}
            </Alert>
            <Link to="/" className="btn btn-secondary w-fit">
              <ArrowLeft size={16} aria-hidden="true" />
              Back to sign in
            </Link>
          </div>
        ) : success ? (
          <div className="mt-4 flex flex-col gap-4">
            <Alert tone="success">Your password has been updated.</Alert>
            <button type="button" className="btn btn-primary w-fit" onClick={() => navigate('/')}>
              Go to Dashboard
            </button>
          </div>
        ) : (
          <form className="mt-5 flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
            {error ? (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            ) : null}
            <div>
              <label className="field-label" htmlFor="new-password">
                New password
              </label>
              <input
                id="new-password"
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="confirm-password">
                Confirm new password
              </label>
              <input
                id="confirm-password"
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary w-fit" disabled={submitting}>
              {submitting ? 'Saving…' : 'Update password'}
            </button>
          </form>
        )}
      </section>
    </main>
  )
}
