// Event group messages (#1625): the pure parts, shared by the routes and the
// tests. See server/routes/eventChat.js.

export const MAX_MESSAGE = 1000
// Messages are deleted this many days after the event's date.
export const KEEP_DAYS_AFTER_EVENT = 30
// Each person is told (bell + push) at most this often per event.
export const NOTIFY_EVERY_MINUTES = 15

export function cleanBody(raw) {
  const body = typeof raw === 'string' ? raw.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : ''
  if (!body) return { error: 'Write a message first.' }
  if (body.length > MAX_MESSAGE) return { error: `Keep it under ${MAX_MESSAGE} characters.` }
  return { body }
}

// Volunteers are shown to each other by first name and last initial only
// ("Maya K."), never their full name or email.
export function shortName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'Volunteer'
  const first = parts[0]
  const last = parts.length > 1 ? parts[parts.length - 1] : ''
  return last ? `${first} ${last[0].toUpperCase()}.` : first
}

// Who may do what, from the person's place in the event:
// 'host' (organizer or co-host), 'volunteer' (approved sign-up), 'parent'
// (a linked parent of an approved volunteer: reads only).
export function permissionsFor(place, { closed = false, suspended = false } = {}) {
  if (!place || closed) return { read: false, post: false, moderate: false }
  return {
    read: true,
    post: (place === 'host' || place === 'volunteer') && !suspended,
    moderate: place === 'host',
  }
}
