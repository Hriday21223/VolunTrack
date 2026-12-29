import { useCallback, useEffect, useState } from 'react'
import { Megaphone } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Club leaders (#1801), school side: an adviser lets some of their students
// post events from My Tasks (PUT /api/school/students/:id/club-leader).
// Co-advisers limited to their clubs see only those students.
export default function ClubLeadersCard({ className = '' }) {
  const [students, setStudents] = useState(null)
  const [studentId, setStudentId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    fetch(`${apiUrl}/school/students`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : { students: [] }))
      .then((d) => setStudents((d.students || []).filter((s) => !s.consent_pending).sort((a, b) => String(a.name).localeCompare(String(b.name)))))
      .catch(() => setStudents([]))
  }, [])
  useEffect(() => { load() }, [load])

  if (!students) return null

  const save = async (id, leader) => {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/school/students/${encodeURIComponent(id)}/club-leader`, {
        method: 'PUT', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ leader }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save the club leader.'))
      setStudents((list) => list.map((s) => (s.id === id ? { ...s, club_leader: leader } : s)))
      setStudentId('')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const leaders = students.filter((s) => s.club_leader)
  const others = students.filter((s) => !s.club_leader)

  return (
    <Card className={className}>
      <h3 className="font-semibold flex items-center gap-2"><Megaphone className="w-4 h-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />{' '}{tr('Club leaders')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5 mb-3">{tr('Club leaders can post volunteer events from My Tasks. Other students can find events and sign up, but not post them.')}</p>
      {leaders.length === 0 ? (
        <p className="text-sm text-earth-500 mb-3">{tr('No club leaders yet.')}</p>
      ) : (
        <ul className="space-y-1 mb-3">
          {leaders.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-earth-100 dark:bg-white/5 px-3 py-1.5">
              <span className="text-sm">{s.name}{s.grade ? ` · ${tr('Grade {grade}', { grade: s.grade })}` : ''}</span>
              <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => save(s.id, false)}>{tr('Remove')}</button>
            </li>
          ))}
        </ul>
      )}
      {others.length > 0 && (
        <form onSubmit={(e) => { e.preventDefault(); if (studentId) save(studentId, true) }} className="flex flex-wrap gap-2">
          <select className="input flex-1 min-w-[12rem]" value={studentId} onChange={(e) => setStudentId(e.target.value)} aria-label={tr('Student')}>
            <option value="">{tr('Choose a student')}</option>
            {others.map((s) => <option key={s.id} value={s.id}>{s.name}{s.grade ? ` · ${tr('Grade {grade}', { grade: s.grade })}` : ''}</option>)}
          </select>
          <button type="submit" className="btn-primary btn-sm" disabled={busy || !studentId}>{busy ? tr('Saving…') : tr('Make club leader')}</button>
        </form>
      )}
      {error && <p className="text-sm text-red-400 mt-2" role="alert">{error}</p>}
    </Card>
  )
}
