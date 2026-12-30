// Small fetch helper for /api/extras (#1837). Answers { ok, status, data }.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
export const authToken = () => { try { return localStorage.getItem('voluntrack:auth_token') || '' } catch { return '' } }

export async function extrasApi(path, { method = 'GET', body, raw, type } = {}) {
  const t = authToken()
  if (!t) return { ok: false, status: 401, data: {} }
  const headers = { Authorization: `Bearer ${t}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (raw) headers['Content-Type'] = type
  try {
    const res = await fetch(`${apiUrl}/extras${path}`, { method, headers, body: raw || (body !== undefined ? JSON.stringify(body) : undefined) })
    const data = (res.headers.get('content-type') || '').includes('json') ? await res.json().catch(() => ({})) : {}
    return { ok: res.ok, status: res.status, data }
  } catch {
    return { ok: false, status: 0, data: {} }
  }
}

// A file from /api/extras (CSV, receipt picture) opened or saved through a blob.
export async function extrasBlob(path) {
  const t = authToken()
  const res = await fetch(`${apiUrl}/extras${path}`, { headers: { Authorization: `Bearer ${t}` } })
  if (!res.ok) throw new Error('download failed')
  return res.blob()
}
