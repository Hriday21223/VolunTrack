import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Repeat } from 'lucide-react'
import Card from '@/components/Card.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { roleLabel } from '@/lib/roleLabels.js'
import { isNativeApp } from '@/lib/platform.js'
import { siteUrl } from '@/lib/appRoles.js'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const CHOICES = [
  { to: 'student', label: () => tr('I’m a student') },
  { to: 'parent', label: () => tr('I’m a parent or guardian') },
  { to: 'volunteer', label: () => tr('I host volunteer events') },
]

// Wrong kind of account? (Dec 21, 2026): an empty student, parent or event
// host account switches to another of those (POST /api/auth/me/account-type).
// A teacher or club adviser needs a school account, which has its own set-up,
// so they delete this one and start their club with the same email.
export default function AccountTypeCard() {
  const { user, adoptSession, deleteAccount } = useAuth()
  const nav = useNavigate()
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState(null) // a role, or 'teacher'
  const [password, setPassword] = useState('')
  const [dob, setDob] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!['student', 'parent', 'volunteer'].includes(user?.role) || user?.username || user?.accountTypeChanged) return null
  // Parent and event host accounts are for adults, checked as at sign-up.
  const adult = pick === 'parent' || pick === 'volunteer'
  const needsPassword = user?.hasPassword !== false

  const switchTo = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const res = await fetch(`${apiUrl}/auth/me/account-type`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify({ to: pick, password, ...(adult ? { dateOfBirth: dob } : {}) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not change your account type.'))
      adoptSession({ token: data.token, user: data.user })
      nav('/', { replace: true })
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setBusy(false)
    }
  }

  const startClub = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const email = user.email
    try {
      await deleteAccount({ password, email })
      const path = `/school/register?email=${encodeURIComponent(email || '')}`
      // School sign-up is on the website (the apps send school accounts there).
      if (isNativeApp) window.location.href = siteUrl(path)
      else nav(path, { replace: true })
    } catch (e2) {
      setErr(e2.message || tr('Could not delete this account.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card data-testid="account-type-card">
      <h3 className="font-display font-semibold mb-2 flex items-center gap-2"><Repeat className="w-4 h-4 text-brand-600" /> {tr('Wrong kind of account?')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {tr('This is a {kind} account. Picked the wrong kind when you signed up? You can switch once, while it has no hours, events or family links yet.', { kind: roleLabel(user.role) })}
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary w-full">{tr('Change account type')}</button>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-2">
            {CHOICES.filter((c) => c.to !== user.role).map((c) => (
              <button key={c.to} type="button" onClick={() => { setPick(c.to); setErr('') }} aria-pressed={pick === c.to}
                className={`btn-secondary w-full justify-start ${pick === c.to ? 'ring-2 ring-brand-500' : ''}`}>{c.label()}</button>
            ))}
            <button type="button" onClick={() => { setPick('teacher'); setErr('') }} aria-pressed={pick === 'teacher'}
              className={`btn-secondary w-full justify-start ${pick === 'teacher' ? 'ring-2 ring-brand-500' : ''}`}>{tr('I’m a teacher or club adviser')}</button>
          </div>
          {pick && (
            <form onSubmit={pick === 'teacher' ? startClub : switchTo} className="space-y-3">
              {pick === 'teacher' ? (
                <p className="text-sm text-earth-600 dark:text-earth-300">
                  {tr('Teachers and advisers use a school account, which is set up differently. We’ll delete this account (any hours in it are emailed to you first) and take you to set up your club or school with the same email.')}
                </p>
              ) : (
                <p className="text-sm text-earth-600 dark:text-earth-300">
                  {tr('Your account will become a {kind} account. Your name, email and password stay the same. You’ll be asked to agree to the Terms for that kind of account.', { kind: roleLabel(pick) })}
                </p>
              )}
              {adult && (
                <label className="block text-sm">
                  <span className="block mb-1 text-earth-600 dark:text-earth-300">{tr('Your date of birth')}</span>
                  <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className="input w-full" required data-testid="account-type-dob" />
                  <span className="block mt-1 text-xs text-earth-500 dark:text-earth-400">{tr('Parent and event host accounts are for adults 18 or older.')}</span>
                </label>
              )}
              {needsPassword && (
                <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder={tr('Your password')} className="input w-full" required autoComplete="current-password" />
              )}
              {err && <p role="alert" className="text-sm text-red-500 dark:text-red-400">{err}</p>}
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className="btn-primary flex-1">
                  {busy ? tr('Changing…') : pick === 'teacher' ? tr('Delete this account and set up my club') : tr('Switch my account')}
                </button>
                <button type="button" onClick={() => { setOpen(false); setPick(null); setPassword(''); setDob(''); setErr('') }} className="btn-ghost flex-1">{tr('Cancel')}</button>
              </div>
            </form>
          )}
        </div>
      )}
    </Card>
  )
}
