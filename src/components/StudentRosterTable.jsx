import { useEffect, useMemo, useRef, useState } from 'react'
import { Columns3, Search, X } from 'lucide-react'
import StudentAvatar from '@/components/StudentAvatar.jsx'
import StudentNotes from '@/components/StudentNotes.jsx'
import ReactivatePin from '@/components/ReactivatePin.jsx'
import { StudentUsernameEditor } from '@/components/StudentUsername.jsx'
import { useQueryParam, useSetQuery } from '@/lib/useQueryParam.js'
import { ROSTER_COLUMNS, readRosterColumns, saveRosterColumns, toggleColumn, matchesRosterSearch } from '@/lib/rosterColumns.js'
import { gradeLabel, gradeKey } from '@policy'
import { tr } from '@/lib/i18n.js'

// The school's student list as a table that fits (#1823): name and email
// stacked in one frozen column, a few more columns (picked with *Columns*,
// saved on this device), and everything else in a side panel when a row is
// opened. The open student is in the address: ?student=<id> (and ?notes=<id>
// with their notes open, the address older links use).

const columnLabel = (c) => ({
  grade: tr('Grade'),
  status: tr('Status'),
  notes: tr('Notes'),
  joined: tr('Joined'),
  username: tr('Username'),
  signin: tr('Sign-in'),
}[c])

