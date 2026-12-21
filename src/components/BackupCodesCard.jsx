import { useEffect, useState } from 'react'
import { KeyRound } from 'lucide-react'
import Card from '@/components/Card.jsx'
import PasswordInput from '@/components/PasswordInput.jsx'
import BackupCodesList from '@/components/BackupCodesList.jsx'
import { useAuth } from '@/hooks/useAuth.jsx'
import { tr } from '@/lib/i18n.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const EMAILED_KEY = 'voluntrack:backup-codes-emailed'
const TOTAL = 10

// Backup codes (#1716): how many are left, and a new set on request. When the
// last one is used to sign in, the server emails a new set and the sign-in
// page leaves a note here.
export default function BackupCodesCard() {
  const { user, refreshUser } = useAuth()
  const [open, setOpen] = useState(false)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [codes, setCodes] = useState(null)
  const [emailed, setEmailed] = useState(false)
  const needsPassword = user?.hasPassword !== false

  useEffect(() => {
    if (sessionStorage.getItem(EMAILED_KEY)) { setEmailed(true); sessionStorage.removeItem(EMAILED_KEY) }
  }, [])

  const left = Number.isFinite(user?.backupCodesLeft) ? user.backupCodesLeft : null
  if (!user?.totpEnabled && !(left > 0) && !codes) return null

  const make = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try {
      const res = await fetch(`${apiUrl}/auth/totp/backup-codes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` },
        body: JSON.stringify(needsPassword ? { password: secret } : { code: secret }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || tr('Could not make new backup codes.'))
      setCodes(data.backupCodes); setOpen(false); setSecret(''); setEmailed(false)
      refreshUser?.().catch(() => {})
    } catch (e2) {
      setErr(e2.message)
    } finally {
      setBusy(false)
    }
  }

  const tone = left === 0 ? 'text-red-500 dark:text-red-400' : left !== null && left <= 2 ? 'text-amber-600 dark:text-amber-300' : 'text-earth-600 dark:text-earth-300'

  return (
    <Card data-testid="backup-codes-card">
      <h3 className="font-display font-semibold mb-2 flex items-center gap-2"><KeyRound className="w-4 h-4 text-brand-600" /> {tr('Backup codes')}</h3>
      <p className="text-sm text-earth-500 dark:text-earth-400 mb-3">
        {tr('Use one to sign in when you can’t use your authenticator app or passkey. Each works once. When you use the last one, we email you new ones.')}
      </p>
      {left !== null && (
        <p className={`text-sm font-medium mb-3 ${tone}`} data-testid="backup-codes-left">
          {tr('{n} of {total} backup codes left', { n: left, total: TOTAL })}
          {left !== 0 && left <= 2 && ` · ${tr('Make new ones soon.')}`}
        </p>
      )}
      {emailed && (
        <p role="status" className="text-sm mb-3 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300">
          {tr('You used your last backup code, so we emailed you 10 new ones. Save them, then delete the email.')}
        </p>
      )}
      {codes && (
        <div className="mb-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
          <p className="text-xs font-semibold text-amber-300 mb-1">{tr('Save your new backup codes')}</p>
          <p className="text-xs text-amber-200/80 mb-2">{tr('Your old codes no longer work. This is the only time these are shown here.')}</p>
          <BackupCodesList codes={codes} />
          <button type="button" className="btn-ghost text-xs mt-2" onClick={() => setCodes(null)}>{tr('I\'ve saved them')}</button>
        </div>
      )}
      {open ? (
        <form onSubmit={make} className="space-y-3">
          {needsPassword ? (
            <PasswordInput value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={tr('Your password')} className="input w-full" required autoComplete="current-password" />
          ) : (
            <input aria-label={tr('Enter the 6-digit code from your authenticator app.')} inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              value={secret} onChange={(e) => setSecret(e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="000000"
              className="input w-full text-center tracking-widest font-mono" required />
          )}
          <p className="text-xs text-earth-500">{tr('Your old backup codes stop working when you make new ones.')}</p>
          {err && <p role="alert" className="text-sm text-red-500 dark:text-red-400">{err}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-primary flex-1">{busy ? tr('Making codes…') : tr('Make new backup codes')}</button>
            <button type="button" onClick={() => { setOpen(false); setSecret(''); setErr('') }} className="btn-ghost flex-1">{tr('Cancel')}</button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="btn-secondary w-full">{tr('Make new backup codes')}</button>
      )}
    </Card>
  )
}
