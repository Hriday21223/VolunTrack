import { useCallback, useEffect, useState } from 'react'
import { ShieldCheck, UserPlus, History, Copy, Check, RefreshCw, KeyRound } from 'lucide-react'
import Card from '@/components/Card.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/team`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

// Access that expires (#1235): what's lent, and lending one more area.
function LendAccess({ admin, areas, maxDays, onLend, onEnd }) {
  const [area, setArea] = useState('')
  const [days, setDays] = useState(7)
  const lendable = Object.keys(areas).filter((a) => !(admin.permissions || []).includes(a) && !(admin.temporary || []).some((t) => t.area === a))
  return (
    <div className="mt-2 text-xs" data-testid={`lend-${admin.id}`}>
      {(admin.temporary || []).map((t) => (
        <p key={t.area} className="flex flex-wrap items-center gap-2 text-amber-300">
          <span>{areas[t.area]} until {new Date(t.expiresAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
          <button type="button" onClick={() => onEnd(admin.id, t.area)} className="text-earth-400 hover:text-earth-200 underline">End now</button>
        </p>
      ))}
      {lendable.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          <span className="text-earth-400">Lend for a while:</span>
          <select className="input py-0.5 text-xs w-auto" aria-label="Part to lend" value={area} onChange={(e) => setArea(e.target.value)}>
            <option value="">Pick a part…</option>
            {lendable.map((a) => <option key={a} value={a}>{areas[a]}</option>)}
          </select>
          <select className="input py-0.5 text-xs w-auto" aria-label="For how long" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[1, 3, 7, 14, maxDays || 30].map((n) => <option key={n} value={n}>{n} day{n === 1 ? '' : 's'}</option>)}
          </select>
          <button type="button" disabled={!area} onClick={() => { onLend(admin.id, area, days); setArea('') }} className="btn-ghost btn-sm py-0.5">Lend</button>
        </div>
      )}
    </div>
  )
}

