import { useState } from 'react'
import { AtSign } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/
// Same roles as LOGIN_USERNAME_ROLES in server/childAccounts.js (admins: #1673).
const ROLES = ['student', 'parent', 'admin']

// A username to sign in with instead of the email (#1619): students,
// parents and admins (#1673), not a parent-made child account (it already has one) or a
// school-SSO account (it signs in through the school).
export default function UsernameCard() {
  const { user, refreshUser } = useAuth()
  const [value, setValue] = useState(user?.loginName || '')
  const [editing, setEditing] = useState(!user?.loginName)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { text, ok }
  if (!user || !ROLES.includes(user.role) || user.username || user.authProvider === 'sso') return null

  const save = async (next) => {
    const name = next == null ? null : next.trim().toLowerCase()
    if (name !== null && !USERNAME_RE.test(name)) {
      setMsg({ text: tr('Pick a username of 3 to 30 letters or numbers (dots, dashes and underscores are OK).'), ok: false })
      return
    }
    setBusy(true); setMsg(null)
    try {
      const res = await fetch(`${apiUrl}/auth/me/username`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ username: name }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not save your username.'))
      await refreshUser?.()
      setValue(data.username || '')
      setEditing(!data.username)
      setMsg({ text: data.username ? tr('Saved. You can now sign in with {name} or your email.', { name: data.username }) : tr('Username removed. Sign in with your email.'), ok: true })
    } catch (err) {
      setMsg({ text: err.message, ok: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mb-4 pb-4 border-b border-earth-200 dark:border-earth-700" data-testid="username-card">
      <h3 className="font-display font-semibold mb-1 flex items-center gap-2"><AtSign className="w-4 h-4 text-brand-600" aria-hidden="true" />{tr('Username')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-2">
        {tr('Sign in with a short username instead of typing your whole email. Your password stays the same.')}
      </p>
      {!editing && user.loginName ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="font-mono text-base font-semibold text-earth-900 dark:text-earth-100">{user.loginName}</code>
          <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditing(true); setMsg(null) }}>{tr('Change')}</button>
          <button type="button" className="btn-ghost btn-sm text-red-600" disabled={busy} onClick={() => save(null)}>{tr('Remove')}</button>
        </div>
      ) : (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); save(value) }}>
          <label htmlFor="username-input" className="sr-only">{tr('Username')}</label>
          <input
            id="username-input"
            className="input flex-1 min-w-[10rem]"
            value={value}
            onChange={(e) => setValue(e.target.value.toLowerCase())}
            placeholder={tr('e.g. maya.k')}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            maxLength={30}
          />
          <button type="submit" className="btn-primary btn-sm" disabled={busy || !value.trim()}>{busy ? tr('Saving…') : tr('Save')}</button>
          {user.loginName && <button type="button" className="btn-ghost btn-sm" onClick={() => { setEditing(false); setValue(user.loginName); setMsg(null) }}>{tr('Cancel')}</button>}
        </form>
      )}
      <p className="text-xs text-earth-500 dark:text-earth-400 mt-2">{tr('3 to 30 letters or numbers; dots, dashes and underscores are OK.')}</p>
      {msg && <p role="status" className={`text-sm mt-2 ${msg.ok ? 'text-brand-600' : 'text-red-600'}`}>{msg.text}</p>}
    </div>
  )
}
