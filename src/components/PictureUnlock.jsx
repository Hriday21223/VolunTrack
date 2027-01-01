import { useEffect, useState } from 'react'
import PictureKeySteps from '@/components/PictureKeySteps.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// POST the 4 pictures with a session token. Throws { message, signOut, triesLeft }.
async function checkWith(token, picks) {
  const r = await fetch(`${apiUrl}/auth/reauth/picture`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ picks }),
  })
  const d = await r.json().catch(() => ({}))
  if (r.ok) return d
  throw Object.assign(new Error(d.error || tr('Something went wrong. Please try again.')), { signOut: Boolean(d.signOut), triesLeft: d.triesLeft })
}

// The picture key on a lock screen: the website's away lock (AwayLock) and the
// phone app's lock (AppLock). `token` is the session being unlocked, `check`
// tries the 4 pictures (by default with that token, leaving the session as it is); the fifth wrong try signs out, as with the PIN.
export default function PictureUnlock({ token, check, onUnlocked, onSignOut }) {
  const [sets, setSets] = useState(null)
  const [tryN, setTryN] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    fetch(`${apiUrl}/auth/reauth/picture`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || tr('Something went wrong. Please try again.'))
        if (live) setSets(d.sets)
      })
      .catch((e) => { if (live) setErr(e instanceof TypeError ? tr('Something went wrong. Please try again.') : e.message) })
    return () => { live = false }
  }, [token])

  const done = async (picks) => {
    setBusy(true); setErr('')
    try {
      await (check ? check(picks) : checkWith(token, picks))
      onUnlocked()
    } catch (e) {
      if (e.signOut) {
        setErr(tr('Too many wrong tries, so we signed you out.'))
        setTimeout(onSignOut, 1500)
        return // stays disabled until it's gone
      }
      setErr(e.message + (e.triesLeft != null ? ` ${tr('{n} tries left.', { n: e.triesLeft })}` : ''))
      setTryN((n) => n + 1)
    }
    setBusy(false)
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-earth-300 text-center">{tr('Tap your picture in each step')}</p>
      {sets
        ? <PictureKeySteps key={tryN} sets={sets} onDone={done} shuffle dark disabled={busy} />
        : !err && <p className="text-center text-sm text-earth-400">{tr('Loading…')}</p>}
      {err && <p role="alert" className="text-center text-sm text-rose-300">{err}</p>}
    </div>
  )
}
