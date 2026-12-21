import { useEffect, useState } from 'react'
import { Mail } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

// Setup → Branding (Dec 21, 2026): the email students should write to with
// questions, like the adviser's or the counselor's. Invites we send students
// reply to it and tell them to write there, not to VolunTrack.
export default function SchoolContactEmailCard() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    fetch(`${apiUrl}/school/student-contact`, { headers: auth() })
      .then((r) => r.json()).then((d) => setEmail(d.email || '')).catch(() => {})
  }, [])

  const save = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(''); setErr('')
    try {
      const res = await fetch(`${apiUrl}/school/student-contact`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...auth() },
        body: JSON.stringify({ email }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not save the contact email.'))
      setEmail(data.email || '')
      setMsg(data.email ? tr('Saved. Students will be asked to email {email}.', { email: data.email }) : tr('Removed. Replies go to the adviser who sent the invite.'))
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-testid="school-contact-email">
      <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><Mail className="w-4 h-4 text-brand-600" /> {tr('Email for student questions')}</h2>
      <p className="text-sm text-slate-500 mb-4">
        {tr('Your school’s own email, like your adviser’s or counselor’s. Emails we send your students show your school’s name, reply to this address and ask students to write here instead of to VolunTrack. Students see it in Help too.')}
      </p>
      <form onSubmit={save} className="flex flex-col sm:flex-row gap-2">
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="counselor@yourschool.org" className="input flex-1" maxLength={254} />
        <button type="submit" disabled={busy} className="btn-primary">{busy ? tr('Saving…') : tr('Save')}</button>
      </form>
      {msg && <p className="text-sm text-brand-600 dark:text-brand-400 mt-2">{msg}</p>}
      {err && <p role="alert" className="text-sm text-red-500 dark:text-red-400 mt-2">{err}</p>}
    </Card>
  )
}
