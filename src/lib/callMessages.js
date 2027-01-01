// What people in a video call send each other through LiveKit: chat, emoji
// reactions and raised hands. None of it goes through or is kept on our server.
// Who sent it comes from LiveKit, never from the message itself. Pure, for tests.
export const MAX_CHAT = 500
export const REACTIONS = ['👍', '❤️', '😂', '🎉', '👏', '😮']
export const pack = (m) => new TextEncoder().encode(JSON.stringify(m))

/** The bytes someone sent → a message we know, or null. */
export function unpack(bytes) {
  let m
  try { if (bytes.length > 4000) return null; m = JSON.parse(new TextDecoder().decode(bytes)) } catch { return null }
  if (m?.t === 'chat') { const text = String(m.text ?? '').trim().slice(0, MAX_CHAT); return text ? { t: 'chat', text } : null }
  if (m?.t === 'react') return REACTIONS.includes(m.emoji) ? { t: 'react', emoji: m.emoji } : null
  if (m?.t === 'hand') return { t: 'hand', up: m.up === true }
  // Someone just came in: whoever has a hand up says so again.
  if (m?.t === 'hi') return { t: 'hi' }
  return null
}
