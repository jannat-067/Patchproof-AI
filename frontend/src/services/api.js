const LOCAL_API_URL = 'http://127.0.0.1:8000'
const PRODUCTION_API_URL = 'https://patchproof-api-4vg6.onrender.com'
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? LOCAL_API_URL : PRODUCTION_API_URL)
).replace(/\/$/, '')
const AUTH_TOKEN_KEY = 'patchproof.auth-token'
const HEALTH_CHECK_TIMEOUT_MS = 8000
const HEALTH_RETRY_INTERVAL_MS = 5000
const HEALTH_MAX_ATTEMPTS = 12
const BACKEND_READY_CACHE_MS = 60_000

let backendReadyUntil = 0
let backendWakePromise = null

function wait(milliseconds) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

async function wakeBackend(onRetry) {
  for (let attempt = 1; attempt <= HEALTH_MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController()
    const timeout = window.setTimeout(
      () => controller.abort(),
      HEALTH_CHECK_TIMEOUT_MS,
    )
    let shouldRetry = false

    try {
      const response = await fetch(`${API_BASE_URL}/health`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!response.ok) throw new Error(`Health check returned ${response.status}.`)

      const health = await response.json()
      if (health?.status !== 'ok') throw new Error('Backend health check failed.')

      backendReadyUntil = Date.now() + BACKEND_READY_CACHE_MS
      return
    } catch {
      if (attempt === HEALTH_MAX_ATTEMPTS) {
        throw new Error(
          'The backend did not become ready after several attempts. Render may still be waking; check the API URL and CORS_ORIGINS, then try again.',
        )
      }
      shouldRetry = true
    } finally {
      window.clearTimeout(timeout)
    }

    if (shouldRetry) {
      for (
        let secondsRemaining = HEALTH_RETRY_INTERVAL_MS / 1000;
        secondsRemaining > 0;
        secondsRemaining -= 1
      ) {
        onRetry?.(attempt + 1, HEALTH_MAX_ATTEMPTS, secondsRemaining)
        await wait(1000)
      }
    }
  }
}

export function ensureBackendReady(onRetry) {
  if (Date.now() < backendReadyUntil) return Promise.resolve()
  if (backendWakePromise) return backendWakePromise

  backendWakePromise = wakeBackend(onRetry).finally(() => {
    backendWakePromise = null
  })
  return backendWakePromise
}

async function request(path, options = {}) {
  await ensureBackendReady()
  const headers = new Headers(options.headers || {})
  const token = getAuthToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers })
  } catch (error) {
    if (error instanceof TypeError) {
      backendReadyUntil = 0
      throw new Error(
        'Could not reach the backend. Check VITE_API_BASE_URL and the Render CORS_ORIGINS setting.',
      )
    }
    throw error
  }
  const contentType = response.headers.get('content-type') || ''
  const body = contentType.includes('application/json') ? await response.json() : null

  if (!response.ok) {
    const message =
      body?.detail ||
      body?.error?.message ||
      `Request failed with status ${response.status}`
    throw new Error(typeof message === 'string' ? message : 'Request failed')
  }

  return body
}

export function getAuthToken() {
  return window.localStorage.getItem(AUTH_TOKEN_KEY)
}

export function saveAuthToken(token) {
  window.localStorage.setItem(AUTH_TOKEN_KEY, token)
}

export function clearAuthToken() {
  window.localStorage.removeItem(AUTH_TOKEN_KEY)
}

export function registerAccount(details) {
  return request('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(details),
  })
}

export function loginAccount(identity, password) {
  return request('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity, password }),
  })
}

export function getCurrentUser() {
  return request('/auth/me')
}

export function logoutAccount() {
  return request('/auth/logout', { method: 'POST' })
}

export function explainCode(code, language) {
  return request('/code/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language }),
  })
}

export function runPythonCode(code) {
  return request('/code/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, language: 'Python' }),
  })
}

export function getHealth() {
  return request('/health')
}

export function uploadProject(file) {
  const formData = new FormData()
  formData.append('file', file)
  return request('/projects/upload', {
    method: 'POST',
    body: formData,
  })
}

export function analyzeProject(projectId, traceback) {
  return request(`/projects/${projectId}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ traceback }),
  })
}

export function getProjectAnalysisHistory(projectId) {
  return request(`/projects/${projectId}/analysis-history`)
}

export function verifyPatch(projectId, unifiedDiff) {
  return request(`/projects/${projectId}/verify-patch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unified_diff: unifiedDiff }),
  })
}

export function approvePatch(projectId, verificationId) {
  return request(`/projects/${projectId}/approve-patch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ verification_id: verificationId }),
  })
}

export function rejectPatch(projectId, verificationId) {
  return request(`/projects/${projectId}/reject-patch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ verification_id: verificationId }),
  })
}
