import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, TrendingUp, AlertCircle, CalendarClock, Undo2, Info } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { useCardPayments } from '@/lib/cardPayments.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const monthName = (ym, long = false) => new Date(`${ym}-15T12:00:00`).toLocaleDateString([], { month: long ? 'long' : 'short', ...(long ? { year: 'numeric' } : {}) })
const dayName = (ymd) => new Date(`${ymd}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' })

function Stat({ icon: Icon, label, value, note, tone = '' }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-earth-400 flex items-center gap-1.5"><Icon className="w-3.5 h-3.5" /> {label}</p>
      <p className={`text-2xl font-semibold mt-1 ${tone}`}>{value}</p>
      {note && <p className="text-xs text-earth-400 mt-0.5">{note}</p>}
    </Card>
  )
}

// How customers pay, from our side (#1800). The customer's Billing page
// (HowPaymentWorks.jsx) tells the same story; keep the two in step. Text only.
function HowCustomersPay() {
  const card = useCardPayments()
  return (
    <Card data-testid="money-how-customers-pay">
      <h3 className="font-semibold mb-1 flex items-center gap-2"><Info className="w-4 h-4 text-brand-500" /> How customers pay</h3>
      <p className="text-xs text-earth-400 mb-3">Payments are manual: nothing is charged automatically, and an invoice turns Paid only when someone marks it (or a card payment comes in). Customers see the same steps on their Billing page.</p>
      <ol className="list-decimal pl-5 space-y-1.5 text-sm">
        <li>You send an invoice from the customer’s card on <Link to="/admin/schools" className="underline">Schools</Link> or <Link to="/admin/organizations" className="underline">Organizations</Link>. It’s emailed and shows on their Billing page (a school’s main account under Setup → Billing; an organization on its dashboard).</li>
        <li>They pay by bank transfer to the details in <Link to="/admin/payment-instructions" className="underline">Payment instructions</Link>, with their account ID as the reference.</li>
        <li>They press <em>I’ve paid this</em> and type the bank’s confirmation number. You’re emailed, their card shows <em>Says paid</em> and Today lists it under <em>Payments to confirm</em>. Nothing is paid yet. See them: <Link to="/admin/schools?claims=1" className="underline">schools</Link>, <Link to="/admin/organizations?claims=1" className="underline">organizations</Link>.</li>
        <li>You check the bank (<em>Match a bank statement</em> on Schools helps), then open their Payment history: <em>Yes, it’s paid</em> (or <em>Mark paid</em>), <em>Pending at the bank</em> while it clears, or <em>Not matched</em>, which emails them so they can send the number again.</li>
      </ol>
      <p className="text-sm mt-3" data-testid="money-card-status">
        {card
          ? <>Card payments are <strong>on</strong>: customers also see <em>Pay by card</em> (Stripe), and a card payment marks its invoice paid by itself.</>
          : <>Card payments are <strong>off</strong> (no Stripe keys set), so customers see bank transfer only.</>}
      </p>
      <p className="text-xs text-earth-400 mt-1">The numbers above count only invoices marked paid. A claim that hasn’t been confirmed is still in <em>Owed now</em>.</p>
    </Card>
  )
}

// Admin → Money (#1333), main admin only (the server refuses anyone else).
// Test accounts are left out of every number. English, like the admin panel.
export default function AdminMoneyPanel() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch(`${apiUrl}/invoices/admin/money`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load the money page.'); return d })
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  if (error) return <Card><p className="text-sm text-red-400">{error}</p></Card>
  if (!data) return <Card><p className="text-sm text-earth-400">Loading…</p></Card>

  const max = Math.max(1, ...data.months.map((m) => m.received))
  const { renewals, owed } = data

  return (
    <div className="space-y-4" data-testid="money-panel">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat icon={Wallet} label={`Received in ${monthName(data.today.slice(0, 7), true)}`} value={money(data.thisMonth.net)}
          note={`${data.thisMonth.count} payment${data.thisMonth.count === 1 ? '' : 's'}${data.thisMonth.refunded ? ` · ${money(data.thisMonth.refunded)} refunded` : ''}`} />
        <Stat icon={TrendingUp} label={`Received in ${data.today.slice(0, 4)}`} value={money(data.thisYear.net)}
          note={data.thisYear.refunded ? `${money(data.thisYear.received)} in · ${money(data.thisYear.refunded)} refunded` : 'Less refunds sent'} />
        <Stat icon={AlertCircle} label="Owed now" value={money(owed.total)} tone={owed.overdue ? 'text-amber-500' : ''}
          note={`${owed.count} unpaid invoice${owed.count === 1 ? '' : 's'}${owed.overdueCount ? ` · ${money(owed.overdue)} late (${owed.overdueCount})` : ''}`} />
        <Stat icon={CalendarClock} label="Renewals, next 3 months" value={money(renewals.total)}
          note={`${renewals.list.length} account${renewals.list.length === 1 ? '' : 's'}${renewals.noPrice ? ` · ${renewals.noPrice} with no price set` : ''}`} />
      </div>

      <HowCustomersPay />

      {data.refundsToSend?.n > 0 && (
        <Card className="p-3 border border-red-500/30">
          <p className="text-sm flex items-center gap-2 text-red-400"><Undo2 className="w-4 h-4" /> {data.refundsToSend.n} confirmed cancellation{data.refundsToSend.n === 1 ? '' : 's'} waiting for you to send {money(data.refundsToSend.total)} back. Open their Payment history to mark it sent.</p>
        </Card>
      )}

      <Card>
        <h3 className="font-semibold mb-3">Money in, last 12 months</h3>
        <div className="flex items-end gap-1.5 h-48" role="img" aria-label="Money received each month for the last 12 months">
          {data.months.map((m) => (
            <div key={m.month} className="flex-1 flex flex-col items-center justify-end h-full group" title={`${monthName(m.month, true)}: ${money(m.received)} in${m.refunded ? `, ${money(m.refunded)} refunded` : ''} (${m.count} payment${m.count === 1 ? '' : 's'})`}>
              <span className="text-[0.625rem] text-earth-400 mb-1 opacity-0 group-hover:opacity-100">{money(m.net)}</span>
              <div className="w-full rounded-t bg-brand-500/70 group-hover:bg-brand-400" style={{ height: `${(m.received / max) * 100}%`, minHeight: m.received ? 3 : 0 }} />
              {m.refunded > 0 && <div className="w-full bg-red-400/70" style={{ height: `${(m.refunded / max) * 100}%`, minHeight: 2 }} />}
            </div>
          ))}
        </div>
        <div className="flex gap-1.5 mt-1">
          {data.months.map((m) => <span key={m.month} className="flex-1 text-center text-[0.625rem] text-earth-400">{monthName(m.month)}</span>)}
        </div>
        <p className="text-xs text-earth-400 mt-2">Paid invoices by the day they were marked paid (Chicago time). Red is refunds sent. Test accounts aren’t counted.</p>
      </Card>

      <Card>
        <h3 className="font-semibold mb-1">Expected renewals</h3>
        <p className="text-xs text-earth-400 mb-3">Paying schools and organizations whose paid time ends in the next 3 months and haven’t been invoiced yet, at their set price.</p>
        <div className="grid grid-cols-3 gap-2 mb-3">
          {renewals.byMonth.map((b) => (
            <div key={b.month} className="p-2 rounded-lg bg-earth-500/5 text-center">
              <p className="text-xs text-earth-400">{monthName(b.month, true)}</p>
              <p className="font-semibold">{money(b.amount)}</p>
              <p className="text-xs text-earth-400">{b.count} account{b.count === 1 ? '' : 's'}</p>
            </div>
          ))}
        </div>
        {renewals.list.length === 0 ? (
          <p className="text-sm text-earth-400">No renewals in the next 3 months.</p>
        ) : (
          <ul className="divide-y divide-earth-500/10 text-sm">
            {renewals.list.map((r) => (
              <li key={`${r.kind}-${r.id}`} className="py-1.5 flex items-center justify-between gap-2">
                <Link to={`/admin/${r.kind === 'school' ? 'schools' : 'organizations'}?crm=${encodeURIComponent(r.id)}`} className="hover:underline truncate">{r.name}</Link>
                <span className="text-earth-400 shrink-0">{dayName(r.due)} · {money(r.amount)}{r.period === 'yearly' ? '/yr' : r.period === 'monthly' ? '/mo' : ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
