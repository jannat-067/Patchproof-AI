import { useState } from 'react'
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react'
import {
  ensureBackendReady,
  loginAccount,
  registerAccount,
} from './services/api'
import Footer from './Footer'
import Navbar from './Navbar'

function PageFrame({ children, page, onNavigate, user, onSignOut }) {
  return (
    <div className="flex min-h-screen flex-col bg-[#090b10] text-zinc-200">
      <Navbar
        page={page}
        onNavigate={onNavigate}
        user={user}
        onSignOut={onSignOut}
      />
      {children}
      <Footer />
    </div>
  )
}

export function HomePage({
  onNavigate,
  user = null,
  onSignOut,
  notice = '',
}) {
  return (
    <PageFrame
      page="home"
      onNavigate={onNavigate}
      user={user}
      onSignOut={onSignOut}
    >
      <main className="mx-auto grid w-full flex-1 max-w-7xl items-center gap-14 px-5 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
        <section>
          {notice && (
            <div className="mb-5 inline-flex rounded-lg border border-amber-800/50 bg-amber-950/20 px-3.5 py-3 text-sm text-amber-300">
              {notice}
            </div>
          )}
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-1.5 text-xs text-cyan-200">
            <ShieldCheck size={14} />
            From traceback to verified patch
          </div>
          <h1 className="max-w-2xl text-4xl font-semibold leading-tight tracking-tight text-white sm:text-6xl">
            {user ? `Welcome back, ${user.full_name}.` : 'Fix with confidence.'}
            <span className="mt-2 block text-cyan-300">Prove every patch.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-zinc-400">
            {user
              ? 'Continue to your dashboard to analyze Python errors, review suggested changes, and verify patches.'
              : 'Analyze Python errors, review suggested changes, and verify patches in an isolated workflow before you approve them.'}
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            {user ? (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard')}
                className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
              >
                Open dashboard <ArrowRight size={16} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('/register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
                >
                  Create your account <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="rounded-lg border border-zinc-700 px-5 py-3 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-900"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
          {!user && (
            <p className="mt-5 text-xs text-zinc-600">
              Already registered? Sign in to open your dashboard.
            </p>
          )}
        </section>

        <section className="relative">
          <div className="absolute inset-0 rounded-full bg-cyan-400/[0.06] blur-3xl" />
          <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-[#0d0f14] shadow-2xl shadow-black/30">
            <div className="flex items-center gap-2 border-b border-zinc-800 px-5 py-4">
              <span className="h-2 w-2 rounded-full bg-red-400/70" />
              <span className="h-2 w-2 rounded-full bg-amber-300/70" />
              <span className="h-2 w-2 rounded-full bg-emerald-400/70" />
              <span className="ml-2 font-mono text-xs text-zinc-500">verification-flow</span>
            </div>
            <div className="space-y-3 p-5 sm:p-7">
              {[
                ['01', 'Upload project', 'Inspect a Python ZIP safely'],
                ['02', 'Analyze traceback', 'Understand root cause and patch'],
                ['03', 'Verify and approve', 'Review evidence before action'],
              ].map(([number, title, description], index) => (
                <div
                  key={number}
                  className={`flex items-center gap-4 rounded-xl border p-4 ${
                    index === 2
                      ? 'border-cyan-400/25 bg-cyan-400/[0.06]'
                      : 'border-zinc-800 bg-zinc-950/40'
                  }`}
                >
                  <span className="font-mono text-xs text-cyan-300">{number}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-zinc-100">{title}</div>
                    <div className="mt-1 text-xs text-zinc-500">{description}</div>
                  </div>
                  <CheckCircle2
                    size={17}
                    className={index === 2 ? 'text-cyan-300' : 'text-zinc-700'}
                  />
                </div>
              ))}
              <div className="mt-5 flex items-center gap-3 rounded-xl border border-zinc-800 bg-black/20 p-4">
                <ShieldCheck size={20} className="shrink-0 text-emerald-300" />
                <p className="text-xs leading-5 text-zinc-500">
                  Your dashboard keeps each project tied to your account.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
    </PageFrame>
  )
}

const fieldClass =
  'mt-2 block w-full rounded-lg border border-zinc-700 bg-zinc-950/70 px-3.5 py-3 text-sm text-white outline-none transition placeholder:text-zinc-700 focus:border-cyan-400/60'

export function AuthPage({ mode, onNavigate, onAuthenticated, notice = '' }) {
  const isRegister = mode === 'register'
  const [values, setValues] = useState({
    full_name: '',
    username: '',
    email: '',
    password: '',
    confirm_password: '',
    identity: '',
  })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [connectionMessage, setConnectionMessage] = useState('')

  function updateField(event) {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (isRegister && values.password !== values.confirm_password) {
      setError('Your passwords do not match.')
      return
    }

    setBusy(true)
    setConnectionMessage('')
    try {
      await ensureBackendReady((attempt, total, secondsRemaining) => {
        setConnectionMessage(
          `Backend is not responding yet. Retrying in ${secondsRemaining}s (attempt ${attempt}/${total}).`,
        )
      })
      setConnectionMessage('')

      if (isRegister) {
        await registerAccount({
          full_name: values.full_name,
          username: values.username,
          email: values.email,
          password: values.password,
          confirm_password: values.confirm_password,
        })
        onNavigate('/login', 'Your account is ready. Sign in to continue.')
      } else {
        const result = await loginAccount(values.identity, values.password)
        onAuthenticated(result)
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
      setConnectionMessage('')
    }
  }

  return (
    <PageFrame page={mode} onNavigate={onNavigate}>
      <main className="mx-auto grid w-full flex-1 max-w-7xl items-center gap-12 px-5 py-10 lg:grid-cols-[0.9fr_1.1fr] lg:px-8">
        <section className="hidden lg:block">
          <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-cyan-400/25 bg-cyan-400/[0.08] text-cyan-300">
            {isRegister ? <Code2 size={26} /> : <ShieldCheck size={26} />}
          </div>
          <h1 className="max-w-lg text-4xl font-semibold leading-tight tracking-tight text-white">
            {isRegister ? 'Build a safer way to ship fixes.' : 'Welcome back to your workspace.'}
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-zinc-500">
            {isRegister
              ? 'Create your PatchProof AI account to keep your verification workflow organized and private.'
              : 'Sign in to pick up where you left off and review your verification workflow.'}
          </p>
          <div className="mt-8 flex items-center gap-3 text-xs text-zinc-500">
            <LockKeyhole size={15} className="text-cyan-300" />
            Passwords are protected with a one-way password hash.
          </div>
        </section>

        <section className="mx-auto w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#0d0f14] p-6 shadow-2xl shadow-black/20 sm:p-8">
          <div className="mb-7">
            <div className="text-xs font-medium uppercase tracking-[0.16em] text-cyan-300">
              {isRegister ? 'Get started' : 'Your workspace'}
            </div>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">
              {isRegister ? 'Create your account' : 'Sign in'}
            </h2>
            <p className="mt-2 text-sm text-zinc-500">
              {isRegister
                ? 'Enter your details to create a PatchProof AI account.'
                : 'Use your username or email address to continue.'}
            </p>
          </div>

          {notice && (
            <div className="mb-5 rounded-lg border border-emerald-800/60 bg-emerald-950/20 px-3.5 py-3 text-sm text-emerald-300">
              {notice}
            </div>
          )}
          {connectionMessage && (
            <div
              className="mb-5 rounded-lg border border-cyan-800/60 bg-cyan-950/20 px-3.5 py-3 text-sm text-cyan-300"
              role="status"
              aria-live="polite"
            >
              {connectionMessage}
            </div>
          )}
          {error && (
            <div className="mb-5 rounded-lg border border-red-900/60 bg-red-950/20 px-3.5 py-3 text-sm text-red-300" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isRegister ? (
              <>
                <label className="block text-xs font-medium text-zinc-300">
                  Full name
                  <input
                    required
                    autoComplete="name"
                    maxLength={100}
                    name="full_name"
                    value={values.full_name}
                    onChange={updateField}
                    placeholder="Your full name"
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs font-medium text-zinc-300">
                  Username
                  <input
                    required
                    autoComplete="username"
                    minLength={3}
                    maxLength={30}
                    pattern="[A-Za-z0-9_]+"
                    title="Use 3-30 letters, numbers, or underscores."
                    name="username"
                    value={values.username}
                    onChange={updateField}
                    placeholder="Choose a username"
                    className={fieldClass}
                  />
                </label>
                <label className="block text-xs font-medium text-zinc-300">
                  Email
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    name="email"
                    value={values.email}
                    onChange={updateField}
                    placeholder="you@example.com"
                    className={fieldClass}
                  />
                </label>
              </>
            ) : (
              <label className="block text-xs font-medium text-zinc-300">
                Username or email
                <input
                  required
                  autoComplete="username"
                  name="identity"
                  value={values.identity}
                  onChange={updateField}
                  placeholder="Your username or email"
                  className={fieldClass}
                />
              </label>
            )}
            <label className="block text-xs font-medium text-zinc-300">
              Password
              <input
                required
                type="password"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                minLength={isRegister ? 8 : undefined}
                maxLength={128}
                name="password"
                value={values.password}
                onChange={updateField}
                placeholder={isRegister ? 'At least 8 characters' : 'Enter your password'}
                className={fieldClass}
              />
            </label>
            {isRegister && (
              <label className="block text-xs font-medium text-zinc-300">
                Confirm password
                <input
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  name="confirm_password"
                  value={values.confirm_password}
                  onChange={updateField}
                  placeholder="Enter your password again"
                  className={fieldClass}
                />
              </label>
            )}
            {isRegister && (
              <p className="text-xs leading-5 text-zinc-600">
                Password must contain at least 8 characters.
              </p>
            )}
            <button
              type="submit"
              disabled={busy}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-400 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy
                ? isRegister
                  ? 'Creating account...'
                  : 'Signing in...'
                : isRegister
                  ? 'Create account'
                  : 'Sign in'}
              {!busy && <ArrowRight size={16} />}
            </button>
          </form>

          {isRegister && (
            <p className="mt-4 text-center text-xs leading-5 text-zinc-500">
              By creating an account, you acknowledge the{' '}
              <a className="text-cyan-300 hover:text-cyan-200" href="/privacy">
                Privacy Notice
              </a>{' '}
              and agree to the{' '}
              <a className="text-cyan-300 hover:text-cyan-200" href="/terms">
                Terms of Use
              </a>
              .
            </p>
          )}

          <div className="mt-6 border-t border-zinc-800 pt-5 text-center text-sm text-zinc-500">
            {isRegister ? 'Already have an account?' : 'New to PatchProof AI?'}{' '}
            <button
              type="button"
              onClick={() => onNavigate(isRegister ? '/login' : '/register')}
              className="font-medium text-cyan-300 hover:text-cyan-200"
            >
              {isRegister ? 'Sign in' : 'Create an account'}
            </button>
          </div>
        </section>
      </main>
    </PageFrame>
  )
}
