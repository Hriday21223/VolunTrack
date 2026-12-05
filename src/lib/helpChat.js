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

// Whether the team is taking new chats, and about how long the wait is (#1132).
export const deskStatus = () => call('/status')

export const startChat = ({ name, message, page, turnstileToken }) =>
  call('/chats', { method: 'POST', body: { name, message, page, turnstileToken } })
export const readChat = (chat, after) =>
  call(`/chats/${encodeURIComponent(chat.id)}${after ? `?after=${encodeURIComponent(after)}` : ''}`, { token: chat.token })
export const sendChat = (chat, body, image) =>
  call(`/chats/${encodeURIComponent(chat.id)}/messages`, { method: 'POST', body: { body, image }, token: chat.token })

// A picture on a message (#1130), as an object URL for <img>; the caller
// revokes it. Pictures need the chat's token, so they can't be a plain src.
export async function chatImageUrl(chat, messageId) {
  const res = await fetch(`${api()}/help-desk/chats/${encodeURIComponent(chat.id)}/images/${encodeURIComponent(messageId)}`, { headers: { 'X-Help-Token': chat.token } })
  if (!res.ok) throw new Error('Picture not found')
  return URL.createObjectURL(await res.blob())
}

// Shrinks a picture to at most 1600 px on its longest side and re-encodes it
// as a JPEG, which keeps it small and drops the photo's location and other
// hidden data. Resolves a data: URL, or rejects if it isn't a picture we can
// read or still comes out too big.
export const MAX_IMAGE_BYTES = 700 * 1024
export function shrinkImage(file, max = 1600) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type) || file.size > 20 * 1024 * 1024) { reject(new Error('not a picture')); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
      const w = Math.max(1, Math.round(img.naturalWidth * scale))
      const h = Math.max(1, Math.round(img.naturalHeight * scale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#fff' // a see-through PNG would otherwise turn black
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(img, 0, 0, w, h)
      for (const q of [0.82, 0.7, 0.55, 0.4]) {
        const data = canvas.toDataURL('image/jpeg', q)
        if ((data.length - 23) * 0.75 <= MAX_IMAGE_BYTES) { resolve(data); return }
      }
      reject(new Error('too big'))
    }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('not a picture')) }
    img.src = url
  })
}
// Rate an ended chat once (#1141): 'up' or 'down', with an optional comment.
export const rateChat = (chat, rating, comment) =>
  call(`/chats/${encodeURIComponent(chat.id)}/rating`, { method: 'POST', body: { rating, comment }, token: chat.token })
export const endChat = (chat) =>
  call(`/chats/${encodeURIComponent(chat.id)}/end`, { method: 'POST', token: chat.token })

// Answers the team saved for the help assistant ([{ q, a }]), plus the
// signed-in person's school's own (#1178, `school: true`); [] on any failure.
export async function learnedAnswers() {
  try {
    const token = localStorage.getItem('voluntrack:auth_token')
    const res = await fetch(`${api()}/help-desk/answers`, token ? { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' } : undefined)
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data.answers) ? data.answers.filter((x) => x && x.q && x.a) : []
  } catch { return [] }
}
