import { useCallback, useEffect, useState } from 'react'
import { Handshake, Trash2 } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useFeature } from '@/lib/useFeature.js'
import { extrasApi } from '@/lib/extrasApi.js'
import { tr } from '@/lib/i18n.js'

// School → Messages → Mentor matching (#1837, switch `mentor_matching`, risky).
// The school approves mentors (its staff, or adult parent / Task Maker
// accounts), pairs them with students, and can read every message.
export default function MentorMatchingCard() {
  const on = useFeature('mentor_matching')
  const [data, setData] = useState(null)
  const [email, setEmail] = useState('')
  const [about, setAbout] = useState('')
  const [pair, setPair] = useState({ mentorId: '', studentId: '' })
  const [reading, setReading] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => { const r = await extrasApi('/mentors/school'); if (r.ok) setData(r.data) }, [])
  useEffect(() => { if (on) load() }, [on, load])
  if (!on || !data) return null

  const act = async (path, opts) => {
    setError('')
    const r = await extrasApi(path, opts)
    if (!r.ok) setError(r.data.error || tr('Could not save that.'))
    await load()
    return r.ok
  }
  const read = async (id) => {
    if (reading?.id === id) { setReading(null); return }
    const r = await extrasApi(`/mentors/school/pairs/${encodeURIComponent(id)}/messages`)
    if (r.ok) setReading({ id, messages: r.data.messages || [] })
  }

  return (
    <Card>
      <h3 className="font-display font-semibold flex items-center gap-2"><Handshake className="w-4 h-4 text-brand-600" />{' '}{tr('Mentor matching')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Mentors must be your staff or adults you approved. You can read every message, and contact details are blocked.')}</p>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}

      <p className="text-sm font-semibold mt-4">{tr('Mentors')}</p>
      <ul className="mt-1 divide-y divide-earth-200 dark:divide-earth-700">
        {data.mentors.map((m) => (
          <li key={m.id} className="py-1.5 flex items-center justify-between gap-2 text-sm">
            <span className="min-w-0 truncate">{m.name}{m.staff ? ` · ${tr('Staff')}` : ''}{m.about ? ` · ${m.about}` : ''}</span>
            <button type="button" className="btn-ghost btn-sm" aria-label={tr('Remove')} onClick={() => act(`/mentors/school/mentors/${encodeURIComponent(m.id)}`, { method: 'DELETE' })}><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
      </ul>
      <form className="grid sm:grid-cols-3 gap-2 mt-2" onSubmit={async (e) => { e.preventDefault(); if (await act('/mentors/school/mentors', { method: 'POST', body: { email, about } })) { setEmail(''); setAbout('') } }}>
        <input className="input" type="email" maxLength={254} placeholder={tr('Their VolunTrack account email')} value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input className="input" maxLength={200} placeholder={tr('What they can help with (optional)')} value={about} onChange={(e) => setAbout(e.target.value)} />
        <button className="btn-secondary">{tr('Approve as mentor')}</button>
      </form>

      <p className="text-sm font-semibold mt-4">{tr('Pairs')}</p>
      <form className="grid sm:grid-cols-3 gap-2 mt-1" onSubmit={async (e) => { e.preventDefault(); if (await act('/mentors/school/pairs', { method: 'POST', body: pair })) setPair({ mentorId: '', studentId: '' }) }}>
        <select className="input" aria-label={tr('Mentor')} value={pair.mentorId} onChange={(e) => setPair({ ...pair, mentorId: e.target.value })} required>
          <option value="">{tr('Pick a mentor')}</option>
          {data.mentors.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <select className="input" aria-label={tr('Student')} value={pair.studentId} onChange={(e) => setPair({ ...pair, studentId: e.target.value })} required>
          <option value="">{tr('Pick a student')}</option>
          {data.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="btn-secondary">{tr('Pair them')}</button>
      </form>
      <ul className="mt-2 space-y-2">
        {data.pairs.map((p) => (
          <li key={p.id} className="text-sm rounded-xl border border-earth-200 dark:border-earth-700 p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">{p.mentorName} → {p.studentName} · {tr('{n} messages', { n: p.messages })}</span>
              <span className="flex gap-1 shrink-0">
                <button type="button" className="btn-ghost btn-sm" onClick={() => read(p.id)}>{reading?.id === p.id ? tr('Hide') : tr('Read')}</button>
                <button type="button" className="btn-ghost btn-sm" onClick={() => act(`/mentors/school/pairs/${encodeURIComponent(p.id)}`, { method: 'DELETE' })}>{tr('End')}</button>
              </span>
            </div>
            {reading?.id === p.id && (
              <ul className="mt-2 space-y-1 max-h-60 overflow-auto">
                {reading.messages.map((m) => <li key={m.id} className="text-xs"><span className="text-earth-500">{m.from} · {new Date(m.at).toLocaleString()}:</span> {m.body}</li>)}
                {reading.messages.length === 0 && <li className="text-xs text-earth-500">{tr('No messages yet.')}</li>}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </Card>
  )
}
