import { useCallback, useEffect, useState } from 'react'
import { Wallet, ChevronDown, ChevronUp, Trash2, Plus } from 'lucide-react'
import Card from '@/components/Card.jsx'
import AdminCheckIn from '@/components/AdminCheckIn.jsx'
import { money, hoursText, rateText, BASIS, BASIS_PICK, dayText, timeText, dateText } from '@/lib/adminPayText.js'

// Admin → Pay (#1277). A co-admin sees their own check-ins, pay and
// payments. The main admin sees every co-admin: pay by the hour, week, month
// or year, what they earned this week / month / year, what's owed now, and
// records payments (made outside the app: Zelle, PayPal, a check…).
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/pay`
const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
async function call(path, opts = {}) {
  const res = await fetch(`${base}${path}`, { headers: headers(), ...opts })
  if (res.status === 204) return {}
  const x = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(x.error || 'Something went wrong.')
  return x
}
const RANGES = [['week', 'This week'], ['month', 'This month'], ['year', 'This year']]
const localInput = (d) => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 16) } // eslint-disable-line no-restricted-syntax -- a datetime-local value, not a date

function RangePicker({ range, setRange }) {
  return (
    <div className="inline-flex rounded-lg border border-earth-200 dark:border-earth-700 overflow-hidden text-sm" role="group" aria-label="Show" data-testid="pay-range">
      {RANGES.map(([k, label]) => (
        <button key={k} type="button" onClick={() => setRange(k)} aria-pressed={range === k}
          className={`px-3 py-1 ${range === k ? 'bg-brand-600 text-white' : 'hover:bg-earth-100 dark:hover:bg-white/5'}`}>{label}</button>
      ))}
    </div>
  )
}

function Stat({ label, value, sub, testid }) {
  return (
    <div className="rounded-xl border border-earth-200 dark:border-earth-700 p-3" data-testid={testid}>
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs text-earth-500">{label}</div>
      {sub && <div className="text-xs text-earth-500 mt-0.5">{sub}</div>}
    </div>
  )
}

const earnedSub = (s) => (s.rate && s.rate.basis !== 'hour'
  ? `${s.workdays} work day${s.workdays === 1 ? '' : 's'} so far${s.daysOff ? `, ${s.daysOff} off (taken off the pay)` : ''}`
  : null)

function ShiftList({ shifts, onDelete }) {
  if (!shifts.length) return <p className="text-sm text-earth-500">No time yet.</p>
  return (
    <ul className="divide-y divide-earth-200 dark:divide-earth-800 text-sm" data-testid="shift-list">
      {shifts.map((s) => (
        <li key={s.id} className="py-1.5 flex flex-wrap items-center gap-x-3">
          <span className="w-28 shrink-0">{dateText(s.startedAt)}</span>
          <span className="flex-1 min-w-0">
            {timeText(s.startedAt)} – {s.endedAt ? timeText(s.endedAt) : <span className="text-emerald-600">now</span>}
            {s.autoEnded && <span className="text-amber-600"> · checked out by itself after 12 h</span>}
            {s.idleEnded && <span className="text-amber-600"> · checked out after 20 minutes away</span>}
            {s.source === 'added' && <span className="text-earth-500"> · added by the owner</span>}
            {s.note && <span className="text-earth-500"> · {s.note}</span>}
          </span>
          <span className="font-medium">{hoursText(s.minutes)}</span>
          <span className={`text-xs w-14 text-right ${s.paid ? 'text-emerald-600' : 'text-earth-500'}`}>{s.paid ? 'Paid' : s.endedAt ? 'Not paid' : ''}</span>
          {onDelete && !s.paid && s.endedAt && (
            <button type="button" className="text-earth-500 hover:text-red-500" aria-label="Delete this time" onClick={() => onDelete(s)}><Trash2 className="w-3.5 h-3.5" /></button>
          )}
        </li>
      ))}
    </ul>
  )
}

function PaymentList({ payments, onUndo }) {
  if (!payments.length) return <p className="text-sm text-earth-500">No payments yet.</p>
  return (
    <ul className="divide-y divide-earth-200 dark:divide-earth-800 text-sm" data-testid="payment-list">
      {payments.map((p, i) => (
        <li key={p.id} className="py-1.5 flex flex-wrap items-center gap-x-3">
          <span className="w-28 shrink-0">{dateText(p.at)}</span>
          <span className="font-semibold">{money(p.amount)}</span>
          <span className="flex-1 min-w-0 text-earth-500">
            {p.method}{p.reference ? ` · ${p.reference}` : ''} · {p.basis === 'hour' ? `${hoursText(p.minutes)} at ${money(p.rate)} an hour` : `${p.periodFrom ? `${dayText(p.periodFrom)} – ` : ''}${dayText(p.periodTo)}`}
            {p.worked !== p.amount && ` · worked out ${money(p.worked)}`}{p.note ? ` · ${p.note}` : ''}
          </span>
          {onUndo && i === 0 && <button type="button" className="text-xs text-earth-500 hover:underline" onClick={() => onUndo(p)}>Undo</button>}
        </li>
      ))}
    </ul>
  )
}

function MyPay() {
  const [range, setRange] = useState('month')
  const [d, setD] = useState(null)
  const [error, setError] = useState('')
  const load = useCallback(() => { call(`/me?range=${range}`).then(setD).catch((e) => setError(e.message)) }, [range])
  useEffect(() => { load() }, [load])
  if (error) return <Card><p className="text-sm text-red-500">{error}</p></Card>
  if (!d) return <Card><p className="text-sm text-earth-500">Loading…</p></Card>
  const s = d.summary
  return (
    <div className="space-y-4" data-testid="my-pay">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="font-semibold flex items-center gap-2"><Wallet className="w-4 h-4" aria-hidden="true" /> Your pay: {rateText(s.rate)}</h2>
          <AdminCheckIn big onChange={load} />
        </div>
        {!s.rate && <p className="text-sm text-earth-500 mb-3">The owner hasn’t set your pay yet. Your check-ins are still kept.</p>}
        <div className="flex items-center justify-between gap-2 mb-2"><RangePicker range={range} setRange={setRange} /></div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Checked in" value={hoursText(s.minutes)} testid="my-hours" />
          {s.rate && <Stat label="Earned" value={money(s.earned)} sub={earnedSub(s)} testid="my-earned" />}
          {s.rate && <Stat label="Not paid yet" value={money(s.owed)} sub={s.lastPaid ? `Last paid ${money(s.lastPaid.amount)} on ${dateText(s.lastPaid.at)}` : null} testid="my-owed" />}
        </div>
        <p className="text-xs text-earth-500 mt-3">
          Checking in needs a code we email you. If you forget to check out, it ends by itself after 12 hours; ask the owner to fix it.
          {s.rate && s.rate.basis !== 'hour' && ' Approved time off comes off your pay (a half day is half).'}
        </p>
      </Card>
      <Card><h3 className="font-semibold mb-2">Your time</h3><ShiftList shifts={d.shifts} /></Card>
      <Card><h3 className="font-semibold mb-2">Payments</h3><PaymentList payments={d.payments} /></Card>
    </div>
  )
}

function Person({ p, methods, onChange, saved, onSaved }) {
  const [d, setD] = useState(null)
  const [rate, setRate] = useState({ basis: p.rate?.basis || 'hour', amount: p.rate ? String(p.rate.amount) : '', startsOn: p.rate?.startsOn || '' })
  const [pay, setPay] = useState(null) // { amount, method, reference, note }
  const [add, setAdd] = useState(null) // { startedAt, endedAt, note }
  const [msg, setMsg] = useState(null)
  const load = useCallback(() => { call(`/team/${p.id}`).then(setD).catch((e) => setMsg(e.message)) }, [p.id])
  useEffect(() => { load() }, [load])
  const run = async (fn, ok) => {
    setMsg(null)
    try { await fn(); setMsg(ok); load(); onChange() } catch (e) { setMsg(e.message) }
  }
  const pickSaved = (id) => {
    const x = saved.find((r) => r.id === id)
    if (x) setRate({ ...rate, basis: x.basis, amount: String(x.amount) })
  }
  const keepRate = () => {
    const name = window.prompt(`Name this rate (for example "Standard ${BASIS_PICK.find(([k]) => k === rate.basis)[1].toLowerCase()}"):`)
    if (!name) return
    setMsg(null)
    call('/saved-rates', { method: 'POST', body: JSON.stringify({ name, basis: rate.basis, amount: rate.amount }) })
      .then(() => { setMsg('Rate saved. Pick it from Saved rates for anyone.'); onSaved() })
      .catch((e) => setMsg(e.message))
  }
  const savedMatch = saved.find((r) => r.basis === rate.basis && String(r.amount) === String(Number(rate.amount)))
  const saveRate = (e) => { e.preventDefault(); run(() => call(`/rates/${p.id}`, { method: 'PUT', body: JSON.stringify(rate) }), 'Pay saved.') }
  const record = (e) => {
    e.preventDefault()
    run(async () => { await call(`/team/${p.id}/pay`, { method: 'POST', body: JSON.stringify(pay) }); setPay(null) }, 'Payment recorded. They got a notification and an email.')
  }
  const addTime = (e) => {
    e.preventDefault()
    run(async () => {
      await call(`/team/${p.id}/shifts`, { method: 'POST', body: JSON.stringify({ ...add, startedAt: new Date(add.startedAt).toISOString(), endedAt: new Date(add.endedAt).toISOString() }) })
      setAdd(null)
    }, 'Time added.')
  }
  return (
    <div className="px-3 pb-4 pt-1 space-y-4 text-sm" data-testid="pay-person">
      <form onSubmit={saveRate} className="flex flex-wrap items-end gap-2" data-testid="rate-form">
        {saved.length > 0 && (
          <label className="text-xs">Saved rates
            <select className="input py-1 text-sm block" value={savedMatch?.id || ''} onChange={(e) => pickSaved(e.target.value)} data-testid="rate-saved">
              <option value="">Pick one…</option>
              {saved.map((r) => <option key={r.id} value={r.id}>{r.name} · {rateText(r)}</option>)}
            </select>
          </label>
        )}
        <label className="text-xs">Paid
          <select className="input py-1 text-sm block" value={rate.basis} onChange={(e) => setRate({ ...rate, basis: e.target.value })} data-testid="rate-basis">
            {BASIS_PICK.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs">Amount ($ {BASIS[rate.basis]})
          <input className="input py-1 text-sm block w-32" inputMode="decimal" required placeholder="18.00" value={rate.amount} onChange={(e) => setRate({ ...rate, amount: e.target.value })} data-testid="rate-amount" />
        </label>
        <label className="text-xs">Starting
          <input type="date" className="input py-1 text-sm block" value={rate.startsOn} onChange={(e) => setRate({ ...rate, startsOn: e.target.value })} />
        </label>
        <button type="submit" className="btn-primary btn-sm">Save pay</button>
        {rate.amount && !savedMatch && <button type="button" className="btn-secondary btn-sm" onClick={keepRate} data-testid="rate-keep">Save this rate for later</button>}
      </form>
      {rate.basis !== 'hour' && <p className="text-xs text-earth-500 -mt-2">Weekly, monthly and yearly pay is counted per work day (Monday to Friday), so approved time off comes off it; a half day is half.</p>}

      {p.rate && (pay ? (
        <form onSubmit={record} className="rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-3 flex flex-wrap items-end gap-2" data-testid="pay-form">
          <label className="text-xs">Amount
            <input className="input py-1 text-sm block w-32" inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} data-testid="pay-amount" />
          </label>
          <label className="text-xs">How you paid
            <select className="input py-1 text-sm block" required value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} data-testid="pay-method">
              <option value="">Pick one</option>
              {methods.map((m) => <option key={m}>{m}</option>)}
            </select>
          </label>
          <label className="text-xs">Reference (optional)
            <input className="input py-1 text-sm block w-40" maxLength={100} placeholder="Zelle confirmation" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
          </label>
          <label className="text-xs flex-1 min-w-[10rem]">Note (optional)
            <input className="input py-1 text-sm block w-full" maxLength={300} placeholder="e.g. includes a $50 bonus" value={pay.note} onChange={(e) => setPay({ ...pay, note: e.target.value })} />
          </label>
          <button type="submit" className="btn-primary btn-sm" data-testid="pay-submit">Record payment</button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setPay(null)}>Cancel</button>
          <p className="w-full text-xs text-earth-500">Pay them first (Zelle, PayPal, a check…), then record it here. {p.rate.basis === 'hour' ? `This marks ${hoursText(p.unpaidMinutes)} of their time as paid.` : `This covers ${p.owedFrom ? dayText(p.owedFrom) : ''} to today.`} Undo is there if you make a mistake.</p>
        </form>
      ) : (
        <button type="button" className="btn-primary btn-sm" onClick={() => setPay({ amount: p.owed ? p.owed.toFixed(2) : '', method: '', reference: '', note: '' })} data-testid="pay-open">
          Pay {p.name.split(' ')[0]} {p.owed ? money(p.owed) : ''}
        </button>
      ))}
      {msg && <p role="status" className="text-xs text-earth-500">{msg}</p>}

      <section>
        <div className="flex items-center justify-between mb-1">
          <h4 className="font-semibold">Time</h4>
          {!add && <button type="button" className="text-xs text-brand-600 hover:underline inline-flex items-center gap-1" onClick={() => { const now = new Date(); setAdd({ startedAt: localInput(new Date(now - 3600e3)), endedAt: localInput(now), note: '' }) }}><Plus className="w-3 h-3" aria-hidden="true" /> Add time they forgot</button>}
        </div>
        {add && (
          <form onSubmit={addTime} className="flex flex-wrap items-end gap-2 mb-2">
            <label className="text-xs">From<input type="datetime-local" className="input py-1 text-sm block" required value={add.startedAt} onChange={(e) => setAdd({ ...add, startedAt: e.target.value })} /></label>
            <label className="text-xs">To<input type="datetime-local" className="input py-1 text-sm block" required value={add.endedAt} onChange={(e) => setAdd({ ...add, endedAt: e.target.value })} /></label>
            <label className="text-xs flex-1 min-w-[10rem]">Note<input className="input py-1 text-sm block w-full" maxLength={200} value={add.note} onChange={(e) => setAdd({ ...add, note: e.target.value })} /></label>
            <button type="submit" className="btn-primary btn-sm">Add</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setAdd(null)}>Cancel</button>
          </form>
        )}
        {d ? <ShiftList shifts={d.shifts} onDelete={(s) => run(() => call(`/shifts/${s.id}`, { method: 'DELETE' }), 'Time deleted.')} /> : <p className="text-earth-500">Loading…</p>}
      </section>

      {d?.timeOff?.length > 0 && (
        <section>
          <h4 className="font-semibold mb-1">Time off</h4>
          <ul className="text-earth-500">
            {d.timeOff.map((l) => <li key={`${l.startsOn}-${l.endsOn}`}>{dayText(l.startsOn)}{l.endsOn !== l.startsOn ? ` – ${dayText(l.endsOn)}` : ''}{l.halfDay ? ' (half day)' : ''}</li>)}
          </ul>
        </section>
      )}

      <section>
        <h4 className="font-semibold mb-1">Payments</h4>
        {d ? <PaymentList payments={d.payments} onUndo={(x) => { if (window.confirm(`Undo the ${money(x.amount)} payment? Their time goes back to not paid.`)) run(() => call(`/payments/${x.id}`, { method: 'DELETE' }), 'Payment undone.') }} /> : null}
      </section>
    </div>
  )
}

function TeamPay() {
  const [range, setRange] = useState('month')
  const [d, setD] = useState(null)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState([])
  const [mine, setMine] = useState(null)
  const load = useCallback(() => {
    call(`/team?range=${range}`).then(setD).catch((e) => setError(e.message))
    call(`/me?range=${range}`).then((x) => setMine(x.summary)).catch(() => {})
  }, [range])
  const loadSaved = useCallback(() => { call('/saved-rates').then((x) => setSaved(x.rates)).catch(() => {}) }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => { loadSaved() }, [loadSaved])
  const dropSaved = (r) => {
    if (!window.confirm(`Delete the saved rate "${r.name}"? Anyone already on it keeps their pay.`)) return
    call(`/saved-rates/${r.id}`, { method: 'DELETE' }).then(loadSaved).catch((e) => setError(e.message))
  }
  if (error) return <Card><p className="text-sm text-red-500">{error}</p></Card>
  if (!d) return <Card><p className="text-sm text-earth-500">Loading…</p></Card>
  const totalOwed = d.people.reduce((n, p) => n + p.owed, 0)
  const totalEarned = d.people.reduce((n, p) => n + p.earned, 0)
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <h2 className="font-semibold flex items-center gap-2"><Wallet className="w-4 h-4" aria-hidden="true" /> Team pay</h2>
        <RangePicker range={range} setRange={setRange} />
      </div>
      <div className="grid grid-cols-2 gap-3 mb-4">
        <Stat label={`Earned ${RANGES.find(([k]) => k === range)[1].toLowerCase()} (${dayText(d.from)} – ${dayText(d.to)})`} value={money(totalEarned)} testid="team-earned" />
        <Stat label="You owe now" value={money(totalOwed)} testid="team-owed" />
      </div>
      <div className="mb-4 rounded-xl border border-earth-200 dark:border-earth-700 p-3" data-testid="owner-checkin">
        <p className="text-sm font-semibold mb-1">Your own time</p>
        <p className="text-xs text-earth-500 mb-2">You check in and out like everyone on the team.{mine ? ` ${hoursText(mine.minutes)} checked in ${RANGES.find(([k]) => k === range)[1].toLowerCase()}.` : ''}</p>
        <AdminCheckIn big onChange={load} />
      </div>
      {d.people.length === 0 ? <p className="text-sm text-earth-500">No co-admins yet. Invite one in System → Admin team.</p> : (
        <ul className="divide-y divide-earth-200 dark:divide-earth-800 rounded-xl border border-earth-200 dark:border-earth-700" data-testid="team-pay">
          {d.people.map((p) => (
            <li key={p.id}>
              <button type="button" className="w-full text-left px-3 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 hover:bg-earth-50 dark:hover:bg-white/5" onClick={() => setOpen(open === p.id ? null : p.id)} aria-expanded={open === p.id}>
                <span className="font-semibold min-w-[8rem]">{p.name}</span>
                <span className="text-sm text-earth-500 min-w-[8rem]">{rateText(p.rate)}</span>
                <span className="text-sm">{hoursText(p.minutes)} checked in</span>
                <span className="text-sm">Earned {money(p.earned)}{p.daysOff ? <span className="text-amber-600"> ({p.daysOff} day{p.daysOff === 1 ? '' : 's'} off)</span> : null}</span>
                <span className={`text-sm font-semibold ${p.owed ? 'text-amber-600' : 'text-earth-500'}`}>Owed {money(p.owed)}</span>
                {p.checkedInAt && <span className="text-xs text-emerald-600 inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />Checked in since {timeText(p.checkedInAt)}</span>}
                <span className="ml-auto">{open === p.id ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}</span>
              </button>
              {open === p.id && <Person p={p} methods={d.methods} onChange={load} saved={saved} onSaved={loadSaved} />}
            </li>
          ))}
        </ul>
      )}
      {saved.length > 0 && (
        <div className="mt-3 text-sm" data-testid="saved-rates">
          <span className="text-xs text-earth-500 mr-2">Saved rates:</span>
          {saved.map((r) => (
            <span key={r.id} className="inline-flex items-center gap-1 rounded-full border border-earth-200 dark:border-earth-700 px-2 py-0.5 mr-1 mb-1 text-xs">
              {r.name} · {rateText(r)}
              <button type="button" onClick={() => dropSaved(r)} aria-label={`Delete ${r.name}`} className="text-earth-400 hover:text-red-500"><Trash2 className="w-3 h-3" /></button>
            </span>
          ))}
        </div>
      )}
      <p className="text-xs text-earth-500 mt-3">VolunTrack only keeps track: pay them your usual way, then record it. Hourly pay comes from the time they’re checked in; weekly, monthly and yearly pay is per work day, less approved time off.</p>
    </Card>
  )
}

export default function AdminPayPanel() {
  const [isMain, setIsMain] = useState(null)
  useEffect(() => { call('/me').then((x) => setIsMain(x.isMain)).catch(() => setIsMain(false)) }, [])
  if (isMain === null) return <Card><p className="text-sm text-earth-500">Loading…</p></Card>
  return isMain ? <TeamPay /> : <MyPay />
}
