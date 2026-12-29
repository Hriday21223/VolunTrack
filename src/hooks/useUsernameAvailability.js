import { useEffect, useState } from 'react'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
// Same rule as the server's cleanUsername (server/childAccounts.js).
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/
export const USERNAME_CHECK_DELAY_MS = 400

/**
 * Asks the server whether a username is free while it's typed (#1824),
 * 400 ms after the last keystroke. Usernames only: anything with an @ (an
 * email) is never sent. Returns 'idle' (empty, wrong format, or the check
 * couldn't run), 'checking', 'available' or 'taken'. Only a hint: the check
 * when the account is made is the one that counts.
 */
export function useUsernameAvailability(value) {
  const name = String(value || '').trim().toLowerCase()
  const checkable = !name.includes('@') && USERNAME_RE.test(name)
  const [result, setResult] = useState({ name: '', status: 'idle' })

  useEffect(() => {
    if (!checkable) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setResult({ name, status: 'checking' })
      try {
        const res = await fetch(`${apiUrl}/auth/username-available`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: name }),
          signal: controller.signal,
        })
        const d = await res.json().catch(() => ({}))
        if (!res.ok || typeof d.available !== 'boolean') throw new Error('no answer')
        setResult({ name, status: d.available ? 'available' : 'taken' })
      } catch {
        if (!controller.signal.aborted) setResult({ name, status: 'idle' })
      }
    }, USERNAME_CHECK_DELAY_MS)
    return () => { clearTimeout(timer); controller.abort() }
  }, [name, checkable])

  if (!checkable || result.name !== name) return 'idle'
  return result.status
}
