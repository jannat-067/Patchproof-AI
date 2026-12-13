import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  CheckCircle2,
  Code2,
  FileArchive,
  LoaderCircle,
  LockKeyhole,
  Play,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react'
import {
  analyzeProject,
  approvePatch,
  ensureBackendReady,
  getProjectAnalysisHistory,
  rejectPatch,
  uploadProject,
  verifyPatch,
  clearAuthToken,
  getAuthToken,
  getCurrentUser,
  logoutAccount,
  saveAuthToken,
} from './services/api'
import { AuthPage, HomePage } from './AuthPages'
import Footer from './Footer'
import { PrivacyPage, TermsPage } from './LegalPages'
import Navbar from './Navbar'
import CodeEditor from './CodeEditor'

const HISTORY_PROJECTS_KEY = 'patchproof.analysis-history.projects'

function readHistoryProjects(key) {
  const stored = window.localStorage.getItem(key)
  if (!stored) return []

  const projects = JSON.parse(stored)
  if (
    !Array.isArray(projects) ||
    projects.some(
      (project) =>
        typeof project?.project_id !== 'string' ||
        typeof project?.archive_name !== 'string',
    )
  ) {
    throw new Error('Saved analysis history is invalid.')
  }
  return projects
}

function StatusPill({ children, tone = 'neutral' }) {
  const tones = {
    neutral: 'border-zinc-700 bg-zinc-900 text-zinc-400',
    active: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300',
  }
  return (
    <span className={`rounded-full border px-2.5 py-1 text-xs ${tones[tone]}`}>
      {children}
    </span>
  )
}

