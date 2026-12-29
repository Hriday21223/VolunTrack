import { useMemo, useRef, useState } from 'react'
import { FileSpreadsheet, Download, X } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { spreadsheetText } from '@/lib/spreadsheetText.js'
import { validateLogAgainstPolicy } from '@/lib/requirements.js'
import { ACTIVITY_CATEGORIES } from '@/lib/categories.js'
import {
  IMPORT_FIELDS, REQUIRED_FIELDS, MAX_IMPORT_ROWS, SAMPLE_IMPORT_CSV,
  readTable, guessMapping, checkImportRows, importCounts,
} from '@/lib/importPastHours.js'

const fieldLabel = (f) => ({
  date: tr('Date'),
  activity: tr('Activity'),
  hours: tr('Hours'),
  orgName: tr('Organization'),
  category: tr('Category'),
  notes: tr('Notes'),
}[f])

const problemText = (p) => {
  switch (p.code) {
    case 'date': return tr('The date is missing or not a date.')
    case 'future': return tr('This date is in the future.')
    case 'tooEarly': return tr('Your school only takes hours from {date} on.', { date: p.date })
    case 'activity': return tr('The activity is missing.')
    case 'hours': return tr('Hours must be a number between 0 and 24.')
    case 'duplicate': return tr('Looks like an entry you already logged, so it is skipped.')
    case 'duplicateInFile': return tr('Same as an earlier row in this file, so it is skipped.')
    default: return tr(p.message || '')
  }
}

