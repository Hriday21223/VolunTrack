import { useRef, useState } from 'react'
import { Users, Upload, ListChecks } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { readRoster, mergeRoster } from '@/lib/rosterCsv.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const PREVIEW_ROWS = 5

// Excel and Numbers files (Dec 21, 2026) become CSV text on the device (the
// first sheet), so they go through the same roster reader as a CSV.
// SheetJS loads only when such a file is picked.
async function rosterText(f) {
  if (!/\.(xlsx|xls|numbers|ods)$/i.test(f.name)) return f.text()
  const XLSX = await import('xlsx')
  const book = XLSX.read(await f.arrayBuffer(), { type: 'array' })
  const sheet = book.Sheets[book.SheetNames[0]]
  return sheet ? XLSX.utils.sheet_to_csv(sheet, { blankrows: false }) : ''
}

// Students tab → Invite a whole class (#532): paste a list of emails or pick
// a CSV or Excel file. One with a header row also gives names and grades (#584): the
// invite greets each student by name, and the grade is set when they join.
export default function InviteClassCard({ onDone }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [fromFile, setFromFile] = useState({ students: [], columns: null, name: '', skipped: [], duplicates: [] })
  // The guided import's check step (#1797): what will happen to each address.
  const [check, setCheck] = useState(null)
  const [checking, setChecking] = useState(false)
  const file = useRef(null)
  const students = mergeRoster(fromFile.students, text)
  const emails = students.map((st) => st.email)
  const withGrade = students.filter((st) => st.grade).length
  const withName = students.filter((st) => st.name).length

  const onFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    let roster
    try {
      roster = readRoster(await rosterText(f))
    } catch {
      setError(tr('Could not read that file. Save it as Excel or CSV and try again.'))
      return
    }
    // A second file adds to the first; the same address keeps the newer row.
    setCheck(null)
    setFromFile((prev) => ({
      students: [...new Map([...prev.students, ...roster.students].map((st) => [st.email, st])).values()],
      columns: roster.columns || prev.columns,
      name: f.name,
      skipped: [...prev.skipped, ...(roster.skipped || [])],
      duplicates: [...new Set([...prev.duplicates, ...(roster.duplicates || [])])],
    }))
  }

  const runCheck = async () => {
    setChecking(true)
    setError('')
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/invite-class/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ students: students.map((st) => ({ email: st.email, name: st.name })) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not check the list.'))
      setCheck(data)
    } catch (e) {
      setError(e.message)
    } finally {
      setChecking(false)
    }
  }

  const send = async () => {
    setBusy(true)
    setError('')
    setResult(null)
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/school/invite-class`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ emails, students: students.filter((st) => st.name || st.grade) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not send the invites.')
      setResult(data)
      setText('')
      setCheck(null)
      setFromFile({ students: [], columns: null, name: '', skipped: [], duplicates: [] })
      onDone?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const lines = result && [
    result.emailed && `${result.emailed} emailed a join link`,
    result.invited && `${result.invited} with an account got an invite to accept`,
    result.alreadyHere && `${result.alreadyHere} already in your school`,
    result.atAnotherSchool && `${result.atAnotherSchool} already at another school (they can transfer with your code)`,
    result.recentlyEmailed && `${result.recentlyEmailed} skipped (emailed in the last week, or today's limit reached)`,
    result.notStudent && `${result.notStudent} not student accounts`,
    result.invalid && `${result.invalid} didn't look like email addresses`,
    result.gradesSaved && `${result.gradesSaved} grade${result.gradesSaved === 1 ? '' : 's'} saved: each is set when that student joins`,
    result.unknownGrades && `${result.unknownGrades} grade${result.unknownGrades === 1 ? '' : 's'} not used (not one of your school's grades)`,
  ].filter(Boolean)

  return (
    <Card>
      <h3 className="font-semibold mb-1 flex items-center gap-2"><Users className="w-4 h-4 text-brand-600" />{' '}{tr('Invite a whole class')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">{tr('Paste your students\' emails, or pick a spreadsheet (Excel or CSV) from your roster. Students with an account accept in their Settings; everyone else gets an email with your join link. Up to 200 at a time.')}</p>
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-3">{tr('A spreadsheet with a header row can include Name (or First and Last name) and Grade columns. Each student’s grade is then set for them when they join.')}</p>
      <ol className="text-xs text-earth-500 dark:text-earth-400 mb-3 space-y-0.5 list-decimal pl-4">
        <li>{tr('Paste emails or pick a spreadsheet with an Email column (Name and Grade are optional).')}</li>
        <li>{tr('Press Check the list: we show repeats, who is already in your school and who already has an account. Nothing is sent yet.')}</li>
        <li>{tr('Press Invite when it looks right.')}</li>
      </ol>
      <textarea
        className="input min-h-[120px] font-mono text-sm"
        placeholder={'maya@school.edu\njordan@school.edu, sam@school.edu'}
        value={text}
        onChange={(e) => { setText(e.target.value); setCheck(null) }}
      />
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <button type="button" className="btn-secondary" onClick={runCheck} disabled={checking || busy || emails.length === 0 || emails.length > 200}>
          <ListChecks className="w-4 h-4" />{' '}{checking ? tr('Checking…') : tr('Check the list')}
        </button>
        <button type="button" className="btn-primary" onClick={send} disabled={busy || emails.length === 0 || emails.length > 200}>
          {busy ? tr('Sending…') : emails.length ? `Invite ${emails.length} student${emails.length === 1 ? '' : 's'}` : tr('Invite')}
        </button>
        <button type="button" className="btn-ghost" onClick={() => file.current?.click()}>
          <Upload className="w-4 h-4" />{' '}{tr('Pick a spreadsheet')}
        </button>
        <input ref={file} type="file" accept=".csv,.xlsx,.xls,.numbers,.ods,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="hidden" onChange={onFile} />
        {emails.length > 200 && <span className="text-sm text-red-500">{tr('That’s {n}; send up to 200 at a time.', { n: emails.length })}</span>}
      </div>
      {fromFile.students.length > 0 && (
        <div className="mt-3 rounded-xl border border-earth-200 dark:border-white/10 p-3 text-sm">
          <div className="flex items-start justify-between gap-2 mb-2">
            <span className="min-w-0 break-words">
              <span className="font-medium">{fromFile.name}</span>
              <span className="block text-xs text-earth-500 dark:text-earth-400">{fromFile.students.length} student{fromFile.students.length === 1 ? '' : 's'}{fromFile.columns ? ` · ${withName} with names · ${withGrade} with grades` : ''}</span>
            </span>
            <button type="button" className="btn-ghost text-xs" onClick={() => { setFromFile({ students: [], columns: null, name: '', skipped: [], duplicates: [] }); setCheck(null) }}>{tr('Remove')}</button>
          </div>
          {fromFile.skipped.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">
              {tr('{n} rows were left out because the email is missing or isn’t an address: rows {rows}.', { n: fromFile.skipped.length, rows: fromFile.skipped.slice(0, 10).map((x) => x.row).join(', ') + (fromFile.skipped.length > 10 ? '…' : '') })}
            </p>
          )}
          {fromFile.duplicates.length > 0 && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mb-2">
              {tr('Listed more than once (the last row is used): {emails}', { emails: fromFile.duplicates.slice(0, 5).join(', ') + (fromFile.duplicates.length > 5 ? '…' : '') })}
            </p>
          )}
          {!fromFile.columns && <p className="text-xs text-earth-500 dark:text-earth-400 mb-2">{tr('No header row found, so only the email addresses were read.')}</p>}
          {fromFile.columns && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead><tr className="text-left text-earth-500 dark:text-earth-400"><th className="pr-3 font-medium">{tr('Email')}</th><th className="pr-3 font-medium">{tr('Name')}</th><th className="font-medium">{tr('Grade')}</th></tr></thead>
                <tbody>
                  {fromFile.students.slice(0, PREVIEW_ROWS).map((st) => (
                    <tr key={st.email}><td className="pr-3 py-0.5 break-all">{st.email}</td><td className="pr-3">{st.name || '—'}</td><td>{st.grade || '—'}</td></tr>
                  ))}
                </tbody>
              </table>
              {fromFile.students.length > PREVIEW_ROWS && <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">and {fromFile.students.length - PREVIEW_ROWS} more</p>}
            </div>
          )}
        </div>
      )}
      {check && <RosterCheckResult check={check} />}
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
      {lines && (
        <ul className="mt-3 text-sm space-y-1">
          {lines.map((l) => <li key={l}>• {l}</li>)}
        </ul>
      )}
    </Card>
  )
}