// One student's data lent to a co-admin without the Student data area
// (#1833, support agents): for a few hours, with a reason. The server checks
// it on every request and audits each use.
function StudentGrants({ admin }) {
  const [grants, setGrants] = useState(null)
  const [student, setStudent] = useState('')
  const [hours, setHours] = useState(4)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const res = await fetch(`${base}/${admin.id}/student-grants`, { headers: headers() })
    const d = await res.json().catch(() => ({}))
    setGrants(res.ok ? d.grants || [] : [])
  }, [admin.id])
  useEffect(() => { load() }, [load])
  if (admin.permissions == null || (admin.permissions || []).includes('student_data') || !grants) return null
  const lend = async (e) => {
    e.preventDefault(); setErr('')
    const res = await fetch(`${base}/${admin.id}/student-grants`, { method: 'POST', headers: headers(), body: JSON.stringify({ student: student.trim(), hours, reason: reason.trim() }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) { setErr(d.error || 'Could not save the access.'); return }
    setStudent(''); setReason(''); load()
  }
  const end = async (id) => {
    await fetch(`${base}/${admin.id}/student-grants/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers() })
    load()
  }
  return (
    <div className="mt-2 text-xs" data-testid={`student-grants-${admin.id}`}>
      <p className="text-earth-400">No student data. To help with one student, lend that student for a few hours (recorded in the audit trail).</p>
      {grants.map((g) => (
        <p key={g.id} className="flex flex-wrap items-center gap-2 text-amber-300">
          <span>{g.studentName || g.studentEmail || g.studentId} until {when(g.expiresAt)} · {g.reason}</span>
          <button type="button" onClick={() => end(g.id)} className="text-earth-400 hover:text-earth-200 underline">End now</button>
        </p>
      ))}
      <form onSubmit={lend} className="flex flex-wrap items-center gap-1.5 mt-1">
        <input className="input py-0.5 text-xs w-44" placeholder="Student account ID or email" aria-label="Student" value={student} onChange={(e) => setStudent(e.target.value)} />
        <select className="input py-0.5 text-xs w-auto" aria-label="For how long" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
          {[1, 4, 8, 24, 72].map((n) => <option key={n} value={n}>{n} hour{n === 1 ? '' : 's'}</option>)}
        </select>
        <input className="input py-0.5 text-xs w-48" placeholder="Why (e.g. help desk chat)" aria-label="Reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        <button type="submit" disabled={!student.trim() || !reason.trim()} className="btn-ghost btn-sm py-0.5">Lend student</button>
      </form>
      {err && <p className="text-red-400" role="alert">{err}</p>}
    </div>
  )
}

// Admin → Users (#909), main admin only: invite more admins, remove them, and
// read what every admin did. Other admins don't see this card.
export default function AdminTeamCard() {
  const [team, setTeam] = useState(null)
  const [err, setErr] = useState('')
  const [form, setForm] = useState({ name: '', email: '', permissions: [] })
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(null) // { emailSent, link }
  const [copied, setCopied] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [activity, setActivity] = useState([])
  const [who, setWho] = useState('')
  const [loadingLog, setLoadingLog] = useState(false)
  const [pinEmail, setPinEmail] = useState('')
  const [pinFound, setPinFound] = useState(null) // { id, name, email, hasPin }
  const [pinMsg, setPinMsg] = useState(null) // { text, ok }
  const [confirmPin, setConfirmPin] = useState(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch(base, { headers: headers() })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not load the admin team.')
      setTeam(d)
    } catch (e) { setErr(e.message) }
  }, [])

  const loadLog = useCallback(async (adminId) => {
    setLoadingLog(true)
    try {
      const q = adminId ? `?adminId=${encodeURIComponent(adminId)}` : ''
      const res = await fetch(`${base}/activity${q}`, { headers: headers() })
      const d = await res.json().catch(() => ({}))
      if (res.ok) setActivity(d.activity || [])
    } finally { setLoadingLog(false) }
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => { if (team?.isMain) loadLog(who) }, [team?.isMain, who, loadLog])

  if (!team?.isMain) return null

  const invite = async (e) => {
    e.preventDefault()
    setBusy(true); setErr(''); setSent(null); setCopied(false)
    try {
      const res = await fetch(`${base}/invite`, { method: 'POST', headers: headers(), body: JSON.stringify(form) })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || 'Could not send the invite.')
      setSent(d); setForm({ name: '', email: '', permissions: [] })
      load()
    } catch (e2) { setErr(e2.message) } finally { setBusy(false) }
  }

  const remove = async (id) => {
    setConfirmRemove(null)
    const res = await fetch(`${base}/${id}`, { method: 'DELETE', headers: headers() })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) setErr(d.error || 'Could not remove the admin.')
    load()
  }

  // Which parts of the panel an admin may use (#911). Saved at once.
  const setPermissions = async (id, permissions) => {
    setTeam((t) => ({ ...t, admins: t.admins.map((a) => (a.id === id ? { ...a, permissions } : a)) }))
    const res = await fetch(`${base}/${id}/permissions`, { method: 'PUT', headers: headers(), body: JSON.stringify({ permissions }) })
    if (!res.ok) { const d = await res.json().catch(() => ({})); setErr(d.error || 'Could not save the access.'); load() }
  }
  const toggle = (list, area) => (list.includes(area) ? list.filter((a) => a !== area) : [...list, area])
  const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x))
  const Areas = ({ value, onChange }) => (
    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2">
      {/* Ready-made sets (#1235): one click ticks just those. */}
      <div className="basis-full flex flex-wrap items-center gap-1.5 mb-1" data-testid="access-presets">
        <span className="text-xs text-earth-400">Quick pick:</span>
        {(team.presets || []).map((p) => (
          <button key={p.id} type="button" onClick={() => onChange(p.areas)} title={p.areas.map((a) => team.areas[a]).join(', ')}
            className={`text-xs px-2 py-0.5 rounded-full border ${same(value, p.areas) ? 'border-brand-500 bg-brand-500/15 text-brand-300' : 'border-earth-600 text-earth-300 hover:border-earth-400'}`}>
            {p.label}
          </button>
        ))}
      </div>
      {Object.entries(team.areas || {}).map(([id, label]) => (
        <label key={id} className="flex items-center gap-1.5 text-xs text-earth-300">
          <input type="checkbox" checked={value.includes(id)} onChange={() => onChange(toggle(value, id))} /> {label}
        </label>
      ))}
      <p className="basis-full text-xs text-earth-400">
        Every admin also gets <strong>Team chat</strong> and the <strong>Help desk</strong> (live chat), whatever is ticked: there they help one person at a time, see only their own chats, and you can read every chat and what they type.
      </p>
    </div>
  )

  // Access that expires (#1235): lend one area for a few days.
  const lend = async (id, area, days) => {
    setErr('')
    const res = await fetch(`${base}/${id}/temp-access`, { method: 'POST', headers: headers(), body: JSON.stringify({ area, days }) })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) setErr(d.error || 'Could not save the access.')
    load()
  }
  const endLend = async (id, area) => {
    await fetch(`${base}/${id}/temp-access/${encodeURIComponent(area)}`, { method: 'DELETE', headers: headers() })
    load()
  }
  // Unlock PIN (#1089): remove a forgotten one so they can set a new one.
  const findPin = async (e) => {
    e.preventDefault()
    setPinMsg(null); setPinFound(null); setConfirmPin(null)
    const res = await fetch(`${base}/unlock-pin?email=${encodeURIComponent(pinEmail.trim())}`, { headers: headers() })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) return setPinMsg({ text: d.error || 'Could not look up that account.', ok: false })
    setPinFound(d)
  }
  const removePin = async (id, label) => {
    setConfirmPin(null)
    const res = await fetch(`${base}/unlock-pin/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers() })
    const d = await res.json().catch(() => ({}))
    if (!res.ok) return setPinMsg({ text: d.error || 'Could not remove the PIN.', ok: false })
    setPinMsg({ text: `Removed the unlock PIN for ${label}. They can set a new one in Settings.`, ok: true })
    setPinFound((f) => (f && f.id === id ? { ...f, hasPin: false } : f))
    load()
  }
  const RemovePinButton = ({ id, label }) => (confirmPin === id ? (
    <span className="flex gap-1">
      <button type="button" onClick={() => removePin(id, label)} className="btn-sm bg-red-600 text-white hover:bg-red-700">Remove PIN</button>
      <button type="button" onClick={() => setConfirmPin(null)} className="btn-sm btn-ghost">Keep</button>
    </span>
  ) : (
    <button type="button" onClick={() => setConfirmPin(id)} className="text-xs text-earth-400 hover:text-earth-200 inline-flex items-center gap-1"><KeyRound className="w-3 h-3" aria-hidden="true" /> Remove PIN</button>
  ))

  const cancelInvite = async (id) => {
    await fetch(`${base}/invite/${id}`, { method: 'DELETE', headers: headers() })
    load()
  }

  const copy = async () => {
    try { await navigator.clipboard.writeText(sent.link); setCopied(true) } catch { /* selectable */ }
  }

  return (
    <Card>
      <h3 className="font-display font-semibold mb-1 flex items-center gap-2"><ShieldCheck className="w-4 h-4" aria-hidden="true" /> Admin team</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-4">
        Only you, the main admin, see this. Invited admins choose their own password and must set up two-step sign-in the first time they sign in. Removing one signs them out everywhere at once.
      </p>

      <ul className="divide-y divide-earth-200 dark:divide-earth-800 mb-4">
        {team.admins.map((a) => (
          <li key={a.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{a.name}{a.main && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-brand-500/15 text-brand-300">Main admin</span>}</p>
              <p className="text-xs text-earth-500">{a.email} · {a.twoStep ? 'Two-step on' : 'Two-step not set up yet'} · {a.hasPin ? 'Unlock PIN set' : 'No unlock PIN'}{a.main ? ' · Can use everything' : ''}</p>
              {!a.main && <Areas value={a.permissions || []} onChange={(p) => setPermissions(a.id, p)} />}
              {!a.main && <LendAccess admin={a} areas={team.areas || {}} maxDays={team.maxTempDays} onLend={lend} onEnd={endLend} />}
              {!a.main && <StudentGrants admin={a} />}
            </div>
            {a.hasPin && <RemovePinButton id={a.id} label={a.name} />}
            {!a.main && (confirmRemove === a.id ? (
              <span className="flex gap-1">
                <button onClick={() => remove(a.id)} className="btn-sm bg-red-600 text-white hover:bg-red-700">Remove</button>
                <button onClick={() => setConfirmRemove(null)} className="btn-sm btn-ghost">Keep</button>
              </span>
            ) : (
              <button onClick={() => setConfirmRemove(a.id)} className="text-xs text-red-400 hover:text-red-300">Remove</button>
            ))}
          </li>
        ))}
        {team.invites.map((i) => (
          <li key={i.id} className="py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{i.name} <span className="ml-1 text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">Invited</span></p>
              <p className="text-xs text-earth-500">{i.email} · link expires {new Date(i.expiresAt).toLocaleDateString()}</p>
            </div>
            <button onClick={() => cancelInvite(i.id)} className="text-xs text-earth-400 hover:text-earth-200">Cancel invite</button>
          </li>
        ))}
      </ul>

      <form onSubmit={invite} className="flex flex-wrap gap-2 items-end mb-2">
        <div className="flex-1 min-w-[10rem]">
          <label className="label" htmlFor="at-name">Name</label>
          <input id="at-name" className="input" maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="flex-1 min-w-[14rem]">
          <label className="label" htmlFor="at-email">Email</label>
          <input id="at-email" type="email" className="input" maxLength={254} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div className="basis-full">
          <p className="text-xs text-earth-400">What they can use:</p>
          <Areas value={form.permissions} onChange={(p) => setForm({ ...form, permissions: p })} />
        </div>
        <button type="submit" disabled={busy || !form.name.trim() || !form.email.trim() || form.permissions.length === 0} className="btn-primary btn-sm">
          <UserPlus className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> {busy ? 'Inviting…' : 'Invite admin'}
        </button>
      </form>
      {sent && (
        <div className="text-sm rounded-xl bg-brand-500/10 border border-brand-500/30 p-3 mb-2">
          <p>{sent.emailSent ? 'Invite emailed.' : 'The email didn’t go out, so send them this link yourself.'} The link works once and expires in 7 days.</p>
          <div className="flex gap-2 mt-2 items-center">
            <code className="text-xs break-all flex-1 select-all">{sent.link}</code>
            <button type="button" onClick={copy} className="btn-ghost btn-sm shrink-0">{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}</button>
          </div>
        </div>
      )}
      {err && <p role="alert" className="text-sm text-red-500 mb-2">{err}</p>}

      <div className="mt-6 border-t border-earth-200 dark:border-earth-800 pt-4">
        <h4 className="font-semibold flex items-center gap-2 mb-1"><KeyRound className="w-4 h-4" aria-hidden="true" /> Remove someone’s unlock PIN</h4>
        <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">For anyone who forgot theirs: type the email on their account. They get an email saying it was removed, and can set a new one in Settings. Their password keeps working.</p>
        <form onSubmit={findPin} className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[14rem]">
            <label className="label" htmlFor="at-pin-email">Their email</label>
            <input id="at-pin-email" type="email" className="input" maxLength={254} value={pinEmail} onChange={(e) => { setPinEmail(e.target.value); setPinFound(null); setPinMsg(null) }} />
          </div>
          <button type="submit" disabled={!pinEmail.trim()} className="btn-ghost btn-sm">Find</button>
        </form>
        {pinFound && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="flex-1 min-w-0"><b>{pinFound.name || pinFound.email}</b> <span className="text-earth-500">{pinFound.email} · {pinFound.hasPin ? 'Unlock PIN set' : 'No unlock PIN'}</span></span>
            {pinFound.hasPin && <RemovePinButton id={pinFound.id} label={pinFound.name || pinFound.email} />}
          </div>
        )}
        {pinMsg && <p role={pinMsg.ok ? 'status' : 'alert'} className={`text-sm mt-2 ${pinMsg.ok ? 'text-brand-500' : 'text-red-500'}`}>{pinMsg.text}</p>}
      </div>

      <div className="mt-6 border-t border-earth-200 dark:border-earth-800 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h4 className="font-semibold flex items-center gap-2"><History className="w-4 h-4" aria-hidden="true" /> What admins did</h4>
          <div className="flex items-center gap-2">
            <select className="input py-1 text-sm w-auto" aria-label="Show activity for" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {team.admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <button onClick={() => loadLog(who)} className="text-xs text-earth-400 hover:text-earth-200 inline-flex items-center gap-1">
              <RefreshCw className={`w-3 h-3 ${loadingLog ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>
        {activity.length === 0 ? (
          <p className="text-sm text-earth-400">Nothing yet.</p>
        ) : (
          <ul className="space-y-1 max-h-96 overflow-y-auto text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3 py-1 border-b border-earth-200/40 dark:border-earth-800/60">
                <span className="text-earth-500 w-28 shrink-0">{when(a.at)}</span>
                <span className="font-medium w-36 shrink-0 truncate">{a.who}</span>
                <span className={a.ok ? '' : 'text-red-400'}>{a.label}{a.ok ? '' : ' (failed)'}</span>
                <span className="text-xs text-earth-500 font-mono truncate">{a.method} {a.path}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-earth-500 mt-2">Kept for a year. Only the page or action is recorded, never what was typed.</p>
      </div>
    </Card>
  )
}
