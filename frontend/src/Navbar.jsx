import { Code2, History, LayoutDashboard, LogOut, Menu, X } from 'lucide-react'
import { useState } from 'react'

function NavItem({ children, active = false, onClick, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-current={active ? 'page' : undefined}
      className={`w-full rounded-md px-2.5 py-2 text-left text-xs font-medium transition sm:w-auto sm:px-3 sm:text-center sm:text-sm ${
        active
          ? 'bg-cyan-400/10 text-cyan-200'
          : 'text-zinc-400 hover:bg-zinc-800/70 hover:text-white'
      } disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {children}
    </button>
  )
}

function StatusPill({ status, retryCountdown }) {
  if (status === 'checking') return null

  const connected = status === 'connected'
  return (
    <span
      className={`inline-flex w-full items-center gap-2 rounded-md border px-3 py-2 text-xs sm:w-auto sm:rounded-full sm:px-2.5 sm:py-1 ${
        connected
          ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
          : 'border-zinc-700 bg-zinc-900 text-zinc-400'
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {connected
        ? 'Backend connected'
        : status === 'waking'
          ? `Backend retry ${retryCountdown.attempt}/${retryCountdown.total} in ${retryCountdown.secondsRemaining}s`
          : 'Backend offline'}
    </span>
  )
}

export default function Navbar({
  page = 'home',
  onNavigate = () => {},
  user = null,
  backendStatus,
  backendRetryCountdown = null,
  onHistory,
  historyDisabled = false,
  onSignOut,
}) {
  const [menuOpen, setMenuOpen] = useState(false)

  function navigateTo(path) {
    setMenuOpen(false)
    onNavigate(path)
  }

  function openHistory() {
    setMenuOpen(false)
    onHistory?.()
  }

  function signOut() {
    setMenuOpen(false)
    onSignOut?.()
  }

  const navigationClass = menuOpen
    ? 'absolute left-3 right-3 top-full flex flex-col items-stretch gap-1 rounded-xl border border-zinc-800 bg-[#0d0f14] p-2 shadow-xl sm:static sm:flex-row sm:items-center sm:gap-1 sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none'
    : 'hidden sm:flex sm:items-center sm:gap-1'

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-800/90 bg-[#0d0f14]/95 backdrop-blur">
      <div className="relative mx-auto flex h-[68px] max-w-[1500px] items-center justify-between gap-3 px-3 sm:px-5 lg:px-8">
        <button
          type="button"
          onClick={() => navigateTo('/')}
          aria-label="PatchProof AI home"
          className="group flex min-w-0 shrink-0 cursor-pointer items-center gap-2.5 text-left"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-zinc-700 bg-[#101725]">
            <img src="/logo.jpeg" alt="" className="h-full w-full object-cover" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold tracking-tight text-white transition group-hover:text-cyan-100 sm:text-base">
              PatchProof AI
            </span>
            <span className="hidden text-[9px] uppercase tracking-[0.12em] text-zinc-500 lg:block">
              Automated Python Patching &amp; Verification
            </span>
          </span>
        </button>

        <nav
          id="main-navigation"
          aria-label="Main navigation"
          className={navigationClass}
        >
          {user ? (
            <>
              {page === 'home' ? (
                <>
                  <NavItem active onClick={() => navigateTo('/')}>
                    Home
                  </NavItem>
                  <NavItem onClick={() => navigateTo('/dashboard')}>
                    <span className="inline-flex items-center gap-1.5">
                      <LayoutDashboard size={15} />
                      Dashboard
                    </span>
                  </NavItem>
                  <NavItem onClick={() => navigateTo('/editor')}>
                    <span className="inline-flex items-center gap-1.5">
                      <Code2 size={15} />
                      Code editor
                    </span>
                  </NavItem>
                </>
              ) : (
                <>
                  <NavItem
                    active={page === 'dashboard'}
                    onClick={() => navigateTo('/dashboard')}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <LayoutDashboard size={15} />
                      Dashboard
                    </span>
                  </NavItem>
                  <NavItem
                    active={page === 'editor'}
                    onClick={() => navigateTo('/editor')}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Code2 size={15} />
                      Code editor
                    </span>
                  </NavItem>
                  <NavItem onClick={openHistory} disabled={historyDisabled}>
                    <span className="inline-flex items-center gap-1.5">
                      <History size={15} />
                      <span className="hidden sm:inline">Analysis history</span>
                      <span className="sm:hidden">History</span>
                    </span>
                  </NavItem>
                  <StatusPill
                    status={backendStatus}
                    retryCountdown={backendRetryCountdown}
                  />
                </>
              )}
              <span className="block px-3 py-2 text-xs text-zinc-400 sm:hidden">
                Signed in as {user.full_name}
              </span>
              <span className="hidden max-w-36 truncate px-2 text-xs text-zinc-400 lg:block">
                {user.full_name}
              </span>
              <button
                type="button"
                onClick={signOut}
                className="ml-1 inline-flex w-full items-center gap-1.5 rounded-md border border-zinc-700 px-2.5 py-2 text-left text-xs text-zinc-300 transition hover:border-zinc-500 hover:text-white sm:w-auto sm:justify-center sm:px-3 sm:text-sm"
              >
                <LogOut size={15} />
                <span className={menuOpen ? 'inline' : 'hidden sm:inline'}>
                  Sign out
                </span>
              </button>
            </>
          ) : (
            <>
              <NavItem active={page === 'home'} onClick={() => navigateTo('/')}>
                Home
              </NavItem>
              <NavItem active={page === 'login'} onClick={() => navigateTo('/login')}>
                Sign in
              </NavItem>
              <button
                type="button"
                onClick={() => navigateTo('/register')}
                className={`ml-1 w-full rounded-md px-2.5 py-2 text-center text-xs font-semibold transition sm:w-auto sm:px-3 sm:text-sm ${
                  page === 'register'
                    ? 'bg-cyan-300 text-slate-950'
                    : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                }`}
              >
                Create account
              </button>
            </>
          )}
        </nav>
        <button
          type="button"
          onClick={() => setMenuOpen((open) => !open)}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={menuOpen}
          aria-controls="main-navigation"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-zinc-700 text-zinc-300 transition hover:border-zinc-500 hover:bg-zinc-800 hover:text-white sm:hidden"
        >
          {menuOpen ? <X size={19} /> : <Menu size={19} />}
        </button>
      </div>
    </header>
  )
}
