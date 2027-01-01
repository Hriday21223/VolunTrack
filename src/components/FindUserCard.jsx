import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import AdminUserNotes from '@/components/AdminUserNotes.jsx'
import AccountHistory from '@/components/AccountHistory.jsx'
import AuditTrailCard from '@/components/AuditTrailCard.jsx'
import UserLists from '@/components/UserLists.jsx'
import { Search, KeyRound, ShieldOff, Mail, X, UserRound, PauseCircle, PlayCircle, Download } from 'lucide-react'
import Card from '@/components/Card.jsx'
import { fmtDate } from '@/utils/date.js'
import { adminDownload } from '@/lib/adminDownload.js'
import { approvalMessage } from '@/lib/ownerApproval.js'
import ReactivatePin from '@/components/ReactivatePin.jsx'
import PictureKeyResetAdmin from '@/components/PictureKeyResetAdmin.jsx'
import MergeAccounts from '@/components/MergeAccounts.jsx'

const apiUrl = import.meta.env.VITE_API_URL || '/api'
const base = `${apiUrl}/admin/users`
const authHeaders = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` })

const ROLE_LABELS = { student: 'Student', volunteer: 'Task Maker', parent: 'Parent', school: 'School adviser', school_staff: 'School staff', org: 'Organization', admin: 'Admin' }
const SIGN_IN = { password: 'Password', google: 'Google', apple: 'Apple', microsoft: 'Microsoft', sso: 'School sign-in' }
const PLATFORM = { web: 'Website', ios: 'iPhone app', android: 'Android app' }

async function call(path, options = {}) {
  const res = await fetch(`${base}${path}`, { ...options, headers: authHeaders() })
  const d = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(d.error || 'Something went wrong.')
  return d
}

// Admin → Users (#1150): find one person by name or email, see their account
// and help with it, or pause it (#1152). Any admin with the Users area can.
export default function FindUserCard() {
  // The search and the open account live in the address (?find=, ?user=), so a
  // refresh or Back keeps the admin where they were.
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(() => params.get('find') || '')
  const [results, setResults] = useState(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState(null)
  const [user, setUser] = useState(null)
  const [busy, setBusy] = useState(null)
  const [notice, setNotice] = useState(null)
  const [confirm, setConfirm] = useState(null) // 'reset' | 'twostep' | 'email'
  const [newEmail, setNewEmail] = useState('')
  const [reason, setReason] = useState('')
  const [noteData, setNoteData] = useState({ notes: [] })
  const [historyVersion, setHistoryVersion] = useState(0) // reloads the history after an action
  const seq = useRef(0)

  // Search as they type, once they stop for a moment.
  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) { setResults(null); return }
    const n = ++seq.current
    const timer = setTimeout(async () => {
      setSearching(true); setError(null)
      try {
        const d = await call(`?q=${encodeURIComponent(text)}`)
        if (n === seq.current) setResults(d.users)
      } catch (err) { if (n === seq.current) setError(err.message) } finally { if (n === seq.current) setSearching(false) }
    }, 300)
    return () => clearTimeout(timer)
  }, [q])

  // Keep ?find= in step with the box (replace, so typing doesn't fill history).
  useEffect(() => {
    const text = q.trim()
    const now = new URLSearchParams(window.location.search)
    if ((now.get('find') || '') === text) return
    if (text) now.set('find', text); else now.delete('find')
    setParams(now, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setParams changes with the address
  }, [q])

  const openId = useRef(null)
  const open = async (id) => {
    openId.current = id
    const now = new URLSearchParams(window.location.search)
    if (now.get('user') !== id) { now.set('user', id); setParams(now) }
    setBusy('open'); setError(null); setNotice(null); setConfirm(null); setNewEmail(''); setReason('')
    try {
      const d = await call(`/${encodeURIComponent(id)}`)
      setUser(d.user); setNoteData({ notes: d.notes || [], me: d.me, isMain: d.isMain })
    } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  // /admin/people?user=<id> (a link from the Help desk, or a refresh) opens that
  // account; Back to search (or the browser's Back) takes it away again.
  const linked = params.get('user')
  useEffect(() => {
    if (linked && linked !== openId.current) open(linked)
    if (!linked && openId.current) { openId.current = null; setUser(null); setNotice(null); setError(null); setConfirm(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the address only
  }, [linked])

  const backToSearch = () => {
    openId.current = null
    setUser(null); setNotice(null); setError(null); setConfirm(null)
    const now = new URLSearchParams(window.location.search)
    if (now.has('user')) { now.delete('user'); setParams(now) }
  }

  const act = async (kind) => {
    setBusy(kind); setError(null); setNotice(null)
    try {
      if (kind === 'reset') {
        const d = await call(`/${encodeURIComponent(user.id)}/reset-password`, { method: 'POST' })
        setNotice(d.notEmailed ? `${d.sentTo} is a test address, so no email was sent.` : `Sent a reset code to ${d.sentTo}. It works for 60 minutes on the Reset password page.`)
      } else if (kind === 'twostep') {
        const d = await call(`/${encodeURIComponent(user.id)}/two-step-off`, { method: 'POST' })
        setNotice(approvalMessage(d) || 'Two-step sign-in is off and they were signed out everywhere. They were emailed about it.')
      } else if (kind === 'email') {
        const d = await call(`/${encodeURIComponent(user.id)}/email`, { method: 'PUT', body: JSON.stringify({ email: newEmail }) })
        setNotice(approvalMessage(d) || `Their email is now ${d.email}. Both addresses were emailed, and they were signed out.`)
        setNewEmail('')
      } else if (kind === 'pause') {
        const d = await call(`/${encodeURIComponent(user.id)}/pause`, { method: 'POST', body: JSON.stringify({ reason }) })
        setNotice(approvalMessage(d) || 'Paused. They were signed out everywhere and can’t sign in until it’s un-paused.')
        setReason('')
      } else if (kind === 'unpause') {
        await call(`/${encodeURIComponent(user.id)}/unpause`, { method: 'POST' })
        setNotice('Un-paused. They can sign in again.')
      } else if (kind === 'reactivated') {
        // ReactivatePin already did it (#1172); just say so and reload.
        setNotice('Active again. They were emailed and can sign in now.')
      }
      setConfirm(null)
      setHistoryVersion((v) => v + 1)
      const d = await call(`/${encodeURIComponent(user.id)}`)
      setUser(d.user); setNoteData({ notes: d.notes || [], me: d.me, isMain: d.isMain })
    } catch (err) { setError(err.message) } finally { setBusy(null) }
  }

  const ts = user?.twoStep
  const twoStepParts = ts ? [
    ts.authenticator && 'authenticator app',
    ts.emailCodes && 'email codes',
    ts.passkeys > 0 && `${ts.passkeys} passkey${ts.passkeys === 1 ? '' : 's'}`,
    ts.backupCodes && 'backup codes',
    ts.pictureKey && 'picture key',
  ].filter(Boolean) : []
  const hasTwoStep = twoStepParts.length > 0
  const isSso = user?.signInWith === 'sso'

  const ConfirmRow = ({ kind, text, label }) => (
    <div className="mt-2 rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm text-earth-700 dark:text-earth-200">
      <p>{text}</p>
      <div className="flex gap-2 mt-2">
        <button type="button" onClick={() => act(kind)} disabled={!!busy} className="btn-primary btn-sm">{busy === kind ? 'Working…' : label}</button>
        <button type="button" onClick={() => setConfirm(null)} className="btn-ghost btn-sm">Cancel</button>
      </div>
    </div>
  )

  return (
    <Card>
      <div className="flex items-start justify-between gap-2 mb-1">
        <h3 className="font-display font-semibold text-base flex items-center gap-2">
          <Search className="w-4 h-4 text-brand-600" /> Find a user
        </h3>
        <button type="button" onClick={() => adminDownload('/admin/users/export', 'voluntrack-users.csv').catch((e) => setError(e.message))} className="btn-ghost btn-sm shrink-0" title="Every account except admins, as a spreadsheet">
          <Download className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> All accounts (CSV)
        </button>
      </div>
      <p className="text-xs text-earth-500 dark:text-earth-400 mb-3">
        Search by name, email or account ID (like VT-USR-4F2K9A, shown in their Settings) to see someone’s account and help them get back in.
      </p>

      {!user ? (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-earth-400" />
            <input
              type="search"
              className="input pl-9"
              placeholder="Name, email or account ID"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search users by name, email or account ID"
            />
          </div>
          {!q.trim() && <UserLists onOpen={open} />}
          {error && <p className="text-sm text-red-600 dark:text-red-300 mt-2">{error}</p>}
          {searching && <p className="text-xs text-earth-400 mt-2">Searching…</p>}
          {results && !searching && (results.length === 0 ? (
            <p className="text-sm text-earth-500 dark:text-earth-400 mt-3">No one matches “{q.trim()}”.</p>
          ) : (
            <ul className="mt-3 divide-y divide-earth-100 dark:divide-earth-800">
              {results.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => open(r.id)} disabled={busy === 'open'} className="w-full text-left py-2.5 px-1 flex items-center gap-3 hover:bg-earth-50 dark:hover:bg-earth-800/50 rounded-lg">
                    <UserRound className="w-4 h-4 text-earth-400 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-sm text-earth-900 dark:text-earth-100 truncate">{r.name}{r.paused && <span className="ml-2 text-[0.6875rem] font-semibold text-red-600 dark:text-red-300">Paused</span>}{r.inactive && <span className="ml-2 text-[0.6875rem] font-semibold text-amber-700 dark:text-amber-300">Inactive</span>}</span>
                      <span className="block text-xs text-earth-500 dark:text-earth-400 truncate">{r.email}{r.accountCode && <span className="font-mono"> · {r.accountCode}</span>}</span>
                    </span>
                    <span className="text-xs text-earth-500 dark:text-earth-400 text-right shrink-0">
                      {ROLE_LABELS[r.role] || r.role}{r.place ? <><br />{r.place}</> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </>
      ) : (
        <div>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-earth-900 dark:text-earth-100 break-words">{user.name}</p>
              <p className="text-sm text-earth-500 dark:text-earth-400 break-all">{user.email}</p>
              {user.accountCode && <p className="text-xs font-mono text-earth-500 dark:text-earth-400 mt-0.5">ID {user.accountCode}</p>}
            </div>
            <button type="button" onClick={backToSearch} className="btn-ghost btn-sm shrink-0">
              <X className="w-3.5 h-3.5 mr-1" /> Back to search
            </button>
          </div>

          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 mt-4 text-sm">
            {[
              ['Role', ROLE_LABELS[user.role] || user.role],
              ['School', user.school],
              ['Organization', user.organization],
              ['Grade', user.grade],
              ['Joined', user.createdAt ? fmtDate(user.createdAt) : null],
              ['Last active', (user.lastActive || user.lastSeen) ? fmtDate(user.lastActive || user.lastSeen) : 'Not recorded'],
              ['Signs in with', SIGN_IN[user.signInWith] || user.signInWith],
              ['Signed up on', PLATFORM[user.signupPlatform] || 'Unknown'],
              ['Hours', user.studentDataHidden ? 'Hidden: student data needs the Student data area, or the main admin can lend you this student' : `${user.hours} (${user.entries} ${user.entries === 1 ? 'entry' : 'entries'})`],
              ['Two-step sign-in', hasTwoStep ? twoStepParts.join(', ') : 'Off'],
              ['Under 13', user.under13 ? `Yes${user.parentalConsent ? ` (parent: ${user.parentalConsent})` : ''}` : null],
              ['Posting', user.postingSuspended ? 'Suspended' : null],
            ].filter(([, v]) => v != null && v !== '').map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-earth-500 dark:text-earth-400">{k}</dt>
                <dd className="text-earth-900 dark:text-earth-100 break-words">{v}</dd>
              </div>
            ))}
          </dl>
          {user.paused && (
            <p className="text-sm rounded-xl bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 p-3 mt-3">
              Paused {fmtDate(user.paused.at)}{user.paused.by ? ` by ${user.paused.by}` : ''}: {user.paused.reason || 'no reason given'}
            </p>
          )}
          {user.inactive && (
            <div className="text-sm rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 p-3 mt-3">
              <p>Inactive since {fmtDate(user.inactive.at)}: nobody signed in for 18 months. They can’t sign in until it’s made active again (by us, or by their school for a student).</p>
              <ReactivatePin key={user.id} path={`/admin/users/${encodeURIComponent(user.id)}/reactivate`} onDone={() => act('reactivated')} />
            </div>
          )}
          {user.goingInactive && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">
              Warned {user.goingInactive.warnings === 1 ? 'once' : 'twice'}: goes inactive {fmtDate(user.goingInactive.on)} unless they sign in.
            </p>
          )}
          {ts?.pictureKey && !user.isAdmin && <PictureKeyResetAdmin key={user.id} userId={user.id} />}
          {ts?.lockedUntil && (
            <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">Two-step codes are locked after too many wrong tries, until {fmtDate(ts.lockedUntil)}.</p>
          )}

          {notice && <p className="text-sm text-brand-700 dark:text-brand-300 mt-4">{notice}</p>}
          {error && <p className="text-sm text-red-600 dark:text-red-300 mt-4">{error}</p>}

          {user.isAdmin ? (
            <p className="text-xs text-earth-500 dark:text-earth-400 mt-4">This is an admin account. Manage it in the Admin team card above.</p>
          ) : (
            <div className="mt-4 border-t border-earth-100 dark:border-earth-800 pt-4 space-y-3">
              <h4 className="text-sm font-semibold text-earth-800 dark:text-earth-200">Account help</h4>

              <div>
                <button type="button" onClick={() => setConfirm('reset')} disabled={!!busy || isSso} className="btn-ghost btn-sm">
                  <KeyRound className="w-3.5 h-3.5 mr-1" /> Email a password-reset code
                </button>
                {isSso && <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">They sign in through their school, so their school resets it.</p>}
                {confirm === 'reset' && (
                  <ConfirmRow kind="reset" label="Send it" text={`Email ${user.email} a code to choose a new password? Their current password keeps working until they use it.`} />
                )}
              </div>

              <div>
                <button type="button" onClick={() => setConfirm('twostep')} disabled={!!busy || !hasTwoStep} className="btn-ghost btn-sm">
                  <ShieldOff className="w-3.5 h-3.5 mr-1" /> Turn off two-step sign-in
                </button>
                {!hasTwoStep && <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">They don’t have two-step sign-in on.</p>}
                {confirm === 'twostep' && (
                  <ConfirmRow kind="twostep" label="Turn it off" text="Only do this after checking it’s really them (for example, they wrote from the email on the account). It removes their authenticator, email codes, passkeys and backup codes, signs them out everywhere and emails them." />
                )}
              </div>

              <div>
                {confirm !== 'email' ? (
                  <button type="button" onClick={() => setConfirm('email')} disabled={!!busy || isSso} className="btn-ghost btn-sm">
                    <Mail className="w-3.5 h-3.5 mr-1" /> Change email address
                  </button>
                ) : (
                  <form onSubmit={(e) => { e.preventDefault(); act('email') }} className="rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm space-y-2">
                    <label className="label" htmlFor="admin-new-email">New email address</label>
                    <input id="admin-new-email" type="email" required className="input" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="name@example.com" />
                    <p className="text-xs text-earth-600 dark:text-earth-300">Both addresses are emailed and they’re signed out everywhere. Check it’s really them first.</p>
                    <div className="flex gap-2">
                      <button type="submit" disabled={!!busy || !newEmail.trim()} className="btn-primary btn-sm">{busy === 'email' ? 'Working…' : 'Change it'}</button>
                      <button type="button" onClick={() => { setConfirm(null); setNewEmail('') }} className="btn-ghost btn-sm">Cancel</button>
                    </div>
                  </form>
                )}
                {isSso && <p className="text-xs text-earth-500 dark:text-earth-400 mt-1">Their email comes from their school’s sign-in.</p>}
              </div>
              <div>
                {user.paused ? (
                  <button type="button" onClick={() => setConfirm('unpause')} disabled={!!busy} className="btn-ghost btn-sm">
                    <PlayCircle className="w-3.5 h-3.5 mr-1" /> Un-pause account
                  </button>
                ) : confirm !== 'pause' ? (
                  <button type="button" onClick={() => setConfirm('pause')} disabled={!!busy} className="btn-ghost btn-sm text-red-600 dark:text-red-300">
                    <PauseCircle className="w-3.5 h-3.5 mr-1" /> Pause account
                  </button>
                ) : (
                  <form onSubmit={(e) => { e.preventDefault(); act('pause') }} className="rounded-xl border border-amber-300/60 bg-amber-50 dark:bg-amber-900/20 p-3 text-sm space-y-2">
                    <label className="label" htmlFor="admin-pause-reason">Why are you pausing it?</label>
                    <input id="admin-pause-reason" required maxLength={500} className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: posting spam tasks" />
                    <p className="text-xs text-earth-600 dark:text-earth-300">They’re signed out everywhere and can’t sign in until an admin un-pauses it. Nothing is deleted. They’re emailed that it’s paused; only admins see the reason.</p>
                    <div className="flex gap-2">
                      <button type="submit" disabled={!!busy || !reason.trim()} className="btn-primary btn-sm">{busy === 'pause' ? 'Working…' : 'Pause it'}</button>
                      <button type="button" onClick={() => { setConfirm(null); setReason('') }} className="btn-ghost btn-sm">Cancel</button>
                    </div>
                  </form>
                )}
                {confirm === 'unpause' && (
                  <ConfirmRow kind="unpause" label="Un-pause" text="Let them sign in again? They’re emailed that their account is back on." />
                )}
              </div>
            </div>
          )}
          {!user.isAdmin && (
            <MergeAccounts
              key={user.id}
              user={user}
              onChanged={async () => {
                setHistoryVersion((v) => v + 1)
                const d = await call(`/${encodeURIComponent(user.id)}`).catch(() => null)
                if (d) setUser(d.user)
              }}
            />
          )}
          <div className="mt-4 border-t border-earth-100 dark:border-earth-800 pt-4">
            <AdminUserNotes
              base={`${base}/${encodeURIComponent(user.id)}/notes`}
              notes={noteData.notes}
              me={noteData.me}
              isMain={noteData.isMain}
              onChange={(notes) => setNoteData((n) => ({ ...n, notes }))}
            />
          </div>
          <AccountHistory key={`${user.id}-${historyVersion}`} userId={user.id} />
          <AuditTrailCard key={`audit-${user.id}-${historyVersion}`} userId={user.id} />
        </div>
      )}
    </Card>
  )
}
