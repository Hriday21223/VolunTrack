import { useCallback, useEffect, useState } from 'react'
import { Target, Sparkles, Image as ImageIcon, Globe, Trash2, Check, Upload } from 'lucide-react'
import Card from '@/components/Card.jsx'
import ChatImage from '@/components/ChatImage.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { extrasApi, galleryImageUrl } from '@/lib/engagement.js'
import { shrinkImage } from '@/lib/helpChat.js'
import { ACTIVITY_CATEGORIES } from '@/lib/categories.js'
import { tr } from '@/lib/i18n.js'
import { todayLocal } from '@/utils/date.js'

// The adviser side of the optional extras (#1838): quests, shoutouts, the
// photo gallery and the public impact page link. Each part checks its own
// switch and renders nothing while it's off.
export default function SchoolExtras() {
  return (
    <>
      <QuestManager />
      <ShoutoutComposer />
      <GalleryManager />
    </>
  )
}

function QuestManager() {
  const on = useFeature('quests')
  const [quests, setQuests] = useState(null)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ title: '', category: '', targetHours: 5, startsOn: todayLocal(), endsOn: '' })
  const load = useCallback(() => { if (on) extrasApi('/quests/school').then((d) => setQuests(d.quests)).catch((e) => setError(e.message)) }, [on])
  useEffect(() => { load() }, [load])
  if (!on) return null
  const add = async (e) => {
    e.preventDefault(); setError('')
    try { await extrasApi('/quests/school', { method: 'POST', body: form }); setForm({ ...form, title: '' }); load() } catch (err) { setError(err.message) }
  }
  const remove = async (id) => {
    try { await extrasApi(`/quests/school/${encodeURIComponent(id)}`, { method: 'DELETE' }); load() } catch (err) { setError(err.message) }
  }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  return (
    <Card className="mt-4">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Target className="w-4 h-4 text-brand-600" /> {tr('Quests')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('Simple goals for your students. Each student sees their own progress; you see how many finished.')}</p>
      <form onSubmit={add} className="grid sm:grid-cols-2 gap-2 mb-3">
        <input className="input" value={form.title} onChange={set('title')} maxLength={80} placeholder={tr('Name, e.g. Green January')} aria-label={tr('Quest name')} required />
        <select className="input" value={form.category} onChange={set('category')} aria-label={tr('Cause')}>
          <option value="">{tr('Any cause')}</option>
          {ACTIVITY_CATEGORIES.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
        </select>
        <label className="text-sm">{tr('Hours')}<input className="input w-full" type="number" min="0.5" max="500" step="0.5" value={form.targetHours} onChange={set('targetHours')} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">{tr('Starts')}<input className="input w-full" type="date" value={form.startsOn} onChange={set('startsOn')} required /></label>
          <label className="text-sm">{tr('Ends')}<input className="input w-full" type="date" value={form.endsOn} onChange={set('endsOn')} required /></label>
        </div>
        <div className="sm:col-span-2"><button type="submit" className="btn-primary btn-sm">{tr('Add quest')}</button></div>
      </form>
      {error && <p role="alert" className="text-sm text-red-600 mb-2">{error}</p>}
      {quests && quests.length > 0 && (
        <ul className="divide-y divide-black/5 dark:divide-white/10">
          {quests.map((q) => (
            <li key={q.id} className="py-2 flex items-center gap-2 text-sm">
              <div className="flex-1">
                <p className="font-medium">{q.title}</p>
                <p className="text-xs text-slate-500">
                  {tr('{t} hours', { t: q.targetHours })} · {q.category ? tr(q.category) : tr('Any cause')} · {q.startsOn} – {q.endsOn} · {tr('{n} finished', { n: q.studentsDone })}
                </p>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={() => remove(q.id)} aria-label={tr('Delete')}><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

// Used by advisers here and by Task Makers (OrganizerExtras).
export function ShoutoutComposer() {
  const on = useFeature('shoutouts')
  const [students, setStudents] = useState(null)
  const [sent, setSent] = useState([])
  const [studentId, setStudentId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const loadSent = useCallback(() => { if (on) extrasApi('/shoutouts/sent').then((d) => setSent(d.shoutouts)).catch(() => {}) }, [on])
  useEffect(() => {
    if (!on) return
    extrasApi('/shoutouts/students').then((d) => setStudents(d.students)).catch((e) => setError(e.message))
    loadSent()
  }, [on, loadSent])
  if (!on) return null
  const send = async (e) => {
    e.preventDefault(); setError(''); setDone('')
    try { await extrasApi('/shoutouts', { method: 'POST', body: { studentId, message } }); setMessage(''); setDone(tr('Sent. They’ll see it on their home page.')); loadSent() } catch (err) { setError(err.message) }
  }
  return (
    <Card className="mt-4">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Sparkles className="w-4 h-4 text-brand-600" /> {tr('Send a shoutout')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('Praise a student for something they did. Only they and their parents see it.')}</p>
      {students && students.length === 0 && <p className="text-sm text-slate-500">{tr('No students to pick yet.')}</p>}
      {students && students.length > 0 && (
        <form onSubmit={send} className="space-y-2">
          <select className="input w-full" value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label={tr('Student')} required>
            <option value="">{tr('Pick a student')}</option>
            {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <textarea className="input w-full min-h-[3.5rem] text-sm" maxLength={280} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={tr('e.g. Thank you for leading the food drive sorting team!')} aria-label={tr('Message')} required />
          <button type="submit" className="btn-primary btn-sm" disabled={!studentId || message.trim().length < 2}>{tr('Send shoutout')}</button>
        </form>
      )}
      {error && <p role="alert" className="text-sm text-red-600 mt-2">{error}</p>}
      {done && <p className="text-sm text-brand-600 mt-2">{done}</p>}
      {sent.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-slate-500">
          {sent.slice(0, 5).map((s) => <li key={s.id}>{s.studentName}: &ldquo;{s.message}&rdquo;</li>)}
        </ul>
      )}
    </Card>
  )
}

// Picks a picture and sends it shrunk (which also drops its location data).
export function PhotoPicker({ onPicked, disabled }) {
  const [error, setError] = useState('')
  return (
    <div>
      <label className={`btn-secondary btn-sm inline-flex items-center gap-1 ${disabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer'}`}>
        <Upload className="w-4 h-4" /> {tr('Add a photo')}
        <input type="file" accept="image/*" className="sr-only" disabled={disabled} onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          setError('')
          try { onPicked(await shrinkImage(file)) } catch { setError(tr('Use a picture (JPEG, PNG or WebP).')) }
        }} />
      </label>
      {error && <p role="alert" className="text-sm text-red-600 mt-1">{error}</p>}
    </div>
  )
}

function GalleryManager() {
  const on = useFeature('photo_gallery')
  const [photos, setPhotos] = useState(null)
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => { if (on) extrasApi('/gallery/school').then((d) => setPhotos(d.photos)).catch((e) => setError(e.message)) }, [on])
  useEffect(() => { load() }, [load])
  if (!on) return null
  const act = async (fn) => { setError(''); try { await fn(); load() } catch (e) { setError(e.message) } }
  const upload = (image) => act(async () => { setBusy(true); try { await extrasApi('/gallery', { method: 'POST', body: { image, caption } }); setCaption('') } finally { setBusy(false) } })
  const waiting = (photos || []).filter((p) => p.status !== 'approved')
  const shown = (photos || []).filter((p) => p.status === 'approved')
  const tile = (p) => (
    <figure key={p.id} className="text-xs">
      <ChatImage load={() => galleryImageUrl(p.id)} alt={p.caption || tr('Event photo')} />
      <figcaption className="mt-1 text-slate-500">
        {p.caption || p.taskTitle || ''}{p.uploader ? ` · ${p.uploader}` : ''}
        {p.removalRequested && <span className="block text-amber-600">{tr('A student asked for this to come down.')}{p.removalNote ? ` “${p.removalNote}”` : ''}</span>}
      </figcaption>
      <div className="flex gap-1 mt-1">
        {p.status !== 'approved' && <button type="button" className="btn-secondary btn-sm inline-flex items-center gap-1" onClick={() => act(() => extrasApi(`/gallery/${encodeURIComponent(p.id)}/approve`, { method: 'POST' }))}><Check className="w-3.5 h-3.5" /> {p.removalRequested ? tr('Put back') : tr('Approve')}</button>}
        <button type="button" className="btn-ghost btn-sm" onClick={() => act(() => extrasApi(`/gallery/${encodeURIComponent(p.id)}`, { method: 'DELETE' }))}>{tr('Delete')}</button>
      </div>
    </figure>
  )
  return (
    <Card className="mt-4">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><ImageIcon className="w-4 h-4 text-brand-600" /> {tr('Event photo gallery')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('Photos show only to signed-in members of your school (or that event) after you approve them. There are no public links. Only share photos you have permission to share.')}</p>
      <div className="flex flex-wrap gap-2 items-center mb-3">
        <input className="input flex-1 min-w-[10rem]" maxLength={140} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={tr('Caption (optional)')} aria-label={tr('Caption (optional)')} />
        <PhotoPicker onPicked={upload} disabled={busy} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600 mb-2">{error}</p>}
      {waiting.length > 0 && (
        <>
          <h3 className="font-medium text-sm mb-2">{tr('Waiting for you')}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">{waiting.map(tile)}</div>
        </>
      )}
      {shown.length > 0 && (
        <>
          <h3 className="font-medium text-sm mb-2">{tr('Showing to students')}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{shown.map(tile)}</div>
        </>
      )}
    </Card>
  )
}

// On the school's reports tab: the public page's address, once it's on.
export function ImpactPageLinkCard() {
  const on = useFeature('public_impact_page')
  const [code, setCode] = useState(null)
  useEffect(() => { if (on) extrasApi('/impact-page/link').then((d) => setCode(d.on ? d.code : null)).catch(() => {}) }, [on])
  if (!on || !code) return null
  const url = `${window.location.origin}/impact/${code}`
  return (
    <Card className="mt-4">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Globe className="w-4 h-4 text-brand-600" /> {tr('Public impact page')}</h2>
      <p className="text-sm text-slate-500 mb-2">{tr('Anyone with the link sees your school’s total hours and causes this school year. Never student names. Turn it off any time in Setup → Requirements.')}</p>
      <a className="text-sm text-brand-600 underline break-all" href={url} target="_blank" rel="noopener noreferrer">{url}</a>
    </Card>
  )
}
