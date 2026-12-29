import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import PasswordInput from '@/components/PasswordInput.jsx'
import { tr } from '@/lib/i18n.js'
import UsernameAvailability from '@/components/UsernameAvailability.jsx'
import { useUsernameAvailability } from '@/hooks/useUsernameAvailability.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}`, 'Content-Type': 'application/json' })
const EMPTY = { name: '', username: '', dateOfBirth: '', password: '', confirm: '' }

// Family dashboard (#1372): a child with no email gets an account from their
// parent. They sign in with the username; password help comes from here too.
export default function MakeChildAccount({ onCreated, startOpen = false }) {
  const [open, setOpen] = useState(startOpen)
  const [form, setForm] = useState(EMPTY)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [made, setMade] = useState(null) // { name, username }
  // Is the username free? Asked while typing (#1824); the server decides on submit.
  const usernameStatus = useUsernameAvailability(open ? form.username : '')
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: k === 'username' ? e.target.value.toLowerCase().replace(/\s/g, '') : e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (form.password !== form.confirm) { setError(tr('The two passwords don’t match.')); return }
    setBusy(true); setError('')
    try {
      const res = await fetch(`${apiUrl}/parent/children/create`, {
        method: 'POST', headers: auth(),
        body: JSON.stringify({ name: form.name, username: form.username, dateOfBirth: form.dateOfBirth, password: form.password }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Something went wrong. Try again.'))
      setMade({ name: d.child.name, username: d.child.username })
      setForm(EMPTY)
      onCreated?.()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="rounded-xl border border-white/10 p-4 text-sm text-left">
      <p className="font-medium flex items-center gap-1.5"><UserPlus className="w-4 h-4 text-brand-600" aria-hidden="true" />{' '}{tr('Child has no email?')}</p>
      <p className="text-xs text-earth-500 mt-0.5">{tr('Make an account for them. They sign in with a username and password you choose, and you can reset the password from here.')}</p>

      {made && (
        <p className="mt-2 text-brand-600" role="status">
          {tr('Done. {name} signs in with the username {username} and the password you chose.', { name: made.name.split(/\s+/)[0], username: made.username })}
        </p>
      )}

      {!open ? (
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => { setOpen(true); setMade(null) }}>{tr('Make an account')}</button>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-2">
          <label className="label" htmlFor="mk-name">{tr('Child’s name')}</label>
          <input id="mk-name" className="input" value={form.name} onChange={set('name')} autoComplete="off" required maxLength={100} />
          <label className="label" htmlFor="mk-user">{tr('Username')}</label>
          <input id="mk-user" className="input" value={form.username} onChange={set('username')} autoComplete="off" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={30} aria-describedby="mk-user-availability" />
          <UsernameAvailability id="mk-user-availability" status={usernameStatus} />
          <p className="text-xs text-earth-500">{tr('3 to 30 letters or numbers. Dots, dashes and underscores are OK.')}</p>
          <label className="label" htmlFor="mk-dob">{tr('Date of birth')}</label>
          <input id="mk-dob" type="date" className="input !w-48 max-w-full" value={form.dateOfBirth} onChange={set('dateOfBirth')} required />
          <label className="label" htmlFor="mk-pw">{tr('Password')}</label>
          <PasswordInput id="mk-pw" className="input" value={form.password} onChange={set('password')} autoComplete="new-password" minLength={8} required />
          <label className="label" htmlFor="mk-pw2">{tr('Type it again')}</label>
          <PasswordInput id="mk-pw2" className="input" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" minLength={8} required />
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="submit" className="btn-primary btn-sm" disabled={busy}>{busy ? tr('Saving…') : tr('Make the account')}</button>
            <button type="button" className="btn-ghost btn-sm" onClick={() => { setOpen(false); setError('') }} disabled={busy}>{tr('Cancel')}</button>
          </div>
        </form>
      )}
      {error && <p className="text-sm text-red-400 mt-2" role="alert">{error}</p>}
    </div>
  )
}
