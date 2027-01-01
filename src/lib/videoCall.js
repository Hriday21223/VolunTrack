// Video calls (server/routes/videoCalls.js).
const apiUrl = import.meta.env.VITE_API_URL || '/api'

export async function videoApi(path = '', body) {
  const token = localStorage.getItem('voluntrack:auth_token')
  const r = await fetch(`${apiUrl}/video${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(d.error || ''), { status: r.status, signIn: d.signIn })
  return d
}

// Being in a call counts as being here, so the away lock doesn't cover the
// call while someone shares another window.
let on = false
export const inCall = () => on
export const setInCall = (v) => { on = v }
