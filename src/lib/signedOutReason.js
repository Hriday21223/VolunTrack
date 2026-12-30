// Why the app just signed someone out, kept for one page load so the sign-in
// page can say it (an admin paused the account, it went inactive, or the
// session ended). Without this they landed on Sign in with no reason.
const KEY = 'voluntrack:signed-out-reason'

export function reasonFromResponse(data) {
  if (data?.accountPaused) return 'paused'
  if (data?.accountInactive) return 'inactive'
  return 'ended'
}

export function saveSignedOutReason(reason) {
  try { sessionStorage.setItem(KEY, reason) } catch {}
}

/** Reads and forgets the reason; null when there is none. */
export function takeSignedOutReason() {
  try {
    const r = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return r
  } catch { return null }
}
