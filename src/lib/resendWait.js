// How long someone waits before asking for another emailed code (#1212).
export const RESEND_WAIT_MS = 3 * 60 * 1000

// Whole seconds left in the wait after a code sent at `sentAt` (ms).
export function resendLeft(sentAt, now = Date.now()) {
  if (!sentAt) return 0
  return Math.max(0, Math.ceil((sentAt + RESEND_WAIT_MS - now) / 1000))
}

// 179 → "2:59"
export function formatWait(seconds) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
