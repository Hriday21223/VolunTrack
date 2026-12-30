import { useCallback, useEffect, useState } from 'react'
import { Target, CalendarCheck, Sparkles, Image as ImageIcon, NotebookPen, Leaf, Trash2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import ChatImage from '@/components/ChatImage.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { extrasApi, galleryImageUrl, carbonKg, KG_PER_HOUR } from '@/lib/engagement.js'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'

// The student side of the optional extras (#1838). Each card checks its own
// switch and renders nothing while it's off.
export default function StudentExtras({ logs = [] }) {
  return (
    <>
      <QuestsCard />
      <CheckInCard />
      <ShoutoutsCard />
      <GalleryCard />
      <JournalCard />
      <CarbonCard logs={logs} />
    </>
  )
}

function useLoad(on, path) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    if (!on) return
    extrasApi(path).then(setData).catch((e) => setError(e.message))
  }, [on, path])
  useEffect(() => { reload() }, [reload])
  return { data, setData, error, setError, reload }
}

function QuestsCard() {
  const on = useFeature('quests')
  const { data } = useLoad(on, '/quests/mine')
  if (!on || !data || data.quests.length === 0) return null
  return (
    <Card className="mb-4">
      <h2 className="font-semibold mb-2 flex items-center gap-2"><Target className="w-4 h-4 text-brand-600" /> {tr('Quests from your school')}</h2>
      <ul className="space-y-3">
        {data.quests.map((q) => (
          <li key={q.id}>
            <div className="flex justify-between text-sm gap-2">
              <span className="font-medium">{q.title}</span>
              <span className="text-slate-500 whitespace-nowrap">{q.done ? tr('Done!') : tr('{h} of {t} hours', { h: q.hours, t: q.targetHours })}</span>
            </div>
            <div className="h-2 rounded bg-black/10 dark:bg-white/10 mt-1" role="progressbar" aria-valuenow={q.percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-2 rounded bg-brand-600" style={{ width: `${q.percent}%` }} />
            </div>
            <p className="text-xs text-slate-500 mt-1">{q.category ? tr('{cause} · {from} to {to}', { cause: tr(q.category), from: q.startsOn, to: q.endsOn }) : tr('Any cause · {from} to {to}', { from: q.startsOn, to: q.endsOn })}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}

function CheckInCard() {
  const on = useFeature('daily_checkin')
  const day = todayLocal()
  const { data, setData, error, setError } = useLoad(on, `/checkin?day=${day}`)
  const [busy, setBusy] = useState(false)
  if (!on || !data) return null
  const checkIn = async () => {
    setBusy(true); setError('')
    try { setData(await extrasApi('/checkin', { method: 'POST', body: { day } })) } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  return (
    <Card className="mb-4 flex items-center justify-between gap-3 flex-wrap">
      <div>
        <h2 className="font-semibold flex items-center gap-2"><CalendarCheck className="w-4 h-4 text-brand-600" /> {tr('Daily check-in')}</h2>
        <p className="text-sm text-slate-500">
          {data.streak > 1 ? tr('{n} days in a row. Nice.', { n: data.streak }) : tr('Tap once a day, just for you. Missing a day is fine.')}
        </p>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </div>
      {data.checkedInToday
        ? <span className="text-sm text-brand-600">{tr('Checked in today')}</span>
        : <button type="button" className="btn-primary btn-sm" onClick={checkIn} disabled={busy}>{busy ? tr('Checking in…') : tr('Check in')}</button>}
    </Card>
  )
}

function ShoutoutsCard() {
  const on = useFeature('shoutouts')
  const { data } = useLoad(on, '/shoutouts/mine')
  if (!on || !data || data.shoutouts.length === 0) return null
  return (
    <Card className="mb-4">
      <h2 className="font-semibold mb-2 flex items-center gap-2"><Sparkles className="w-4 h-4 text-brand-600" /> {tr('Shoutouts for you')}</h2>
      <ShoutoutList items={data.shoutouts.slice(0, 5)} />
    </Card>
  )
}

export function ShoutoutList({ items }) {
  return (
    <ul className="space-y-2">
      {items.map((s) => (
        <li key={s.id} className="text-sm">
          <p>&ldquo;{s.message}&rdquo;</p>
          <p className="text-xs text-slate-500">
            {s.fromRole === 'host' ? tr('From {name}, event host', { name: s.from }) : tr('From {name}, adviser', { name: s.from })} · {new Date(s.at).toLocaleDateString()}
          </p>
        </li>
      ))}
    </ul>
  )
}

function GalleryCard() {
  const on = useFeature('photo_gallery')
  const { data, setData, error, setError } = useLoad(on, '/gallery/mine')
  const [asking, setAsking] = useState(null)
  const [note, setNote] = useState('')
  if (!on || !data || data.photos.length === 0) return null
  const ask = async (id) => {
    setError('')
    try {
      await extrasApi(`/gallery/${encodeURIComponent(id)}/removal`, { method: 'POST', body: { note } })
      setData({ photos: data.photos.filter((p) => p.id !== id) })
      setAsking(null); setNote('')
    } catch (e) { setError(e.message) }
  }
  return (
    <Card className="mb-4">
      <h2 className="font-semibold mb-1 flex items-center gap-2"><ImageIcon className="w-4 h-4 text-brand-600" /> {tr('Event photos')}</h2>
      <p className="text-xs text-slate-500 mb-3">{tr('Only signed-in members of your school or event see these. Don’t want a photo here? Ask for it to come down.')}</p>
      {error && <p role="alert" className="text-sm text-red-600 mb-2">{error}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {data.photos.map((p) => (
          <figure key={p.id} className="text-xs">
            <ChatImage load={() => galleryImageUrl(p.id)} alt={p.caption || tr('Event photo')} />
            {(p.caption || p.taskTitle) && <figcaption className="mt-1 text-slate-500">{p.caption || p.taskTitle}</figcaption>}
            {asking === p.id ? (
              <div className="mt-1 space-y-1">
                <input className="input w-full text-xs" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={tr('Why? (optional)')} aria-label={tr('Why? (optional)')} />
                <div className="flex gap-1">
                  <button type="button" className="btn-secondary btn-sm" onClick={() => ask(p.id)}>{tr('Ask to remove')}</button>
                  <button type="button" className="btn-ghost btn-sm" onClick={() => setAsking(null)}>{tr('Cancel')}</button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn-ghost btn-sm mt-1" onClick={() => { setAsking(p.id); setNote('') }}>{tr('Ask to remove')}</button>
            )}
          </figure>
        ))}
      </div>
    </Card>
  )
}

function JournalCard() {
  const on = useFeature('journal')
  const { data, setData, error, setError } = useLoad(on, '/journal')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  if (!on || !data) return null
  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const r = await extrasApi('/journal', { method: 'POST', body: { body: text } })
      setData({ entries: [r.entry, ...data.entries] }); setText('')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const remove = async (id) => {
    try { await extrasApi(`/journal/${encodeURIComponent(id)}`, { method: 'DELETE' }); setData({ entries: data.entries.filter((x) => x.id !== id) }) } catch (err) { setError(err.message) }
  }
  return (
    <Card className="mb-4">
      <h2 className="font-semibold mb-1 flex items-center gap-2"><NotebookPen className="w-4 h-4 text-brand-600" /> {tr('My journal')}</h2>
      <p className="text-xs text-slate-500 mb-2">{tr('Private: only you can read this. Not your school, not your parents.')}</p>
      <form onSubmit={save} className="space-y-2">
        <textarea className="input w-full min-h-[4rem] text-sm" maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr('What did you notice or learn today?')} aria-label={tr('Journal entry')} />
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !text.trim()}>{busy ? tr('Saving…') : tr('Save')}</button>
      </form>
      {data.entries.length > 0 && (
        <ul className="mt-3 space-y-2">
          {data.entries.slice(0, 10).map((x) => (
            <li key={x.id} className="text-sm border-t border-black/5 dark:border-white/10 pt-2 flex gap-2">
              <div className="flex-1 whitespace-pre-wrap">
                <p className="text-xs text-slate-500">{new Date(x.at).toLocaleDateString()}</p>
                {x.body}
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => remove(x.id)} aria-label={tr('Delete')}><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function CarbonCard({ logs }) {
  const on = useFeature('carbon_calculator')
  if (!on) return null
  const hours = logs
    .filter((l) => l.category === 'Environmental' && l.verificationStatus !== 'rejected')
    .reduce((s, l) => s + (Number(l.hours) || 0), 0)
  if (hours <= 0) return null
  return (
    <Card className="mb-4">
      <h2 className="font-semibold mb-1 flex items-center gap-2"><Leaf className="w-4 h-4 text-brand-600" /> {tr('Carbon estimate')}</h2>
      <p className="text-sm">{tr('About {kg} kg of CO₂ kept out of the air', { kg: carbonKg(hours) })}</p>
      <p className="text-xs text-slate-500 mt-1">
        {tr('How: {h} Environmental hours × {k} kg per hour. A rough rule of thumb for planting, cleanups and recycling, not a measurement.', { h: Math.round(hours * 10) / 10, k: KG_PER_HOUR })}
      </p>
    </Card>
  )
}