function Dashboard({ user, onLogout, onNavigate, view }) {
  const historyKey = `${HISTORY_PROJECTS_KEY}.${user.id}`
  const [initialHistoryState] = useState(() => {
    try {
      return { projects: readHistoryProjects(historyKey), error: '' }
    } catch (historyError) {
      return { projects: [], error: historyError.message }
    }
  })
  const [file, setFile] = useState(null)
  const [traceback, setTraceback] = useState('')
  const [project, setProject] = useState(null)
  const [analysis, setAnalysis] = useState(null)
  const [verification, setVerification] = useState(null)
  const [decision, setDecision] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(initialHistoryState.error)
  const [backendStatus, setBackendStatus] = useState('checking')
  const [backendRetryCountdown, setBackendRetryCountdown] = useState(null)
  const [historyProjects, setHistoryProjects] = useState(initialHistoryState.projects)
  const [historyItems, setHistoryItems] = useState([])
  const [showHistory, setShowHistory] = useState(false)

  useEffect(() => {
    let active = true
    ensureBackendReady((attempt, total, secondsRemaining) => {
      if (active) {
        setBackendStatus('waking')
        setBackendRetryCountdown({ attempt, total, secondsRemaining })
      }
    })
      .then(() => {
        if (active) {
          setBackendStatus('connected')
          setBackendRetryCountdown(null)
        }
      })
      .catch(() => {
        if (active) {
          setBackendStatus('offline')
          setBackendRetryCountdown(null)
        }
      })

    return () => {
      active = false
    }
  }, [])

  function handleArchive(event) {
    const file = event.target.files?.[0]
    setFile(file ?? null)
    setProject(null)
    setAnalysis(null)
    setVerification(null)
    setDecision(null)
    setError('')
  }

  async function handleAnalyze() {
    if (!file || !traceback.trim()) return
    setBusy('analyze')
    setError('')
    setAnalysis(null)
    setVerification(null)
    setDecision(null)

    try {
      const uploaded = await uploadProject(file)
      setProject(uploaded)
      const result = await analyzeProject(uploaded.project_id, traceback)
      setAnalysis(result)
      try {
        const projects = [
          {
            project_id: uploaded.project_id,
            archive_name: uploaded.archive_name,
          },
          ...readHistoryProjects(historyKey).filter(
            (item) => item.project_id !== uploaded.project_id,
          ),
        ].slice(0, 50)
        window.localStorage.setItem(historyKey, JSON.stringify(projects))
        setHistoryProjects(projects)
      } catch (historyError) {
        setError(`Analysis completed, but its history index could not be saved: ${historyError.message}`)
      }
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleShowHistory() {
    setShowHistory(true)
    setBusy('history')
    setError('')

    try {
      const projects = readHistoryProjects(historyKey)
      setHistoryProjects(projects)
      const histories = await Promise.all(
        projects.map(async (item) => {
          const entries = await getProjectAnalysisHistory(item.project_id)
          return entries.map((entry) => ({
            ...entry,
            archive_name: item.archive_name,
          }))
        }),
      )
      setHistoryItems(
        histories
          .flat()
          .sort((left, right) => right.created_at.localeCompare(left.created_at)),
      )
    } catch (historyError) {
      setHistoryItems([])
      setError(historyError.message)
    } finally {
      setBusy('')
    }
  }

  function handleSelectHistory(item) {
    setProject({
      project_id: item.project_id,
      archive_name: item.archive_name,
    })
    setFile(null)
    setTraceback(item.traceback)
    setAnalysis(item.result)
    setVerification(null)
    setDecision(null)
    setError('')
    setShowHistory(false)
    onNavigate('/dashboard')
  }

  async function handleVerify() {
    if (!project || !analysis?.patch?.unified_diff) return
    setBusy('verify')
    setError('')
    setDecision(null)

    try {
      const result = await verifyPatch(project.project_id, analysis.patch.unified_diff)
      setVerification(result)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  async function handleDecision(action) {
    if (!project || !verification?.verification_id) return
    setBusy(action)
    setError('')

    try {
      const result =
        action === 'approve'
          ? await approvePatch(project.project_id, verification.verification_id)
          : await rejectPatch(project.project_id, verification.verification_id)
      setDecision(result)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy('')
    }
  }

  const steps = [
    { label: 'Upload', state: project ? 'complete' : file ? 'active' : 'waiting' },
    { label: 'Analyze', state: analysis ? 'complete' : project ? 'active' : 'waiting' },
    { label: 'Verify', state: verification ? 'complete' : analysis?.patch?.unified_diff ? 'active' : 'waiting' },
    { label: 'Approve', state: decision ? 'complete' : verification ? 'active' : 'waiting' },
  ]

  const evidenceResult = verification?.patched
  const realEvidence = verification?.verified === true
  const patchText = analysis?.patch?.unified_diff

  return (
    <div className="flex min-h-screen flex-col bg-[#090b10] text-zinc-200">
      <Navbar
        page={view}
        onNavigate={onNavigate}
        user={user}
        backendStatus={backendStatus}
        backendRetryCountdown={backendRetryCountdown}
        onHistory={handleShowHistory}
        historyDisabled={Boolean(busy)}
        onSignOut={onLogout}
      />

      {view === 'editor' ? (
        <CodeEditor userId={user.id} />
      ) : (
      <main className="mx-auto grid w-full flex-1 max-w-[1500px] gap-5 px-5 py-6 lg:grid-cols-[250px_minmax(0,1fr)_320px] lg:px-8">
        <aside className="rounded-xl border border-zinc-800 bg-[#0d0f14] p-4">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-zinc-500">Workflow</span>
            <Activity size={15} className="text-zinc-600" />
          </div>
          <div className="space-y-1">
            {steps.map((step, index) => (
              <div
                key={step.label}
                className={`flex items-center gap-3 rounded-lg px-3 py-3 ${
                  step.state === 'active' ? 'bg-cyan-400/[0.08] text-cyan-300' : 'text-zinc-500'
                }`}
              >
                {step.state === 'complete' ? (
                  <CheckCircle2 size={17} className="text-emerald-400" />
                ) : step.state === 'active' ? (
                  <LoaderCircle size={17} className="animate-spin" />
                ) : (
                  <div className="h-4 w-4 rounded-full border border-zinc-700" />
                )}
                <span className="text-sm">{step.label}</span>
                <span className="ml-auto text-xs text-zinc-700">0{index + 1}</span>
              </div>
            ))}
          </div>
        </aside>

        <section className="space-y-5">
          <div className="overflow-hidden rounded-xl border border-zinc-800 bg-[#0d0f14]">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div>
                <h1 className="font-semibold text-white">New verification</h1>
                <p className="mt-1 text-xs text-zinc-500">Upload a project and provide an error trace</p>
              </div>
              <StatusPill>Draft</StatusPill>
            </div>

            <div className="grid gap-5 p-5 md:grid-cols-2">
              <label className="block">
                <span className="mb-2 block text-xs font-medium text-zinc-400">Project archive</span>
                <span className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-zinc-700 bg-zinc-950/40 px-4 text-center transition hover:border-cyan-400/50">
                  {file ? (
                    <>
                      <FileArchive size={24} className="mb-3 text-cyan-300" />
                      <span className="max-w-full truncate text-sm text-zinc-200">{file.name}</span>
                      <span className="mt-1 text-xs text-zinc-600">Choose a different ZIP</span>
                    </>
                  ) : (
                    <>
                      <Upload size={24} className="mb-3 text-zinc-500" />
                      <span className="text-sm text-zinc-300">Drop a ZIP or browse</span>
                      <span className="mt-1 text-xs text-zinc-600">Project ZIP only</span>
                    </>
                  )}
                  <input type="file" accept=".zip,application/zip" className="sr-only" onChange={handleArchive} />
                </span>
              </label>

              <label className="block">
                <span className="mb-2 block text-xs font-medium text-zinc-400">Traceback or error</span>
                <textarea
                  value={traceback}
                  onChange={(event) => setTraceback(event.target.value)}
                  placeholder="Paste the traceback or describe the failing behavior..."
                  className="h-36 w-full resize-none rounded-lg border border-zinc-700 bg-zinc-950/60 p-3 font-mono text-xs leading-5 text-zinc-200 outline-none placeholder:text-zinc-700 focus:border-cyan-400/50"
                />
              </label>
            </div>

            <div className="flex flex-col gap-3 border-t border-zinc-800 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex items-center gap-2 text-[11px] text-zinc-600 sm:text-xs">
                <LockKeyhole size={14} />
                Execution is host-isolated by design
              </div>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={!file || !traceback.trim() || Boolean(busy)}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-600 sm:w-auto"
              >
                {busy === 'analyze' ? (
                  <LoaderCircle size={15} className="animate-spin" />
                ) : (
                  <Play size={15} fill="currentColor" />
                )}
                {busy === 'analyze' ? 'Analyzing...' : 'Analyze'}
              </button>
            </div>
            {error && (
              <div className="border-t border-red-900/60 bg-red-950/20 px-5 py-3 text-sm text-red-300">
                {error}
              </div>
            )}
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <article className="min-h-52 rounded-xl border border-zinc-800 bg-[#0d0f14] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-medium text-zinc-300">Root cause</h2>
                <StatusPill tone={analysis ? 'active' : 'neutral'}>
                  {analysis ? analysis.provider : 'Waiting'}
                </StatusPill>
              </div>
              {analysis ? (
                <div className="space-y-4">
                  <p className="text-sm leading-6 text-zinc-300">{analysis.root_cause}</p>
                  <div className="space-y-2">
                    {analysis.evidence.map((item, index) => (
                      <div key={`${item.path}-${index}`} className="rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
                        <div className="font-mono text-xs text-cyan-300">
                          {item.path}{item.line ? `:${item.line}` : ''}
                        </div>
                        <p className="mt-1 text-xs leading-5 text-zinc-500">{item.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex min-h-36 flex-col items-center justify-center text-center">
                  <XCircle size={22} className="mb-3 text-zinc-700" />
                  <p className="text-sm text-zinc-500">No analysis has been run</p>
                  <p className="mt-1 text-xs text-zinc-700">Evidence and file references will appear here.</p>
                </div>
              )}
            </article>

            <article className="min-h-52 rounded-xl border border-zinc-800 bg-[#0d0f14] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-medium text-zinc-300">Proposed patch</h2>
                <StatusPill tone={patchText ? 'active' : 'neutral'}>
                  {patchText ? 'Generated' : 'Waiting'}
                </StatusPill>
              </div>
              {patchText ? (
                <div>
                  <p className="mb-3 text-xs leading-5 text-zinc-400">{analysis.patch.summary}</p>
                  <pre className="max-h-72 overflow-auto rounded-md border border-zinc-800 bg-zinc-950 p-3 font-mono text-xs leading-5 text-zinc-300">
                    {patchText}
                  </pre>
                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={Boolean(busy)}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-md border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-sm text-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy === 'verify' ? <LoaderCircle size={15} className="animate-spin" /> : <ShieldCheck size={15} />}
                    {busy === 'verify' ? 'Verifying in sandbox...' : 'Verify proposed patch'}
                  </button>
                </div>
              ) : (
                <div className="flex min-h-36 flex-col items-center justify-center text-center">
                  <Code2 size={22} className="mb-3 text-zinc-700" />
                  <p className="text-sm text-zinc-500">Unified diff unavailable</p>
                  <p className="mt-1 text-xs text-zinc-700">No patch has been generated yet.</p>
                </div>
              )}
            </article>
          </div>
        </section>

        <aside className="space-y-5">
          <div className="rounded-xl border border-zinc-800 bg-[#0d0f14] p-5">
            <div className="mb-4 flex items-center gap-2">
              <ShieldCheck size={17} className="text-cyan-300" />
              <h2 className="text-sm font-medium text-zinc-300">Verification</h2>
            </div>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/40 p-4">
              <div className="text-xs uppercase tracking-wider text-zinc-600">Sandbox</div>
              <div className="mt-2 flex items-center gap-2 text-sm text-zinc-500">
                <span className={`h-2 w-2 rounded-full ${evidenceResult ? 'bg-cyan-300' : 'border border-zinc-600'}`} />
                {evidenceResult ? `${evidenceResult.provider} - ${evidenceResult.status}` : 'Not started'}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-zinc-800 p-3">
                <div className="text-[11px] text-zinc-600">Exit code</div>
                <div className="mt-1 font-mono text-sm text-zinc-300">{evidenceResult?.exit_code ?? '—'}</div>
              </div>
              <div className="rounded-lg border border-zinc-800 p-3">
                <div className="text-[11px] text-zinc-600">Duration</div>
                <div className="mt-1 font-mono text-sm text-zinc-300">
                  {evidenceResult ? `${evidenceResult.duration_ms} ms` : '—'}
                </div>
              </div>
            </div>
            {evidenceResult && (
              <div className="mt-3 space-y-2">
                {evidenceResult.provider === 'mock' && (
                  <div className="rounded-md border border-amber-700/40 bg-amber-950/20 p-3 text-xs text-amber-300">
                    Mock result only - no real test execution occurred.
                  </div>
                )}
                {evidenceResult.stdout && (
                  <pre className="max-h-28 overflow-auto rounded-md bg-zinc-950 p-3 font-mono text-[11px] text-zinc-400">
                    {evidenceResult.stdout}
                  </pre>
                )}
                {evidenceResult.stderr && (
                  <pre className="max-h-28 overflow-auto rounded-md border border-red-900/30 bg-red-950/10 p-3 font-mono text-[11px] text-red-300">
                    {evidenceResult.stderr}
                  </pre>
                )}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-zinc-800 bg-[#0d0f14] p-5">
            <div className="mb-3 text-xs font-medium uppercase tracking-wider text-zinc-600">Human approval</div>
            <p className="mb-4 text-xs leading-5 text-zinc-500">
              {decision
                ? `Decision: ${decision.decision}`
                : realEvidence
                  ? 'Real sandbox verification succeeded.'
                  : 'Approval remains disabled unless real sandbox verification succeeds.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDecision('reject')}
                disabled={!verification || Boolean(busy) || Boolean(decision)}
                className="rounded-md border border-zinc-700 px-3 py-2 text-xs text-zinc-400 disabled:cursor-not-allowed disabled:text-zinc-600"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => handleDecision('approve')}
                disabled={!realEvidence || Boolean(busy) || Boolean(decision)}
                className="rounded-md bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-600"
              >
                Approve
              </button>
            </div>
          </div>
        </aside>
      </main>
      )}
      <Footer />
      {showHistory && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="analysis-history-title"
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-xl border border-zinc-700 bg-[#0d0f14] shadow-2xl">
            <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-4">
              <div>
                <h2 id="analysis-history-title" className="font-semibold text-white">
                  Analysis history
                </h2>
                <p className="mt-1 text-xs text-zinc-500">
                  Saved analyses from this browser
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistory(false)}
                className="rounded-md border border-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-900"
              >
                Close
              </button>
            </div>
            <div className="max-h-[calc(85vh-76px)] space-y-2 overflow-y-auto p-4">
              {busy === 'history' ? (
                <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500">
                  <LoaderCircle size={16} className="animate-spin" />
                  Loading history...
                </div>
              ) : error ? (
                <p className="rounded-md border border-red-900/60 bg-red-950/20 p-3 text-sm text-red-300">
                  {error}
                </p>
              ) : historyItems.length ? (
                historyItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectHistory(item)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-950/50 p-4 text-left transition hover:border-cyan-400/40"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-cyan-300">
                        {item.archive_name}
                      </span>
                      <span className="text-xs text-zinc-600">{item.created_at} UTC</span>
                    </div>
                    <p className="mt-2 line-clamp-2 text-sm text-zinc-300">
                      {item.result.root_cause}
                    </p>
                    <p className="mt-1 truncate font-mono text-xs text-zinc-600">
                      {item.traceback}
                    </p>
                  </button>
                ))
              ) : (
                <p className="py-10 text-center text-sm text-zinc-500">
                  {historyProjects.length
                    ? 'No saved analyses were found.'
                    : 'No analysis history is saved in this browser yet.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function App() {
  const [path, setPath] = useState(window.location.pathname)
  const [authStatus, setAuthStatus] = useState(() =>
    getAuthToken() ? 'checking' : 'anonymous',
  )
  const [user, setUser] = useState(null)
  const [notice, setNotice] = useState('')

  const navigate = useCallback((nextPath, nextNotice = '', replace = false) => {
    if (replace) {
      window.history.replaceState({}, '', nextPath)
    } else {
      window.history.pushState({}, '', nextPath)
    }
    setPath(nextPath)
    setNotice(nextNotice)
  }, [])

  useEffect(() => {
    function handlePopState() {
      setPath(window.location.pathname)
      setNotice('')
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  useEffect(() => {
    let active = true
    if (!getAuthToken()) return undefined

    getCurrentUser()
      .then((currentUser) => {
        if (!active) return
        setUser(currentUser)
        setAuthStatus('authenticated')
      })
      .catch(() => {
        if (!active) return
        clearAuthToken()
        setUser(null)
        setAuthStatus('anonymous')
      })

    return () => {
      active = false
    }
  }, [])

  const isLegalRoute = path === '/privacy' || path === '/terms'
  const route =
    authStatus === 'authenticated'
      ? path === '/' || isLegalRoute
        ? path
        : path === '/editor'
          ? '/editor'
          : '/dashboard'
      : path === '/dashboard' || path === '/editor'
        ? '/login'
        : path

  useEffect(() => {
    if (authStatus !== 'checking' && route !== path) {
      window.history.replaceState({}, '', route)
    }
  }, [authStatus, path, route])

  function handleAuthenticated(result) {
    saveAuthToken(result.access_token)
    setUser(result.user)
    setAuthStatus('authenticated')
    navigate('/dashboard', '', true)
  }

  async function handleLogout() {
    let signedOutNotice = ''
    try {
      await logoutAccount()
    } catch {
      signedOutNotice = 'Signed out on this device. The server session could not be revoked.'
    } finally {
      clearAuthToken()
      setUser(null)
      setAuthStatus('anonymous')
      navigate('/', signedOutNotice, true)
    }
  }

  if (route === '/privacy') {
    return (
      <PrivacyPage
        user={user}
        onNavigate={navigate}
        onSignOut={handleLogout}
      />
    )
  }

  if (route === '/terms') {
    return (
      <TermsPage
        user={user}
        onNavigate={navigate}
        onSignOut={handleLogout}
      />
    )
  }

  if (authStatus === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#090b10] text-sm text-zinc-500">
        <LoaderCircle size={18} className="mr-3 animate-spin text-cyan-300" />
        Checking your session...
      </div>
    )
  }

  if (authStatus === 'authenticated' && route === '/') {
    return (
      <HomePage
        onNavigate={navigate}
        user={user}
        onSignOut={handleLogout}
        notice={notice}
      />
    )
  }

  if (authStatus === 'authenticated') {
    return (
      <Dashboard
        user={user}
        onLogout={handleLogout}
        onNavigate={navigate}
        view={route === '/editor' ? 'editor' : 'dashboard'}
      />
    )
  }

  if (route === '/login' || route === '/register') {
    return (
      <AuthPage
        mode={route.slice(1)}
        onNavigate={navigate}
        onAuthenticated={handleAuthenticated}
        notice={notice}
      />
    )
  }
  return <HomePage onNavigate={navigate} notice={notice} />
}

export default App
