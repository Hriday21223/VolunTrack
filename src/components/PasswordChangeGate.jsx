import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth.jsx'
import { tr } from '@/lib/i18n.js'
import PasswordInput from '@/components/PasswordInput.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// First sign-in with an emailed temporary password (#1097, a parent account
// made when an under-13 sign-up is approved): choose your own password before
// anything else. The Terms and Privacy notice (LegalUpdateGate) comes next.
export default function PasswordChangeGate() {
  const { user, refreshUser, logout } = useAuth()
  const [form, setForm] = useState({ current: '', next: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!user?.mustChangePassword) return null

  const save = async (e) => {
    e.preventDefault()
    if (form.next.length < 8) return setError(tr('New password must be at least 8 characters.'))
    if (form.next !== form.confirm) return setError(tr("The new passwords don't match."))
    setBusy(true); setError('')
    try {
      const token = localStorage.getItem('voluntrack:auth_token')
      const res = await fetch(`${apiUrl}/auth/password`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword: form.current, newPassword: form.next }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || tr('Could not save that. Please try again.'))
      if (d.token) localStorage.setItem('voluntrack:auth_token', d.token)
      await refreshUser()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-[210] grid place-items-center bg-black/80 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="pw-change-title">
      <form onSubmit={save} className="w-full max-w-md rounded-2xl border border-white/10 bg-white dark:bg-[#0f1813] p-5 shadow-soft text-earth-900 dark:text-earth-100 space-y-3">
        <h2 id="pw-change-title" className="font-display font-semibold text-lg flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-brand-600" aria-hidden="true" /> {tr('Choose your own password')}
        </h2>
        <p className="text-sm text-earth-500 dark:text-earth-400">{tr('You signed in with a temporary password from our email. Choose a new one to keep using VolunTrack.')}</p>
        <div>
          <label htmlFor="pwc-current" className="label">{tr('Temporary password')}</label>
          <PasswordInput id="pwc-current" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" />
        </div>
        <div>
          <label htmlFor="pwc-new" className="label">{tr('New password')}</label>
          <PasswordInput id="pwc-new" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" />
        </div>
        <div>
          <label htmlFor="pwc-confirm" className="label">{tr('Type the new password again')}</label>
          <PasswordInput id="pwc-confirm" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
        </div>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary" disabled={busy || !form.current || !form.next || !form.confirm}>{busy ? tr('Saving…') : tr('Save password')}</button>
          <button type="button" className="btn-ghost" onClick={() => logout()}>{tr('Sign out')}</button>
        </div>
      </form>
    </div>
  )
}
