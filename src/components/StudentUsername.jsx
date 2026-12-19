import { useState } from 'react'
import { AtSign } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/
const auth = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })
const clean = (v) => v.toLowerCase().replace(/\s/g, '')
const HELP = () => tr('Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).')

async function send(method, path, body) {
  const res = await fetch(`${apiUrl}${path}`, { method, headers: auth(), body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || tr('Could not save the username.'))
  return data
}

// A school sets or removes one student's username, under their row in the
// student list (#1619). The student signs in with it or their email.
export function StudentUsernameEditor({ student, onSaved }) {
  const [value, setValue] = useState(student.username || '')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const save = async (name) => {
    if (name && !USERNAME_RE.test(name)) { setMsg({ text: HELP(), ok: false }); return }
    setBusy(true); setMsg(null)
    try {
      const data = await send('PUT', `/school/students/${encodeURIComponent(student.id)}/username`, { username: name || null })
      onSaved?.(data.username)
      setValue(data.username || '')
      setMsg({ text: data.username ? tr('Saved. {name} can now sign in with {username} or their email, using their own password.', { name: student.name, username: data.username }) : tr('Username removed.'), ok: true })
    } catch (err) { setMsg({ text: err.message, ok: false }) } finally { setBusy(false) }
  }
  return (
    <div className="mt-2 rounded-xl bg-white/5 p-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save(value.trim()) }}>
        <label htmlFor={`un-${student.id}`} className="text-xs text-earth-400">{tr('Username')}</label>
        <input id={`un-${student.id}`} className="input py-1 text-sm flex-1 min-w-[9rem]" value={value} onChange={(e) => setValue(clean(e.target.value))} placeholder={tr('e.g. maya.k')} autoCapitalize="none" spellCheck={false} maxLength={30} autoComplete="off" />
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !value.trim()}>{tr('Save')}</button>
        {student.username && <button type="button" className="btn-ghost btn-sm text-red-600" disabled={busy} onClick={() => save('')}>{tr('Remove')}</button>}
      </form>
      <p className="text-xs text-earth-500 mt-1">{tr('Their password stays the same. Tell them their username yourself.')}</p>
      {msg && <p role="status" className={`text-xs mt-1 ${msg.ok ? 'text-brand-500' : 'text-red-500'}`}>{msg.text}</p>}
    </div>
  )
}

// An organization sets a username for a student at one of its schools, found
// by the student's email (#1619).
export function OrgStudentUsernameCard() {
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const submit = async (remove) => {
    const name = remove ? '' : username.trim()
    if (!remove && !USERNAME_RE.test(name)) { setMsg({ text: HELP(), ok: false }); return }
    setBusy(true); setMsg(null)
    try {
      const data = await send('POST', '/organization/student-username', { email: email.trim(), username: name || null })
      setMsg({ text: data.username ? tr('Saved. {name} ({school}) can now sign in with {username} or their email.', { name: data.name, school: data.school, username: data.username }) : tr('Username removed for {name}.', { name: data.name }), ok: true })
      if (!remove) setUsername('')
    } catch (err) { setMsg({ text: err.message, ok: false }) } finally { setBusy(false) }
  }
  return (
    <Card>
      <h3 className="font-display font-semibold mb-1 flex items-center gap-2"><AtSign className="w-4 h-4 text-brand-600" aria-hidden="true" />{tr('Student usernames')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">{tr('Give a student at one of your schools a short username to sign in with instead of their email. Their password stays the same.')}</p>
      <form className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]" onSubmit={(e) => { e.preventDefault(); submit(false) }}>
        <label className="sr-only" htmlFor="org-un-email">{tr('Student’s email')}</label>
        <input id="org-un-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={tr('Student’s email')} autoComplete="off" required />
        <label className="sr-only" htmlFor="org-un-name">{tr('Username')}</label>
        <input id="org-un-name" className="input" value={username} onChange={(e) => setUsername(clean(e.target.value))} placeholder={tr('e.g. maya.k')} autoCapitalize="none" spellCheck={false} maxLength={30} autoComplete="off" />
        <button type="submit" className="btn-primary btn-sm" disabled={busy || !email.trim() || !username.trim()}>{tr('Save')}</button>
        <button type="button" className="btn-ghost btn-sm" disabled={busy || !email.trim()} onClick={() => submit(true)}>{tr('Remove')}</button>
      </form>
      {msg && <p role="status" className={`text-sm mt-2 ${msg.ok ? 'text-brand-600' : 'text-red-600'}`}>{msg.text}</p>}
    </Card>
  )
}
