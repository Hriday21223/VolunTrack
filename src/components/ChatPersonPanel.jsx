import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserRound } from 'lucide-react'
import Card from '@/components/Card.jsx'
import AdminUserNotes from '@/components/AdminUserNotes.jsx'
import { fmtDate } from '@/utils/date.js'
import { roleLabel } from '@/lib/roleLabels.js'

const apiUrl = import.meta.env.VITE_API_URL || '/api'

// Beside a Help desk chat (#1158): who the person is, if they have an account,
// and the admins' notes about them.
export default function ChatPersonPanel({ chatId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let live = true
    setData(null); setError(null)
    fetch(`${apiUrl}/help-desk/admin/chats/${encodeURIComponent(chatId)}/person`, { headers: { Authorization: `Bearer ${localStorage.getItem('voluntrack:auth_token')}` } })
      .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'Could not load their account.'); return d })
      .then((d) => { if (live) setData(d) })
      .catch((e) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [chatId])

  const p = data?.person
  const ts = p?.twoStep
  const twoStep = ts ? [ts.authenticator && 'app', ts.emailCodes && 'email codes', ts.passkeys > 0 && 'passkey'].filter(Boolean).join(', ') : ''

  return (
    <Card className="p-4 h-fit space-y-3">
      <h3 className="text-sm font-semibold flex items-center gap-1.5"><UserRound className="w-4 h-4 text-brand-600" aria-hidden="true" /> Their account</h3>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      {!data && !error && <p className="text-xs text-earth-500">Loading…</p>}
      {data && !p && <p className="text-xs text-earth-500">No account found. They weren’t signed in, and no account uses the email they gave.</p>}
      {p && (
        <>
          {data.matchedBy === 'email' && (
            <p className="text-xs rounded-lg bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 p-2">They weren’t signed in. This account uses the email they typed, so it may not be them.</p>
          )}
          <div className="text-sm">
            <p className="font-medium break-words">{p.name}</p>
            <p className="text-xs text-earth-500 break-all">{p.email}</p>
            {p.accountCode && <p className="text-xs font-mono text-earth-500">ID {p.accountCode}</p>}
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
            {[
              ['Role', roleLabel(p.role)],
              ['School', p.school],
              ['Organization', p.organization],
              ['Joined', p.createdAt ? fmtDate(p.createdAt) : null],
              ['Last active', p.lastSeen ? fmtDate(p.lastSeen) : 'Not recorded'],
              ['Hours', p.studentDataHidden ? 'Hidden (student data)' : `${p.hours} (${p.entries})`],
              ['Two-step', twoStep || 'Off'],
              ['Paused', p.paused ? 'Yes' : null],
            ].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-earth-500">{k}</dt>
                <dd className="break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <Link to={`/admin/people?user=${encodeURIComponent(p.id)}`} className="text-xs text-brand-600 hover:underline">Open in Find a user</Link>
          <div className="border-t border-earth-200 dark:border-earth-700 pt-3">
            <AdminUserNotes
              base={`${apiUrl}/help-desk/admin/chats/${encodeURIComponent(chatId)}/person/notes`}
              notes={data.notes || []}
              me={data.me}
              isMain={data.isMain}
              onChange={(notes) => setData((d) => ({ ...d, notes }))}
            />
          </div>
        </>
      )}
    </Card>
  )
}
