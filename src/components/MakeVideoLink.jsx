import { useEffect, useState } from 'react'
import { Video } from 'lucide-react'
import { videoApi } from '@/lib/videoCall.js'

// "Make a video link" in the admin panel: makes a VolunTrack call and hands
// its link to the page. Shows nothing until video calls are set up.
// kind: 'team' (admins only) or 'guest' (anyone with the link).
let asked = null
const isOn = () => { asked ||= videoApi().then((d) => d.on).catch(() => { asked = null; return false }); return asked }

export default function MakeVideoLink({ kind, onLink, onError, icon = false }) {
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { let live = true; isOn().then((v) => { if (live) setOn(v) }); return () => { live = false } }, [])
  if (!on) return null
  const make = async () => {
    setBusy(true)
    try { onLink((await videoApi('/rooms', { kind })).link) } catch (e) { onError?.(e.message || 'Could not make a video link.') } finally { setBusy(false) }
  }
  return icon
    ? <button type="button" onClick={make} disabled={busy} className="btn-ghost px-2" aria-label="Make a video link" title="Make a video link"><Video className="w-5 h-5" /></button>
    : <button type="button" onClick={make} disabled={busy} className="btn-ghost btn-sm mt-1"><Video className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {busy ? 'Making it…' : 'Make a video link'}</button>
}
