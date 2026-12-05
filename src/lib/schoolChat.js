import { tr } from '@/lib/i18n.js'

// Messages with your school (#1174). See server/routes/schoolChat.js.

const apiUrl = import.meta.env.VITE_API_URL || '/api'
export const CHAT_TOKEN_KEY = 'voluntrack:school-chat-token'
export const POLL_MS = 5_000

function headers() {
  const h = { 'Content-Type': 'application/json' }
  const auth = localStorage.getItem('voluntrack:auth_token')
  if (auth) h.Authorization = `Bearer ${auth}`
  else {
    // An inactive student who can't sign in: the 2-hour token from the sign-in page.
    const chat = sessionStorage.getItem(CHAT_TOKEN_KEY)
    if (chat) h['x-school-chat-token'] = chat
  }
  return h
}

export async function chatApi(path, body) {
  const res = await fetch(`${apiUrl}/school-chat${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: headers(),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = new Error(d.error || tr('Something went wrong. Please try again.'))
    e.status = res.status
    throw e
  }
  return d
}

export const timeLabel = (at) => {
  const d = new Date(at)
  const today = new Date().toDateString() === d.toDateString()
  return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}
