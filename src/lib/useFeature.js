// useFeature('key') → true / false for the signed-in person (#1832). Reads
// GET /api/features/me once per page load (shared by every caller) and is
// off while loading, signed out, offline or for an unknown key. The rules are
// in server/featureSwitches.js; see CLAUDE.md → "Optional features".
import { useEffect, useState } from 'react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const TOKEN_KEY = 'voluntrack:auth_token'

let cache = null // { token, promise, value }

function token() {
  try { return localStorage.getItem(TOKEN_KEY) || '' } catch { return '' }
}

export function loadFeatures() {
  const t = token()
  if (!t) return Promise.resolve({})
  if (cache && cache.token === t) return cache.promise
  const entry = { token: t, value: null }
  entry.promise = fetch(`${apiUrl}/features/me`, { headers: { Authorization: `Bearer ${t}` } })
    .then((r) => (r.ok ? r.json() : {}))
    .then((d) => (d && typeof d.features === 'object' && d.features) || {})
    .catch(() => ({}))
    .then((map) => { entry.value = map; return map })
  cache = entry
  return entry.promise
}

export const FEATURES_CHANGED = 'voluntrack:features-changed'

// After a settings card saves, so the next read is fresh; cards on the page
// that depend on a switch listen for FEATURES_CHANGED and reload.
export function forgetFeatures() {
  cache = null
  try { window.dispatchEvent(new Event(FEATURES_CHANGED)) } catch { /* no window */ }
}

export function useFeature(key) {
  const [on, setOn] = useState(() => (cache && cache.token === token() && cache.value ? cache.value[key] === true : false))
  useEffect(() => {
    let live = true
    const read = () => loadFeatures().then((map) => { if (live) setOn(map[key] === true) })
    read()
    window.addEventListener(FEATURES_CHANGED, read)
    return () => { live = false; window.removeEventListener(FEATURES_CHANGED, read) }
  }, [key])
  return on
}
