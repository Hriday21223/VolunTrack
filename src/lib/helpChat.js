// Live help desk (#1128): the visitor's side. The chat's id and token are
// kept on this device so the chat survives a reload or moving between pages;
// the token is the only thing that can read or write it.
const KEY = 'voluntrack:help-chat'
const api = () => import.meta.env.VITE_API_URL || '/api'

export function savedChat() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null')
    return v && typeof v.id === 'string' && /^[0-9a-f]{64}$/.test(v.token || '') ? v : null
  } catch { return null }
}
export function saveChat(chat) {
  try { localStorage.setItem(KEY, JSON.stringify(chat)) } catch { /* private mode */ }
}
export function forgetChat() {
  try { localStorage.removeItem(KEY) } catch { /* private mode */ }
}

async function call(path, { method = 'GET', body, token } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  if (token) headers['X-Help-Token'] = token
  const auth = localStorage.getItem('voluntrack:auth_token')
  if (auth) headers.Authorization = `Bearer ${auth}`
  const res = await fetch(`${api()}/help-desk${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed')
    err.status = res.status
    err.data = data
    throw err
  }
  return data
}

export const startChat = ({ name, message, page, turnstileToken }) =>
  call('/chats', { method: 'POST', body: { name, message, page, turnstileToken } })
export const readChat = (chat, after) =>
  call(`/chats/${encodeURIComponent(chat.id)}${after ? `?after=${encodeURIComponent(after)}` : ''}`, { token: chat.token })
export const sendChat = (chat, body) =>
  call(`/chats/${encodeURIComponent(chat.id)}/messages`, { method: 'POST', body: { body }, token: chat.token })
export const endChat = (chat) =>
  call(`/chats/${encodeURIComponent(chat.id)}/end`, { method: 'POST', token: chat.token })

// Answers the team saved for the help assistant ([{ q, a }]); [] on any failure.
export async function learnedAnswers() {
  try {
    const res = await fetch(`${api()}/help-desk/answers`)
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data.answers) ? data.answers.filter((x) => x && x.q && x.a) : []
  } catch { return [] }
}
