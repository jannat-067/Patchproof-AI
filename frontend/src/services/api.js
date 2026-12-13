const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, options)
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
