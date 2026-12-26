import type { ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Settings,
  Sparkles,
} from 'lucide-react'
import { useAuth } from '../lib/auth'

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/trades', label: 'Trades', icon: ListOrdered },
  { to: '/insights', label: 'Insights', icon: Sparkles },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="patch patch-mustard flex h-10 w-10 shrink-0 items-center justify-center rounded-xl p-0 font-[var(--font-display)] text-lg font-semibold">
        T
      </span>
      <span className="flex flex-col leading-tight">
        <span className="font-[var(--font-display)] text-[1.45rem] font-semibold tracking-[0.005em]">Tradskuy</span>
        {!compact ? <span className="tiny muted">Private MT5 journal</span> : null}
      </span>
    </div>
  )
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="Main navigation" className="flex flex-col gap-1">
      {navItems.map((item) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { email, signOut } = useAuth()
  const navigate = useNavigate()

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-[var(--gold)] focus:px-3 focus:py-2 focus:text-[var(--navy-deep)]">
        Skip to content
      </a>

      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col lg:justify-between lg:border-r-2 lg:border-dashed lg:border-[rgba(239,231,214,0.22)] lg:bg-[rgba(10,18,48,0.88)] lg:px-4 lg:py-5">
        <div className="flex flex-col gap-7">
          <div className="px-2">
            <Brand />
          </div>
          <SidebarNav />
        </div>
        <div className="flex flex-col gap-3 px-2">
          <div className="seam" />
          <p className="tiny muted break-all">{email}</p>
          <button type="button" className="btn btn-ghost btn-sm justify-start" onClick={handleSignOut}>
            <LogOut size={16} aria-hidden="true" />
            Sign out
          </button>
          <p className="tiny muted">Private by default. Your notes never leave your account unless you request an AI review.</p>
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b-2 border-dashed border-[rgba(239,231,214,0.22)] bg-[rgba(10,18,48,0.94)] px-4 py-3 backdrop-blur lg:hidden">
        <Brand compact />
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-label="Sign out"
          onClick={handleSignOut}
        >
          <LogOut size={17} aria-hidden="true" />
        </button>
      </header>

      <div className="lg:pl-60">
        <main id="main-content" className="page-wrap pb-28 lg:pb-10">
          {children}
        </main>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="mobile-nav lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>
    </div>
  )
}
