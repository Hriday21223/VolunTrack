import { Link } from 'react-router-dom'
import { Check, Minus, ShieldCheck, Clock } from 'lucide-react'
import Card from '@/components/Card.jsx'

// Your access (#1788): what this admin can use, next to what the owner can,
// and who can see what they do. Read from /admin/team/me (`access`).
// English only, like the rest of the admin panel.

// Everyone on the team has these, whatever their areas.
const EVERY_ADMIN = [
  ['Today, Search, Team chat, Calendar, Tasks', 'Yes', 'Yes'],
  ['Help desk (live chat with people who need help)', 'Yes', 'Yes'],
  ['Pay', 'Everyone’s time, rates and payments', 'Your own time and pay only'],
]

// Only the owner, never a co-admin.
const OWNER_ONLY = [
  'Admin team: invite or remove admins and choose what they can use',
  'The activity log of every change admins make',
  'Money (money in, owed and renewals)',
  'Launch checklist',
  'Approving or declining risky actions that wait for the owner’s OK',
  'Setting pay rates and recording payments',
  'Monthly goals',
]

function Mark({ on, text }) {
  if (text && text !== 'Yes') return <span className="text-sm">{text}</span>
  return on
    ? <Check className="w-4 h-4 text-emerald-500" aria-label="Yes" />
    : <Minus className="w-4 h-4 text-earth-500" aria-label="No" />
}

export default function AdminAccessPanel({ access }) {
  if (!access) return null
  const { isMain, permissions = [], temporary = [], areas = {}, role, needsCheckIn, checkedIn } = access
  const until = (area) => temporary.find((t) => t.area === area)?.expiresAt
  return (
    <div className="space-y-4" data-testid="admin-access-panel">
      <Card>
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-6 h-6 text-brand-500 shrink-0" />
          <div>
            <h2 className="font-display font-semibold text-lg">You’re {isMain ? 'the Owner' : `a ${role || 'Co-admin'}`}</h2>
            <p className="text-sm text-earth-500 dark:text-earth-400">
              {isMain
                ? 'You can use every part of the admin panel. Co-admins see only the parts you tick for them in Admin team.'
                : 'This is what you can use. Only the owner can change it: ask in Team chat if you need more.'}
            </p>
          </div>
        </div>
        {!isMain && needsCheckIn && (
          <p className="mt-3 text-sm flex items-start gap-2">
            <Clock className="w-4 h-4 mt-0.5 shrink-0 text-amber-500" />
            <span>
              You check in (Today or Pay, with a code we email you) before using anything except Today, Pay, Team chat and this page, so the time you work is the time you’re paid for.
              {' '}{checkedIn ? 'You’re checked in now.' : 'You’re not checked in now.'}
            </span>
          </p>
        )}
      </Card>

      <Card padded={false} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-earth-500 dark:text-earth-400 border-b border-earth-100 dark:border-[#1f2e25]">
              <th className="p-3 font-medium">Part of the admin panel</th>
              <th className="p-3 font-medium">Owner</th>
              <th className="p-3 font-medium">{isMain ? 'Co-admin' : 'You'}</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(areas).map(([id, label]) => {
              const mine = permissions.includes(id)
              const end = until(id)
              return (
                <tr key={id} className="border-b border-earth-100/60 dark:border-[#1f2e25]/60">
                  <td className="p-3">{label}</td>
                  <td className="p-3"><Mark on /></td>
                  <td className="p-3">
                    {isMain
                      ? <span className="text-earth-500 dark:text-earth-400">If the owner ticks it</span>
                      : <span className="inline-flex items-center gap-2"><Mark on={mine} />{end && <span className="text-xs text-earth-500">until {new Date(end).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span>}</span>}
                  </td>
                </tr>
              )
            })}
            {EVERY_ADMIN.map(([label, owner, coadmin]) => (
              <tr key={label} className="border-b border-earth-100/60 dark:border-[#1f2e25]/60">
                <td className="p-3">{label}</td>
                <td className="p-3"><Mark on text={owner} /></td>
                <td className="p-3"><Mark on text={coadmin} /></td>
              </tr>
            ))}
            {OWNER_ONLY.map((label) => (
              <tr key={label} className="border-b border-earth-100/60 dark:border-[#1f2e25]/60">
                <td className="p-3">{label}</td>
                <td className="p-3"><Mark on /></td>
                <td className="p-3"><Mark on={false} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card>
        <h3 className="font-display font-semibold mb-2">Who can see what you do</h3>
        <ul className="text-sm space-y-1.5 list-disc pl-5 text-earth-600 dark:text-earth-300">
          <li>Every change an admin makes (not the pages they only look at) goes in the activity log, which only the owner reads{isMain ? <> in <Link to="/admin/admin-team" className="text-brand-600 dark:text-brand-400 underline">Admin team</Link></> : ''}.</li>
          <li>Opening a student’s records, exporting lists and signing in as a test account are kept in the audit trail{isMain || permissions.includes('users') ? <>, shown per person in <Link to="/admin/people" className="text-brand-600 dark:text-brand-400 underline">People</Link></> : ''}.</li>
          <li>Risky actions (deleting a school, changing someone’s email, turning off two-step sign-in and others the owner picks) wait for the owner’s OK.</li>
          <li>Signing in as a test account needs two-step sign-in and your 6-digit PIN, shows a banner the whole time, and only opens the test accounts.</li>
        </ul>
      </Card>

      <Card>
        <h3 className="font-display font-semibold mb-2">Staff inside a school</h3>
        <p className="text-sm text-earth-600 dark:text-earth-300">
          A school’s own staff are separate from the VolunTrack team. A school has one <strong>main adviser</strong> and can add <strong>school helpers</strong>, who see only that school (and can be limited to some clubs). They can’t open this admin panel. Each school sees its own version of this page in Settings.
        </p>
      </Card>
    </div>
  )
}