const STATUS_LABELS = {
  here: () => tr('Already in your school'),
  account: () => tr('Has a VolunTrack account: they accept in the app'),
  new: () => tr('Will get an email with your join link'),
  recent: () => tr('Emailed in the last week: not emailed again yet'),
  same_inbox: () => tr('Same inbox as another line: skipped'),
}

// What Check the list found (POST /api/school/invite-class/check).
function RosterCheckResult({ check }) {
  const c = check.counts || {}
  const flagged = check.rows.filter((r) => r.nameDiffers || r.status === 'same_inbox')
  return (
    <div className="mt-3 rounded-xl border border-earth-200 dark:border-white/10 p-3 text-sm" data-testid="roster-check">
      <p className="font-medium mb-1">{tr('What will happen')}</p>
      <ul className="space-y-0.5">
        {c.new > 0 && <li>• {tr('{n} will get an email with your join link', { n: c.new })}</li>}
        {c.account > 0 && <li>• {tr('{n} already have a VolunTrack account and will get an invite to accept', { n: c.account })}</li>}
        {c.here > 0 && <li>• {tr('{n} are already in your school (nothing to do)', { n: c.here })}</li>}
        {c.recent > 0 && <li>• {tr('{n} were emailed in the last week and won’t be emailed again yet', { n: c.recent })}</li>}
        {c.sameInbox > 0 && <li>• {tr('{n} are the same inbox as another line (for example with dots or +club in a Gmail address)', { n: c.sameInbox })}</li>}
        {check.invalid > 0 && <li>• {tr('{n} didn’t look like email addresses', { n: check.invalid })}</li>}
      </ul>
      {flagged.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-300">{tr('Check these')}</p>
          <ul className="text-xs space-y-0.5 mt-1">
            {flagged.slice(0, 20).map((r) => (
              <li key={r.email} className="break-all">
                {r.email}: {r.status === 'same_inbox'
                  ? tr('same inbox as {email}', { email: r.sameAs })
                  : tr('already here as {name}, a different name from your list', { name: r.accountName || '—' })}
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="mt-2">
        <summary className="text-xs cursor-pointer text-brand-700 dark:text-brand-300">{tr('Every address')}</summary>
        <ul className="text-xs space-y-0.5 mt-1 max-h-60 overflow-y-auto">
          {check.rows.map((r) => <li key={r.email} className="break-all">{r.email}: {STATUS_LABELS[r.status]?.() || r.status}</li>)}
        </ul>
      </details>
    </div>
  )
}
