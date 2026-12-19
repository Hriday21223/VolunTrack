import { tr } from '@/lib/i18n.js'

// Event group messages (#1625). See server/routes/eventChat.js.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
export const POLL_MS = 6_000

export async function eventChatApi(path, { method = 'GET', body } = {}) {
  const token = localStorage.getItem('voluntrack:auth_token')
  const res = await fetch(`${apiUrl}/event-chat${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) {
    const e = new Error(d.error || tr('Something went wrong. Please try again.'))
    e.status = res.status
    e.closed = !!d.closed
    throw e
  }
  return d
}

export const eventChatPath = (taskId) => `/event-chat/${encodeURIComponent(taskId)}`
