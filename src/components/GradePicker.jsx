import { useState } from 'react'
import { GraduationCap, Hash } from 'lucide-react'
import { gradeOptionLabel } from '@policy'
import { tr } from '@/lib/i18n.js'
import ChoiceButtons from '@/components/ChoiceButtons.jsx'
import { fitsChoiceButtons } from '@/lib/choiceButtons.js'

// What a school asks for when a student joins (#581, #1174): their grade, if
// the school set its grades, and/or their school ID number, if the school
// requires one. The server answers the join with needsGrade (+ grades) and/or
// needsStudentId; this asks, then the caller retries the join with
// onPick({ grade, studentIdNumber }); joinExtras() (src/lib/joinExtras.js)
// reads that back.

export default function GradePicker({ grades = [], schoolName = '', busy = false, needsGrade = true, needsStudentId = false, onPick }) {
  const [grade, setGrade] = useState('')
  const [idNumber, setIdNumber] = useState('')
  const ready = (!needsGrade || grade) && (!needsStudentId || idNumber.trim())
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) onPick({ ...(needsGrade ? { grade } : {}), ...(needsStudentId ? { studentIdNumber: idNumber.trim() } : {}) })
      }}
      className="rounded-xl border border-brand-500/30 bg-brand-500/10 p-3 space-y-2 text-left"
    >
      {needsGrade && (
        <>
          <label className="label flex items-center gap-1.5" htmlFor={fitsChoiceButtons(grades) ? undefined : 'join-grade'} id="join-grade-label">
            <GraduationCap className="w-4 h-4" />
            {schoolName ? tr('Your grade at {school}', { school: schoolName }) : tr('Your grade')}
          </label>
          {fitsChoiceButtons(grades) ? (
            <ChoiceButtons
              id="join-grade"
              labelledBy="join-grade-label"
              options={grades.map((g) => ({ value: g, label: gradeOptionLabel(g) }))}
              value={grade}
              onChange={setGrade}
              required
            />
          ) : (
            <select id="join-grade" className="input w-full" value={grade} onChange={(e) => setGrade(e.target.value)} required>
              <option value="">{tr('Select your grade')}</option>
              {grades.map((g) => <option key={g} value={g}>{gradeOptionLabel(g)}</option>)}
            </select>
          )}
        </>
      )}
      {needsStudentId && (
        <>
          <label className="label flex items-center gap-1.5" htmlFor="join-student-id">
            <Hash className="w-4 h-4" />
            {schoolName ? tr('Your student ID number at {school}', { school: schoolName }) : tr('Student ID number')}
          </label>
          <input id="join-student-id" className="input w-full" value={idNumber} maxLength={40} autoComplete="off" onChange={(e) => setIdNumber(e.target.value)} required />
          <p className="text-xs text-earth-500">{tr('Your school asks for it. It’s on your school ID card.')}</p>
        </>
      )}
      <button type="submit" className="btn-primary btn-sm" disabled={!ready || busy}>{busy ? tr('Joining…') : tr('Join')}</button>
    </form>
  )
}
