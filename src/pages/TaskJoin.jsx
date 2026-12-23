import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Video, Timer, CheckCircle2, CalendarDays, Clock, RefreshCw, ArrowLeft } from 'lucide-react'
import { tr } from '@/lib/i18n.js'

// /online/:taskId (#1075): an approved volunteer's join page for a Task
// Maker's online task. It counts down to 10 minutes before the start, then
// shows Join now; the server gives out the meeting link only then and checks
// them in. The meeting link is never in a list or an email. The same idea as
// our own online events (/events/ticket, #1073).

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

function countdownText(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(s / 86400)
  const h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (d > 0) return tr('{d} d {h} h', { d, h })
  if (h > 0) return tr('{h} h {m} min', { h, m: String(m).padStart(2, '0') })
  return `${m}:${String(sec).padStart(2, '0')}`
}

const fmtTime = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export default function TaskJoin() {
  const { taskId } = useParams()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(taskId)}/join`, { headers: authHeaders() })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error || tr('Could not load the join page.'))
      setData(body)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [taskId])

  useEffect(() => { load() }, [load])

  // Server clock minus ours, so the countdown matches the server's window.
  const skew = data?.serverNow ? new Date(data.serverNow).getTime() - Date.now() : 0
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])

  const join = data?.join
  const opensAt = join ? new Date(join.opensAt).getTime() : 0
  const early = join?.state === 'early' && now + skew < opensAt
  // The countdown ran out: ask the server whether it's open now.
  useEffect(() => {
    if (join?.state === 'early' && now + skew >= opensAt) load()
  }, [join?.state, now, skew, opensAt, load])

  const go = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`${apiUrl}/school/public-tasks/${encodeURIComponent(taskId)}/join`, { method: 'POST', headers: authHeaders() })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) { load(); throw new Error(body.error || tr('Could not open the meeting. Try again.')) }
      setJoined(body.meetingUrl)
      setTimeout(() => window.location.assign(body.meetingUrl), 2500)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-8">
      <Link to="/attendance" className="inline-flex items-center gap-1 text-sm text-earth-500 hover:text-earth-800 dark:hover:text-earth-200"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> {tr('My sign-ups')}</Link>
      {error && !data ? (
        <div className="mt-8 text-center">
          <Video className="w-10 h-10 mx-auto text-brand-600" aria-hidden="true" />
          <p className="mt-3 text-earth-700 dark:text-earth-200">{error}</p>
        </div>
      ) : !data ? (
        <p className="mt-16 text-center text-earth-500">{tr('Loading…')}</p>
      ) : (
        <div className="mt-4 rounded-3xl bg-[#10241A] text-[#EEF3EC] p-6 shadow-xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-300">{tr('Your join page')}</p>
          <h1 className="mt-2 text-2xl font-bold leading-tight">{data.title}</h1>
          {data.organizer && <p className="mt-1 text-[#A9C2B4]">{tr('with {name}', { name: data.organizer })}</p>}

          {joined ? (
            <div className="mt-5 rounded-2xl bg-emerald-500/20 ring-2 ring-emerald-400 px-4 py-5" role="status">
              <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-300" aria-hidden="true" />
              <p className="mt-2 text-xl font-bold">{tr('You’re checked in automatically')}</p>
              <p className="mt-1 text-sm text-[#cfe0d6]">{tr('Opening the meeting now…')}</p>
              <a href={joined} className="btn-primary inline-flex items-center gap-2 mt-4"><Video className="w-4 h-4" aria-hidden="true" /> {tr('Open the meeting')}</a>
            </div>
          ) : !join ? (
            <p className="mt-5 rounded-xl bg-white/10 px-4 py-3 text-[#A9C2B4]">{tr('The Task Maker hasn’t set a start time yet, so the join button can’t open. Ask them, or check back later.')}</p>
          ) : join.state === 'over' ? (
            <p className="mt-5 rounded-xl bg-white/10 px-4 py-3 text-[#A9C2B4]">{tr('This meeting has ended.')}</p>
          ) : early ? (
            <div className="mt-5 rounded-2xl bg-white/10 px-4 py-5" role="timer" aria-live="off">
              <p className="text-sm text-[#A9C2B4] flex items-center justify-center gap-1"><Timer className="w-4 h-4" aria-hidden="true" /> {tr('The join button appears in')}</p>
              <p className="mt-1 text-4xl font-bold tabular-nums">{countdownText(opensAt - (now + skew))}</p>
              <p className="mt-2 text-xs text-[#A9C2B4]">{tr('It opens 10 minutes before the start. Keep this page open, or come back then.')}</p>
            </div>
          ) : (
            <div className="mt-5">
              {data.checkedInAt && (
                <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-1.5 text-emerald-200 text-sm font-semibold">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> {tr('You’re checked in ({time})', { time: fmtTime(data.checkedInAt) })}
                </p>
              )}
              <div>
                <button type="button" onClick={go} disabled={busy} className="btn-primary px-8 py-3 text-lg inline-flex items-center gap-2"><Video className="w-5 h-5" aria-hidden="true" /> {busy ? tr('Opening…') : data.checkedInAt ? tr('Join again') : tr('Join now')}</button>
              </div>
              {!data.checkedInAt && <p className="mt-2 text-xs text-[#A9C2B4]">{tr('Joining checks you in automatically.')}</p>}
            </div>
          )}
          {error && data && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}

          <div className="mt-6 space-y-2 text-left text-sm">
            <p className="flex items-center gap-2"><CalendarDays className="w-4 h-4 text-amber-300" aria-hidden="true" /> {join ? new Date(join.startsAt).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : data.date}</p>
            {join && <p className="flex items-center gap-2"><Clock className="w-4 h-4 text-amber-300" aria-hidden="true" /> {fmtTime(join.startsAt)}</p>}
            <p className="flex items-center gap-2"><Video className="w-4 h-4 text-amber-300" aria-hidden="true" /> {tr('Online')}</p>
          </div>
          <button type="button" onClick={load} className="mt-5 text-xs text-[#A9C2B4] hover:text-white inline-flex items-center gap-1"><RefreshCw className="w-3 h-3" aria-hidden="true" /> {tr('Refresh')}</button>
        </div>
      )}
    </div>
  )
}
