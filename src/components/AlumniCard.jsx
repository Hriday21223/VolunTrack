import { useCallback, useEffect, useState } from 'react'
import { GraduationCap } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Alumni (#1801, #1833), school side: mark a student graduated
// (PUT /api/school/students/:id/graduated). Their account becomes read-only:
// they keep their approved record and transcript, but can't log hours, sign
// up for events or send messages. The server enforces it.
export default function AlumniCard({ className = '' }) {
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

  const save = async (id, graduated) => {
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/school/students/${encodeURIComponent(id)}/graduated`, {
        method: 'PUT', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ graduated }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save that.'))
      setStudents((list) => list.map((s) => (s.id === id ? { ...s, graduated } : s)))
      setStudentId('')
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  const alumni = students.filter((s) => s.graduated)
  const others = students.filter((s) => !s.graduated)

  return (
    <Card className={className} data-testid="alumni-card">
      <h3 className="font-semibold flex items-center gap-2"><GraduationCap className="w-4 h-4 text-brand-600 dark:text-brand-400" aria-hidden="true" />{' '}{tr('Graduated students (alumni)')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5 mb-3">{tr('A graduated student keeps read-only access to their approved hours and transcript. They can’t log new hours, sign up for events or send messages.')}</p>
      {alumni.length === 0 ? (
        <p className="text-sm text-earth-500 mb-3">{tr('No graduated students yet.')}</p>
      ) : (
        <ul className="space-y-1 mb-3">
          {alumni.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-earth-100 dark:bg-white/5 px-3 py-1.5">
              <span className="text-sm">{s.name}</span>
              <button type="button" className="btn-ghost btn-sm" disabled={busy} onClick={() => save(s.id, false)}>{tr('Undo')}</button>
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
          <button type="submit" className="btn-primary btn-sm" disabled={busy || !studentId}>{busy ? tr('Saving…') : tr('Mark as graduated')}</button>
        </form>
      )}
      {error && <p className="text-sm text-red-400 mt-2" role="alert">{error}</p>}
    </Card>
  )
}
