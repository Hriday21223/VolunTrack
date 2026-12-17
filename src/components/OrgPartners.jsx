import { useEffect, useRef, useState } from 'react'
import { Handshake, Pencil, Trash2, Upload, Download, Plus, ExternalLink, Send } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { parseCsv } from '@/lib/rosterCsv.js'
import { tr } from '@/lib/i18n.js'
import Skeleton from '@/components/Skeleton.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const EMPTY = { name: '', address: '', causes: '', contactName: '', contactEmail: '', website: '', notes: '' }
const CSV_HEAD = ['Name', 'Address', 'Causes', 'Contact name', 'Contact email', 'Website', 'Notes']

async function call(path, opts = {}) {
  let token = null
  try { token = localStorage.getItem('voluntrack:auth_token') } catch { /* private mode */ }
  const res = await fetch(`${apiUrl}/organization/partners${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error || 'Something went wrong.')
  return body
}

// CSV header → partner field. Loose on purpose: "E-mail", "Contact Email" and
// "email" all land on contactEmail.
function fieldFor(header) {
  const h = header.toLowerCase().replace(/[^a-z]/g, '')
  if (/^(organization|org|partner)?name$/.test(h)) return 'name'
  if (/address|location/.test(h)) return 'address'
  if (/cause|category|focus/.test(h)) return 'causes'
  if (/email/.test(h)) return 'contactEmail'
  if (/contact|person/.test(h)) return 'contactName'
  if (/web|url|site/.test(h)) return 'website'
  if (/note/.test(h)) return 'notes'
  return null
}

function partnersFromCsv(text) {
  const rows = parseCsv(text)
  if (rows.length < 2) return []
  const fields = rows[0].map(fieldFor)
  if (!fields.includes('name')) throw new Error('The first row needs a "Name" column.')
  return rows.slice(1).map((r) => {
    const p = {}
    fields.forEach((f, i) => { if (f && r[i]) p[f] = r[i] })
    return p
  }).filter((p) => p.name)
}

const csvCell = (v) => {
  const s = String(v ?? '')
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

// Organization dashboard → Partners (#611): the nonprofits the organization
// approved, shared with all its schools. Optionally counted as approved places
// at every school; partners who post events get a "District partner" label.
// Partner sign-off (#676): a link for the partner to confirm the hours
// students logged at their place, emailed to the contact when there is one.
function SignoffLink({ partner }) {
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState(null)
  const [error, setError] = useState('')
  const make = async () => {
    setBusy(true)
    setError('')
    try {
      setMade(await call(`/${encodeURIComponent(partner.id)}/signoff-link`, { method: 'POST' }))
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-2 text-xs">
      <button type="button" className="btn-ghost btn-sm text-xs" onClick={make} disabled={busy}>
        <Send className="w-3.5 h-3.5 mr-1" />{' '}{busy ? tr('Making…') : tr('Ask them to confirm hours')}
      </button>
      {made && (
        <div className="mt-1 space-y-1">
          <p className="text-earth-500 dark:text-earth-400">
            {made.emailed ? tr('Emailed to {email}.', { email: partner.contactEmail }) : tr('Copy this link to them:')}{' '}
            {tr('{n} entries waiting. Works for {days} days; a new link replaces this one.', { n: made.entries, days: made.expiresInDays })}
          </p>
          <input readOnly value={made.url} onFocus={(e) => e.target.select()} className="input text-xs py-1" aria-label={tr('Sign-off link')} />
        </div>
      )}
      {error && <p role="alert" className="text-red-500">{error}</p>}
    </div>
  )
}

// Hours each partner received from the organization's students (#696):
// this school year by default, or a date range. Counts only, with a CSV.
function PartnerReport() {
  const [range, setRange] = useState({ from: '', to: '' })
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const load = async (r = range) => {
    setError('')
    try {
      const q = r.from && r.to ? `?from=${r.from}&to=${r.to}` : ''
      setData(await call(`/report${q}`))
    } catch (e) { setError(e.message) }
  }
  useEffect(() => { load({ from: '', to: '' }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const download = () => {
    const rows = [['Partner', 'Hours', 'Approved hours', 'Entries', 'Students'], ...data.partners.map((p) => [p.name, p.hours, p.approvedHours, p.entries, p.students])]
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `partner-hours-${data.from}-to-${data.to}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <Card className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display font-semibold">{tr('Hours by partner')}</h3>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <input type="date" className="input py-1 w-auto" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} aria-label={tr('From')} />
          <span>–</span>
          <input type="date" className="input py-1 w-auto" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} aria-label={tr('To')} />
          <button type="button" className="btn-ghost btn-sm" onClick={() => load()} disabled={!range.from || !range.to}>{tr('Show')}</button>
          {data && <button type="button" className="btn-ghost btn-sm" onClick={download}><Download className="w-4 h-4 mr-1" />CSV</button>}
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-500 mt-2">{error}</p>}
      {data && (
        <>
          <p className="text-xs text-earth-500 mt-1">{tr('{from} to {to} · {hours} hours from your students · counts only, no names', { from: data.from, to: data.to, hours: data.totals.hours })}</p>
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-sm">
              <thead className="text-earth-500 text-left">
                <tr><th className="py-1">{tr('Partner')}</th><th className="py-1 text-right">{tr('Hours')}</th><th className="py-1 text-right">{tr('Approved')}</th><th className="py-1 text-right">{tr('Entries')}</th><th className="py-1 text-right">{tr('Students')}</th></tr>
              </thead>
              <tbody>
                {data.partners.map((p) => (
                  <tr key={p.id} className="border-t border-earth-100 dark:border-white/10">
                    <td className="py-1.5">{p.name}</td><td className="py-1.5 text-right font-medium">{p.hours}</td><td className="py-1.5 text-right">{p.approvedHours}</td><td className="py-1.5 text-right">{p.entries}</td><td className="py-1.5 text-right">{p.students}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  )
}

export default function OrgPartners() {
  const [state, setState] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [editing, setEditing] = useState(null) // partner id, or 'new'
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)

  useEffect(() => { call('').then(setState).catch((e) => setError(e.message)) }, [])

  const run = async (fn) => {
    setBusy(true)
    setError('')
    setNote('')
    try { await fn() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const body = () => ({ ...form, causes: form.causes.split(/[;,]/).map((c) => c.trim()).filter(Boolean) })
  const save = (e) => {
    e.preventDefault()
    run(async () => {
      const out = editing === 'new'
        ? await call('', { method: 'POST', body: JSON.stringify(body()) })
        : await call(`/${encodeURIComponent(editing)}`, { method: 'PATCH', body: JSON.stringify(body()) })
      if (editing === 'new' && out.added === 0) setNote(tr('That partner is already on the list.'))
      setState(out)
      setEditing(null)
      setForm(EMPTY)
    })
  }
  const edit = (p) => {
    setEditing(p.id)
    setForm({ ...EMPTY, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? ''])), causes: (p.causes || []).join(', ') })
  }
  const remove = (p) => {
    if (!window.confirm(`Remove ${p.name} from your partner list?`)) return
    run(async () => setState(await call(`/${encodeURIComponent(p.id)}`, { method: 'DELETE' })))
  }
  const toggle = (asPlaces) => run(async () => setState(await call('/settings', { method: 'PUT', body: JSON.stringify({ asPlaces }) })))
  const importFile = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    run(async () => {
      if (file.size > 1024 * 1024) throw new Error('Choose a CSV file under 1 MB.')
      const partners = partnersFromCsv(await file.text())
      if (partners.length === 0) throw new Error('No partners found in that file.')
      const out = await call('', { method: 'POST', body: JSON.stringify({ partners }) })
      setState(out)
      setNote(`${out.added === 1 ? tr('Added 1 partner.') : tr('Added {n} partners.', { n: out.added })}${out.skipped ? ` ${tr('{n} already on the list.', { n: out.skipped })}` : ''}`)
    })
  }
  const exportCsv = () => {
    const lines = [CSV_HEAD.join(','), ...state.partners.map((p) => [p.name, p.address, (p.causes || []).join('; '), p.contactName, p.contactEmail, p.website, p.notes].map(csvCell).join(','))]
    const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'partners.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  if (!state) return <Card>{error ? <p className="text-sm text-red-500">{error}</p> : <Skeleton rows={2} />}</Card>
  const field = (key, label, props = {}) => (
    <label className="block text-sm">
      <span className="label">{label}</span>
      <input className="input w-full" value={form[key]} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} {...props} />
    </label>
  )

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold flex items-center gap-2"><Handshake className="w-4 h-4 text-brand-600" />{' '}{tr('Partner organizations')}</h3>
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-1">
              {tr('The nonprofits your schools work with, kept in one list. Students at your schools see it on Opportunities, and advisers also see the contact person.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-sm btn-primary" onClick={() => { setEditing('new'); setForm(EMPTY) }} disabled={busy || state.partners.length >= state.max}>
              <Plus className="w-3.5 h-3.5 mr-1" />{' '}{tr('Add partner')}
            </button>
            <button type="button" className="btn-sm btn-ghost" onClick={() => fileRef.current?.click()} disabled={busy}>
              <Upload className="w-3.5 h-3.5 mr-1" />{' '}{tr('Import CSV')}
            </button>
            {state.partners.length > 0 && (
              <button type="button" className="btn-sm btn-ghost" onClick={exportCsv}>
                <Download className="w-3.5 h-3.5 mr-1" />{' '}{tr('Export CSV')}
              </button>
            )}
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={importFile} />
          </div>
        </div>
        <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={state.asPlaces} disabled={busy} onChange={(e) => toggle(e.target.checked)} />
          <span>
            {tr('Count these as approved places at all my schools.')}
            <span className="block text-xs text-earth-500 dark:text-earth-400">{tr('They are added to each school\'s own list. Hours from other places are still counted, but advisers see them flagged to check.')}</span>
          </span>
        </label>
        <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">
          {tr('A partner whose contact email matches the account they post events from gets a “District partner” label on those events for your students.')}{' '}{tr('CSV columns: {columns} (separate causes with semicolons).', { columns: CSV_HEAD.join(', ') })}
        </p>
        {error && <p className="text-sm text-red-500 mt-2">{error}</p>}
        {note && <p className="text-sm text-brand-600 dark:text-brand-300 mt-2">{note}</p>}
      </Card>

      {editing && (
        <Card>
          <form onSubmit={save} className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">{field('name', 'Name *', { required: true, maxLength: 120 })}</div>
            {field('address', 'Address', { maxLength: 200 })}
            {field('causes', 'Causes (comma separated)', { placeholder: 'Hunger, Education', maxLength: 400 })}
            {field('contactName', 'Contact person', { maxLength: 100 })}
            {field('contactEmail', 'Contact email', { type: 'email', maxLength: 200 })}
            {field('website', 'Website', { maxLength: 200, placeholder: 'https://' })}
            {field('notes', 'Notes for advisers', { maxLength: 500 })}
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className="btn-primary btn-sm" disabled={busy}>{editing === 'new' ? tr('Add partner') : tr('Save')}</button>
              <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditing(null); setForm(EMPTY) }}>{tr('Cancel')}</button>
            </div>
          </form>
        </Card>
      )}

      {state.partners.length > 0 && <PartnerReport />}

      <Card padded={false}>
        {state.partners.length === 0 ? (
          <p className="p-4 text-sm text-earth-500">{tr('No partners yet. Add one, or import a CSV.')}</p>
        ) : (
          <ul className="divide-y divide-earth-100 dark:divide-[#1f2e25]">
            {state.partners.map((p) => (
              <li key={p.id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium flex items-center gap-2">
                    {p.name}
                    {p.website && <a href={p.website} target="_blank" rel="noopener noreferrer" className="text-brand-500" aria-label={`${p.name} website`}><ExternalLink className="w-3.5 h-3.5" /></a>}
                  </p>
                  {p.address && <p className="text-sm text-earth-500 dark:text-earth-400">{p.address}</p>}
                  {(p.causes || []).length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">{p.causes.map((c) => <span key={c} className="chip text-xs">{c}</span>)}</div>
                  )}
                  {(p.contactName || p.contactEmail) && (
                    <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">{[p.contactName, p.contactEmail].filter(Boolean).join(' · ')}</p>
                  )}
                  <SignoffLink partner={p} />
                </div>
                <div className="flex gap-1 shrink-0">
                  <button type="button" className="p-1.5 rounded hover:bg-white/10" onClick={() => edit(p)} aria-label={`Edit ${p.name}`}><Pencil className="w-4 h-4" /></button>
                  <button type="button" className="p-1.5 rounded hover:bg-white/10 text-red-400" onClick={() => remove(p)} aria-label={`Remove ${p.name}`} disabled={busy}><Trash2 className="w-4 h-4" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
