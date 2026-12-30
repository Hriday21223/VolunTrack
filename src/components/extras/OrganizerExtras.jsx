import { useCallback, useEffect, useState } from 'react'
import { Image as ImageIcon, Sparkles } from 'lucide-react'
import Card from '@/components/Card.jsx'
import ChatImage from '@/components/ChatImage.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { extrasApi, galleryImageUrl } from '@/lib/engagement.js'
import { ShoutoutComposer, PhotoPicker } from '@/components/extras/SchoolExtras.jsx'
import { ShoutoutList } from '@/components/extras/StudentExtras.jsx'
import { tr } from '@/lib/i18n.js'

// Task Makers (#1838): shoutouts for their volunteers and event photos, which
// the volunteers' school approves before anyone sees them.
export default function OrganizerExtras() {
  return (
    <div className="mb-4">
      <ShoutoutComposer />
      <OrganizerGallery />
    </div>
  )
}

function OrganizerGallery() {
  const on = useFeature('photo_gallery')
  const [tasks, setTasks] = useState(null)
  const [uploads, setUploads] = useState([])
  const [taskId, setTaskId] = useState('')
  const [schoolId, setSchoolId] = useState('')
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const loadUploads = useCallback(() => { if (on) extrasApi('/gallery/uploads').then((d) => setUploads(d.photos)).catch(() => {}) }, [on])
  useEffect(() => {
    if (!on) return
    extrasApi('/gallery/targets').then((d) => setTasks(d.tasks)).catch((e) => setError(e.message))
    loadUploads()
  }, [on, loadUploads])
  if (!on) return null
  const task = (tasks || []).find((t) => t.id === taskId)
  const upload = async (image) => {
    setError(''); setDone('')
    try {
      await extrasApi('/gallery', { method: 'POST', body: { image, caption, taskId, schoolId } })
      setCaption(''); setDone(tr('Sent to the school. It shows once an adviser approves it.')); loadUploads()
    } catch (e) { setError(e.message) }
  }
  const remove = async (id) => { try { await extrasApi(`/gallery/${encodeURIComponent(id)}`, { method: 'DELETE' }); loadUploads() } catch (e) { setError(e.message) } }
  return (
    <Card className="mt-4">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><ImageIcon className="w-4 h-4 text-brand-600" /> {tr('Event photos')}</h2>
      <p className="text-sm text-slate-500 mb-3">{tr('Share a photo from an event with one school’s volunteers. Their adviser approves it first, and only that school’s students who came see it. Only share photos you have permission to share.')}</p>
      {tasks && tasks.length === 0 && <p className="text-sm text-slate-500">{tr('No recent events with approved student volunteers.')}</p>}
      {tasks && tasks.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-2 mb-2">
          <select className="input" value={taskId} onChange={(e) => { setTaskId(e.target.value); setSchoolId('') }} aria-label={tr('Event')}>
            <option value="">{tr('Pick an event')}</option>
            {tasks.map((t) => <option key={t.id} value={t.id}>{t.title} · {t.date}</option>)}
          </select>
          <select className="input" value={schoolId} onChange={(e) => setSchoolId(e.target.value)} disabled={!task} aria-label={tr('School')}>
            <option value="">{tr('Pick a school')}</option>
            {(task?.schools || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input className="input" maxLength={140} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={tr('Caption (optional)')} aria-label={tr('Caption (optional)')} />
          <PhotoPicker onPicked={upload} disabled={!taskId || !schoolId} />
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {done && <p className="text-sm text-brand-600">{done}</p>}
      {uploads.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-3">
          {uploads.map((p) => (
            <figure key={p.id} className="text-xs">
              <ChatImage load={() => galleryImageUrl(p.id)} alt={p.caption || tr('Event photo')} />
              <figcaption className="mt-1 text-slate-500">
                {p.schoolName} · {p.status === 'approved' ? tr('Approved') : p.status === 'hidden' ? tr('Taken down') : tr('Waiting for the school')}
              </figcaption>
              <button type="button" className="btn-ghost btn-sm" onClick={() => remove(p.id)}>{tr('Delete')}</button>
            </figure>
          ))}
        </div>
      )}
    </Card>
  )
}

// Parent dashboard: shoutouts their child got. Off unless the child's school
// turned shoutouts on (the server checks).
export function ChildShoutouts({ childId }) {
  const [items, setItems] = useState([])
  useEffect(() => {
    if (!childId) return
    extrasApi(`/shoutouts/child/${encodeURIComponent(childId)}`).then((d) => setItems(d.shoutouts)).catch(() => setItems([]))
  }, [childId])
  if (items.length === 0) return null
  return (
    <div className="rounded-lg border border-black/5 dark:border-white/10 p-3">
      <h3 className="font-medium text-sm mb-2 flex items-center gap-2"><Sparkles className="w-4 h-4 text-brand-600" /> {tr('Shoutouts')}</h3>
      <ShoutoutList items={items.slice(0, 5)} />
    </div>
  )
}
