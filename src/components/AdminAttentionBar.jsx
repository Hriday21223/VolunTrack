import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CheckCircle2 } from 'lucide-react'

// "Needs attention" (#1141): one line at the top of the admin panel with what's
// waiting in this admin's areas, and their morning-email switch. Checks every
// minute while the page is visible.
const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

export default function AdminAttentionBar() {
  const [d, setD] = useState(null)
  const load = useCallback(() => {
    if (document.hidden) return
    fetch(`${apiUrl}/help-desk/admin/attention`, { headers: auth() })
      .then((r) => (r.ok ? r.json() : null)).then((x) => { if (x) setD(x) }).catch(() => {})
  }, [])
  useEffect(() => {
    load()
    const t = setInterval(load, 60000)
    // An approval decided or asked for changes the count straight away.
    const events = ['voluntrack:approvals-changed', 'voluntrack:approved-action']
    events.forEach((e) => window.addEventListener(e, load))
    return () => { clearInterval(t); events.forEach((e) => window.removeEventListener(e, load)) }
  }, [load])
  if (!d) return null
  async function setEmail(on) {
    setD({ ...d, emailMe: on })
    await fetch(`${apiUrl}/help-desk/admin/attention/email`, { method: 'PUT', headers: { ...auth(), 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) }).catch(() => {})
  }
  const items = [
    d.inbox ? { n: d.inbox, text: `message${d.inbox === 1 ? '' : 's'} waiting for a reply`, to: '/admin/inbox' } : null,
    d.feedback ? { n: d.feedback, text: `bug report${d.feedback === 1 ? '' : 's'} or request${d.feedback === 1 ? '' : 's'} to review`, to: '/admin/feedback' } : null,
    d.approvals ? { n: d.approvals, text: `co-admin request${d.approvals === 1 ? '' : 's'} waiting for your OK`, to: '/admin' } : null,
    d.helpLine ? { n: d.helpLine, text: `${d.helpLine === 1 ? 'person' : 'people'} in the help line`, to: '/admin/help-desk' } : null,
  ].filter(Boolean)
  return (
    <div className={`mb-4 rounded-xl border px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm ${items.length ? 'border-amber-500/40 bg-amber-500/10' : 'border-earth-200 dark:border-earth-700'}`} aria-live="polite">
      {items.length ? (
        <>
          <span className="flex items-center gap-1.5 font-semibold"><Bell className="w-4 h-4 text-amber-600" aria-hidden="true" /> Needs attention</span>
          {items.map((i) => (
            <Link key={i.to} to={i.to} className="hover:underline"><span className="font-bold">{i.n}</span> {i.text}</Link>
          ))}
        </>
      ) : (
        <span className="flex items-center gap-1.5 text-earth-500"><CheckCircle2 className="w-4 h-4 text-green-600" aria-hidden="true" /> All caught up</span>
      )}
      <label className="ml-auto flex items-center gap-1.5 text-xs text-earth-500">
        <input type="checkbox" checked={d.emailMe} onChange={(e) => setEmail(e.target.checked)} />
        Email me this each morning
      </label>
    </div>
  )
}
