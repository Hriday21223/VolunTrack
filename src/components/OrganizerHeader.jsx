import { useEffect, useState } from 'react'
import { Globe, BadgeCheck, MessageCircle, MessagesSquare, Phone } from 'lucide-react'
import { categoryColor } from '@/lib/categories.js'
import { organizerLogoUrl } from '@/lib/organizerProfile.js'
import { tr } from '@/lib/i18n.js'

// The top of a Task Maker's public page (#1796): logo, name, verified badge
// (only where VolunTrack really checked the account, see
// server/organizerProfileRules.js verifiedKind), mission, About, website,
// causes and how to reach them. Used by /organizers/:id and by the preview
// in Settings, so the preview is exactly what students see.
export function OrganizerLogo({ logoId, name, size = 'w-14 h-14' }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    let made = null
    let cancelled = false
    setUrl(null)
    if (logoId) {
      organizerLogoUrl(logoId).then((u) => {
        if (cancelled) { if (u) URL.revokeObjectURL(u); return }
        made = u
        setUrl(u)
      }).catch(() => {})
    }
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made) }
  }, [logoId])
  if (url) return <img src={url} alt={tr('{name} logo', { name })} className={`${size} rounded-xl object-cover border border-earth-200 dark:border-white/10 shrink-0`} />
  const initial = String(name || '?').trim().charAt(0).toUpperCase() || '?'
  return (
    <span aria-hidden="true" className={`${size} rounded-xl bg-brand-600/15 text-brand-600 dark:text-brand-300 font-display text-xl font-semibold flex items-center justify-center shrink-0`}>
      {initial}
    </span>
  )
}

const CONTACT_LABELS = {
  questions: { icon: MessageCircle, label: () => tr('Ask a question on any of their tasks') },
  event_messages: { icon: MessagesSquare, label: () => tr('Event messages, once you are approved') },
  phone: { icon: Phone, label: () => tr('The phone number on the task, once you are approved') },
}

export function VerifiedBadge({ kind }) {
  if (kind !== 'organization' && kind !== 'school' && kind !== 'partner') return null
  const label = kind === 'organization' ? tr('Verified organization') : kind === 'partner' ? tr('Verified partner') : tr('Verified school')
  return (
    <span
      className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-700 dark:text-sky-300"
      title={kind === 'partner' ? tr('Our team reviewed this nonprofit and verified it.') : tr('VolunTrack set up this account with the school or organization itself.')}
    >
      <BadgeCheck className="w-3.5 h-3.5" /> {label}
    </span>
  )
}

export default function OrganizerHeader({ org, actions = null }) {
  const causes = org.causes || []
  const prefs = (org.contactPrefs || []).filter((p) => CONTACT_LABELS[p])
  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <OrganizerLogo logoId={org.logoId} name={org.name} />
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold break-words">{org.name}</h2>
            <VerifiedBadge kind={org.verified} />
          </div>
        </div>
        {actions}
      </div>

      {org.mission && <p className="mt-3 font-medium break-words">{org.mission}</p>}

      {org.about
        ? <p className="mt-2 text-sm whitespace-pre-line break-words">{org.about}</p>
        : <p className="mt-2 text-sm text-earth-500">{tr("This organizer hasn't written an About yet.")}</p>}

      {org.website && (
        <a
          href={org.website}
          target="_blank"
          rel="noopener noreferrer nofollow ugc"
          className="mt-3 inline-flex items-center gap-1 text-sm text-brand-500 hover:underline break-all"
        >
          <Globe className="w-4 h-4 shrink-0" /> {org.website.replace(/^https:\/\//i, '')}
        </a>
      )}

      {causes.length > 0 && (
        <div className="mt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-earth-500 mb-1">{tr('Causes')}</h3>
          <div className="flex flex-wrap gap-2">
            {causes.map((c) => (
              <span key={c} className={`text-xs px-2 py-0.5 rounded-full ${categoryColor(c)}`}>{tr(c)}</span>
            ))}
          </div>
        </div>
      )}

      {prefs.length > 0 && (
        <div className="mt-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-earth-500 mb-1">{tr('Best way to reach them')}</h3>
          <ul className="space-y-1 text-sm">
            {prefs.map((p) => {
              const { icon: Icon, label } = CONTACT_LABELS[p]
              return <li key={p} className="flex items-center gap-2"><Icon className="w-4 h-4 text-brand-600 shrink-0" /> {label()}</li>
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
