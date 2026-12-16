// Keeps the personal challenge the same on every device (#1522): a choice is
// saved on the device and sent to the account; the newest one (by `at`) wins.
import { readChallengeChoices, saveChallengeChoice } from '@/lib/personalChallenge.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const token = () => localStorage.getItem('voluntrack:auth_token')
const newer = (a, b) => !b?.at || (a?.at && Date.parse(a.at) > Date.parse(b.at))

/** Save a choice here and on the account. Returns what was saved. */
export function saveChallengeEverywhere(userId, value) {
  const stamped = saveChallengeChoice(userId, value)
  const t = token()
  if (t && stamped) {
    fetch(`${apiUrl}/portfolio/challenge-state`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ choice: stamped }),
    }).catch(() => { /* offline: sent again next time the card loads */ })
  }
  return stamped
}

/**
 * The account's choice unless this device's is newer (saved here when it
 * is newer), else null; a newer choice on this device is sent up instead.
 */
export async function pullChallengeChoice(userId) {
  const t = token()
  if (!t) return null
  try {
    const res = await fetch(`${apiUrl}/portfolio/challenge-state`, { headers: { Authorization: `Bearer ${t}` } })
    if (!res.ok) return null
    const { choice } = await res.json()
    const local = readChallengeChoices()[userId] || null
    // Returned even when this device already has it: a second call (React's
    // double effects) may find it saved by the first and must still show it.
    if (choice && !newer(local, choice)) {
      if (newer(choice, local)) saveChallengeChoice(userId, choice)
      return choice
    }
    if (local && newer(local, choice)) {
      // An older device, or one from before #1522: give its choice a time once.
      saveChallengeEverywhere(userId, local.at ? local : { ...local, at: new Date(0).toISOString() })
    }
  } catch { /* offline */ }
  return null
}