function GradeSelect({ student, options, onGrade }) {
  return (
    <select
      className="input py-1 text-xs w-auto"
      value={gradeKey(student.grade) || ''}
      onChange={(e) => onGrade(student.id, e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label={tr('Grade for {name}', { name: student.name })}
    >
      <option value="">{!student.grade ? tr('No grade') : options.includes(gradeKey(student.grade)) ? tr('No grade') : /^(graduated|moved on)$/i.test(student.grade) ? student.grade : `${gradeLabel(student.grade)} (fix)`}</option>
      {options.map((g) => <option key={g} value={g}>{gradeLabel(g)}</option>)}
    </select>
  )
}

function StatusTags({ student }) {
  const tags = []
  if (student.inactive) tags.push(<span key="i" className="text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300">{tr('Inactive')}</span>)
  if (student.consent_pending) tags.push(<span key="c" className="text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300">{tr('Waiting for a parent')}</span>)
  if (student.club_leader) tags.push(<span key="l" className="text-[0.6875rem] font-semibold text-brand-700 dark:text-brand-300">{tr('Club leader')}</span>)
  if (tags.length === 0) return <span className="text-xs text-earth-500">{tr('Active')}</span>
  return <span className="flex flex-wrap gap-x-2">{tags}</span>
}

function cell(c, s, { noteCounts, gradeOptions, onGrade }) {
  switch (c) {
    case 'grade': return <GradeSelect student={s} options={gradeOptions} onGrade={onGrade} />
    case 'status': return <StatusTags student={s} />
    case 'notes': return <span className="text-xs">{noteCounts[s.id] || '—'}</span>
    case 'joined': return <span className="text-xs text-earth-500">{new Date(s.created_at).toLocaleDateString()}</span>
    case 'username': return s.username ? <span className="text-xs font-mono">@{s.username}</span> : <span className="text-xs text-earth-500">—</span>
    case 'signin': return <span className="text-xs">{s.sso ? tr('School sign-in') : tr('Password')}</span>
    default: return null
  }
}

function ColumnsPicker({ columns, onChange }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="relative" ref={ref}>
      <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true">
        <Columns3 className="w-3.5 h-3.5 mr-1" />{' '}{tr('Columns')}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-56 rounded-lg border border-earth-200 dark:border-[#1f2e25] bg-white dark:bg-[#14201a] shadow-lg p-3">
          <p className="text-xs text-earth-500 mb-2">{tr('Show these columns in the list. Saved on this device.')}</p>
          {ROSTER_COLUMNS.map((c) => (
            <label key={c} className="flex items-center gap-2 py-1 text-sm cursor-pointer">
              <input type="checkbox" checked={columns.includes(c)} onChange={() => onChange(toggleColumn(columns, c))} />
              {columnLabel(c)}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

function StudentPanel({ student, noteCounts, gradeOptions, onGrade, onUsername, onReactivated, onNoteCount, notesOpen, setNotesOpen, onClose }) {
  const closeRef = useRef(null)
  const [usernameOpen, setUsernameOpen] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  useEffect(() => { closeRef.current?.focus() }, [student.id])
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  const row = (label, value) => (
    <div className="py-2 flex items-center justify-between gap-3 border-b border-earth-100 dark:border-[#1f2e25]">
      <dt className="text-xs text-earth-500">{label}</dt>
      <dd className="text-sm text-right">{value}</dd>
    </div>
  )
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button type="button" className="absolute inset-0 bg-black/40 cursor-default" aria-label={tr('Close')} tabIndex={-1} onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label={tr('Student details')} className="relative w-full max-w-md h-full overflow-y-auto bg-white dark:bg-[#14201a] shadow-xl p-5">
        <div className="flex items-start gap-3 mb-4">
          <StudentAvatar student={student} size="w-12 h-12" />
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold">{student.name}</h3>
            <p className="text-sm text-earth-500 break-all">{student.email}</p>
          </div>
          <button ref={closeRef} type="button" className="btn-ghost btn-sm" onClick={onClose} aria-label={tr('Close')}><X className="w-4 h-4" /></button>
        </div>
        <dl className="mb-4">
          {row(tr('Grade'), <GradeSelect student={student} options={gradeOptions} onGrade={onGrade} />)}
          {row(tr('Status'), <StatusTags student={student} />)}
          {row(tr('Joined'), new Date(student.created_at).toLocaleDateString())}
          {row(tr('Username'), student.username ? <span className="font-mono">@{student.username}</span> : '—')}
          {row(tr('Sign-in'), student.sso ? tr('School sign-in') : tr('Password'))}
          {row(tr('Notes'), noteCounts[student.id] || '—')}
        </dl>
        <div className="flex flex-wrap gap-2 mb-3">
          {student.inactive && <button type="button" className="btn-primary btn-sm" onClick={() => setPinOpen((v) => !v)} aria-expanded={pinOpen}>{tr('Make active')}</button>}
          {!student.sso && <button type="button" className="btn-ghost btn-sm" onClick={() => setUsernameOpen((v) => !v)} aria-expanded={usernameOpen}>{tr('Username')}</button>}
          <button type="button" className="btn-ghost btn-sm" onClick={() => setNotesOpen(!notesOpen)} aria-expanded={notesOpen}>
            {tr('Notes')}{noteCounts[student.id] ? ` (${noteCounts[student.id]})` : ''}
          </button>
        </div>
        {student.inactive && pinOpen && (
          <ReactivatePin path={`/school/students/${encodeURIComponent(student.id)}/reactivate`} onDone={() => { setPinOpen(false); onReactivated(student) }} />
        )}
        {usernameOpen && <StudentUsernameEditor student={student} onSaved={(name) => onUsername(student.id, name)} />}
        {notesOpen && <StudentNotes studentId={student.id} onCount={(n) => onNoteCount(student.id, n)} />}
      </aside>
    </div>
  )
}

export default function StudentRosterTable({ students, noteCounts, gradeOptions, onGrade, onUsername, onReactivated, onNoteCount }) {
  const [columns, setColumns] = useState(() => readRosterColumns())
  // The box keeps its own text so fast typing never waits on the address.
  const [findParam, setFindParam] = useQueryParam('find')
  const [find, setFindText] = useState(findParam)
  const setFind = (text) => { setFindText(text); setFindParam(text) }
  const [studentParam] = useQueryParam('student')
  const [notesParam] = useQueryParam('notes')
  const setQuery = useSetQuery()
  const openId = studentParam || notesParam
  const open = openId ? students.find((s) => String(s.id) === String(openId)) : null
  const shown = useMemo(() => students.filter((s) => matchesRosterSearch(s, find)), [students, find])
  const pickColumns = (next) => setColumns(saveRosterColumns(next))
  const openStudent = (s) => setQuery({ student: s.id, notes: '' })
  const close = () => setQuery({ student: '', notes: '' })
  const ctx = { noteCounts, gradeOptions, onGrade }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <label className="relative flex-1 min-w-[12rem]">
          <span className="sr-only">{tr('Search students')}</span>
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-earth-400" aria-hidden="true" />
          <input type="search" className="input pl-8 py-1.5 text-sm w-full" placeholder={tr('Search by name, email or username')} value={find} onChange={(e) => setFind(e.target.value)} />
        </label>
        <ColumnsPicker columns={columns} onChange={pickColumns} />
      </div>
      {shown.length === 0 ? (
        <p className="text-sm text-earth-500">{tr('No students match “{q}”.', { q: find })}</p>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-left border-separate border-spacing-0">
            <thead>
              <tr className="text-xs text-earth-500">
                <th scope="col" className="sticky left-0 z-10 bg-white dark:bg-[#14201a] px-2 py-2 font-medium min-w-[14rem]">{tr('Student')}</th>
                {columns.map((c) => <th key={c} scope="col" className="px-2 py-2 font-medium whitespace-nowrap">{columnLabel(c)}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map((s) => (
                <tr key={s.id} onClick={() => openStudent(s)} className="group cursor-pointer">
                  <td className="sticky left-0 z-10 bg-white dark:bg-[#14201a] group-hover:bg-earth-50 dark:group-hover:bg-[#1a2a21] px-2 py-2 border-t border-earth-100 dark:border-[#1f2e25] max-w-[18rem]">
                    <div className="flex items-center gap-3 min-w-0">
                      <StudentAvatar student={s} />
                      <button type="button" className="min-w-0 text-left" onClick={(e) => { e.stopPropagation(); openStudent(s) }} aria-label={tr('Open {name}', { name: s.name })}>
                        <span className="block font-medium text-sm truncate">{s.name}</span>
                        <span className="block text-xs text-earth-400 truncate">{s.email}</span>
                      </button>
                    </div>
                  </td>
                  {columns.map((c) => (
                    <td key={c} className="px-2 py-2 border-t border-earth-100 dark:border-[#1f2e25] group-hover:bg-earth-50 dark:group-hover:bg-[#1a2a21] whitespace-nowrap">{cell(c, s, ctx)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && (
        <StudentPanel
          key={open.id}
          student={open}
          noteCounts={noteCounts}
          gradeOptions={gradeOptions}
          onGrade={onGrade}
          onUsername={onUsername}
          onReactivated={onReactivated}
          onNoteCount={onNoteCount}
          notesOpen={String(notesParam) === String(open.id)}
          setNotesOpen={(on) => setQuery({ student: open.id, notes: on ? open.id : '' })}
          onClose={close}
        />
      )}
    </>
  )
}