// Log Hours → Import past hours from a spreadsheet (#1805, first slice). The
// file is read on the device (SheetJS only for Excel, Numbers or ODS); the
// student says which column is which, every row is checked with the school's
// rules (src/lib/importPastHours.js), and only rows that pass are added,
// through the normal addLog as unverified entries. Nothing is saved before
// "Add".
export default function ImportPastHoursCard({ logs, policy, onAdd }) {
  const input = useRef(null)
  const [file, setFile] = useState(null) // { name, header, body }
  const [mapping, setMapping] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')

  const onFile = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setError(''); setDone(''); setFile(null); setMapping(null)
    setBusy(true)
    try {
      const { header, body } = readTable(await spreadsheetText(f))
      if (!body.length) { setError(tr('That file has no rows under its header.')); return }
      setFile({ name: f.name, header, body })
      setMapping(guessMapping(header))
    } catch {
      setError(tr('Could not read that file. Save it as Excel or CSV and try again.'))
    } finally {
      setBusy(false)
    }
  }

  const mapped = Boolean(mapping) && REQUIRED_FIELDS.every((f) => mapping[f] >= 0)
  const rows = useMemo(() => (file && mapped
    ? checkImportRows(file.body, mapping, { logs, policy, validate: validateLogAgainstPolicy, categories: ACTIVITY_CATEGORIES })
    : []), [file, mapping, mapped, logs, policy])
  const counts = importCounts(rows, file?.body.length || 0)
  const ready = rows.filter((r) => r.status === 'ok')

  const close = () => { setFile(null); setMapping(null); setError('') }

  const addAll = () => {
    const marker = tr('Imported from a spreadsheet.')
    for (const r of ready) {
      onAdd({ ...r.entry, notes: r.entry.notes ? `${r.entry.notes}\n\n${marker}` : marker })
    }
    setDone(tr('Added {n} entries. They stay unverified until someone confirms them.', { n: ready.length }))
    close()
  }

  const sample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE_IMPORT_CSV], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'voluntrack-past-hours.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display font-semibold flex items-center gap-2"><FileSpreadsheet className="w-4 h-4 text-brand-600" aria-hidden="true" />{' '}{tr('Import past hours from a spreadsheet')}</h3>
          <p className="text-sm text-earth-500 dark:text-earth-400 mt-0.5">{tr('Kept your hours in a spreadsheet? Add them all at once from a CSV or Excel file. You check every row first, and they come in unverified.')}</p>
          <button type="button" onClick={sample} className="mt-1 text-sm text-brand-600 dark:text-brand-400 hover:underline inline-flex items-center gap-1">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />{' '}{tr('Get a sample file')}
          </button>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={() => input.current?.click()} disabled={busy}>
          <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />{' '}{busy ? tr('Reading…') : tr('Choose a file')}
        </button>
        <input ref={input} type="file" accept=".csv,text/csv,.xlsx,.xls,.ods,.numbers" className="hidden" onChange={onFile} data-testid="import-past-hours-file" />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {done && <p className="mt-3 text-sm text-brand-700 dark:text-brand-300">{done}</p>}

      {file && mapping && (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium truncate">{tr('Which column is which?')} <span className="text-earth-500 font-normal">{file.name}</span></p>
            <button type="button" className="p-1 text-earth-400 hover:text-earth-600" onClick={close} aria-label={tr('Close')}><X className="w-4 h-4" /></button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {IMPORT_FIELDS.map((f) => (
              <label key={f} className="text-xs text-earth-500 dark:text-earth-400">
                {fieldLabel(f)}{REQUIRED_FIELDS.includes(f) ? ' *' : ''}
                <select
                  className="input mt-1"
                  value={mapping[f]}
                  onChange={(e) => setMapping((m) => ({ ...m, [f]: Number(e.target.value) }))}
                >
                  <option value={-1}>{tr('Not in my file')}</option>
                  {file.header.map((h, i) => <option key={i} value={i}>{h || tr('Column {n}', { n: i + 1 })}</option>)}
                </select>
              </label>
            ))}
          </div>

          {!mapped ? (
            <p className="text-sm text-amber-700 dark:text-amber-300">{tr('Pick the columns for date, activity and hours.')}</p>
          ) : (
            <>
              <p className="text-sm">
                <strong>{tr('{n} ready to add', { n: counts.ok })}</strong>
                {counts.duplicate > 0 && <> · {tr('{n} already logged', { n: counts.duplicate })}</>}
                {counts.error > 0 && <> · <span className="text-red-600 dark:text-red-400">{tr('{n} with problems', { n: counts.error })}</span></>}
              </p>
              {counts.leftOut > 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{tr('Only the first {max} rows are checked; {n} more were left out.', { max: MAX_IMPORT_ROWS, n: counts.leftOut })}</p>
              )}
              {counts.error > 0 && (
                <p className="text-xs text-earth-500 dark:text-earth-400">{tr('Rows with problems are not added. Fix them in your file and choose it again.')}</p>
              )}
              <div className="max-h-80 overflow-auto rounded-lg border border-earth-200 dark:border-white/10">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-earth-500 bg-earth-50 dark:bg-white/5 sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">{tr('Date')}</th>
                      <th className="px-2 py-1.5">{tr('Activity')}</th>
                      <th className="px-2 py-1.5">{tr('Hours')}</th>
                      <th className="px-2 py-1.5">{tr('Organization')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-earth-100 dark:divide-white/5">
                    {rows.map((r) => (
                      <tr
                        key={r.row}
                        data-status={r.status}
                        className={r.status === 'error' ? 'bg-red-50 dark:bg-red-900/20' : r.status === 'duplicate' ? 'bg-amber-50 dark:bg-amber-900/20 text-earth-500' : ''}
                      >
                        <td className="px-2 py-1.5 align-top text-earth-500">{r.row}</td>
                        <td className="px-2 py-1.5 align-top whitespace-nowrap">{r.entry.date || '—'}</td>
                        <td className="px-2 py-1.5 align-top">
                          {r.entry.activity || '—'}
                          {r.problems.length > 0 && (
                            <ul className={`mt-0.5 text-xs ${r.status === 'error' ? 'text-red-700 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'}`}>
                              {r.problems.map((p, i) => <li key={i}>{problemText(p)}</li>)}
                            </ul>
                          )}
                        </td>
                        <td className="px-2 py-1.5 align-top">{Number.isFinite(r.entry.hours) ? r.entry.hours : '—'}</td>
                        <td className="px-2 py-1.5 align-top">{r.entry.orgName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <button type="button" className="btn-primary" onClick={addAll} disabled={ready.length === 0} data-no-success>
                {tr('Add {n} entries', { n: ready.length })}
              </button>
            </>
          )}
        </div>
      )}
    </Card>
  )
}
