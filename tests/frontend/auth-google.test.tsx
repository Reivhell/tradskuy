import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '../../src/lib/auth'
import { AuthPage } from '../../src/pages/AuthPage'

const supabaseMocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithOAuth: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  updateUser: vi.fn(),
  unsubscribe: vi.fn(),
}))

vi.mock('../../src/lib/supabase', () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({
    auth: {
      getSession: supabaseMocks.getSession,
      onAuthStateChange: supabaseMocks.onAuthStateChange,
      signInWithOAuth: supabaseMocks.signInWithOAuth,
      signInWithPassword: supabaseMocks.signInWithPassword,
      signOut: supabaseMocks.signOut,
      resetPasswordForEmail: supabaseMocks.resetPasswordForEmail,
      updateUser: supabaseMocks.updateUser,
    },
  }),
}))

function renderAuthPage() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <AuthPage />
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('Google OAuth sign-in', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.history.replaceState({}, '', '/')
    supabaseMocks.getSession.mockResolvedValue({ data: { session: null } })
    supabaseMocks.onAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: supabaseMocks.unsubscribe } },
    })
    supabaseMocks.signInWithOAuth.mockResolvedValue({
      data: { provider: 'google', url: 'https://accounts.google.com/o/oauth2/v2/auth' },
      error: null,
    })
  })

  afterEach(() => {
    window.history.replaceState({}, '', '/')
  })

  it('starts Google OAuth with the dashboard root as redirect target', async () => {
    renderAuthPage()

    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }))

    await waitFor(() => expect(supabaseMocks.signInWithOAuth).toHaveBeenCalledOnce())
    expect(supabaseMocks.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/`,
        queryParams: { prompt: 'select_account' },
      },
    })
    await waitFor(() => expect(screen.getByRole('button', { name: /redirecting to google/i })).toBeDisabled())
  })

  it('shows the provider error and allows retry when Google OAuth fails to start', async () => {
    supabaseMocks.signInWithOAuth.mockResolvedValueOnce({
      data: { provider: 'google', url: null },
      error: { message: 'Unsupported provider: provider is not enabled' },
    })
    renderAuthPage()

    fireEvent.click(screen.getByRole('button', { name: /continue with google/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported provider: provider is not enabled')
    expect(screen.getByRole('button', { name: /continue with google/i })).toBeEnabled()
  })

  it('shows an error returned on the OAuth callback URL', () => {
    window.history.replaceState({}, '', '/?error=access_denied&error_description=User+cancelled')
    renderAuthPage()

    expect(screen.getByRole('alert')).toHaveTextContent('User cancelled')
  })
})
