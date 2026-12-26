import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { AppShell } from './components/AppShell'
import { AuthPage, ResetPasswordPage } from './pages/AuthPage'
import { CalendarPage } from './pages/CalendarPage'
import { DashboardPage } from './pages/DashboardPage'
import { InsightsPage } from './pages/InsightsPage'
import { SettingsPage } from './pages/SettingsPage'
import { TradeDetailPage } from './pages/TradeDetailPage'
import { TradesPage } from './pages/TradesPage'
import { LoadingBlock } from './components/ui'

function LoadingScreen() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl items-center px-4">
      <div className="w-full">
        <LoadingBlock label="Checking your session" />
      </div>
    </main>
  )
}

function AppRoutes() {
  const { loading, configured, userId } = useAuth()
  const location = useLocation()

  if (!configured) return <AuthPage />
  if (loading) return <LoadingScreen />

  if (location.pathname === '/reset-password') return <ResetPasswordPage />
  if (!userId) return <AuthPage />

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/calendar" element={<CalendarPage />} />
        <Route path="/trades" element={<TradesPage />} />
        <Route path="/trades/:id" element={<TradeDetailPage />} />
        <Route path="/insights" element={<InsightsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}
