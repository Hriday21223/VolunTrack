import { useEffect, useRef, useState } from 'react'
import { DatabaseZap, Upload } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'
import { useFeature } from '@/lib/useFeature.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const MAX_UPLOAD = 6 * 1024 * 1024 // the server takes 8 MB of JSON; base64 adds a third

async function call(path, body) {
  let token = null
  try { token = localStorage.getItem('voluntrack:auth_token') } catch { /* storage blocked */ }
  const res = await fetch(`${apiUrl}/roster-sync/oneroster${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Something went wrong.'))
  return data
}

const asBase64 = (file) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] || '')
  r.onerror = () => reject(r.error)
  r.readAsDataURL(file)
})

// Students → Add → roster sync from the school's student information system
// (#1856). The main school account uploads its OneRoster export; the server
// says who is new, already here, renamed or gone, and nothing is sent until
// the adviser confirms. Leaving students are only unlinked when ticked.
export default function OneRosterSyncCard({ onDone }) {
  const on = useFeature('roster_sync')
  const [upload, setUpload] = useState(null) // { zip?, files?, names }
  const [orgId, setOrgId] = useState('')
  const [preview, setPreview] = useState(null)
  const [unlink, setUnlink] = useState(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [lastSync, setLastSync] = useState(null)
  const input = useRef(null)

  useEffect(() => {
    if (on) call('/status').then((d) => setLastSync(d.lastSync)).catch(() => {})
  }, [on])

  if (!on) return null

  const onFiles = async (e) => {
    const picked = [...(e.target.files || [])]
    e.target.value = ''
    setError('')
    setPreview(null)
    if (picked.length === 0) return
    if (picked.reduce((n, f) => n + f.size, 0) > MAX_UPLOAD) { setError(tr('Those files are too big.')); return }
    try {
      const next = { files: {}, names: picked.map((f) => f.name) }
      for (const f of picked) {
        if (/\.zip$/i.test(f.name)) next.zip = await asBase64(f)
        else next.files[f.name] = await f.text()
      }
      setUpload(next)
    } catch {
      setError(tr('Something went wrong.'))
    }
  }

  const body = (extra = {}) => ({ zip: upload?.zip, files: upload?.files, orgId: orgId || undefined, ...extra })

  const check = async (org = orgId) => {
    setBusy(true)
    setError('')
    try {
      const d = await call('/preview', { ...body(), orgId: org || undefined })
      setPreview(d)
      setUnlink(new Set())
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const apply = async () => {
    setBusy(true)
    setError('')
    try {
      const d = await call('/apply', body({ unlink: [...unlink] }))
      setLastSync(d.summary)
      setPreview(null)
      setUpload(null)
      onDone?.()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const c = preview?.counts || {}
  const skipped = preview ? (preview.skipped.notStudent || 0) + (preview.skipped.inactive || 0) + (preview.skipped.noEmail || 0) : 0
  const toggle = (id) => setUnlink((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const who = (r) => (r.name ? `${r.name} (${r.email})` : r.email)
  const group = (label, rows, render = who) => rows?.length > 0 && (
    <details className="text-sm">
      <summary className="cursor-pointer">{label}</summary>
      <ul className="mt-1 ml-4 list-disc max-h-48 overflow-y-auto text-earth-600 dark:text-earth-300">
        {rows.map((r, i) => <li key={r.userId || r.email || i}>{render(r)}</li>)}
      </ul>
    </details>
  )

  return (
    <Card className="mb-4">
      <h3 className="font-semibold mb-1 flex items-center gap-2"><DatabaseZap className="w-4 h-4 text-brand-600" /> {tr('Sync from your student information system (OneRoster)')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {tr('Upload the OneRoster export (the zip, or users.csv with enrollments.csv, classes.csv and orgs.csv). Only students are read. You see what will change before anything is sent.')}
      </p>
      {lastSync && (
        <p className="text-xs text-earth-500 mb-2">
          {tr('Last sync: {date}', { date: new Date(lastSync.at).toLocaleString() })} · {tr('Done: {invited} invited in the app · {emailed} emailed · {unlinked} unlinked', { invited: lastSync.invited, emailed: lastSync.emailed, unlinked: lastSync.unlinked })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept=".zip,.csv,text/csv,application/zip" multiple className="hidden" onChange={onFiles} />
        <button type="button" className="btn-secondary btn-sm" onClick={() => input.current?.click()} disabled={busy}>
          <Upload className="w-3.5 h-3.5 mr-1" />{tr('Choose files')}
        </button>
        {upload && <span className="text-xs text-earth-500 truncate max-w-full">{upload.names.join(', ')}</span>}
        {upload && (
          <button type="button" className="btn-primary btn-sm" onClick={() => check()} disabled={busy}>
            {busy && !preview ? tr('Checking…') : tr('Check the roster')}
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}

      {preview && (
        <div className="mt-3 rounded-xl border border-earth-200 dark:border-white/10 p-3 space-y-2">
          {preview.orgs.length > 1 && (
            <label className="block text-sm">
              {tr('School in this file')}{' '}
              <select className="input mt-1" value={orgId} onChange={(e) => { setOrgId(e.target.value); check(e.target.value) }} disabled={busy}>
                <option value="">{tr('All schools')}</option>
                {preview.orgs.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.count})</option>)}
              </select>
            </label>
          )}
          {group(tr('{n} new: they get an email with your join link', { n: c.new }), preview.lists.new)}
          {group(tr('{n} have an account: they get an invite in the app', { n: c.account }), preview.lists.account)}
          {group(tr('{n} already here', { n: c.here }), preview.lists.here)}
          {group(tr('{n} already here with a different name', { n: c.changedName }), preview.lists.changedName,
            (r) => tr('Roster says {roster}, account says {account}', { roster: r.name || r.email, account: r.accountName || r.email }))}
          {group(tr('{n} lines are the same inbox as another line', { n: c.sameInbox }), preview.lists.sameInbox, (r) => `${r.email} = ${r.sameAs}`)}
          {skipped > 0 && <p className="text-xs text-earth-500">{tr('Skipped: {n} not students, inactive or without an email', { n: skipped })}</p>}
          {preview.overSeats > 0 && (
            <p className="text-sm text-amber-500">{tr('Your club has {n} free seats, so {over} students won’t be invited. Upgrade to a school plan to add everyone.', { n: preview.seatsLeft, over: preview.overSeats })}</p>
          )}
          {preview.lists.leaving.length > 0 && (
            <div className="text-sm">
              <p className="font-medium">{tr('{n} no longer in the roster', { n: c.leaving })}</p>
              <p className="text-xs text-earth-500 mb-1">{tr('Tick a student to unlink them from your school. Their account and hours stay theirs. Leave them unticked to keep them.')}</p>
              <ul className="space-y-1 max-h-48 overflow-y-auto">
                {preview.lists.leaving.map((r) => (
                  <li key={r.userId}>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={unlink.has(r.userId)} onChange={() => toggle(r.userId)} />
                      {who(r)}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button type="button" className="btn-primary btn-sm" onClick={apply} disabled={busy}>
            {busy ? tr('Sending…') : tr('Send invites and finish')}
          </button>
        </div>
      )}
    </Card>
  )
}
